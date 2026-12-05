# Architecture

## The product (ADR-027): a central-PC web app, multi-office

The system runs on **one office computer** (Node/Express + SQLite); operators and the
owner reach it from browsers — on the LAN or remotely via a tunnel. **Multi-office
(ADR-028)** is one database with an `office_id` on every document and ledger row: the
`resolveOffice` middleware pins operators to their office (`users.office_id`) and lets
admin/owner pick one per request (`X-Office-Id` header, chosen from the top bar; the
client stores it and reloads on switch). Documents of offices after the first embed the
office code in their numbers (`BR-RM-0001`); masters and users are shared.

> **Dormant Android runtime.** The system previously shipped as an on-device Android app
> (ADR-021…026); that runtime (`client/src/local/`, shims, `android/`,
> `android-release.yml`) stays in the tree and working, but nothing ships it —
> the Android workflow is manual-dispatch only. The notes below the stack table describe
> it for whenever it is wanted again.

## Stack

| Layer | Choice |
|---|---|
| Server | Node 24 LTS (pinned), Express 5, TypeScript strict (ESM), esbuild → `server/dist/index.js` |
| DB | better-sqlite3 (WAL, `synchronous=FULL`, `foreign_keys=ON`), single connection, raw SQL |
| Auth | Server-side sessions (httpOnly SameSite=Lax cookie, 12h sliding), bcryptjs, rate-limited login |
| Client | React 19 + Vite + Tailwind 4 + TanStack Query v5 + react-router + react-hook-form + zod 4 + Recharts |
| Shared | `shared/src` imported as `@shared` by server, client, and tests (tsconfig path alias) |
| Files | multer (memory) → sharp resize → `data/uploads/` |
| Excel | exceljs — generic `exportTable` util shares column defs with the on-screen DataTable |
| Ops | WinSW service → `supervisor/supervisor.cjs` → app from `releases\<v>\`; GitHub Release zips |
| Tests | Vitest (unit + supertest integration), Playwright E2E; CI on ubuntu + windows |

## Repo layout

```
shared/src/        enums, unit conversions, doc numbering, version compare, date rules
server/src/
  config.ts        env + version + paths (appRoot = repo root OR release-zip root)
  app.ts           express factory (used by tests)
  index.ts         entrypoint: listen + graceful shutdown
  db/              connection, migrations/NNN_*.sql, migration runner, seed
  routes/          one file per route group; RBAC declared per group
  services/        business logic; ALL ledger writes in sync db.transaction()
  middleware/      auth, rbac, audit, validation
  utils/           excel export, image pipeline
client/src/
  pages/           one folder per module
  components/      DataTable, FormModal, inputs (DzPc, Money, Date), StatusBadge…
  api/             fetch wrapper + TanStack Query hooks
client/src/local/   THE ANDROID RUNTIME
  boot.ts          start-up order: rollback gate → in-app server → mark healthy
  bridge.ts        patches fetch; page ↔ worker request/response + session cookie
  server.worker.ts the in-app server: opens SQLite, migrates, serves the real routes
  db/sqlite-wasm.ts better-sqlite3-compatible driver over SQLite-WASM (OPFS)
  shims/           express, multer, cookie-parser, node:fs/path/crypto/url
  updater.ts       check → download → verify → swap → health gate → auto-rollback
  native-ops.ts    /api/system endpoints that need the device (updates, backups…)
  shell.ts         device operations (Capacitor on Android, equivalent in a browser)
android/           Capacitor native shell (thin WebView host; native-version.txt)
supervisor/        zero-dep process manager (CJS, never auto-updated)
e2e/               Playwright specs (desktop + mobile against Node; app against the bundle)
scripts/           install.ps1 + install.cmd (one-line installer) / packaging / app-server + mock feed
.github/workflows/ ci.yml, release.yml (PC zip), android-release.yml (bundle + APK)
data/              app.db, backups/  ← gitignored, survives updates (Node host)
```

## UI contract (ADR-038)

Operators use phones. Every list therefore has two renderings from ONE definition:
stacked cards below the `sm` breakpoint, the table above it — `DataTable` for the main
lists and `MiniTable` (components/ui.tsx) for the hand-rolled ones. Any new list must go
through one of them, or the action buttons end up off-screen on a phone. Photo/QR links
use `ThumbLink`/`PhotoThumb` so they keep a finger-sized hit area and open the in-app
`PhotoViewer`.

Phone-first conventions (ADR-049): a bottom tab bar below `lg`; buttons 44px tall and
inputs 16px below `sm`; `DataTable` takes `quickFilters` (status chips with counts,
`defaultQuick`) and `onRowClick`, and on phones folds facets/dates/sort behind one
"Filters" button. Pages are ONE window (ADR-054): what needs doing is stacked top to
bottom, sections with nothing in them are hidden, and history/registers fold away in
`<details>` sections that mount (and query) only when opened; an old `?tab=` link scrolls
to / opens that section (`sec-<key>` ids). `Tabs` is no longer used by any page. Sizing (ADR-055): the root font is 112.5%, so
use rem-based Tailwind sizes only (no `text-[11px]`-style fixed pixels); `Column.cardHide`
drops a line from phone cards (always, or per row) while the laptop table keeps it.
**Menu** (ADR-057): one flat list in AppShell `NAV`; rarely used screens are on the two
hub pages (`HubPage`, routes `/lists` and `/more`), filtered by role.
**Work Register** (ADR-056): `server/src/services/sheet.service.ts` reads every box from
documents + ledger in a few grouped queries and writes a cell by composing the existing
services in one transaction (`SheetStop` rolls back); `client/src/pages/register/` holds
the laptop grid (SheetGrid), phone cards (BoxCard), the number-pad EntrySheet and GiveModal.
Avoid `whitespace-nowrap` on anything that can grow (badges, names) — the root clips
sideways overflow, but a clipped line is still lost.

Reference photos (ADR-050): a list shows goods' photos through the `photos(row)` prop of
`DataTable`/`MiniTable` (rendered by `RowPhotos`: big at the left of a phone card, a
first Photo column on laptops) — not as thumbnails inside an item column. Photo inputs go
through `ImageInput` (components/inputs.tsx): Take photo / From gallery on touch devices,
in-browser downscale of big shots before `POST /api/uploads`.

Money (ADR-046/047): `jobAccounts.service` is the single source of a contractor's
payable per job line; `statements.service` builds every person's ledger from it (and
from check/pack results for staff) and `utils/statementPdf.ts` renders that same object
as the PDF.

## Core invariants

1. **Units are integers**: pieces (1dz=12), hundredths-of-an-inch for cloth
   ("inch_c", 1 yd = 3600 — ADR-029), paise. `shared/src/units.ts` is the only
   conversion path; floats never reach SQL.
2. **Single stock ledger** (`stock_ledger`): signed rows; balance = SUM. Seven stages:
   RAW/CUT/WIP/CHECKING/PACKING/FG/REJECTED. Inventory changes ONLY through
   `ledger.service` calls inside synchronous `db.transaction()` — no `await` inside.
3. **Genesis/terminal whitelist**: stock is created only by
   `opening|purchase|cutting_output|receipt_excess|adjustment_in` and destroyed only by
   `cutting_consume|check_missing|pack_short|reject_writeoff|dispatch|adjustment_out`;
   all other movements are balanced ± pairs. Enforced by tests.
4. **No hard deletes.** Masters: soft-delete/deactivate. Documents: admin-only void that
   writes reversal ledger rows; blocked if downstream consumption exists.
5. **Every mutation**: zod-validated, RBAC-checked, audit-logged (old/new JSON).
6. **Migrations additive-only** (CI lint rejects DROP/ALTER COLUMN); run at boot inside a
   transaction; DB backed up before each migration batch.

## Version & config resolution

`server/src/config.ts` resolves `appRoot` two levels above the entry file, which is the
repo root in dev AND the release root in production. `version.json` at that root (written
by CI) provides the running version; absent → `0.0.0-dev`. Client dist is looked up at
`client-dist/` (release layout) then `client/dist/` (repo layout).

## Concurrency model

One Node process, one better-sqlite3 connection. `db.transaction(fn)` executes
synchronously, so availability-check + write inside one service function is race-free.
Async work (image resize, network) must complete BEFORE entering a transaction.
Backups use `db.backup()` (online, WAL-consistent) — never file copies of a live DB.
