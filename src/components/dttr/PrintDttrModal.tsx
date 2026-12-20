import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Download,
  ExternalLink,
  FileText,
  Printer,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../common/Button';
import { PdfCanvasPreview } from './PdfCanvasPreview';
import { calculateDttrRangeSummary } from '../../services/dttrFields';
import {
  downloadPdfBuffer,
  generateDttrPdfBuffer,
} from '../../services/dttrPdfService';
import { listDttrTemplates, uploadDttrTemplate } from '../../services/dttrService';
import {
  buildSystemDttrMonthData,
  generateSystemDttrPdfBuffer,
  getMonthName,
  SYSTEM_TEMPLATE_NAME,
} from '../../services/dttrSystemTemplate';
import type { AttendanceRecord } from '../../types/attendance';
import type { DttrTemplateRecord } from '../../types/dttr';
import type { OjtProfileRecord } from '../../types/onboarding';
import styles from './PrintDttrModal.module.css';

type ModalStep = 'choose' | 'system' | 'upload';

interface PrintDttrModalProps {
  isOpen: boolean;
  workspaceId: string;
  profile: OjtProfileRecord | null;
  records: AttendanceRecord[];
  onClose: () => void;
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

const MONTHS = Array.from({ length: 12 }, (_, i) => ({ value: i, label: getMonthName(i) }));

export function PrintDttrModal({
  isOpen,
  workspaceId,
  profile,
  records,
  onClose,
}: PrintDttrModalProps) {
  const navigate = useNavigate();
  const now = useMemo(() => new Date(), []);

  const [step, setStep] = useState<ModalStep>('choose');
  const [month, setMonth] = useState<number>(now.getMonth());
  const [year, setYear] = useState<number>(now.getFullYear());
  const [showHeaderEditor, setShowHeaderEditor] = useState(false);

  const defaultAgency = useMemo(
    () => [profile?.company.companyName, profile?.company.department].filter(Boolean).join(' / '),
    [profile],
  );

  const [studentName, setStudentName] = useState('');
  const [agencyAndDepartment, setAgencyAndDepartment] = useState(defaultAgency);
  const [amArrival, setAmArrival] = useState('8:00 AM');
  const [amDeparture, setAmDeparture] = useState('12:00 PM');
  const [pmArrival, setPmArrival] = useState('1:00 PM');
  const [pmDeparture, setPmDeparture] = useState('5:00 PM');

  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Uploaded template state
  const [templates, setTemplates] = useState<DttrTemplateRecord[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [uploadName, setUploadName] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dateFrom, setDateFrom] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`,
  );
  const [dateTo, setDateTo] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
  );
  const [uploadedPreview, setUploadedPreview] = useState<{
    pdfData: ArrayBuffer;
    pageCount: number;
    fileName: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStep('choose');
      setError(null);
      setShowHeaderEditor(false);
      setUploadedPreview(null);
      setAgencyAndDepartment(defaultAgency);
    }
  }, [isOpen, defaultAgency]);

  const loadTemplates = useCallback(async () => {
    try {
      const list = await listDttrTemplates(workspaceId);
      setTemplates(list);
      setSelectedTemplateId((prev) =>
        prev && list.some((t) => t.id === prev) ? prev : list[0]?.id ?? '',
      );
    } catch {
      // Non-fatal
    }
  }, [workspaceId]);

  useEffect(() => {
    if (isOpen && step === 'upload') {
      void loadTemplates();
    }
  }, [isOpen, step, loadTemplates]);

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

  const selectedUploadedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId],
  );

  const uploadedRangeSummary = useMemo(
    () => calculateDttrRangeSummary(records, dateFrom, dateTo),
    [records, dateFrom, dateTo],
  );

  if (!isOpen) return null;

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

  const handleUploadTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      setError('Please choose a PDF (.pdf) template file.');
      return;
    }
    setError(null);
    setIsBusy(true);
    try {
      const buffer = await uploadFile.arrayBuffer();
      const created = await uploadDttrTemplate(workspaceId, {
        name: uploadName.trim() || uploadFile.name.replace(/\.pdf$/i, ''),
        fileName: uploadFile.name,
        pdfData: buffer,
      });
      setUploadName('');
      setUploadFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadTemplates();
      setSelectedTemplateId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload PDF template.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleUploadedAction = async (mode: 'preview' | 'download' | 'print') => {
    if (!selectedUploadedTemplate) {
      setError('Please select or upload a PDF template first.');
      return;
    }
    if (dateFrom && dateTo && dateTo < dateFrom) {
      setError('End date must not be earlier than start date.');
      return;
    }
    setError(null);
    setIsBusy(true);
    try {
      const generated = await generateDttrPdfBuffer(selectedUploadedTemplate, {
        profile,
        studentName,
        allRecords: records,
        dateFrom,
        dateTo,
      });
      const fileName = `${selectedUploadedTemplate.name.replace(/[^a-zA-Z0-9._-]+/g, '-')}-${dateFrom || 'all'}.pdf`;
      setUploadedPreview({
        pdfData: generated.pdfData,
        pageCount: generated.pageCount,
        fileName,
      });
      if (mode === 'download') downloadPdfBuffer(generated.pdfData, fileName);
      if (mode === 'print') triggerPdfPrint(generated.pdfData, fileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate PDF from template.');
    } finally {
      setIsBusy(false);
    }
  };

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
      <div
        className={`${styles.dialog} ${step === 'choose' ? styles.dialogNarrow : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.header}>
          <div>
            <h2 id="print-dttr-modal-title" className={styles.title}>
              {step === 'choose'
                ? 'Choose Your DTTR Template'
                : step === 'system'
                  ? 'Print System DTTR Template'
                  : 'Upload Your Own Template'}
            </h2>
            <p className={styles.subtitle}>
              {step === 'choose'
                ? 'Select a template to generate your Daily Time & Tasks Record.'
                : step === 'system'
                  ? 'Standard OJT Daily Time & Tasks Record system template.'
                  : 'Select an existing uploaded PDF template or upload a new one.'}
            </p>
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
          {error && (
            <div className={styles.statusError} role="alert">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: CHOOSE TEMPLATE */}
          {step === 'choose' && (
            <div className={styles.choiceGrid}>
              <button
                type="button"
                className={styles.choiceCard}
                onClick={() => {
                  setError(null);
                  setStep('system');
                }}
              >
                <span className={styles.choiceIcon}>
                  <FileText size={22} aria-hidden="true" />
                </span>
                <span className={styles.choiceTitle}>System Template</span>
                <span className={styles.choiceDesc}>
                  Use the built-in Tempus DTTR template to generate your training records.
                </span>
                <span className={styles.choiceAction}>
                  <span>Open System Template</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </span>
              </button>

              <button
                type="button"
                className={styles.choiceCard}
                onClick={() => {
                  setError(null);
                  setStep('upload');
                }}
              >
                <span className={styles.choiceIcon}>
                  <UploadCloud size={22} aria-hidden="true" />
                </span>
                <span className={styles.choiceTitle}>Upload Your Own Template</span>
                <span className={styles.choiceDesc}>
                  Upload a DTTR/DTR PDF template provided by your college or training agency.
                </span>
                <span className={styles.choiceAction}>
                  <span>Choose or Upload PDF</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </span>
              </button>
            </div>
          )}

          {/* STEP 2A: SYSTEM TEMPLATE */}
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

          {/* STEP 2B: UPLOAD YOUR OWN TEMPLATE */}
          {step === 'upload' && (
            <>
              <form className={styles.controlsCard} onSubmit={(e) => void handleUploadTemplate(e)}>
                <div className={styles.uploadGrid}>
                  <div className={styles.field}>
                    <label htmlFor="modal-tpl-name" className={styles.label}>
                      New Template Name
                    </label>
                    <input
                      id="modal-tpl-name"
                      type="text"
                      className={styles.input}
                      placeholder="e.g., College DTTR Form"
                      value={uploadName}
                      onChange={(e) => setUploadName(e.target.value)}
                    />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="modal-tpl-file" className={styles.label}>
                      PDF Template (.pdf)
                    </label>
                    <input
                      ref={fileInputRef}
                      id="modal-tpl-file"
                      type="file"
                      accept=".pdf,application/pdf"
                      className={styles.input}
                      style={{ paddingTop: 5 }}
                      onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                    />
                  </div>
                  <Button type="submit" variant="primary" size="sm" disabled={isBusy}>
                    <Upload size={14} aria-hidden="true" />
                    <span>Upload</span>
                  </Button>
                </div>
              </form>

              <div className={styles.controlsCard}>
                <div className={styles.headerEditorGrid} style={{ borderTop: 'none', paddingTop: 0 }}>
                  <div className={styles.field}>
                    <label htmlFor="modal-select-tpl" className={styles.label}>
                      Uploaded Template
                    </label>
                    <select
                      id="modal-select-tpl"
                      className={styles.select}
                      value={selectedTemplateId}
                      onChange={(e) => {
                        setSelectedTemplateId(e.target.value);
                        setUploadedPreview(null);
                      }}
                    >
                      {templates.length === 0 ? (
                        <option value="">No uploaded templates yet</option>
                      ) : (
                        templates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.mappings.length} mapped)
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="modal-up-student" className={styles.label}>
                      Student Name (optional)
                    </label>
                    <input
                      id="modal-up-student"
                      type="text"
                      className={styles.input}
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                    />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="modal-up-from" className={styles.label}>
                      From Date
                    </label>
                    <input
                      id="modal-up-from"
                      type="date"
                      className={styles.input}
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                    />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="modal-up-to" className={styles.label}>
                      To Date
                    </label>
                    <input
                      id="modal-up-to"
                      type="date"
                      className={styles.input}
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                    />
                  </div>
                </div>

                <div className={styles.summaryStrip}>
                  <span>
                    Records in range: <strong>{uploadedRangeSummary.recordsIncluded}</strong>
                  </span>
                  <span className={styles.summaryTotal}>
                    Rendered: {uploadedRangeSummary.totalRenderedHours.toFixed(1)} hrs
                  </span>
                </div>

                <div className={styles.controlsRight}>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isBusy || !selectedUploadedTemplate || uploadedRangeSummary.recordsIncluded === 0}
                    onClick={() => void handleUploadedAction('preview')}
                  >
                    Preview PDF
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      onClose();
                      navigate('/app/reports');
                    }}
                  >
                    <ExternalLink size={14} aria-hidden="true" />
                    <span>Open Field Mapping</span>
                  </Button>
                </div>
              </div>

              {uploadedRangeSummary.recordsIncluded === 0 ? (
                <div className={styles.emptyNotice}>
                  <FileText size={26} aria-hidden="true" />
                  <h3 className={styles.emptyTitle}>No records in selected date range</h3>
                  <p>Adjust the date range or log your training hours first.</p>
                </div>
              ) : uploadedPreview ? (
                <PdfCanvasPreview
                  pdfData={uploadedPreview.pdfData}
                  pageCount={uploadedPreview.pageCount}
                  maxHeight={460}
                />
              ) : null}
            </>
          )}
        </div>

        <div className={styles.footer}>
          <div>
            {step !== 'choose' && (
              <Button
                variant="ghost"
                size="sm"
                disabled={isBusy}
                onClick={() => {
                  setError(null);
                  setStep('choose');
                }}
              >
                <ArrowLeft size={14} aria-hidden="true" />
                <span>Back</span>
              </Button>
            )}
          </div>
          <div className={styles.footerRight}>
            <Button variant="secondary" size="sm" disabled={isBusy} onClick={onClose}>
              Close
            </Button>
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
            {step === 'upload' &&
              selectedUploadedTemplate &&
              uploadedRangeSummary.recordsIncluded > 0 && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => void handleUploadedAction('download')}
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>Download PDF</span>
                  </Button>
                  <Button
                    variant="accent"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => void handleUploadedAction('print')}
                  >
                    <Printer size={14} aria-hidden="true" />
                    <span>Print PDF</span>
                  </Button>
                </>
              )}
          </div>
        </div>
      </div>
    </div>
  );
}
