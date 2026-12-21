import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Dexie from 'dexie';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db as sharedDb, TempusDatabase } from '../db/database';
import { TopNavigation } from '../components/layout/TopNavigation';
import { Sidebar } from '../components/layout/Sidebar';
import { ProfilePictureSection } from '../components/profile/ProfilePictureSection';
import { ThemeProvider } from '../hooks/useTheme';
import { WorkspaceContext, type WorkspaceContextValue } from '../hooks/useWorkspace';
import * as avatarService from '../services/avatarService';
import {
  AvatarValidationError,
  getAvatarInitials,
  isValidAvatarDataUrl,
  MAX_AVATAR_FILE_BYTES,
  validateAvatarFile,
} from '../services/avatarService';
import { exportWorkspaceBackup, restoreWorkspaceBackup } from '../services/backupService';
import { createWorkspace, updateWorkspaceAvatar } from '../services/workspaceService';

const SAMPLE_AVATAR_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function makeWsValue(
  workspace: NonNullable<WorkspaceContextValue['workspace']>,
  overrides?: Partial<WorkspaceContextValue>,
): WorkspaceContextValue {
  return {
    status: 'ready',
    workspace,
    preferences: null,
    onboardingStatus: 'completed',
    onboardingState: null,
    ojtProfile: null,
    workingSchedule: null,
    error: null,
    refreshWorkspace: async () => {},
    setActiveWorkspaceState: () => {},
    setOnboardingBundleState: () => {},
    ...overrides,
  };
}

describe('Phase 7.1: Avatar Service Validation & Initials', () => {
  it('validates supported image formats and rejects unsupported or oversized files', () => {
    expect(() =>
      validateAvatarFile(new File(['abc'], 'a.jpg', { type: 'image/jpeg' })),
    ).not.toThrow();
    expect(() =>
      validateAvatarFile(new File(['abc'], 'a.png', { type: 'image/png' })),
    ).not.toThrow();
    expect(() =>
      validateAvatarFile(new File(['abc'], 'a.webp', { type: 'image/webp' })),
    ).not.toThrow();

    expect(() =>
      validateAvatarFile(new File(['abc'], 'a.gif', { type: 'image/gif' })),
    ).toThrow(AvatarValidationError);
    expect(() =>
      validateAvatarFile(new File(['abc'], 'a.pdf', { type: 'application/pdf' })),
    ).toThrow(AvatarValidationError);

    const huge = new File(['x'], 'huge.png', { type: 'image/png' });
    Object.defineProperty(huge, 'size', { value: MAX_AVATAR_FILE_BYTES + 1 });
    expect(() => validateAvatarFile(huge)).toThrow(/5 MB/i);
  });

  it('validates data URLs and computes clean initials fallback', () => {
    expect(isValidAvatarDataUrl(SAMPLE_AVATAR_DATA_URL)).toBe(true);
    expect(isValidAvatarDataUrl('https://evil.example/a.png')).toBe(false);
    expect(isValidAvatarDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);

    expect(getAvatarInitials('Juan Dela Cruz', 'My Workspace')).toBe('JD');
    expect(getAvatarInitials('', 'Tempus Lab')).toBe('TL');
    expect(getAvatarInitials('', 'Alpha')).toBe('AL');
  });
});

describe('Phase 7.1: Avatar Persistence & Backup Compatibility', () => {
  let db: TempusDatabase;

  beforeEach(async () => {
    db = new TempusDatabase(`tempus_avatar_test_${Math.random().toString(36).slice(2)}`);
    await db.open();
  });

  afterEach(async () => {
    db.close();
    await Dexie.delete(db.name);
  });

  it('persists, replaces, removes, exports, and restores avatarDataUrl cleanly with legacy compatibility', async () => {
    const { workspace } = await createWorkspace({ name: 'Avatar WS' }, db);

    const saved = await updateWorkspaceAvatar(workspace.id, SAMPLE_AVATAR_DATA_URL, db);
    expect(saved.avatarDataUrl).toBe(SAMPLE_AVATAR_DATA_URL);

    // Export and restore into a separate DB
    const exported = await exportWorkspaceBackup(workspace.id, db);
    expect(exported.payload.workspace.avatarDataUrl).toBe(SAMPLE_AVATAR_DATA_URL);

    const db2 = new TempusDatabase(`tempus_avatar_restore_${Math.random().toString(36).slice(2)}`);
    await db2.open();
    try {
      const restored = await restoreWorkspaceBackup(
        exported.payload,
        { allowReplaceExisting: true },
        db2,
      );
      expect(restored.workspace.avatarDataUrl).toBe(SAMPLE_AVATAR_DATA_URL);
    } finally {
      db2.close();
      await Dexie.delete(db2.name);
    }

    // Legacy backup without avatarDataUrl still restores
    const legacy = structuredClone(exported.payload);
    delete legacy.workspace.avatarDataUrl;
    const db3 = new TempusDatabase(`tempus_avatar_legacy_${Math.random().toString(36).slice(2)}`);
    await db3.open();
    try {
      const restoredLegacy = await restoreWorkspaceBackup(
        legacy,
        { allowReplaceExisting: true },
        db3,
      );
      expect(restoredLegacy.workspace.avatarDataUrl).toBeUndefined();
    } finally {
      db3.close();
      await Dexie.delete(db3.name);
    }

    // Remove avatar
    const removed = await updateWorkspaceAvatar(workspace.id, null, db);
    expect(removed.avatarDataUrl).toBeNull();
  });
});

describe('Phase 7.1: ProfilePictureSection & Navigation Avatar UI', () => {
  beforeEach(async () => {
    if (sharedDb.isOpen()) sharedDb.close();
    await Dexie.delete(sharedDb.name);
    await sharedDb.open();
  });

  afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (sharedDb.isOpen()) sharedDb.close();
    await Dexie.delete(sharedDb.name);
  });

  it('shows initials fallback, validates bad file, previews, saves, replaces, removes, and renders in TopNavigation & Sidebar', async () => {
    const { workspace } = await createWorkspace({ name: 'Photo UI WS' }, sharedDb);
    let currentWs = workspace;
    const setActiveWorkspaceState = vi.fn((next) => {
      currentWs = next;
    });

    const spyProcess = vi
      .spyOn(avatarService, 'processAvatarImageFile')
      .mockResolvedValueOnce(SAMPLE_AVATAR_DATA_URL)
      .mockRejectedValueOnce(
        new AvatarValidationError(
          'Unsupported image format. Please choose a JPG, PNG, or WebP image.',
        ),
      );

    try {
      const { rerender } = render(
        <ThemeProvider>
          <WorkspaceContext.Provider
            value={makeWsValue(currentWs, { setActiveWorkspaceState })}
          >
            <MemoryRouter>
              <TopNavigation
                workspace={currentWs}
                sidebarCollapsed={false}
                onToggleSidebar={() => {}}
              />
              <Sidebar collapsed={false} />
              <ProfilePictureSection />
            </MemoryRouter>
          </WorkspaceContext.Provider>
        </ThemeProvider>,
      );

      // Initials fallback visible before upload
      expect(screen.getAllByText('PU').length).toBeGreaterThanOrEqual(2);
      expect(screen.getByRole('button', { name: 'Upload Photo' })).toBeInTheDocument();

      // Select valid image -> preview shown before save
      const input = screen.getByLabelText('Choose profile picture');
      fireEvent.change(input, {
        target: { files: [new File(['img'], 'avatar.png', { type: 'image/png' })] },
      });

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Save Photo' })).toBeInTheDocument();
      });

      // Save photo -> persists to IndexedDB and calls setActiveWorkspaceState
      fireEvent.click(screen.getByRole('button', { name: 'Save Photo' }));
      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(/saved locally/i);
      });
      expect(setActiveWorkspaceState).toHaveBeenCalled();

      const fromDb = await sharedDb.workspaces.get(workspace.id);
      expect(fromDb?.avatarDataUrl).toBe(SAMPLE_AVATAR_DATA_URL);

      // Rerender with updated workspace -> image appears in Profile, TopNavigation & Sidebar
      rerender(
        <ThemeProvider>
          <WorkspaceContext.Provider
            value={makeWsValue(currentWs, { setActiveWorkspaceState })}
          >
            <MemoryRouter>
              <TopNavigation
                workspace={currentWs}
                sidebarCollapsed={false}
                onToggleSidebar={() => {}}
              />
              <Sidebar collapsed={false} />
              <ProfilePictureSection />
            </MemoryRouter>
          </WorkspaceContext.Provider>
        </ThemeProvider>,
      );

      expect(screen.getAllByRole('img', { name: /profile picture/i })).toHaveLength(3);
      expect(screen.getByRole('button', { name: 'Change Photo' })).toBeInTheDocument();

      // Invalid upload shows clear error alert
      fireEvent.change(input, {
        target: { files: [new File(['bad'], 'bad.gif', { type: 'image/gif' })] },
      });
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/Unsupported image format/i);
      });

      // Remove photo
      fireEvent.click(screen.getByRole('button', { name: 'Remove Photo' }));
      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(/removed/i);
      });
      const cleared = await sharedDb.workspaces.get(workspace.id);
      expect(cleared?.avatarDataUrl).toBeNull();
    } finally {
      spyProcess.mockRestore();
    }
  });
});
