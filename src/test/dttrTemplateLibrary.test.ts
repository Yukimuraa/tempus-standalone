import Dexie from 'dexie';
import { PDFDocument } from 'pdf-lib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TempusDatabase } from '../db/database';
import { exportWorkspaceBackup, restoreWorkspaceBackup } from '../services/backupService';
import {
  deleteDttrTemplate,
  getDefaultDttrTemplateId,
  listDttrTemplates,
  renameDttrTemplate,
  replaceDttrTemplateFile,
  setDefaultDttrTemplate,
  updateDttrTemplateRecognition,
  uploadDttrTemplate,
} from '../services/dttrService';
import { createWorkspace } from '../services/workspaceService';

async function createSamplePdf(pages = 1): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i += 1) {
    doc.addPage([612, 792]);
  }
  const bytes = await doc.save();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

describe('Saved DTTR Template Library & Default Template Selection', () => {
  let dbName: string;
  let db: TempusDatabase;

  beforeEach(() => {
    dbName = `tempus-tpl-lib-${crypto.randomUUID()}`;
    db = new TempusDatabase(dbName);
  });

  afterEach(async () => {
    if (db.isOpen()) db.close();
    await Dexie.delete(dbName);
  });

  it('persists uploaded templates across DB close/reopen, renames, and replaces PDF preserving name', async () => {
    const { workspace } = await createWorkspace({ name: 'Library WS' }, db);
    const pdf1 = await createSamplePdf(1);
    const created = await uploadDttrTemplate(
      workspace.id,
      { name: 'Original DTR', fileName: 'dtr-v1.pdf', pdfData: pdf1 },
      db,
    );

    await updateDttrTemplateRecognition(
      workspace.id,
      created.id,
      {
        recognitionStatus: 'recognized',
        recognizedFields: ['Student Full Name', 'Morning Time In'],
        recognitionWarnings: [],
      },
      db,
    );

    // Simulate closing and reopening the browser / app
    db.close();
    db = new TempusDatabase(dbName);
    await db.open();

    const reloaded = await listDttrTemplates(workspace.id, db);
    expect(reloaded).toHaveLength(1);
    expect(reloaded[0].name).toBe('Original DTR');
    expect(reloaded[0].recognitionStatus).toBe('recognized');
    expect(reloaded[0].recognizedFields).toEqual(['Student Full Name', 'Morning Time In']);
    expect(reloaded[0].pdfData.byteLength).toBe(pdf1.byteLength);

    // Rename
    const renamed = await renameDttrTemplate(workspace.id, created.id, 'Renamed School DTR', db);
    expect(renamed.name).toBe('Renamed School DTR');

    // Replace PDF -> preserves display name, resets recognition status for reanalysis
    const pdf2 = await createSamplePdf(2);
    const replaced = await replaceDttrTemplateFile(
      workspace.id,
      created.id,
      { fileName: 'dtr-v2.pdf', pdfData: pdf2 },
      db,
    );
    expect(replaced.name).toBe('Renamed School DTR');
    expect(replaced.fileName).toBe('dtr-v2.pdf');
    expect(replaced.pageCount).toBe(2);
    expect(replaced.recognitionStatus).toBeUndefined();
  });

  it('enforces a single default template per workspace, switches defaults, and falls back to System Template on delete', async () => {
    const { workspace } = await createWorkspace({ name: 'Default WS' }, db);
    const pdf = await createSamplePdf(1);

    const t1 = await uploadDttrTemplate(
      workspace.id,
      { name: 'Template A', fileName: 'a.pdf', pdfData: pdf },
      db,
    );
    const t2 = await uploadDttrTemplate(
      workspace.id,
      { name: 'Template B', fileName: 'b.pdf', pdfData: pdf },
      db,
    );

    // Initially System DTTR Template (null) is default
    expect(await getDefaultDttrTemplateId(workspace.id, db)).toBeNull();

    // Set Template A as default
    await setDefaultDttrTemplate(workspace.id, t1.id, db);
    expect(await getDefaultDttrTemplateId(workspace.id, db)).toBe(t1.id);

    // Switch default to Template B -> only Template B should be default
    await setDefaultDttrTemplate(workspace.id, t2.id, db);
    const list = await listDttrTemplates(workspace.id, db);
    expect(list.filter((t) => t.isDefault)).toHaveLength(1);
    expect(list[0].id).toBe(t2.id); // sorted default first

    // Deleting the default falls back to System DTTR Template (null)
    await deleteDttrTemplate(workspace.id, t2.id, db);
    expect(await getDefaultDttrTemplateId(workspace.id, db)).toBeNull();

    // Can explicitly set System DTTR Template (null) as default too
    await setDefaultDttrTemplate(workspace.id, t1.id, db);
    expect(await getDefaultDttrTemplateId(workspace.id, db)).toBe(t1.id);
    await setDefaultDttrTemplate(workspace.id, null, db);
    expect(await getDefaultDttrTemplateId(workspace.id, db)).toBeNull();
  });

  it('isolates template library and default selection by workspace', async () => {
    const { workspace: ws1 } = await createWorkspace({ name: 'WS Alpha' }, db);
    const otherWsId = 'ws-beta-isolation';
    const pdf = await createSamplePdf(1);

    const tpl = await uploadDttrTemplate(
      ws1.id,
      { name: 'Alpha Only', fileName: 'alpha.pdf', pdfData: pdf },
      db,
    );

    await expect(setDefaultDttrTemplate(otherWsId, tpl.id, db)).rejects.toThrow(/not found/i);
    await expect(renameDttrTemplate(otherWsId, tpl.id, 'Hack', db)).rejects.toThrow(/not found/i);
    await expect(deleteDttrTemplate(otherWsId, tpl.id, db)).rejects.toThrow(/not found/i);
  });

  it('backs up and restores template defaults & recognition status and remains compatible with older backups', async () => {
    const { workspace } = await createWorkspace({ name: 'Backup Tpl WS' }, db);
    const pdf = await createSamplePdf(1);
    const tpl = await uploadDttrTemplate(
      workspace.id,
      { name: 'Official Form', fileName: 'official.pdf', pdfData: pdf },
      db,
    );
    await setDefaultDttrTemplate(workspace.id, tpl.id, db);
    await updateDttrTemplateRecognition(
      workspace.id,
      tpl.id,
      {
        recognitionStatus: 'partial',
        recognizedFields: ['Student Full Name'],
        recognitionWarnings: ['Tasks column not recognized.'],
      },
      db,
    );

    const exported = await exportWorkspaceBackup(workspace.id, db);
    const exportedTpl = exported.payload.extensions?.dttr?.templates[0];
    expect(exportedTpl?.isDefault).toBe(true);
    expect(exportedTpl?.recognitionStatus).toBe('partial');

    const db2 = new TempusDatabase(`tempus-tpl-restore-${crypto.randomUUID()}`);
    try {
      await restoreWorkspaceBackup(exported.payload, { allowReplaceExisting: true }, db2);
      const restored = await listDttrTemplates(workspace.id, db2);
      expect(restored).toHaveLength(1);
      expect(restored[0].isDefault).toBe(true);
      expect(restored[0].recognitionStatus).toBe('partial');
      expect(restored[0].recognitionWarnings).toEqual(['Tasks column not recognized.']);
    } finally {
      if (db2.isOpen()) db2.close();
      await Dexie.delete(db2.name);
    }

    // Older backup lacking isDefault / recognitionStatus restores cleanly
    const legacy = structuredClone(exported.payload);
    if (legacy.extensions?.dttr?.templates[0]) {
      delete legacy.extensions.dttr.templates[0].isDefault;
      delete legacy.extensions.dttr.templates[0].recognitionStatus;
      delete legacy.extensions.dttr.templates[0].recognitionWarnings;
      delete legacy.extensions.dttr.templates[0].recognizedFields;
      delete legacy.extensions.dttr.templates[0].lastRecognizedAt;
    }
    const db3 = new TempusDatabase(`tempus-tpl-legacy-${crypto.randomUUID()}`);
    try {
      await restoreWorkspaceBackup(legacy, { allowReplaceExisting: true }, db3);
      const restoredLegacy = await listDttrTemplates(workspace.id, db3);
      expect(restoredLegacy).toHaveLength(1);
      expect(restoredLegacy[0].isDefault).toBe(false);
    } finally {
      if (db3.isOpen()) db3.close();
      await Dexie.delete(db3.name);
    }
  });
});
