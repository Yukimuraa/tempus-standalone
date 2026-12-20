import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  FilePlus2,
  FileText,
  Layers,
  LayoutGrid,
  Pencil,
  RefreshCw,
  Trash2,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../../components/common/Button';
import { DttrTemplateEditor } from '../../components/dttr/DttrTemplateEditor';
import { PdfCanvasPreview } from '../../components/dttr/PdfCanvasPreview';
import { PageLayout } from '../../components/layout/PageLayout';
import { useAttendance } from '../../hooks/useAttendance';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  calculateDttrRangeSummary,
  getDttrFieldDefinition,
  getUnavailableDttrFields,
} from '../../services/dttrFields';
import {
  downloadPdfBuffer,
  formatFileSize,
  generateDttrPdfBuffer,
} from '../../services/dttrPdfService';
import {
  deleteDttrDocument,
  deleteDttrTemplate,
  listDttrDocuments,
  listDttrTemplates,
  replaceDttrTemplateFile,
  saveDttrDocument,
  saveDttrTemplateMappings,
  uploadDttrTemplate,
} from '../../services/dttrService';
import {
  generateSystemDttrPdfBuffer,
  SYSTEM_TEMPLATE_NAME,
} from '../../services/dttrSystemTemplate';
import type {
  DttrDocumentRecord,
  DttrFieldMapping,
  DttrTemplateRecord,
} from '../../types/dttr';
import modalStyles from '../../components/attendance/AttendanceComponents.module.css';
import styles from './DttrPage.module.css';

type DttrTab = 'templates' | 'generate' | 'documents';

interface Feedback {
  type: 'success' | 'error';
  message: string;
}

function getDefaultDateRange(): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return { from: `${y}-${m}-01`, to: `${y}-${m}-${d}` };
}

const SYSTEM_TEMPLATE_OPTION = '__tempus_system_template__';

export function DttrPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { workspace, ojtProfile } = useWorkspace();
  const { records } = useAttendance(workspace?.id ?? null);

  const showChooseTemplate = searchParams.get('chooseTemplate') === '1';

  const [tab, setTab] = useState<DttrTab>('templates');
  const [templates, setTemplates] = useState<DttrTemplateRecord[]>([]);
  const [documents, setDocuments] = useState<DttrDocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  // Upload state
  const [templateName, setTemplateName] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);

  // Editor state
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);

  // Preview modal
  const [previewItem, setPreviewItem] = useState<{
    title: string;
    pdfData: ArrayBuffer;
    pageCount: number;
    fileName: string;
  } | null>(null);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'template'; item: DttrTemplateRecord }
    | { kind: 'document'; item: DttrDocumentRecord }
    | null
  >(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Generate state
  const defaults = useMemo(() => getDefaultDateRange(), []);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [studentName, setStudentName] = useState('');
  const [dateFrom, setDateFrom] = useState(defaults.from);
  const [dateTo, setDateTo] = useState(defaults.to);
  const [docName, setDocName] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedPreview, setGeneratedPreview] = useState<{
    pdfData: ArrayBuffer;
    pageCount: number;
    fileName: string;
    totalRenderedHours: number;
    cumulativeOjtHours: number;
    recordsIncluded: number;
  } | null>(null);

  const loadData = useCallback(async () => {
    if (!workspace) return;
    setLoading(true);
    try {
      const [tpls, docs] = await Promise.all([
        listDttrTemplates(workspace.id),
        listDttrDocuments(workspace.id),
      ]);
      setTemplates(tpls);
      setDocuments(docs);
      setSelectedTemplateId((prev) =>
        prev === SYSTEM_TEMPLATE_OPTION || (prev && tpls.some((t) => t.id === prev))
          ? prev
          : tpls[0]?.id ?? SYSTEM_TEMPLATE_OPTION,
      );
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to load DTTR records.',
      });
    } finally {
      setLoading(false);
    }
  }, [workspace]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const editingTemplate = useMemo(
    () => templates.find((t) => t.id === editingTemplateId) ?? null,
    [templates, editingTemplateId],
  );

  const isSystemTemplateSelected = selectedTemplateId === SYSTEM_TEMPLATE_OPTION;

  const selectedTemplate = useMemo(
    () =>
      isSystemTemplateSelected
        ? null
        : templates.find((t) => t.id === selectedTemplateId) ?? null,
    [isSystemTemplateSelected, templates, selectedTemplateId],
  );

  const openTemplateSelection = () => {
    setEditingTemplateId(null);
    setFeedback(null);
    setSearchParams({ chooseTemplate: '1' });
  };

  const leaveTemplateSelection = (nextTab: DttrTab) => {
    setTab(nextTab);
    setEditingTemplateId(null);
    if (showChooseTemplate) {
      setSearchParams({}, { replace: true });
    }
  };

  const handleChooseUpload = () => {
    setFeedback(null);
    leaveTemplateSelection('templates');
  };

  const handleChooseSystem = () => {
    setFeedback(null);
    setSelectedTemplateId(SYSTEM_TEMPLATE_OPTION);
    setGeneratedPreview(null);
    leaveTemplateSelection('generate');
  };

  const rangeSummary = useMemo(
    () => calculateDttrRangeSummary(records, dateFrom, dateTo),
    [records, dateFrom, dateTo],
  );

  const unavailableFields = useMemo(
    () => getUnavailableDttrFields(ojtProfile, studentName),
    [ojtProfile, studentName],
  );

  if (!workspace) return null;

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!selectedFile) {
      setFeedback({ type: 'error', message: 'Please choose a PDF template file to upload.' });
      return;
    }

    setIsUploading(true);
    try {
      const buffer = await selectedFile.arrayBuffer();
      const created = await uploadDttrTemplate(workspace.id, {
        name: templateName.trim() || selectedFile.name.replace(/\.pdf$/i, ''),
        fileName: selectedFile.name,
        pdfData: buffer,
      });
      setTemplateName('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setFeedback({
        type: 'success',
        message: `Template "${created.name}" uploaded locally (${created.pageCount} page${created.pageCount === 1 ? '' : 's'}).`,
      });
      await loadData();
      setSelectedTemplateId(created.id);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to upload PDF template.',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleReplaceFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = replaceTargetId;
    e.target.value = '';
    setReplaceTargetId(null);
    if (!file || !targetId) return;

    setFeedback(null);
    try {
      const buffer = await file.arrayBuffer();
      const updated = await replaceDttrTemplateFile(workspace.id, targetId, {
        fileName: file.name,
        pdfData: buffer,
      });
      setFeedback({
        type: 'success',
        message: `Template "${updated.name}" file replaced locally.`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to replace template PDF.',
      });
    }
  };

  const handleSaveMappings = async (mappings: DttrFieldMapping[]) => {
    if (!editingTemplate) return;
    setFeedback(null);
    try {
      await saveDttrTemplateMappings(workspace.id, editingTemplate.id, mappings);
      await loadData();
      setFeedback({
        type: 'success',
        message: `Saved ${mappings.length} field mapping${mappings.length === 1 ? '' : 's'} for "${editingTemplate.name}".`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save field mappings.',
      });
    }
  };

  const handleGenerate = async (saveToLibrary: boolean) => {
    if (!isSystemTemplateSelected && !selectedTemplate) {
      setFeedback({ type: 'error', message: 'Please select a PDF template first.' });
      return;
    }
    if (dateFrom && dateTo && dateTo < dateFrom) {
      setFeedback({ type: 'error', message: 'End date must not be earlier than start date.' });
      return;
    }

    setFeedback(null);
    setIsGenerating(true);
    try {
      const ctx = {
        profile: ojtProfile,
        studentName,
        allRecords: records,
        dateFrom,
        dateTo,
      };
      const generated = isSystemTemplateSelected
        ? await generateSystemDttrPdfBuffer(ctx)
        : await generateDttrPdfBuffer(selectedTemplate!, ctx);

      const usedTemplateName = isSystemTemplateSelected
        ? SYSTEM_TEMPLATE_NAME
        : selectedTemplate!.name;
      const usedTemplateId = isSystemTemplateSelected ? null : selectedTemplate!.id;

      const resolvedName =
        docName.trim() || `${usedTemplateName} (${dateFrom || 'start'} to ${dateTo || 'latest'})`;
      const fileName = `${resolvedName.replace(/[^a-zA-Z0-9._-]+/g, '-')}.pdf`;

      setGeneratedPreview({
        ...generated,
        fileName,
      });

      if (saveToLibrary) {
        await saveDttrDocument(workspace.id, {
          templateId: usedTemplateId,
          templateName: usedTemplateName,
          name: resolvedName,
          dateFrom,
          dateTo,
          pdfData: generated.pdfData,
          pageCount: generated.pageCount,
          totalRenderedHours: generated.totalRenderedHours,
          cumulativeOjtHours: generated.cumulativeOjtHours,
          recordsIncluded: generated.recordsIncluded,
        });
        await loadData();
        setFeedback({
          type: 'success',
          message: `Generated and saved "${resolvedName}" locally.`,
        });
      } else {
        setFeedback({
          type: 'success',
          message: 'DTTR preview ready. Review it below before saving or downloading.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to generate DTTR PDF.',
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setFeedback(null);
    try {
      if (deleteTarget.kind === 'template') {
        await deleteDttrTemplate(workspace.id, deleteTarget.item.id);
        if (editingTemplateId === deleteTarget.item.id) setEditingTemplateId(null);
        setFeedback({
          type: 'success',
          message: `Template "${deleteTarget.item.name}" deleted.`,
        });
      } else {
        await deleteDttrDocument(workspace.id, deleteTarget.item.id);
        setFeedback({
          type: 'success',
          message: `Document "${deleteTarget.item.name}" deleted.`,
        });
      }
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Delete failed.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <PageLayout
      title="Reports & DTTR"
      description="Manage your school's PDF DTTR templates, map OJT data fields, and generate completed documents offline."
      actions={
        !showChooseTemplate ? (
          <Button variant="secondary" size="sm" onClick={openTemplateSelection}>
            <LayoutGrid size={15} aria-hidden="true" />
            <span>Choose Template</span>
          </Button>
        ) : undefined
      }
    >
      <div className={styles.stack}>
        <input
          ref={replaceInputRef}
          type="file"
          accept=".pdf,application/pdf"
          style={{ display: 'none' }}
          onChange={(e) => void handleReplaceFileChange(e)}
        />

        {feedback && (
          <div
            className={`${styles.statusBanner} ${
              feedback.type === 'success' ? styles.statusSuccess : styles.statusError
            }`}
            role={feedback.type === 'error' ? 'alert' : 'status'}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 size={17} style={{ flexShrink: 0 }} aria-hidden="true" />
            ) : (
              <AlertTriangle size={17} style={{ flexShrink: 0 }} aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        <div className={styles.tabBar} role="tablist" aria-label="DTTR sections">
          <button
            type="button"
            role="tab"
            aria-selected={!showChooseTemplate && tab === 'templates'}
            className={`${styles.tabBtn} ${!showChooseTemplate && tab === 'templates' ? styles.tabBtnActive : ''}`}
            onClick={() => leaveTemplateSelection('templates')}
          >
            <Layers size={15} aria-hidden="true" />
            <span>Templates ({templates.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!showChooseTemplate && tab === 'generate'}
            className={`${styles.tabBtn} ${!showChooseTemplate && tab === 'generate' ? styles.tabBtnActive : ''}`}
            onClick={() => leaveTemplateSelection('generate')}
          >
            <FilePlus2 size={15} aria-hidden="true" />
            <span>Generate DTTR</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!showChooseTemplate && tab === 'documents'}
            className={`${styles.tabBtn} ${!showChooseTemplate && tab === 'documents' ? styles.tabBtnActive : ''}`}
            onClick={() => leaveTemplateSelection('documents')}
          >
            <FileText size={15} aria-hidden="true" />
            <span>Generated Documents ({documents.length})</span>
          </button>
        </div>

        {/* TEMPLATE SELECTION SCREEN (?chooseTemplate=1) */}
        {showChooseTemplate ? (
          <section className={styles.selectionCard} aria-labelledby="choose-dttr-heading">
            <div className={styles.selectionHeader}>
              <h2 id="choose-dttr-heading" className={styles.selectionTitle}>
                Choose Your DTTR Template
              </h2>
              <p className={styles.selectionDesc}>
                Select a template to generate your Daily Time &amp; Tasks Record.
              </p>
            </div>

            <div className={styles.choiceGrid}>
              <button
                type="button"
                className={styles.choiceCard}
                onClick={handleChooseUpload}
              >
                <span className={styles.choiceIconBox}>
                  <UploadCloud size={22} aria-hidden="true" />
                </span>
                <span className={styles.choiceTitle}>Upload Your Own Template</span>
                <span className={styles.choiceDesc}>
                  Upload a DTTR/DTR PDF template provided by your college or training agency.
                </span>
                <span className={styles.choiceBadge}>
                  Custom PDF · {templates.length} uploaded
                </span>
                <span className={styles.choiceFooter}>
                  <span>Open Templates &amp; Mapping</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </span>
              </button>

              <button
                type="button"
                className={styles.choiceCard}
                onClick={handleChooseSystem}
              >
                <span className={styles.choiceIconBox}>
                  <FileText size={22} aria-hidden="true" />
                </span>
                <span className={styles.choiceTitle}>System Template</span>
                <span className={styles.choiceDesc}>
                  Use Tempus&apos;s built-in Daily Time &amp; Tasks Record template.
                </span>
                <span className={styles.choiceBadge}>
                  Built-in Tempus layout · Not officially school-issued
                </span>
                <span className={styles.choiceFooter}>
                  <span>Use System Template</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </span>
              </button>
            </div>
          </section>
        ) : (
        <>

        {/* TEMPLATES TAB */}
        {tab === 'templates' && editingTemplate ? (
          <DttrTemplateEditor
            template={editingTemplate}
            profile={ojtProfile}
            onSaveMappings={handleSaveMappings}
            onClose={() => setEditingTemplateId(null)}
          />
        ) : tab === 'templates' ? (
          <>
            <section className={styles.card} aria-labelledby="upload-template-heading">
              <div>
                <h2 id="upload-template-heading" className={styles.cardTitle}>
                  Upload PDF Template
                </h2>
                <p className={styles.cardDesc}>
                  Upload your school&apos;s blank DTTR/DTR PDF template. Files stay strictly in this
                  browser (IndexedDB) — max 15 MB.
                </p>
              </div>
              <form className={styles.uploadGrid} onSubmit={(e) => void handleUploadSubmit(e)}>
                <div className={styles.field}>
                  <label htmlFor="dttr-template-name" className={styles.label}>
                    Template Name
                  </label>
                  <input
                    id="dttr-template-name"
                    type="text"
                    className={styles.input}
                    placeholder="e.g., Official School DTTR 2026"
                    value={templateName}
                    onChange={(e) => setTemplateName(e.target.value)}
                  />
                </div>
                <div className={styles.field}>
                  <label htmlFor="dttr-template-file" className={styles.label}>
                    PDF File (.pdf)
                  </label>
                  <input
                    ref={fileInputRef}
                    id="dttr-template-file"
                    type="file"
                    accept=".pdf,application/pdf"
                    className={styles.input}
                    style={{ paddingTop: 7 }}
                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  />
                </div>
                <Button type="submit" variant="primary" size="md" disabled={isUploading}>
                  <Upload size={15} aria-hidden="true" />
                  <span>{isUploading ? 'Uploading…' : 'Upload Template'}</span>
                </Button>
              </form>
            </section>

            <section className={styles.card} aria-labelledby="template-library-heading">
              <div className={styles.cardHeader}>
                <div>
                  <h2 id="template-library-heading" className={styles.cardTitle}>
                    Template Library
                  </h2>
                  <p className={styles.cardDesc}>
                    Preview uploaded templates, map Student/Company/Attendance fields, or generate a
                    DTTR.
                  </p>
                </div>
              </div>

              {loading ? (
                <div className={styles.emptyState}>Loading templates…</div>
              ) : templates.length === 0 ? (
                <div className={styles.emptyState}>
                  <Layers size={28} aria-hidden="true" />
                  <h3 className={styles.emptyTitle}>No PDF templates yet</h3>
                  <p>Upload your school&apos;s DTTR PDF template above to get started.</p>
                </div>
              ) : (
                <div className={styles.templateGrid}>
                  {templates.map((tpl) => (
                    <article key={tpl.id} className={styles.templateCard}>
                      <div className={styles.templateTop}>
                        <div>
                          <h3 className={styles.templateName}>{tpl.name}</h3>
                          <p className={styles.templateMeta}>
                            {tpl.fileName} · {formatFileSize(tpl.fileSize)} · {tpl.pageCount}{' '}
                            {tpl.pageCount === 1 ? 'page' : 'pages'}
                          </p>
                        </div>
                        <span className={`${styles.pill} ${tpl.mappings.length === 0 ? styles.pillMuted : ''}`}>
                          {tpl.mappings.length} mapped
                        </span>
                      </div>

                      <div className={styles.actionRow}>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            setPreviewItem({
                              title: tpl.name,
                              pdfData: tpl.pdfData,
                              pageCount: tpl.pageCount,
                              fileName: tpl.fileName,
                            })
                          }
                        >
                          <Eye size={13} aria-hidden="true" />
                          <span>Preview</span>
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setEditingTemplateId(tpl.id)}
                        >
                          <Pencil size={13} aria-hidden="true" />
                          <span>Map Fields</span>
                        </Button>
                        <Button
                          variant="accent"
                          size="sm"
                          onClick={() => {
                            setSelectedTemplateId(tpl.id);
                            setTab('generate');
                          }}
                        >
                          <FilePlus2 size={13} aria-hidden="true" />
                          <span>Generate</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setReplaceTargetId(tpl.id);
                            replaceInputRef.current?.click();
                          }}
                        >
                          <RefreshCw size={13} aria-hidden="true" />
                          <span>Replace</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteTarget({ kind: 'template', item: tpl })}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          <span>Delete</span>
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}

        {/* GENERATE TAB */}
        {tab === 'generate' && (
          <>
            <section className={styles.card} aria-labelledby="generate-dttr-heading">
              <div>
                <h2 id="generate-dttr-heading" className={styles.cardTitle}>
                  Generate Completed DTTR
                </h2>
                <p className={styles.cardDesc}>
                  Select a mapped template and date range. Uses your real IndexedDB attendance and
                  OJT onboarding records. Incomplete sessions are excluded from completed hours.
                </p>
              </div>

              <div className={styles.generateGrid}>
                <div className={styles.field}>
                  <label htmlFor="gen-template" className={styles.label}>
                    PDF Template
                  </label>
                  <select
                    id="gen-template"
                    className={styles.select}
                    value={selectedTemplateId || SYSTEM_TEMPLATE_OPTION}
                    onChange={(e) => {
                      setSelectedTemplateId(e.target.value);
                      setGeneratedPreview(null);
                    }}
                  >
                    <option value={SYSTEM_TEMPLATE_OPTION}>
                      {SYSTEM_TEMPLATE_NAME} (Built-in)
                    </option>
                    {templates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name} ({tpl.mappings.length} mapped)
                      </option>
                    ))}
                  </select>
                </div>
                    <div className={styles.field}>
                      <label htmlFor="gen-student-name" className={styles.label}>
                        Student Name (optional)
                      </label>
                      <input
                        id="gen-student-name"
                        type="text"
                        className={styles.input}
                        placeholder="Leave blank if not needed"
                        value={studentName}
                        onChange={(e) => setStudentName(e.target.value)}
                      />
                    </div>
                    <div className={styles.field}>
                      <label htmlFor="gen-date-from" className={styles.label}>
                        From Date
                      </label>
                      <input
                        id="gen-date-from"
                        type="date"
                        className={styles.input}
                        value={dateFrom}
                        onChange={(e) => setDateFrom(e.target.value)}
                      />
                    </div>
                    <div className={styles.field}>
                      <label htmlFor="gen-date-to" className={styles.label}>
                        To Date
                      </label>
                      <input
                        id="gen-date-to"
                        type="date"
                        className={styles.input}
                        value={dateTo}
                        onChange={(e) => setDateTo(e.target.value)}
                      />
                    </div>
                    <div className={styles.field} style={{ gridColumn: '1 / -1' }}>
                      <label htmlFor="gen-doc-name" className={styles.label}>
                        Document Name (optional)
                      </label>
                      <input
                        id="gen-doc-name"
                        type="text"
                        className={styles.input}
                        placeholder="e.g., December 2026 DTTR"
                        value={docName}
                        onChange={(e) => setDocName(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className={styles.kpiStrip}>
                    <div className={styles.kpiTile}>
                      <span className={styles.kpiLabel}>Records in Range</span>
                      <span className={styles.kpiValue}>{rangeSummary.recordsIncluded}</span>
                    </div>
                    <div className={styles.kpiTile}>
                      <span className={styles.kpiLabel}>Rendered in Range</span>
                      <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>
                        {rangeSummary.totalRenderedHours} hrs
                      </span>
                    </div>
                    <div className={styles.kpiTile}>
                      <span className={styles.kpiLabel}>Cumulative OJT Hours</span>
                      <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>
                        {rangeSummary.cumulativeOjtHours} hrs
                      </span>
                    </div>
                  </div>

                  {isSystemTemplateSelected && (
                    <div className={`${styles.statusBanner} ${styles.statusWarn}`}>
                      <AlertTriangle size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
                      <span>
                        Using the built-in <strong>{SYSTEM_TEMPLATE_NAME}</strong>. This layout is
                        provided by Tempus for convenience and is not an official school-issued form
                        unless approved by your institution.
                      </span>
                    </div>
                  )}

                  {unavailableFields.length > 0 && (
                    <div className={`${styles.statusBanner} ${styles.statusWarn}`}>
                      <AlertTriangle size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
                      <span>
                        Blank fields (no data entered):{' '}
                        {unavailableFields.map((k) => getDttrFieldDefinition(k).label).join(', ')}.
                      </span>
                    </div>
                  )}

                  <div className={styles.actionRow}>
                    <Button
                      variant="secondary"
                      size="md"
                      disabled={isGenerating}
                      onClick={() => void handleGenerate(false)}
                    >
                      <Eye size={15} aria-hidden="true" />
                      <span>{isGenerating ? 'Generating…' : 'Preview Generated PDF'}</span>
                    </Button>
                    <Button
                      variant="accent"
                      size="md"
                      disabled={isGenerating}
                      onClick={() => void handleGenerate(true)}
                    >
                      <FilePlus2 size={15} aria-hidden="true" />
                      <span>{isGenerating ? 'Saving…' : 'Generate & Save Locally'}</span>
                    </Button>
                  </div>
            </section>

            {generatedPreview && (
              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <div>
                    <h3 className={styles.cardTitle}>Generated DTTR Preview</h3>
                    <p className={styles.cardDesc}>
                      {generatedPreview.fileName} · {generatedPreview.recordsIncluded} record(s) ·{' '}
                      {generatedPreview.totalRenderedHours} hrs rendered
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      downloadPdfBuffer(generatedPreview.pdfData, generatedPreview.fileName)
                    }
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>Download PDF</span>
                  </Button>
                </div>
                <PdfCanvasPreview
                  pdfData={generatedPreview.pdfData}
                  pageCount={generatedPreview.pageCount}
                />
              </section>
            )}
          </>
        )}

        {/* GENERATED DOCUMENTS TAB */}
        {tab === 'documents' && (
          <section className={styles.card} aria-labelledby="generated-docs-heading">
            <div>
              <h2 id="generated-docs-heading" className={styles.cardTitle}>
                Generated Documents
              </h2>
              <p className={styles.cardDesc}>
                All generated DTTR PDFs saved locally in this browser.
              </p>
            </div>

            {documents.length === 0 ? (
              <div className={styles.emptyState}>
                <FileText size={28} aria-hidden="true" />
                <h3 className={styles.emptyTitle}>No generated documents yet</h3>
                <p>Use the Generate DTTR tab to create and save a completed PDF.</p>
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Document</th>
                      <th>Template</th>
                      <th>Date Range</th>
                      <th>Hours</th>
                      <th>Generated</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {documents.map((doc) => (
                      <tr key={doc.id}>
                        <td>
                          <strong>{doc.name}</strong>
                          <div className={styles.note}>{formatFileSize(doc.fileSize)}</div>
                        </td>
                        <td>{doc.templateName}</td>
                        <td>
                          {doc.dateFrom || 'Start'} – {doc.dateTo || 'Latest'}
                        </td>
                        <td>
                          <span className={styles.pill}>{doc.totalRenderedHours} hrs</span>
                        </td>
                        <td>
                          {new Date(doc.createdAt).toLocaleDateString(undefined, {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div className={styles.actionRow} style={{ justifyContent: 'flex-end' }}>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                setPreviewItem({
                                  title: doc.name,
                                  pdfData: doc.pdfData,
                                  pageCount: doc.pageCount,
                                  fileName: `${doc.name}.pdf`,
                                })
                              }
                            >
                              <Eye size={13} aria-hidden="true" />
                              <span>Preview</span>
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => downloadPdfBuffer(doc.pdfData, `${doc.name}.pdf`)}
                            >
                              <Download size={13} aria-hidden="true" />
                              <span>Download</span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setDeleteTarget({ kind: 'document', item: doc })}
                            >
                              <Trash2 size={13} aria-hidden="true" />
                              <span>Delete</span>
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
        </>
        )}
      </div>

      {/* Preview Modal */}
      {previewItem && (
        <div
          className={modalStyles.overlay}
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewItem.title}`}
          onClick={() => setPreviewItem(null)}
        >
          <div
            className={modalStyles.dialog}
            style={{ maxWidth: 820 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={modalStyles.dialogHeader}>
              <div>
                <h2 className={modalStyles.dialogTitle}>{previewItem.title}</h2>
                <p className={modalStyles.dialogSubtitle}>
                  {previewItem.fileName} · {previewItem.pageCount}{' '}
                  {previewItem.pageCount === 1 ? 'page' : 'pages'}
                </p>
              </div>
              <button
                type="button"
                className={modalStyles.closeBtn}
                onClick={() => setPreviewItem(null)}
                aria-label="Close preview"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className={modalStyles.dialogBody}>
              <PdfCanvasPreview
                pdfData={previewItem.pdfData}
                pageCount={previewItem.pageCount}
                maxHeight={560}
              />
            </div>
            <div className={modalStyles.dialogFooter}>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => downloadPdfBuffer(previewItem.pdfData, previewItem.fileName)}
              >
                <Download size={14} aria-hidden="true" />
                <span>Download PDF</span>
              </Button>
              <Button variant="primary" size="sm" onClick={() => setPreviewItem(null)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className={modalStyles.overlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="dttr-delete-title"
          onClick={() => {
            if (!isDeleting) setDeleteTarget(null);
          }}
        >
          <div
            className={modalStyles.dialog}
            style={{ maxWidth: 440 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={modalStyles.dialogHeader}>
              <div>
                <h2 id="dttr-delete-title" className={modalStyles.dialogTitle}>
                  Delete {deleteTarget.kind === 'template' ? 'Template' : 'Document'}?
                </h2>
                <p className={modalStyles.dialogSubtitle}>{deleteTarget.item.name}</p>
              </div>
            </div>
            <div className={modalStyles.dialogBody}>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                This removes &ldquo;{deleteTarget.item.name}&rdquo; permanently from local browser
                storage.
              </p>
            </div>
            <div className={modalStyles.dialogFooter}>
              <Button
                variant="ghost"
                size="sm"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
              >
                {isDeleting ? 'Deleting…' : 'Delete'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </PageLayout>
  );
}
