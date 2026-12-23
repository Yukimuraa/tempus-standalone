# Tempus Standalone — Standard Feature Development Workflow

Use this checklist **every time** a new feature is added or an existing feature is modified in `TEMPUS_STANDALONE`. It is designed to keep Tempus safe, offline-first, and easy to maintain for both you and future Antigravity sessions.

---

## Core Project Rules (Always Apply)

- **Local-first architecture:** All private OJT data (workspace, profile, attendance, calendar, journal, DTTR templates/documents, reminders, notifications) stays strictly in browser **IndexedDB (Dexie)**.
- **Public feedback only in Supabase:** Never upload private OJT records or credentials to Supabase.
- **No traditional authentication:** Do not add login, registration, passwords, or email verification.
- **Project isolation:** Never modify the original `OJT_HOURS_TRACKING` Laravel project.
- **Zero destructive migrations:** Never reset, wipe, or overwrite existing IndexedDB user data.
- **Minimal dependencies:** Do not add packages unless genuinely required.
- **Manual Git & deploy control:** Never auto-commit, push, or deploy without explicit approval.

---

## 15-Step Feature Development Checklist

### Phase 1 — Inspect & Plan (Before Editing Any Code)

- [ ] **1. Inspect the existing architecture**
  Review related components, routes (`src/app/AppRouter.tsx`), hooks (`src/hooks/`), services (`src/services/`), types (`src/types/`), CSS modules, and Dexie schema (`src/db/database.ts`). Reuse existing components and design tokens instead of duplicating them.

- [ ] **2. Understand existing behavior**
  Verify how the feature currently works (UI states, edge cases, light/dark themes, keyboard/mobile behavior, and IndexedDB persistence) before proposing edits.

- [ ] **3. Identify affected files and potential regressions**
  List every file you plan to touch and note any connected features that could break (e.g., Dashboard widgets, Calendar indicators, DTTR PDF exports, Reports, Backup & Restore, or tests).

- [ ] **4. Plan the implementation**
  Outline the smallest, safest change that meets the goal before writing code. Keep changes focused on the task — avoid unrelated refactors.

### Phase 2 — Build Safely

- [ ] **5. Preserve existing functionality, data, and compatibility**
  - Keep existing features working as before.
  - Keep IndexedDB schema upgrades additive and non-destructive.
  - Preserve backward compatibility with previously exported JSON backups.
  - Do not hardcode secrets, `localhost` URLs, or `service_role` keys.

- [ ] **6. Implement using the existing architecture and design system**
  Follow established naming conventions, TypeScript strictness, CSS variables/tokens (`src/styles/tokens.css`), light and pure-black (`#000000`) dark themes, and accessible markup (`aria-*`, focus rings, keyboard navigation).

- [ ] **7. Add or update relevant automated tests**
  Write or update Vitest / React Testing Library tests in `src/test/` covering the new behavior, edge cases, error handling, and workspace isolation. Never delete, skip, or weaken existing assertions just to make tests pass.

### Phase 3 — Verify Quality & Compatibility

- [ ] **8. Verify desktop, tablet, and mobile layouts**
  Check key widths (`320px`, `360px`, `390px`, `430px`, `768px`, and desktop) for horizontal overflow, wrapping, switch/button alignment, touch targets, modal sizing, and light/dark theme contrast.

- [ ] **9. Test offline functionality and PWA behavior (when relevant)**
  - Confirm core flows still work with no internet connection.
  - If adding static assets (e.g., images/icons), verify they are included in `dist/sw.js` via `vite.config.ts` without duplicate precache entries.
  - Confirm Supabase requests remain `NetworkOnly` and service worker updates do not clear IndexedDB.

- [ ] **10. Verify backup & restore compatibility (when data structures change)**
  Confirm new fields/tables are exported, validated, and restored cleanly in `src/services/backupService.ts` while still restoring older backups without data loss.

- [ ] **11. Run all automated verification checks**
  ```powershell
  npm test
  npm run typecheck
  npm run build
  npm audit
  ```
  - All test files and assertions must pass.
  - `tsc --noEmit` and `tsc -b && vite build` must succeed with zero errors.
  - Review any `npm audit` findings before proceeding (never run `npm audit fix --force` blindly).

- [ ] **12. Review the final Git diff**
  ```powershell
  git status --short
  git diff --stat
  git diff --check
  ```
  Confirm only intended files were modified, no `.env` or secret values are included, and no unintended changes slipped in.

### Phase 4 — Report, Approval & Post-Deploy Check

- [ ] **13. Present an implementation report**
  Summarize:
  - What changed and why (root cause for bug fixes).
  - Exact files created/modified.
  - Results of `npm test`, `npm run typecheck`, `npm run build`, and `npm audit`.
  - Any manual real-device checks needed (e.g., iPhone Safari/PWA, Maya QR scan).

- [ ] **14. Wait for explicit approval before Git or deployment actions**
  Stop after reporting. Only stage, commit, push to GitHub, or deploy to Cloudflare Pages after explicit confirmation from the project owner.

- [ ] **15. Verify the production website after an approved deployment**
  On the live Cloudflare Pages URL:
  - Check `/`, `/about`, `/feedback`, `/support`, and `/app/*` routes (including refreshing a nested route like `/app/settings` to confirm no 404).
  - Verify light/dark theme, mobile layout, and key interactive flows.
  - Confirm offline shell loading and that Supabase feedback behaves honestly online/offline.
  - Remind users that `localhost` IndexedDB and production IndexedDB are separate origins — use **Settings → Backup & Restore** to move existing data.

---

## Quick Reference

| Area | Location |
|---|---|
| Routing | `src/app/AppRouter.tsx` |
| Database (Dexie) | `src/db/database.ts` |
| Backup & Restore | `src/services/backupService.ts` |
| Public Feedback (Supabase) | `src/services/supabaseClient.ts`, `src/services/feedbackService.ts`, `supabase/migrations/001_public_feedback.sql` |
| PWA & Build Config | `vite.config.ts`, `public/_headers`, `public/_redirects`, `.node-version` |
| Design Tokens | `src/styles/tokens.css` |
| Automated Tests | `src/test/` |
