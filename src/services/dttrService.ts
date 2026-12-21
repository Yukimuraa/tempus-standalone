import { db, type TempusDatabase } from '../db/database';
import type {
  DttrDocumentRecord,
  DttrFieldMapping,
  DttrRecognitionStatus,
  DttrTemplateRecord,
} from '../types/dttr';
import {
  inspectPdfTemplate,
  validatePdfFileMeta,
} from './dttrPdfService';
import { generateWorkspaceId } from './workspaceKey';

function formatStorageError(err: unknown, fallback: string): Error {
  if (err instanceof Error) {
    if (err.name === 'QuotaExceededError' || /quota/i.test(err.message)) {
      return new Error(
        'Browser storage is full. Delete unused templates or generated documents and try again.',
      );
    }
    return err;
  }
  return new Error(fallback);
}

export async function listDttrTemplates(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<DttrTemplateRecord[]> {
  const all = await database.dttrTemplates.where('workspaceId').equals(workspaceId).toArray();
  return all.sort((a, b) => {
    if (Boolean(a.isDefault) !== Boolean(b.isDefault)) {
      return a.isDefault ? -1 : 1;
    }
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export async function getDttrTemplate(
  workspaceId: string,
  templateId: string,
  database: TempusDatabase = db,
): Promise<DttrTemplateRecord | null> {
  const found = await database.dttrTemplates.get(templateId);
  if (!found || found.workspaceId !== workspaceId) return null;
  return found;
}

export interface UploadDttrTemplateInput {
  name: string;
  fileName: string;
  pdfData: ArrayBuffer;
}

export async function uploadDttrTemplate(
  workspaceId: string,
  input: UploadDttrTemplateInput,
  database: TempusDatabase = db,
): Promise<DttrTemplateRecord> {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    throw new Error('Please provide a descriptive name for the template.');
  }

  validatePdfFileMeta(input.fileName, input.pdfData.byteLength, input.pdfData);
  const inspection = await inspectPdfTemplate(input.pdfData);
  const now = new Date().toISOString();

  const record: DttrTemplateRecord = {
    id: generateWorkspaceId(),
    workspaceId,
    name: trimmedName,
    fileName: input.fileName.trim(),
    fileSize: input.pdfData.byteLength,
    pageCount: inspection.pageCount,
    pdfData: input.pdfData.slice(0),
    hasFormFields: inspection.hasFormFields,
    formFieldNames: inspection.formFieldNames,
    mappings: [],
    createdAt: now,
    updatedAt: now,
  };

  try {
    await database.dttrTemplates.put(record);
    return record;
  } catch (err) {
    throw formatStorageError(err, 'Failed to save PDF template to local storage.');
  }
}

export async function renameDttrTemplate(
  workspaceId: string,
  templateId: string,
  newName: string,
  database: TempusDatabase = db,
): Promise<DttrTemplateRecord> {
  const trimmed = newName.trim();
  if (!trimmed) {
    throw new Error('Template name cannot be empty.');
  }
  return database.transaction('rw', database.dttrTemplates, async () => {
    const existing = await database.dttrTemplates.get(templateId);
    if (!existing || existing.workspaceId !== workspaceId) {
      throw new Error('Template not found in this workspace.');
    }
    const updated: DttrTemplateRecord = {
      ...existing,
      name: trimmed,
      updatedAt: new Date().toISOString(),
    };
    await database.dttrTemplates.put(updated);
    return updated;
  });
}

export async function replaceDttrTemplateFile(
  workspaceId: string,
  templateId: string,
  input: { fileName: string; pdfData: ArrayBuffer },
  database: TempusDatabase = db,
): Promise<DttrTemplateRecord> {
  validatePdfFileMeta(input.fileName, input.pdfData.byteLength, input.pdfData);
  const inspection = await inspectPdfTemplate(input.pdfData);

  return database.transaction('rw', database.dttrTemplates, async () => {
    const existing = await database.dttrTemplates.get(templateId);
    if (!existing || existing.workspaceId !== workspaceId) {
      throw new Error('Template not found in this workspace.');
    }
    const clampedMappings = existing.mappings.filter(
      (m) => m.pageIndex >= 0 && m.pageIndex < inspection.pageCount,
    );
    const updated: DttrTemplateRecord = {
      ...existing,
      fileName: input.fileName.trim(),
      fileSize: input.pdfData.byteLength,
      pageCount: inspection.pageCount,
      pdfData: input.pdfData.slice(0),
      hasFormFields: inspection.hasFormFields,
      formFieldNames: inspection.formFieldNames,
      mappings: clampedMappings,
      recognitionStatus: undefined,
      recognizedFields: undefined,
      recognitionWarnings: undefined,
      lastRecognizedAt: undefined,
      updatedAt: new Date().toISOString(),
    };
    await database.dttrTemplates.put(updated);
    return updated;
  });
}

export async function saveDttrTemplateMappings(
  workspaceId: string,
  templateId: string,
  mappings: DttrFieldMapping[],
  database: TempusDatabase = db,
): Promise<DttrTemplateRecord> {
  return database.transaction('rw', database.dttrTemplates, async () => {
    const existing = await database.dttrTemplates.get(templateId);
    if (!existing || existing.workspaceId !== workspaceId) {
      throw new Error('Template not found in this workspace.');
    }
    const updated: DttrTemplateRecord = {
      ...existing,
      mappings: mappings.map((m) => ({
        ...m,
        pageIndex: Math.max(0, Math.min(existing.pageCount - 1, m.pageIndex)),
        x: Math.max(0, Math.min(1, m.x)),
        y: Math.max(0, Math.min(1, m.y)),
        width: Math.max(0.03, Math.min(1, m.width)),
        height: Math.max(0.015, Math.min(1, m.height)),
        fontSize: Math.max(6, Math.min(36, m.fontSize)),
      })),
      updatedAt: new Date().toISOString(),
    };
    await database.dttrTemplates.put(updated);
    return updated;
  });
}

export async function deleteDttrTemplate(
  workspaceId: string,
  templateId: string,
  database: TempusDatabase = db,
): Promise<void> {
  await database.transaction('rw', database.dttrTemplates, async () => {
    const existing = await database.dttrTemplates.get(templateId);
    if (!existing || existing.workspaceId !== workspaceId) {
      throw new Error('Template not found in this workspace.');
    }
    await database.dttrTemplates.delete(templateId);
  });
}

/**
 * Sets the workspace's default DTTR template.
 * Pass `null` to set the built-in System DTTR Template as default.
 * Only one template per workspace can be marked `isDefault: true`.
 */
export async function setDefaultDttrTemplate(
  workspaceId: string,
  templateId: string | null,
  database: TempusDatabase = db,
): Promise<void> {
  await database.transaction('rw', database.dttrTemplates, async () => {
    const existing = await database.dttrTemplates
      .where('workspaceId')
      .equals(workspaceId)
      .toArray();

    if (templateId !== null && !existing.some((t) => t.id === templateId)) {
      throw new Error('Template not found in this workspace.');
    }

    const now = new Date().toISOString();
    for (const tpl of existing) {
      const shouldBeDefault = templateId !== null && tpl.id === templateId;
      if (Boolean(tpl.isDefault) !== shouldBeDefault) {
        await database.dttrTemplates.put({
          ...tpl,
          isDefault: shouldBeDefault,
          updatedAt: now,
        });
      }
    }
  });
}

/**
 * Returns the workspace's default uploaded template ID, or `null` when
 * the built-in System DTTR Template is the default (including after deleting a previous default).
 */
export async function getDefaultDttrTemplateId(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<string | null> {
  const existing = await database.dttrTemplates
    .where('workspaceId')
    .equals(workspaceId)
    .toArray();
  return existing.find((t) => t.isDefault === true)?.id ?? null;
}

/**
 * Persists recognition status, recognized fields, and warnings alongside the saved template.
 */
export async function updateDttrTemplateRecognition(
  workspaceId: string,
  templateId: string,
  metadata: {
    recognitionStatus: DttrRecognitionStatus;
    recognizedFields: string[];
    recognitionWarnings: string[];
  },
  database: TempusDatabase = db,
): Promise<DttrTemplateRecord> {
  return database.transaction('rw', database.dttrTemplates, async () => {
    const existing = await database.dttrTemplates.get(templateId);
    if (!existing || existing.workspaceId !== workspaceId) {
      throw new Error('Template not found in this workspace.');
    }
    const now = new Date().toISOString();
    const updated: DttrTemplateRecord = {
      ...existing,
      recognitionStatus: metadata.recognitionStatus,
      recognizedFields: metadata.recognizedFields,
      recognitionWarnings: metadata.recognitionWarnings,
      lastRecognizedAt: now,
      updatedAt: now,
    };
    await database.dttrTemplates.put(updated);
    return updated;
  });
}

export async function listDttrDocuments(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<DttrDocumentRecord[]> {
  const all = await database.dttrDocuments.where('workspaceId').equals(workspaceId).toArray();
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface SaveDttrDocumentInput {
  templateId: string | null;
  templateName: string;
  name: string;
  dateFrom: string;
  dateTo: string;
  pdfData: ArrayBuffer;
  pageCount: number;
  totalRenderedHours: number;
  cumulativeOjtHours: number;
  recordsIncluded: number;
}

export async function saveDttrDocument(
  workspaceId: string,
  input: SaveDttrDocumentInput,
  database: TempusDatabase = db,
): Promise<DttrDocumentRecord> {
  const record: DttrDocumentRecord = {
    id: generateWorkspaceId(),
    workspaceId,
    templateId: input.templateId,
    templateName: input.templateName,
    name: input.name.trim() || `DTTR-${input.dateFrom || 'all'}.pdf`,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    fileSize: input.pdfData.byteLength,
    pageCount: input.pageCount,
    pdfData: input.pdfData.slice(0),
    totalRenderedHours: input.totalRenderedHours,
    cumulativeOjtHours: input.cumulativeOjtHours,
    recordsIncluded: input.recordsIncluded,
    createdAt: new Date().toISOString(),
  };

  await database.dttrDocuments.put(record);
  return record;
}

export async function deleteDttrDocument(
  workspaceId: string,
  docId: string,
  database: TempusDatabase = db,
): Promise<void> {
  await database.transaction('rw', database.dttrDocuments, async () => {
    const existing = await database.dttrDocuments.get(docId);
    if (!existing || existing.workspaceId !== workspaceId) {
      throw new Error('Generated document not found in this workspace.');
    }
    await database.dttrDocuments.delete(docId);
  });
}
