import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  FileText,
  Pencil,
  Printer,
  RefreshCw,
  SlidersHorizontal,
  Star,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { Button } from '../common/Button';
import { DttrTemplateEditor } from './DttrTemplateEditor';
import { PdfCanvasPreview } from './PdfCanvasPreview';
import { PdfThumbnail } from './PdfThumbnail';
import {
  autoPopulateUploadedDtr,
  deriveOfficialScheduleSlots,
} from '../../services/dttrAutoPopulate';
import {
  downloadPdfBuffer,
  formatFileSize,
  generateDttrPdfBuffer,
  inspectPdfTemplate,
  validatePdfFileMeta,
} from '../../services/dttrPdfService';
import {
  deleteDttrTemplate,
  listDttrTemplates,
  renameDttrTemplate,
  replaceDttrTemplateFile,
  saveDttrDocument,
  saveDttrTemplateMappings,
  setDefaultDttrTemplate,
  updateDttrTemplateRecognition,
  uploadDttrTemplate,
} from '../../services/dttrService';
import {
  buildSystemDttrMonthData,
  generateSystemDttrPdfBuffer,
  getMonthName,
  SYSTEM_TEMPLATE_NAME,
} from '../../services/dttrSystemTemplate';
import type { AttendanceRecord } from '../../types/attendance';
import type {
  DttrFieldMapping,
  DttrRecognitionStatus,
  DttrTemplateRecord,
} from '../../types/dttr';
import type { OjtProfileRecord, WorkingScheduleData } from '../../types/onboarding';
import styles from './PrintDttrModal.module.css';

type ModalStep = 'choose' | 'system' | 'upload_preview' | 'upload_result' | 'upload_advanced_map';

interface PendingPdfUpload {
  fileName: string;
  fileSize: number;
  pdfData: ArrayBuffer;
  pageCount: number;
  hasFormFields: boolean;
  formFieldNames: string[];
}

interface CompletedUploadedPdf {
  pdfData: ArrayBuffer;
  pageCount: number;
  fileName: string;
  totalRenderedHours: number;
  recordsIncluded: number;
  placedCount: number;
  recognizedFields: string[];
  warnings: string[];
}

interface PrintDttrModalProps {
  isOpen: boolean;
  workspaceId: string;
  profile: OjtProfileRecord | null;
  workingSchedule?: WorkingScheduleData | null;
  records: AttendanceRecord[];
  onClose: () => void;
}

function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('Unable to read PDF file data.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read PDF file data.'));
    reader.readAsArrayBuffer(file);
  });
}

function triggerPdfPrint(pdfData: ArrayBuffer, fileName: string): void {
  const blob = new Blob([pdfData], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.src = url;
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      downloadPdfBuffer(pdfData, fileName);
    }
    window.setTimeout(() => {
      iframe.remove();
      URL.revokeObjectURL(url);
    }, 60_000);
  };
  document.body.appendChild(iframe);
}

function computeRecognitionStatus(
  placedCount: number,
  warnings: string[],
): DttrRecognitionStatus {
  if (placedCount === 0) return 'unrecognized';
  if (warnings.length > 0) return 'partial';
  return 'recognized';
}

const MONTHS = Array.from({ length: 12 }, (_, i) => ({ value: i, label: getMonthName(i) }));

export function PrintDttrModal({
  isOpen,
  workspaceId,
  profile,
  workingSchedule = null,
  records,
  onClose,
}: PrintDttrModalProps) {
  const now = useMemo(() => new Date(), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<ModalStep>('choose');
  const [month, setMonth] = useState<number>(now.getMonth());
  const [year, setYear] = useState<number>(now.getFullYear());
  const [showHeaderEditor, setShowHeaderEditor] = useState(false);

  const defaultAgency = useMemo(
    () => [profile?.company.companyName, profile?.company.department].filter(Boolean).join(' / '),
    [profile],
  );
  const officialSlots = useMemo(
    () => deriveOfficialScheduleSlots(workingSchedule),
    [workingSchedule],
  );
  const savedStudentName = profile?.academic.studentFullName?.trim() ?? '';

  const [studentName, setStudentName] = useState(savedStudentName);
  const [agencyAndDepartment, setAgencyAndDepartment] = useState(defaultAgency);
  const [amArrival, setAmArrival] = useState(officialSlots.amArrival);
  const [amDeparture, setAmDeparture] = useState(officialSlots.amDeparture);
  const [pmArrival, setPmArrival] = useState(officialSlots.pmArrival);
  const [pmDeparture, setPmDeparture] = useState(officialSlots.pmDeparture);

  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Saved template library state
  const [savedTemplates, setSavedTemplates] = useState<DttrTemplateRecord[]>([]);
  const [selectedChoiceId, setSelectedChoiceId] = useState<string>('system');
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmReplaceId, setConfirmReplaceId] = useState<string | null>(null);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);

  // Direct Upload Your Own Template state
  const [pendingUpload, setPendingUpload] = useState<PendingPdfUpload | null>(null);
  const [templateName, setTemplateName] = useState('');
  const [activeTemplate, setActiveTemplate] = useState<DttrTemplateRecord | null>(null);
  const [liveMappings, setLiveMappings] = useState<DttrFieldMapping[]>([]);
  const [completedPdf, setCompletedPdf] = useState<CompletedUploadedPdf | null>(null);

  const loadLibrary = useCallback(async () => {
    setLoadingLibrary(true);
    try {
      const list = await listDttrTemplates(workspaceId);
      setSavedTemplates(list);
      setSelectedChoiceId((prev) => {
        if (prev !== 'system' && list.some((t) => t.id === prev)) return prev;
        return list.find((t) => t.isDefault)?.id ?? 'system';
      });
    } catch {
      setSavedTemplates([]);
    } finally {
      setLoadingLibrary(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    if (isOpen) {
      setStep('choose');
      setError(null);
      setShowHeaderEditor(false);
      setPendingUpload(null);
      setTemplateName('');
      setActiveTemplate(null);
      setLiveMappings([]);
      setCompletedPdf(null);
      setRenamingId(null);
      setConfirmDeleteId(null);
      setConfirmReplaceId(null);
      setStudentName(savedStudentName);
      setAgencyAndDepartment(defaultAgency);
      setAmArrival(officialSlots.amArrival);
      setAmDeparture(officialSlots.amDeparture);
      setPmArrival(officialSlots.pmArrival);
      setPmDeparture(officialSlots.pmDeparture);
      void loadLibrary();
    }
  }, [isOpen, defaultAgency, savedStudentName, officialSlots, loadLibrary]);

  const availableYears = useMemo(() => {
    const years = new Set<number>([now.getFullYear(), now.getFullYear() - 1, now.getFullYear() + 1]);
    for (const r of records) {
      const y = Number(r.date.slice(0, 4));
      if (y >= 2000 && y <= 2100) years.add(y);
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [now, records]);

  const monthData = useMemo(
    () => buildSystemDttrMonthData(records, month, year),
    [records, month, year],
  );

  const selectedTemplateForUse =
    selectedChoiceId === 'system'
      ? null
      : savedTemplates.find((t) => t.id === selectedChoiceId) ?? null;

  const selectedLabel = selectedTemplateForUse ? selectedTemplateForUse.name : 'System';

  const handleUseSelectedChoice = () => {
    if (selectedTemplateForUse) {
      void handleUseSavedTemplate(selectedTemplateForUse);
    } else {
      setError(null);
      setStep('system');
    }
  };

  const hasUploadedDefault = savedTemplates.some((t) => t.isDefault === true);

  if (!isOpen) return null;

  const openNativeFilePicker = () => {
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleNativeFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    if (!file.name.trim().toLowerCase().endsWith('.pdf')) {
      setError('Only PDF (.pdf) template files are supported.');
      e.target.value = '';
      return;
    }

    setIsBusy(true);
    try {
      const buffer = await readFileAsArrayBuffer(file);
      validatePdfFileMeta(file.name, file.size, buffer);
      const inspection = await inspectPdfTemplate(buffer);

      setPendingUpload({
        fileName: file.name,
        fileSize: file.size,
        pdfData: buffer,
        pageCount: inspection.pageCount,
        hasFormFields: inspection.hasFormFields,
        formFieldNames: inspection.formFieldNames,
      });
      setTemplateName(file.name.replace(/\.pdf$/i, ''));
      setActiveTemplate(null);
      setCompletedPdf(null);
      setStep('upload_preview');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read the selected PDF file.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleReplaceFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = replaceTargetId;
    e.target.value = '';
    setReplaceTargetId(null);
    if (!file || !targetId) return;

    setError(null);
    if (!file.name.trim().toLowerCase().endsWith('.pdf')) {
      setError('Only PDF (.pdf) template files are supported.');
      return;
    }

    setIsBusy(true);
    try {
      const buffer = await readFileAsArrayBuffer(file);
      validatePdfFileMeta(file.name, file.size, buffer);
      const replaced = await replaceDttrTemplateFile(workspaceId, targetId, {
        fileName: file.name,
        pdfData: buffer,
      });
      await runAutoPopulateForPeriod(replaced, month, year, true);
      setActiveTemplate(replaced);
      await loadLibrary();
      setStep('upload_result');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to replace template PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const runAutoPopulateForPeriod = async (
    tpl: DttrTemplateRecord,
    targetMonth: number,
    targetYear: number,
    saveDocumentRecord: boolean,
  ) => {
    const result = await autoPopulateUploadedDtr({
      pdfData: tpl.pdfData,
      profile,
      workingSchedule,
      studentName,
      allRecords: records,
      month: targetMonth,
      year: targetYear,
    });

    const status = computeRecognitionStatus(result.placedCount, result.warnings);
    try {
      const updatedTpl = await updateDttrTemplateRecognition(workspaceId, tpl.id, {
        recognitionStatus: status,
        recognizedFields: result.recognizedFields,
        recognitionWarnings: result.warnings,
      });
      setActiveTemplate(updatedTpl);
    } catch {
      // Non-fatal metadata update
    }

    const periodLabel = `${getMonthName(targetMonth)} ${targetYear}`;
    const docLabel = `${tpl.name} (${periodLabel})`;
    const fileName = `${docLabel.replace(/[^a-zA-Z0-9._-]+/g, '-')}.pdf`;

    if (saveDocumentRecord) {
      const dateFrom = `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-01`;
      const daysInTarget = new Date(targetYear, targetMonth + 1, 0).getDate();
      const dateTo = `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(daysInTarget).padStart(2, '0')}`;
      await saveDttrDocument(workspaceId, {
        templateId: tpl.id,
        templateName: tpl.name,
        name: docLabel,
        dateFrom,
        dateTo,
        pdfData: result.pdfData,
        pageCount: result.pageCount,
        totalRenderedHours: result.totalRenderedHours,
        cumulativeOjtHours: result.cumulativeOjtHours,
        recordsIncluded: result.recordsIncluded,
      });
    }

    setCompletedPdf({
      pdfData: result.pdfData,
      pageCount: result.pageCount,
      fileName,
      totalRenderedHours: result.totalRenderedHours,
      recordsIncluded: result.recordsIncluded,
      placedCount: result.placedCount,
      recognizedFields: result.recognizedFields,
      warnings: result.warnings,
    });
  };

  const handleUseSavedTemplate = async (tpl: DttrTemplateRecord) => {
    setError(null);
    setIsBusy(true);
    try {
      if (!tpl.pdfData || tpl.pdfData.byteLength === 0) {
        throw new Error('This template PDF file appears to be missing. Replace or delete it.');
      }
      setActiveTemplate(tpl);
      setLiveMappings(tpl.mappings);
      await runAutoPopulateForPeriod(tpl, month, year, true);
      await loadLibrary();
      setStep('upload_result');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to populate saved template.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleContinueAutoPopulate = async () => {
    if (!pendingUpload) return;
    setError(null);
    setIsBusy(true);
    try {
      const savedTemplate = await uploadDttrTemplate(workspaceId, {
        name: templateName.trim() || pendingUpload.fileName.replace(/\.pdf$/i, ''),
        fileName: pendingUpload.fileName,
        pdfData: pendingUpload.pdfData,
      });
      setActiveTemplate(savedTemplate);
      await runAutoPopulateForPeriod(savedTemplate, month, year, true);
      await loadLibrary();
      setStep('upload_result');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to populate uploaded DTR template.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSetDefault = async (templateId: string | null) => {
    setError(null);
    try {
      await setDefaultDttrTemplate(workspaceId, templateId);
      await loadLibrary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update default template.');
    }
  };

  const handleCommitRename = async (templateId: string) => {
    setError(null);
    try {
      await renameDttrTemplate(workspaceId, templateId, renameDraft);
      setRenamingId(null);
      setRenameDraft('');
      await loadLibrary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to rename template.');
    }
  };

  const handleConfirmDeleteTemplate = async (templateId: string) => {
    setError(null);
    try {
      await deleteDttrTemplate(workspaceId, templateId);
      setConfirmDeleteId(null);
      await loadLibrary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete template.');
    }
  };

  const handlePeriodChangeOnResult = async (nextMonth: number, nextYear: number) => {
    setMonth(nextMonth);
    setYear(nextYear);
    if (!activeTemplate) return;
    setError(null);
    setIsBusy(true);
    try {
      await runAutoPopulateForPeriod(activeTemplate, nextMonth, nextYear, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to refresh PDF preview.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveAdvancedMappings = async (mappings: DttrFieldMapping[]) => {
    if (!activeTemplate) return;
    setError(null);
    try {
      const updated = await saveDttrTemplateMappings(workspaceId, activeTemplate.id, mappings);
      setActiveTemplate(updated);
      setLiveMappings(updated.mappings);
      await updateDttrTemplateRecognition(workspaceId, updated.id, {
        recognitionStatus: 'manual',
        recognizedFields: mappings.map((m) => m.label),
        recognitionWarnings: [],
      });
      await loadLibrary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save field mappings.');
    }
  };

  const handleGenerateFromAdvanced = async () => {
    if (!activeTemplate) return;
    const mappingsToUse = liveMappings.length > 0 ? liveMappings : activeTemplate.mappings;
    if (mappingsToUse.length === 0) {
      setError('Add at least one field mapping before generating.');
      return;
    }
    setError(null);
    setIsBusy(true);
    try {
      const synced = await saveDttrTemplateMappings(workspaceId, activeTemplate.id, mappingsToUse);
      setActiveTemplate(synced);
      const daysInTarget = new Date(year, month + 1, 0).getDate();
      const dateFrom = `${year}-${String(month + 1).padStart(2, '0')}-01`;
      const dateTo = `${year}-${String(month + 1).padStart(2, '0')}-${String(daysInTarget).padStart(2, '0')}`;
      const generated = await generateDttrPdfBuffer(synced, {
        profile,
        studentName,
        allRecords: records,
        dateFrom,
        dateTo,
      });
      const fileName = `${synced.name.replace(/[^a-zA-Z0-9._-]+/g, '-')}-${getMonthName(month)}-${year}.pdf`;
      await saveDttrDocument(workspaceId, {
        templateId: synced.id,
        templateName: synced.name,
        name: `${synced.name} (${getMonthName(month)} ${year})`,
        dateFrom,
        dateTo,
        pdfData: generated.pdfData,
        pageCount: generated.pageCount,
        totalRenderedHours: generated.totalRenderedHours,
        cumulativeOjtHours: generated.cumulativeOjtHours,
        recordsIncluded: generated.recordsIncluded,
      });
      setCompletedPdf({
        pdfData: generated.pdfData,
        pageCount: generated.pageCount,
        fileName,
        totalRenderedHours: generated.totalRenderedHours,
        recordsIncluded: generated.recordsIncluded,
        placedCount: generated.filledFieldsCount ?? 0,
        recognizedFields: synced.mappings.map((m) => m.label),
        warnings: [],
      });
      setStep('upload_result');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const systemPdfFileName = `Tempus-DTTR-${getMonthName(month)}-${year}.pdf`;

  const handleSystemExport = async (mode: 'download' | 'print') => {
    setError(null);
    setIsBusy(true);
    try {
      const result = await generateSystemDttrPdfBuffer({
        profile,
        studentName,
        allRecords: records,
        dateFrom: `${year}-${String(month + 1).padStart(2, '0')}-01`,
        dateTo: `${year}-${String(month + 1).padStart(2, '0')}-${String(monthData.daysInMonth).padStart(2, '0')}`,
        month,
        year,
        headerOverrides: {
          studentName,
          agencyAndDepartment,
          amArrival,
          amDeparture,
          pmArrival,
          pmDeparture,
        },
      });
      if (mode === 'print') {
        triggerPdfPrint(result.pdfData, systemPdfFileName);
      } else {
        downloadPdfBuffer(result.pdfData, systemPdfFileName);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate DTTR PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const headerTitle =
    step === 'choose'
      ? 'Choose Your DTTR Template'
      : step === 'system'
        ? 'Print System DTTR Template'
        : step === 'upload_preview'
          ? 'Preview Selected PDF Template'
          : step === 'upload_advanced_map'
            ? 'Advanced Field Mapping'
            : 'Automatically Populated DTR Preview';

  const headerSubtitle =
    step === 'choose'
      ? 'Select your built-in System Template or one of your saved uploaded templates.'
      : step === 'system'
        ? 'Standard OJT Daily Time & Tasks Record system template.'
        : step === 'upload_preview'
          ? 'Confirm this PDF, then click Continue to save and automatically populate it.'
          : step === 'upload_advanced_map'
            ? 'Optional manual coordinate adjustment for custom or scanned PDFs.'
            : 'Review your automatically populated uploaded DTR before downloading or printing.';

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-dttr-modal-title"
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      {/* Hidden native PDF file picker triggered directly by Upload New / Your First Template */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        data-testid="upload-template-file-input"
        style={{ display: 'none' }}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => void handleNativeFileChange(e)}
      />
      <input
        ref={replaceFileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        style={{ display: 'none' }}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => void handleReplaceFileSelected(e)}
      />

      <div
        className={`${styles.dialog} ${step === 'choose' ? styles.dialogNarrow : ''}`}
        style={
          step !== 'choose'
            ? { maxWidth: 'min(1280px, 96vw)', maxHeight: 'calc(100dvh - 20px)' }
            : { maxWidth: 880 }
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.header}>
          <div>
            <h2 id="print-dttr-modal-title" className={styles.title}>
              {headerTitle}
            </h2>
            <p className={styles.subtitle}>{headerSubtitle}</p>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            disabled={isBusy}
            aria-label="Close dialog"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className={styles.body}>
          {!savedStudentName && step !== 'choose' && (
            <div className={styles.summaryStrip} role="status">
              <span>
                Your <strong>Student Full Name</strong> is not saved yet. Complete it in your{' '}
                <strong>OJT Profile</strong> so DTTR reports populate it automatically.
              </span>
              <a
                href="/app/profile"
                onClick={onClose}
                style={{ fontWeight: 700, color: 'var(--accent-text)', textDecoration: 'underline' }}
              >
                Complete Profile
              </a>
            </div>
          )}

          {error && (
            <div className={styles.statusError} role="alert">
              <AlertTriangle size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: CHOOSE TEMPLATE — Visual 3-Column Thumbnail Grid */}
          {step === 'choose' && (
            <div className={styles.visualGrid}>
              {/* Saved Uploaded Templates with real page-1 PDF thumbnails */}
              {savedTemplates.map((tpl) => {
                const isSelected = selectedChoiceId === tpl.id;
                const isRenamingThis = renamingId === tpl.id;
                const isConfirmingDelete = confirmDeleteId === tpl.id;
                const isConfirmingReplace = confirmReplaceId === tpl.id;

                return (
                  <div
                    key={tpl.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    className={`${styles.visualCard} ${
                      isSelected ? styles.visualCardSelected : ''
                    }`}
                    onClick={() => setSelectedChoiceId(tpl.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedChoiceId(tpl.id);
                      }
                    }}
                  >
                    <PdfThumbnail pdfData={tpl.pdfData} alt={`${tpl.name} preview`} />

                    {isRenamingThis ? (
                      <div
                        className={styles.renameRow}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          aria-label="Rename template"
                          className={styles.input}
                          style={{ width: '100%' }}
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          autoFocus
                        />
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => void handleCommitRename(tpl.id)}
                        >
                          Save
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setRenamingId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : isConfirmingDelete ? (
                      <div
                        className={styles.inlineConfirmBox}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span>Delete &ldquo;{tpl.name}&rdquo;?</span>
                        <div className={styles.savedActionsRow}>
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => void handleConfirmDeleteTemplate(tpl.id)}
                          >
                            Delete
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : isConfirmingReplace ? (
                      <div
                        className={styles.inlineConfirmBox}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span>Replace PDF and reanalyze layout?</span>
                        <div className={styles.savedActionsRow}>
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              setConfirmReplaceId(null);
                              setReplaceTargetId(tpl.id);
                              replaceFileInputRef.current?.click();
                            }}
                          >
                            Choose PDF
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmReplaceId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div>
                          <div className={styles.visualCardTitle}>{tpl.name}</div>
                          <div className={styles.visualCardMeta}>
                            {tpl.fileName} · {formatFileSize(tpl.fileSize)}
                          </div>
                        </div>

                        <div className={styles.visualCardBottom}>
                          <div
                            className={styles.cardIconActions}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              aria-label={`Set ${tpl.name} as default`}
                              title={tpl.isDefault ? 'Default template' : 'Set as default'}
                              onClick={() => void handleSetDefault(tpl.isDefault ? null : tpl.id)}
                            >
                              <Star
                                size={13}
                                fill={tpl.isDefault ? 'var(--accent)' : 'none'}
                                color={tpl.isDefault ? 'var(--accent)' : 'currentColor'}
                                aria-hidden="true"
                              />
                            </button>
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              aria-label={`Rename ${tpl.name}`}
                              title="Rename"
                              onClick={() => {
                                setRenamingId(tpl.id);
                                setRenameDraft(tpl.name);
                              }}
                            >
                              <Pencil size={13} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${styles.iconActionBtnDanger}`}
                              aria-label={`Delete ${tpl.name}`}
                              title="Delete"
                              onClick={() => setConfirmDeleteId(tpl.id)}
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          </div>

                          {isSelected && (
                            <span className={styles.selectedCheck}>
                              <Check size={13} aria-hidden="true" />
                              Selected
                            </span>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}

              {/* Built-in System Template Card */}
              <button
                type="button"
                aria-pressed={selectedChoiceId === 'system'}
                className={`${styles.visualCard} ${
                  selectedChoiceId === 'system' ? styles.visualCardSelected : ''
                }`}
                onClick={() => setSelectedChoiceId('system')}
              >
                <div className={styles.standardThumb}>
                  <span className={styles.choiceIcon}>
                    <FileText size={20} aria-hidden="true" />
                  </span>
                  <span className={styles.standardLabel}>STANDARD FORM</span>
                </div>
                <div>
                  <div className={styles.visualCardTitle}>System Template</div>
                  {!hasUploadedDefault && (
                    <div className={styles.visualCardMeta}>Built-in · Default</div>
                  )}
                </div>
                <div className={styles.visualCardBottom}>
                  {selectedChoiceId === 'system' && (
                    <span className={styles.selectedCheck}>
                      <Check size={13} aria-hidden="true" />
                      Selected
                    </span>
                  )}
                </div>
              </button>

              {/* Upload Your Own Template Card */}
              <button
                type="button"
                className={styles.visualUploadCard}
                disabled={isBusy}
                onClick={openNativeFilePicker}
              >
                <span className={styles.choiceIcon}>
                  <UploadCloud size={22} aria-hidden="true" />
                </span>
                <span className={styles.visualCardTitle}>Upload Your Own Template</span>
                <span className={styles.visualCardMeta}>
                  Upload a DTTR/DTR PDF template provided by your college or training agency.
                </span>
              </button>

              {loadingLibrary && savedTemplates.length === 0 && (
                <div className={styles.visualCardMeta} style={{ gridColumn: '1 / -1' }}>
                  Loading saved templates…
                </div>
              )}
            </div>
          )}

          {/* STEP 2A: SYSTEM TEMPLATE (unchanged) */}
          {step === 'system' && (
            <>
              <div className={styles.controlsCard}>
                <div className={styles.controlsRow}>
                  <div className={styles.controlsLeft}>
                    <div className={styles.field}>
                      <label htmlFor="sys-dttr-month" className={styles.label}>
                        Select Month
                      </label>
                      <select
                        id="sys-dttr-month"
                        className={styles.select}
                        value={month}
                        onChange={(e) => setMonth(Number(e.target.value))}
                      >
                        {MONTHS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className={styles.field}>
                      <label htmlFor="sys-dttr-year" className={styles.label}>
                        Select Year
                      </label>
                      <select
                        id="sys-dttr-year"
                        className={styles.select}
                        value={year}
                        onChange={(e) => setYear(Number(e.target.value))}
                      >
                        {availableYears.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className={styles.controlsRight}>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowHeaderEditor((prev) => !prev)}
                    >
                      {showHeaderEditor ? 'Hide Header Details' : 'Edit Header Details'}
                    </Button>
                    <Button
                      variant="accent"
                      size="sm"
                      disabled={isBusy || monthData.daysRecorded === 0}
                      onClick={() => void handleSystemExport('print')}
                    >
                      <Printer size={15} aria-hidden="true" />
                      <span>{isBusy ? 'Preparing…' : 'Print / Save PDF'}</span>
                    </Button>
                  </div>
                </div>

                {showHeaderEditor && (
                  <div className={styles.headerEditorGrid}>
                    <div className={styles.field}>
                      <label htmlFor="sys-dttr-name" className={styles.label}>
                        Student Name
                      </label>
                      <input
                        id="sys-dttr-name"
                        type="text"
                        className={styles.input}
                        placeholder="Enter full name"
                        value={studentName}
                        onChange={(e) => setStudentName(e.target.value)}
                      />
                    </div>
                    <div className={styles.field}>
                      <label htmlFor="sys-dttr-agency" className={styles.label}>
                        Industry / Agency Name / Department
                      </label>
                      <input
                        id="sys-dttr-agency"
                        type="text"
                        className={styles.input}
                        placeholder="Company / Department"
                        value={agencyAndDepartment}
                        onChange={(e) => setAgencyAndDepartment(e.target.value)}
                      />
                    </div>
                    <div className={styles.timesGrid}>
                      <div className={styles.field}>
                        <label htmlFor="sys-dttr-am-in" className={styles.label}>AM Arrival</label>
                        <input
                          id="sys-dttr-am-in"
                          type="text"
                          className={styles.input}
                          value={amArrival}
                          onChange={(e) => setAmArrival(e.target.value)}
                        />
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="sys-dttr-am-out" className={styles.label}>AM Departure</label>
                        <input
                          id="sys-dttr-am-out"
                          type="text"
                          className={styles.input}
                          value={amDeparture}
                          onChange={(e) => setAmDeparture(e.target.value)}
                        />
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="sys-dttr-pm-in" className={styles.label}>PM Arrival</label>
                        <input
                          id="sys-dttr-pm-in"
                          type="text"
                          className={styles.input}
                          value={pmArrival}
                          onChange={(e) => setPmArrival(e.target.value)}
                        />
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="sys-dttr-pm-out" className={styles.label}>PM Departure</label>
                        <input
                          id="sys-dttr-pm-out"
                          type="text"
                          className={styles.input}
                          value={pmDeparture}
                          onChange={(e) => setPmDeparture(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className={styles.summaryStrip}>
                  <span>
                    Report Period: <strong>{getMonthName(month)} {year}</strong> ·{' '}
                    <strong>{monthData.daysRecorded}</strong> days recorded
                  </span>
                  <span className={styles.summaryTotal}>
                    Monthly Total: {monthData.monthlyTotalHours.toFixed(1)} hrs
                  </span>
                </div>
              </div>

              {monthData.daysRecorded === 0 ? (
                <div className={styles.emptyNotice}>
                  <FileText size={26} aria-hidden="true" />
                  <h3 className={styles.emptyTitle}>No records for {getMonthName(month)} {year}</h3>
                  <p>
                    There are no saved attendance logs for this month. Select another month or log
                    your training hours first.
                  </p>
                </div>
              ) : (
                <div className={styles.paperViewport} aria-label="System DTTR preview">
                  <div className={styles.paperSheet}>
                    <div className={styles.paperTitle}>ON-THE-JOB TRAINING PROGRAM</div>
                    <div className={styles.paperSubtitle}>
                      Official Trainee Daily Attendance &amp; Tasks Record · System Template
                    </div>
                    <div className={styles.paperRule} />
                    <div className={styles.paperFormHeading}>
                      DAILY TIME &amp; TASKS RECORD (DTTR)
                    </div>

                    <div className={styles.paperFieldBlock}>
                      <div className={styles.paperFieldValue}>{studentName || '\u00A0'}</div>
                      <div className={styles.paperFieldLabel}>NAME</div>
                    </div>
                    <div className={styles.paperFieldBlock}>
                      <div className={styles.paperFieldValue}>
                        {agencyAndDepartment || '\u00A0'}
                      </div>
                      <div className={styles.paperFieldLabel}>
                        INDUSTRY / AGENCY NAME / DEPARTMENT
                      </div>
                    </div>
                    <div className={styles.paperMonthBlock}>
                      <div className={styles.paperFieldValue}>{monthData.monthLabel}</div>
                      <div className={styles.paperFieldLabel}>MONTH</div>
                      <div className={styles.paperTimesRow}>
                        <span className={styles.paperTimeSlot}>{amArrival}</span>
                        <span>-</span>
                        <span className={styles.paperTimeSlot}>{amDeparture}</span>
                        <span>-</span>
                        <span className={styles.paperTimeSlot}>{pmArrival}</span>
                        <span>-</span>
                        <span className={styles.paperTimeSlot}>{pmDeparture}</span>
                      </div>
                      <div className={styles.paperFieldLabel}>
                        Official Hour Of Arrival And Departure
                      </div>
                    </div>

                    <table className={styles.paperTable}>
                      <thead>
                        <tr>
                          <th rowSpan={2} style={{ width: 42 }}>DAY</th>
                          <th colSpan={2}>AM</th>
                          <th colSpan={2}>PM</th>
                          <th rowSpan={2} style={{ width: 64 }}>NO. OF HRS</th>
                          <th rowSpan={2} style={{ textAlign: 'left' }}>
                            TASKS / ASSIGNMENTS PERFORMED
                          </th>
                        </tr>
                        <tr>
                          <th style={{ width: 68 }}>ARRIVAL</th>
                          <th style={{ width: 68 }}>DEPARTURE</th>
                          <th style={{ width: 68 }}>ARRIVAL</th>
                          <th style={{ width: 68 }}>DEPARTURE</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthData.rows.map((row) => {
                          const active =
                            row.morningTimeIn ||
                            row.morningTimeOut ||
                            row.afternoonTimeIn ||
                            row.afternoonTimeOut ||
                            row.tasks;
                          return (
                            <tr key={row.day}>
                              <td style={{ fontWeight: active ? 800 : 500 }}>{row.day}</td>
                              <td>{row.morningTimeIn}</td>
                              <td>{row.morningTimeOut}</td>
                              <td>{row.afternoonTimeIn}</td>
                              <td>{row.afternoonTimeOut}</td>
                              <td style={{ fontWeight: 700 }}>{row.hoursDisplay}</td>
                              <td className={styles.tasksCell}>{row.tasks}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>

                    <div className={styles.paperTotalBox}>
                      <span>TOTAL NO. OF HOURS:</span>
                      <span className={styles.paperTotalVal}>
                        {monthData.monthlyTotalHours.toFixed(1)}
                      </span>
                    </div>

                    <p className={styles.paperCert}>
                      I hereby certify on my honor that the above is a true and correct report of
                      hours and assignments/tasks performed, a record of which was made daily at the
                      time of arrival and departure from the office.
                    </p>

                    <div className={styles.paperSignatures}>
                      <div className={styles.paperSigLine}>Student&apos;s Signature</div>
                      <div className={styles.paperSigLine}>
                        HTE Supervisor&apos;s Name &amp; Signature
                      </div>
                    </div>

                    <div className={styles.paperFooter}>
                      <span>{SYSTEM_TEMPLATE_NAME} · Built-in Form</span>
                      <span>Not an official school form unless approved</span>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {/* STEP 2B: DIRECT UPLOAD PREVIEW */}
          {step === 'upload_preview' && pendingUpload && (
            <>
              <div className={styles.controlsCard}>
                <div className={styles.summaryStrip}>
                  <span>
                    File: <strong>{pendingUpload.fileName}</strong> ·{' '}
                    <strong>{pendingUpload.pageCount}</strong>{' '}
                    {pendingUpload.pageCount === 1 ? 'page' : 'pages'} ·{' '}
                    {formatFileSize(pendingUpload.fileSize)}
                  </span>
                  <span className={styles.summaryTotal}>
                    Ready to save &amp; auto-populate {monthData.daysRecorded} day(s)
                  </span>
                </div>
                <div className={styles.controlsRow}>
                  <div className={styles.controlsLeft}>
                    <div className={styles.field}>
                      <label htmlFor="up-preview-tpl-name" className={styles.label}>
                        Template Display Name
                      </label>
                      <input
                        id="up-preview-tpl-name"
                        type="text"
                        className={styles.input}
                        placeholder="e.g., School DTTR 2026"
                        value={templateName}
                        onChange={(e) => setTemplateName(e.target.value)}
                      />
                    </div>
                    <div className={styles.field}>
                      <label htmlFor="up-preview-month" className={styles.label}>
                        Month
                      </label>
                      <select
                        id="up-preview-month"
                        className={styles.select}
                        value={month}
                        onChange={(e) => setMonth(Number(e.target.value))}
                      >
                        {MONTHS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className={styles.field}>
                      <label htmlFor="up-preview-year" className={styles.label}>
                        Year
                      </label>
                      <select
                        id="up-preview-year"
                        className={styles.select}
                        value={year}
                        onChange={(e) => setYear(Number(e.target.value))}
                      >
                        {availableYears.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              <PdfCanvasPreview
                pdfData={pendingUpload.pdfData}
                pageCount={pendingUpload.pageCount}
                maxHeight={700}
              />
            </>
          )}

          {/* STEP 2C: AUTOMATICALLY POPULATED DTR PREVIEW */}
          {step === 'upload_result' && completedPdf && (
            <>
              <div className={styles.controlsCard}>
                <div className={styles.controlsRow}>
                  <div className={styles.controlsLeft}>
                    <div className={styles.field}>
                      <label htmlFor="up-result-month" className={styles.label}>
                        Select Month
                      </label>
                      <select
                        id="up-result-month"
                        className={styles.select}
                        value={month}
                        disabled={isBusy}
                        onChange={(e) => void handlePeriodChangeOnResult(Number(e.target.value), year)}
                      >
                        {MONTHS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className={styles.field}>
                      <label htmlFor="up-result-year" className={styles.label}>
                        Select Year
                      </label>
                      <select
                        id="up-result-year"
                        className={styles.select}
                        value={year}
                        disabled={isBusy}
                        onChange={(e) => void handlePeriodChangeOnResult(month, Number(e.target.value))}
                      >
                        {availableYears.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className={styles.controlsRight}>
                    {activeTemplate && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => setStep('upload_advanced_map')}
                      >
                        <SlidersHorizontal size={14} aria-hidden="true" />
                        <span>Advanced Mapping</span>
                      </Button>
                    )}
                  </div>
                </div>

                <div className={styles.summaryStrip}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <CheckCircle2 size={15} style={{ color: 'var(--accent)' }} aria-hidden="true" />
                    <strong>{completedPdf.fileName}</strong>
                    {completedPdf.placedCount > 0 && (
                      <span>· {completedPdf.placedCount} value(s) auto-filled</span>
                    )}
                  </span>
                  <span className={styles.summaryTotal}>
                    {completedPdf.recordsIncluded} day(s) ·{' '}
                    {completedPdf.totalRenderedHours.toFixed(1)} hrs
                  </span>
                </div>

                {completedPdf.warnings.length > 0 && (
                  <div
                    className={styles.statusError}
                    role="status"
                    style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                      <AlertTriangle size={15} aria-hidden="true" />
                      <span>Recognition notice</span>
                    </div>
                    {completedPdf.warnings.map((w) => (
                      <span key={w} style={{ fontSize: '0.8rem', fontWeight: 500 }}>
                        • {w}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <PdfCanvasPreview
                pdfData={completedPdf.pdfData}
                pageCount={completedPdf.pageCount}
                maxHeight={720}
              />
            </>
          )}

          {/* OPTIONAL ADVANCED MAPPING */}
          {step === 'upload_advanced_map' && activeTemplate && (
            <DttrTemplateEditor
              template={activeTemplate}
              profile={profile}
              onSaveMappings={handleSaveAdvancedMappings}
              onMappingsChange={setLiveMappings}
              onClose={() => setStep('upload_result')}
            />
          )}
        </div>

        <div className={styles.footer}>
          <div>
            {step === 'choose' && (
              <span className={styles.footerSelectedLabel}>
                {selectedLabel} template selected.
              </span>
            )}
            {step === 'system' && (
              <Button variant="ghost" size="sm" disabled={isBusy} onClick={() => setStep('choose')}>
                <ArrowLeft size={14} aria-hidden="true" />
                <span>Back</span>
              </Button>
            )}
            {step === 'upload_preview' && (
              <Button
                variant="secondary"
                size="sm"
                disabled={isBusy}
                onClick={openNativeFilePicker}
              >
                <RefreshCw size={14} aria-hidden="true" />
                <span>Choose Another File</span>
              </Button>
            )}
            {step === 'upload_result' && (
              <Button
                variant="ghost"
                size="sm"
                disabled={isBusy}
                onClick={() => setStep('choose')}
              >
                <ArrowLeft size={14} aria-hidden="true" />
                <span>Back to Templates</span>
              </Button>
            )}
            {step === 'upload_advanced_map' && (
              <Button
                variant="ghost"
                size="sm"
                disabled={isBusy}
                onClick={() => setStep('upload_result')}
              >
                <ArrowLeft size={14} aria-hidden="true" />
                <span>Back to Preview</span>
              </Button>
            )}
          </div>

          <div className={styles.footerRight}>
            <Button variant="secondary" size="sm" disabled={isBusy} onClick={onClose}>
              {step === 'choose' || step === 'upload_preview' ? 'Cancel' : 'Close'}
            </Button>

            {step === 'choose' && (
              <Button
                variant="accent"
                size="sm"
                disabled={isBusy}
                onClick={handleUseSelectedChoice}
              >
                <Printer size={14} aria-hidden="true" />
                <span>Use This Template</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Button>
            )}

            {step === 'system' && monthData.daysRecorded > 0 && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => void handleSystemExport('download')}
                >
                  <Download size={14} aria-hidden="true" />
                  <span>Download PDF</span>
                </Button>
                <Button
                  variant="accent"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => void handleSystemExport('print')}
                >
                  <Printer size={14} aria-hidden="true" />
                  <span>{isBusy ? 'Preparing…' : 'Print / Save PDF'}</span>
                </Button>
              </>
            )}

            {step === 'upload_preview' && pendingUpload && (
              <Button
                variant="accent"
                size="sm"
                disabled={isBusy}
                onClick={() => void handleContinueAutoPopulate()}
              >
                <span>{isBusy ? 'Populating…' : 'Continue'}</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Button>
            )}

            {step === 'upload_result' && completedPdf && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => downloadPdfBuffer(completedPdf.pdfData, completedPdf.fileName)}
                >
                  <Download size={14} aria-hidden="true" />
                  <span>Download PDF</span>
                </Button>
                <Button
                  variant="accent"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => triggerPdfPrint(completedPdf.pdfData, completedPdf.fileName)}
                >
                  <Printer size={14} aria-hidden="true" />
                  <span>Print PDF</span>
                </Button>
              </>
            )}

            {step === 'upload_advanced_map' && activeTemplate && (
              <Button
                variant="accent"
                size="sm"
                disabled={isBusy}
                onClick={() => void handleGenerateFromAdvanced()}
              >
                <Printer size={14} aria-hidden="true" />
                <span>{isBusy ? 'Generating…' : 'Generate & Preview PDF'}</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
