export type DttrFieldCategory = 'student' | 'company' | 'attendance';

export type DttrFieldKey =
  | 'student.name'
  | 'student.id'
  | 'student.school'
  | 'student.department'
  | 'student.program'
  | 'student.yearLevel'
  | 'company.name'
  | 'company.department'
  | 'company.position'
  | 'company.supervisor'
  | 'company.placementDates'
  | 'attendance.date'
  | 'attendance.morningTimeIn'
  | 'attendance.morningTimeOut'
  | 'attendance.afternoonTimeIn'
  | 'attendance.afternoonTimeOut'
  | 'attendance.dailyTotalHours'
  | 'attendance.cumulativeHours'
  | 'attendance.morningTask'
  | 'attendance.afternoonTask';

export type DttrFieldAlignment = 'left' | 'center' | 'right';

export type DttrFieldKind = 'overlay' | 'formField';

export interface DttrFieldDefinition {
  key: DttrFieldKey;
  label: string;
  category: DttrFieldCategory;
  description: string;
  defaultWidth: number;
  defaultHeight: number;
  supportsRowIndex?: boolean;
}

export interface DttrFieldMapping {
  id: string;
  fieldKey: DttrFieldKey;
  label: string;
  pageIndex: number;
  kind: DttrFieldKind;
  formFieldName?: string;
  /** Normalized 0..1 x position from page left */
  x: number;
  /** Normalized 0..1 y position from page top */
  y: number;
  /** Normalized 0..1 width relative to page width */
  width: number;
  /** Normalized 0..1 height relative to page height */
  height: number;
  fontSize: number;
  align: DttrFieldAlignment;
  /** Optional 0-based row offset for repeating daily attendance records */
  attendanceRowIndex?: number;
}

export type DttrRecognitionStatus = 'recognized' | 'partial' | 'unrecognized' | 'manual';

export interface DttrTemplateRecord {
  id: string;
  workspaceId: string;
  name: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  pdfData: ArrayBuffer;
  hasFormFields: boolean;
  formFieldNames: string[];
  mappings: DttrFieldMapping[];
  isDefault?: boolean;
  recognitionStatus?: DttrRecognitionStatus;
  recognitionWarnings?: string[];
  recognizedFields?: string[];
  lastRecognizedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DttrDocumentRecord {
  id: string;
  workspaceId: string;
  templateId: string | null;
  templateName: string;
  name: string;
  dateFrom: string;
  dateTo: string;
  fileSize: number;
  pageCount: number;
  pdfData: ArrayBuffer;
  totalRenderedHours: number;
  cumulativeOjtHours: number;
  recordsIncluded: number;
  createdAt: string;
}

export interface TempusBackupDttrTemplate {
  id: string;
  name: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  pdfBase64: string;
  hasFormFields: boolean;
  formFieldNames: string[];
  mappings: DttrFieldMapping[];
  isDefault?: boolean;
  recognitionStatus?: DttrRecognitionStatus;
  recognitionWarnings?: string[];
  recognizedFields?: string[];
  lastRecognizedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TempusBackupDttrDocument {
  id: string;
  templateId: string | null;
  templateName: string;
  name: string;
  dateFrom: string;
  dateTo: string;
  fileSize: number;
  pageCount: number;
  pdfBase64: string;
  totalRenderedHours: number;
  cumulativeOjtHours: number;
  recordsIncluded: number;
  createdAt: string;
}

export interface TempusBackupDttr {
  templates: TempusBackupDttrTemplate[];
  documents: TempusBackupDttrDocument[];
}
