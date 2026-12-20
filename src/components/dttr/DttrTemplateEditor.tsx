import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { Button } from '../common/Button';
import {
  DTTR_FIELD_DEFINITIONS,
  getDttrFieldDefinition,
  getUnavailableDttrFields,
} from '../../services/dttrFields';
import {
  cancelCanvasRender,
  isPdfRenderCancelledError,
  renderPdfPageToCanvas,
} from '../../services/dttrPdfService';
import { generateWorkspaceId } from '../../services/workspaceKey';
import type {
  DttrFieldAlignment,
  DttrFieldKey,
  DttrFieldMapping,
  DttrTemplateRecord,
} from '../../types/dttr';
import type { OjtProfileRecord } from '../../types/onboarding';
import styles from './DttrTemplateEditor.module.css';

interface DttrTemplateEditorProps {
  template: DttrTemplateRecord;
  profile: OjtProfileRecord | null;
  onSaveMappings: (mappings: DttrFieldMapping[]) => Promise<void>;
  onMappingsChange?: (mappings: DttrFieldMapping[]) => void;
  onClose: () => void;
}

type DragMode =
  | {
      type: 'move';
      id: string;
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
    }
  | {
      type: 'resize';
      id: string;
      startClientX: number;
      startClientY: number;
      origW: number;
      origH: number;
    };

export function DttrTemplateEditor({
  template,
  profile,
  onSaveMappings,
  onMappingsChange,
  onClose,
}: DttrTemplateEditorProps) {
  const [pageIndex, setPageIndex] = useState(0);
  const [mappings, setMappings] = useState<DttrFieldMapping[]>(template.mappings);
  const [selectedId, setSelectedId] = useState<string | null>(template.mappings[0]?.id ?? null);
  const [newFieldKey, setNewFieldKey] = useState<DttrFieldKey>('student.name');
  const [newFormFieldName, setNewFormFieldName] = useState('');
  const [saving, setSaving] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [dragState, setDragState] = useState<DragMode | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const stageOuterRef = useRef<HTMLDivElement | null>(null);
  const [availableWidth, setAvailableWidth] = useState<number>(0);

  useEffect(() => {
    const el = stageOuterRef.current;
    if (!el) return;
    const updateWidth = () => {
      const inner = Math.max(0, Math.floor(el.clientWidth - 24));
      setAvailableWidth((prev) => (Math.abs(prev - inner) > 4 ? inner : prev));
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setPageIndex(0);
    setMappings(template.mappings);
    setSelectedId(template.mappings[0]?.id ?? null);
  }, [template.id, template.mappings]);

  useEffect(() => {
    onMappingsChange?.(mappings);
  }, [mappings, onMappingsChange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const controller = new AbortController();
    setRenderError(null);

    const fit = availableWidth > 0 ? { maxWidth: availableWidth } : undefined;
    renderPdfPageToCanvas(template.pdfData, pageIndex, canvas, 1.25, controller.signal, fit).catch(
      (err: unknown) => {
        if (controller.signal.aborted || isPdfRenderCancelledError(err)) {
          return;
        }
        setRenderError(err instanceof Error ? err.message : 'Unable to render PDF page.');
      },
    );

    return () => {
      controller.abort();
      cancelCanvasRender(canvas);
    };
  }, [template.pdfData, pageIndex, availableWidth]);

  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (e: PointerEvent) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dx = (e.clientX - dragState.startClientX) / rect.width;
      const dy = (e.clientY - dragState.startClientY) / rect.height;

      setMappings((prev) =>
        prev.map((m) => {
          if (m.id !== dragState.id) return m;
          if (dragState.type === 'move') {
            return {
              ...m,
              x: Math.max(0, Math.min(1 - m.width, Number((dragState.origX + dx).toFixed(4)))),
              y: Math.max(0, Math.min(1 - m.height, Number((dragState.origY + dy).toFixed(4)))),
            };
          }
          return {
            ...m,
            width: Math.max(0.04, Math.min(1 - m.x, Number((dragState.origW + dx).toFixed(4)))),
            height: Math.max(0.018, Math.min(1 - m.y, Number((dragState.origH + dy).toFixed(4)))),
          };
        }),
      );
    };

    const handlePointerUp = () => setDragState(null);

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [dragState]);

  const pageMappings = mappings.filter((m) => m.pageIndex === pageIndex);
  const selected = mappings.find((m) => m.id === selectedId) ?? null;
  const unavailableFields = getUnavailableDttrFields(profile);

  const handleAddField = () => {
    const def = getDttrFieldDefinition(newFieldKey);
    const useFormField = template.hasFormFields && newFormFieldName.trim().length > 0;
    const offset = (pageMappings.length % 6) * 0.035;

    const created: DttrFieldMapping = {
      id: generateWorkspaceId(),
      fieldKey: def.key,
      label: def.label,
      pageIndex,
      kind: useFormField ? 'formField' : 'overlay',
      formFieldName: useFormField ? newFormFieldName.trim() : undefined,
      x: Math.min(0.6, 0.08 + offset),
      y: Math.min(0.85, 0.12 + offset),
      width: def.defaultWidth,
      height: def.defaultHeight,
      fontSize: 10,
      align: 'left',
      attendanceRowIndex: def.supportsRowIndex ? 0 : undefined,
    };

    setMappings((prev) => [...prev, created]);
    setSelectedId(created.id);
    setNewFormFieldName('');
  };

  const updateSelected = (patch: Partial<DttrFieldMapping>) => {
    if (!selectedId) return;
    setMappings((prev) =>
      prev.map((m) => (m.id === selectedId ? { ...m, ...patch } : m)),
    );
  };

  const removeField = (id: string) => {
    setMappings((prev) => prev.filter((m) => m.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveMappings(mappings);
    } finally {
      setSaving(false);
    }
  };

  const studentDefs = DTTR_FIELD_DEFINITIONS.filter((d) => d.category === 'student');
  const companyDefs = DTTR_FIELD_DEFINITIONS.filter((d) => d.category === 'company');
  const attendanceDefs = DTTR_FIELD_DEFINITIONS.filter((d) => d.category === 'attendance');

  const selectedDef = selected ? getDttrFieldDefinition(selected.fieldKey) : null;

  return (
    <div className={styles.editorShell}>
      <div className={styles.canvasPanel}>
        <div className={styles.editorHeader}>
          <div>
            <h3 className={styles.editorTitle}>Field Mapping: {template.name}</h3>
            <p className={styles.editorSub}>
              {template.hasFormFields
                ? `Detected ${template.formFieldNames.length} PDF form field(s). You can bind form fields or place overlay fields.`
                : 'Flattened PDF detected. Add and drag overlay text fields onto the exact positions.'}
            </p>
          </div>
          <div className={styles.saveRow}>
            <Button type="button" variant="secondary" size="sm" onClick={onClose} disabled={saving}>
              Back to Library
            </Button>
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={() => void handleSave()}
              disabled={saving}
            >
              <Save size={14} aria-hidden="true" />
              <span>{saving ? 'Saving…' : 'Save Mappings'}</span>
            </Button>
          </div>
        </div>

        {template.pageCount > 1 && (
          <div className={styles.pageToolbar}>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={pageIndex <= 0}
              onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
            >
              <ChevronLeft size={14} aria-hidden="true" />
              <span>Prev Page</span>
            </Button>
            <span className={styles.pageIndicator}>
              Page {pageIndex + 1} of {template.pageCount}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={pageIndex >= template.pageCount - 1}
              onClick={() => setPageIndex((p) => Math.min(template.pageCount - 1, p + 1))}
            >
              <span>Next Page</span>
              <ChevronRight size={14} aria-hidden="true" />
            </Button>
          </div>
        )}

        {renderError ? (
          <div className={styles.renderError} role="alert">
            <AlertTriangle size={17} aria-hidden="true" />
            <span>{renderError}</span>
          </div>
        ) : (
          <div ref={stageOuterRef} className={styles.stageOuter}>
            <div ref={stageRef} className={styles.stageRelative}>
              <canvas ref={canvasRef} className={styles.canvas} />
              <div className={styles.overlayLayer}>
                {pageMappings.map((m) => {
                  const isSelected = m.id === selectedId;
                  return (
                    <div
                      key={m.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Mapped field ${m.label}`}
                      className={`${styles.fieldBox} ${isSelected ? styles.fieldBoxSelected : ''}`}
                      style={{
                        left: `${m.x * 100}%`,
                        top: `${m.y * 100}%`,
                        width: `${m.width * 100}%`,
                        height: `${m.height * 100}%`,
                        fontSize: `${Math.max(9, m.fontSize)}px`,
                        justifyContent:
                          m.align === 'center'
                            ? 'center'
                            : m.align === 'right'
                              ? 'flex-end'
                              : 'flex-start',
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(m.id);
                      }}
                      onPointerDown={(e) => {
                        if ((e.target as HTMLElement).dataset.resize === '1') return;
                        e.preventDefault();
                        setSelectedId(m.id);
                        setDragState({
                          type: 'move',
                          id: m.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origX: m.x,
                          origY: m.y,
                        });
                      }}
                    >
                      <span>
                        {m.label}
                        {typeof m.attendanceRowIndex === 'number'
                          ? ` #${m.attendanceRowIndex + 1}`
                          : ''}
                      </span>
                      <span
                        data-resize="1"
                        className={styles.resizeHandle}
                        aria-hidden="true"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          setSelectedId(m.id);
                          setDragState({
                            type: 'resize',
                            id: m.id,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origW: m.width,
                            origH: m.height,
                          });
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <aside className={styles.sidebarPanel}>
        <div className={styles.sectionBlock}>
          <span className={styles.sectionTitle}>Add Data Field</span>
          <label htmlFor="dttr-add-field-select" className={styles.label}>
            Tempus Field
          </label>
          <select
            id="dttr-add-field-select"
            className={styles.select}
            value={newFieldKey}
            onChange={(e) => setNewFieldKey(e.target.value as DttrFieldKey)}
          >
            <optgroup label="Student Information">
              {studentDefs.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label}
                  {unavailableFields.includes(d.key) ? ' (blank)' : ''}
                </option>
              ))}
            </optgroup>
            <optgroup label="Company Information">
              {companyDefs.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label}
                  {unavailableFields.includes(d.key) ? ' (blank)' : ''}
                </option>
              ))}
            </optgroup>
            <optgroup label="Attendance Information">
              {attendanceDefs.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label}
                </option>
              ))}
            </optgroup>
          </select>

          {template.hasFormFields && (
            <>
              <label htmlFor="dttr-form-field-select" className={styles.label}>
                Optional PDF Form Field Binding
              </label>
              <select
                id="dttr-form-field-select"
                className={styles.select}
                value={newFormFieldName}
                onChange={(e) => setNewFormFieldName(e.target.value)}
              >
                <option value="">Overlay text box (manual position)</option>
                {template.formFieldNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </>
          )}

          <Button type="button" variant="primary" size="sm" onClick={handleAddField}>
            <Plus size={14} aria-hidden="true" />
            <span>Add Field to Page {pageIndex + 1}</span>
          </Button>
        </div>

        <div className={styles.sectionBlock}>
          <span className={styles.sectionTitle}>
            Fields on Page {pageIndex + 1} ({pageMappings.length})
          </span>
          {pageMappings.length === 0 ? (
            <p className={styles.editorSub}>No fields mapped on this page yet.</p>
          ) : (
            <div className={styles.fieldList}>
              {pageMappings.map((m) => (
                <div
                  key={m.id}
                  className={`${styles.fieldListItem} ${
                    m.id === selectedId ? styles.fieldListItemActive : ''
                  }`}
                  onClick={() => setSelectedId(m.id)}
                >
                  <span>
                    {m.label}
                    {typeof m.attendanceRowIndex === 'number'
                      ? ` (Row ${m.attendanceRowIndex + 1})`
                      : ''}
                    {m.kind === 'formField' && m.formFieldName ? ` → ${m.formFieldName}` : ''}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${m.label}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeField(m.id);
                    }}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'inherit',
                      cursor: 'pointer',
                      padding: 2,
                    }}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {selected && (
          <div className={styles.sectionBlock}>
            <span className={styles.sectionTitle}>Selected Field Properties</span>
            <div className={styles.gridTwo}>
              <div>
                <label htmlFor="dttr-font-size" className={styles.label}>
                  Font Size
                </label>
                <input
                  id="dttr-font-size"
                  type="number"
                  min={6}
                  max={36}
                  className={styles.input}
                  value={selected.fontSize}
                  onChange={(e) =>
                    updateSelected({ fontSize: Math.max(6, Math.min(36, Number(e.target.value) || 10)) })
                  }
                />
              </div>
              {selectedDef?.supportsRowIndex && (
                <div>
                  <label htmlFor="dttr-row-index" className={styles.label}>
                    Day Row #
                  </label>
                  <input
                    id="dttr-row-index"
                    type="number"
                    min={1}
                    max={60}
                    className={styles.input}
                    value={(selected.attendanceRowIndex ?? 0) + 1}
                    onChange={(e) =>
                      updateSelected({
                        attendanceRowIndex: Math.max(0, (Number(e.target.value) || 1) - 1),
                      })
                    }
                  />
                </div>
              )}
            </div>

            <div>
              <span className={styles.label}>Alignment</span>
              <div className={styles.alignRow} style={{ marginTop: 4 }}>
                {(['left', 'center', 'right'] as DttrFieldAlignment[]).map((align) => (
                  <button
                    key={align}
                    type="button"
                    className={`${styles.alignBtn} ${
                      selected.align === align ? styles.alignBtnActive : ''
                    }`}
                    aria-label={`Align ${align}`}
                    onClick={() => updateSelected({ align })}
                  >
                    {align === 'left' ? (
                      <AlignLeft size={14} aria-hidden="true" />
                    ) : align === 'center' ? (
                      <AlignCenter size={14} aria-hidden="true" />
                    ) : (
                      <AlignRight size={14} aria-hidden="true" />
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.gridTwo}>
              <div>
                <label htmlFor="dttr-pos-x" className={styles.label}>
                  X (%)
                </label>
                <input
                  id="dttr-pos-x"
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  className={styles.input}
                  value={Math.round(selected.x * 1000) / 10}
                  onChange={(e) =>
                    updateSelected({ x: Math.max(0, Math.min(1, Number(e.target.value) / 100)) })
                  }
                />
              </div>
              <div>
                <label htmlFor="dttr-pos-y" className={styles.label}>
                  Y (%)
                </label>
                <input
                  id="dttr-pos-y"
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  className={styles.input}
                  value={Math.round(selected.y * 1000) / 10}
                  onChange={(e) =>
                    updateSelected({ y: Math.max(0, Math.min(1, Number(e.target.value) / 100)) })
                  }
                />
              </div>
              <div>
                <label htmlFor="dttr-width" className={styles.label}>
                  Width (%)
                </label>
                <input
                  id="dttr-width"
                  type="number"
                  min={4}
                  max={100}
                  step={0.5}
                  className={styles.input}
                  value={Math.round(selected.width * 1000) / 10}
                  onChange={(e) =>
                    updateSelected({ width: Math.max(0.04, Math.min(1, Number(e.target.value) / 100)) })
                  }
                />
              </div>
              <div>
                <label htmlFor="dttr-height" className={styles.label}>
                  Height (%)
                </label>
                <input
                  id="dttr-height"
                  type="number"
                  min={1.8}
                  max={100}
                  step={0.2}
                  className={styles.input}
                  value={Math.round(selected.height * 1000) / 10}
                  onChange={(e) =>
                    updateSelected({ height: Math.max(0.018, Math.min(1, Number(e.target.value) / 100)) })
                  }
                />
              </div>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => removeField(selected.id)}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Remove Field</span>
            </Button>
          </div>
        )}

        {unavailableFields.length > 0 && (
          <div className={styles.missingNotice}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>
              Unavailable fields (left blank unless provided):{' '}
              {unavailableFields.map((k) => getDttrFieldDefinition(k).label).join(', ')}.
            </span>
          </div>
        )}
      </aside>
    </div>
  );
}
