# Decisions (ADR log)

One line per locked decision; expand only when the reasoning is non-obvious.

- **ADR-001** Stack: Node 24 + Express 5 + better-sqlite3 + React 19 + Vite + Tailwind 4.
  Single office-PC deployment → single-file DB, one port, no external services.
- **ADR-002** All quantities stored as integers: pieces (1dz=12), cm, paise. Floats banned
  from the DB; conversions centralized in `shared/src/units.ts`.
- **ADR-003** Single `stock_ledger` table for all 7 stages (not per-stage tables);
  balances via SUM; per-stage SQL views for reporting.
- **ADR-004** Server-side sessions (not JWT): single server, instant revocation on user
  deactivation; httpOnly SameSite=Lax cookie.
- **ADR-005** Self-update via supervisor + immutable side-by-side releases + CI-built
  GitHub Release zips (NOT PM2 + git pull: Windows file locks and process-tree kills make
  in-place updates unreliable). Exit code 42 = apply staged update, 43 = migration failure.
- **ADR-006** Migrations additive-only, run at boot, transactional, DB backed up first;
  enables safe automatic rollback to the previous release.
- **ADR-007** Batch lineage: explicit batch selection at cutting only; FIFO auto-allocation
  at every downstream hop (job/check/pack allocations tables). Documented as an honest
  approximation of physically mixed bins.
- **ADR-008** Raw SQL + thin typed repositories, no ORM: ledger-centric app, hand-rolled
  additive migrations.
- **ADR-009** Requests validated with zod schemas shared between server and client
  (`@shared` path alias; no build step for the shared folder).
- **ADR-010** Business dates are user-entered `YYYY-MM-DD` strings (backdating allowed,
  reports filter on them); `created_at` UTC ISO timestamps are the audit truth.
- **ADR-011** Minimal FG dispatch (admin-only stock-out) ships in v1 so finished-goods
  inventory can decrease; the full sales module stays on the roadmap.
- **ADR-012** Supervisor is CommonJS (`supervisor.cjs`), zero npm dependencies, installed
  once, never auto-updated — it must survive any app-release bug.
- **ADR-013** Resolving a discrepancy is an acknowledgement (admin-only note + who/when),
  NEVER a stock movement — the ledger effect already happened when the difference was
  recorded. Keeps the review workflow unable to corrupt inventory.
- **ADR-014** A "complete backup" is a single `.zip` (database + uploads/ + manifest),
  built/read with `adm-zip` (pure-JS, no native ABI concerns). Manifest carries the app
  version + applied migrations so restore can refuse a backup from a NEWER app (additive
  migrations are forward-only). This is the migration unit.
- **ADR-015** In-app restore reuses the demo-mode runtime connection swap (close → replace
  files → reopen), but runs the swap FULLY SYNCHRONOUSLY so no request can observe a
  half-swapped data dir — no supervisor/exit-code involvement. The pre-restore state is
  moved aside first and restored automatically on any failure; sessions are cleared so
  everyone re-authenticates against the restored data. Restore/complete-backup are refused
  in demo mode (they must act on real data).
- **ADR-016** The MODEL is decided at CUTTING, not at purchase (cloth is bought as
  vendor + color + meters). Because purchases/stock_ledger model columns are NOT NULL and
  migrations are additive-only, an inactive sentinel model `RAW-CLOTH` (pinned id 1000000)
  fills them; it is excluded from all listings/dropdowns and RAW displays show color+vendor
  only. Cutting takes `modelId` in its input; RAW ledger rows always use the LOT's stored
  model so lot balances never split across dimensions.
- **ADR-017** Cutting consumption is COMPUTED, not typed: each plan line carries cloth per
  piece in integer HUNDREDTHS OF AN INCH plus a width count (pieces cut side-by-side);
  `clothRequiredCm` (shared) = ceil(strips × length × 2.54), strips = ceil(pcs/width),
  rounded UP because cut cloth is gone. Consumption stays plan-based at actuals time.
- **ADR-018** Checking is DIRECTED, not FIFO: goods a contractor claims to have returned
  sit in "pending for checking" per receipt line, and a check issue names the specific
  batch (contractor ↔ checker mapping is explicit). check_allocations keeps recording the
  (single) take so traceability is unchanged; missing/reject discrepancies are attributed
  to checker AND source contractor. Receipts can carry a photo for reference at checking.
- **ADR-019** Staff have NO fixed checker/packer role — any active staff member can be
  picked for either task. The legacy `role` column stays (additive-only) but is ignored;
  new staff default to 'both'.
- **ADR-020** Register ink convention carried into the UI: BLUE numbers = goods issued
  OUT (job issue, to checker/packer, dispatch), RED numbers = goods received IN
  (purchases, contractor returns) — matching the paper registers the staff already read.
- **ADR-021** The product ships as an **Android app that runs the entire system on one
  device** — no server, no PC, no network. The server is not rewritten: `express` and the
  Node builtins resolve to small shims (`client/src/local/shims/`) and the real route and
  service files are compiled into a Web Worker (`vite build --mode app`). One
  implementation of the business rules therefore stays covered by one test suite, and the
  Node/Express host is kept for development, the automated suites and an optional PC
  deployment.
- **ADR-022** Storage is **SQLite compiled to WebAssembly on the OPFS "SAH pool" VFS**.
  It is the only browser store that is both synchronous and durably incremental, which is
  what the app's "no `await` inside a transaction" rule requires. The alternative OPFS VFS
  needs COOP/COEP headers; the SAH pool does not. Very old WebViews fall back to an
  in-memory database mirrored into IndexedDB, and the app says so.
- **ADR-023** The server runs in a **Web Worker**, not on the UI thread. The worker's
  single thread reproduces exactly the "one process, one connection" guarantee the ledger
  engine was written against, and long synchronous SQLite work cannot freeze the screen.
  The page reaches it by patching `fetch` for `/api` and `/uploads`, so every page, hook
  and query in the client is unchanged and cannot tell which host it is talking to.
- **ADR-024** **Photos live in the database** (migration 003, `upload_files`), not on a
  filesystem: there is no synchronous filesystem in the WebView, and it makes "the whole
  business is one file" literally true, which is what backup, restore and moving to a new
  device all depend on. Restore still imports the `uploads/` folder of a pre-003 backup.
- **ADR-025** Updates replace the **web bundle**, not the APK. Android cannot let an app
  install an APK over itself without a system prompt, so one-tap updating is delivered the
  way every app with live updates does it: download → verify sha256 → unpack → point the
  WebView at the new bundle → restart. Business data lives in the origin's private storage
  and is not part of a bundle, so an update cannot touch it. A release also publishes an
  APK plus `minNativeVersion`; when the native shell itself changed, the app says the app
  file must be installed instead of pretending it can do it silently.
- **ADR-026** A bundle is **verified before activation and rolled back after**: the
  checksum must match, `index.html` and every script it references must be present, and
  the declared version must agree with the release. If a bundle still fails to start
  twice, the previous one is put back automatically and the user is told — the notice
  persists until acknowledged, because whoever tapped Update is often not who opens the
  app next.
- **ADR-027** The product is a **PC web app again** (client decision, 2026-07-24): a
  central office computer runs the server, operators enter data from browsers/phones.
  `release.yml` builds PC zips on every push to main (1.0.x line, supervisor feed);
  `android-release.yml` is dormant (manual dispatch only). The Android/local runtime code
  stays in the tree but nothing ships it; the app-mode E2E project was deleted.
- **ADR-028** Multi-office is **one database with an `office_id` column**, not one file
  per office. Backup/restore/demo/reconciliation stay whole-business operations. Office 1
  ('HO') exists from the migration and keeps plain document numbers; later offices prefix
  theirs (`BR-RM-0001`) so numbers stay unique globally. Operators are pinned to exactly
  one office (users.office_id); admin/owner have no office and pick one per session via
  the `X-Office-Id` header (stored client-side; switching reloads the whole app). Masters,
  staff, contractors, vendors and users are shared; every document, ledger row and report
  is office-scoped. Conservation checks stay global — cloth is cloth wherever it is.
- **ADR-029** Cloth is measured in **yards and inches, stored as integer
  hundredths-of-an-inch** ("inch_c", 1 yd = 3600). Purchases record length AND width;
  cutting computes cloth as `ceil(pieces ÷ pieces-across-the-width) × inches-per-piece` —
  pure integer arithmetic, no floats in the database (the meters/cm columns are still
  written for compatibility but never read). Rates are per yard.
- **ADR-030** There is **no Models master**. The CODE NUMBER is typed on each cutting
  line (beside the size, with the product photo) and becomes the "size-code" —
  `315-XS` — shown everywhere downstream. Codes are find-or-created in the legacy models
  table so the ledger's dimension system, trace and reports are unchanged; a re-used code
  reactivates itself and the newest photo wins. Pickers read `GET /api/products`.
- **ADR-031** The cutting **plan IS the cutting**: recording it consumes the cloth and
  creates the cut pieces in one step — there is no "record actuals" and no cutting
  variance. Entries can be edited or deleted while none of their pieces have been issued
  onward; an edit reverses and re-applies inside one transaction and keeps the document
  number.
- **ADR-032** A job receipt **requires a photo** of the returned goods — every code's
  return is photographed, and the checker refers to it.
- **ADR-033** One job issue can cover several codes/colors, but the system creates **one
  job card per code + color** in a single transaction ("issued together, tracked
  separately"). Cards with no receipts yet can be edited or deleted. The per-dozen cost is
  set at issue on every line.
- **ADR-034** Checking has **one "rejected pieces" entry with a reason dropdown** —
  'missing' is one of the reasons. Internally missing pieces are a terminal write-off plus
  a discrepancy row (they do not physically exist, so they never sit in REJECTED stock);
  the other reasons move pieces to REJECTED.
- **ADR-035** There is **no packing module**. Packing is allotted from the checking row
  ("Pack" button on the passed pieces), the checker is the default packer, and "keep
  aside" is a **labeled bundle** (`pack_issues.kind = 'bundle'`) that can be packed later
  by anyone. Bundle stock carries its original allocations forward so trace still reaches
  the vendor.
- **ADR-036** **Pending dues** is a first-class view (`GET /api/contractors/dues`, the
  Dues page, and a report): job-work cost (received × rate set at issue) minus payments,
  per contractor.
- **ADR-037** Checkers/packers are **paid per dozen like contractors**: the usual rate
  lives on the staff master, is snapshotted onto every check/pack issue (editable per
  batch), and earnings accrue from RESULTS — every checked piece (passed, rejected or
  missing was all work done) and every packed piece. `staff_payments` mirrors
  contractor_payments (dated partial payments, SPAY numbers, admin void). The Pending
  Dues page settles BOTH contractors and staff, and both masters carry a payment-QR
  photo shown when recording a payment. The client's real sizes (HR, PIPE, JUMBO) are
  the seeded defaults.
- **ADR-038** **Phones get cards, not tables.** Operators work on phones, where a wide
  table pushes the quantity and the action button off-screen — an operator simply never
  finds them. Below the `sm` breakpoint every list (`DataTable` and the `MiniTable` used
  by Checking & Packing) renders one stacked label/value card per row with its buttons
  underneath; the table returns on tablets and laptops. Photo/QR links are never bare
  emoji: `ThumbLink` gives each a 36px hit area. Exactly ONE layout is in the DOM
  (`useIsCompact`, a `useSyncExternalStore` over matchMedia) — a CSS-hidden copy still
  doubles every text match for screen readers and tests. Cards carry `role=table/row/cell`
  so a card IS its table row to anything reading the page. Phones get a "Sort by" picker
  since there are no column headings to click.
- **ADR-039** **A payment may only be booked in an office where that person actually
  worked.** Earnings and payments are both office-scoped, so a payment recorded in the
  wrong office settles nothing: the money leaves and the dues stay on the other office's
  page forever. Both payment services now refuse it by name ("Meena has no job work in
  Branch Office"). Advances are still allowed where the work is.
- **ADR-040** **Checkers are paid for pieces they inspected — passed + rejected, never
  missing.** Missing pieces never reached the checker, and paying for them would reward
  declaring goods missing, which also writes stock off. Job-work cost and staff pay both
  round ONCE per line/issue over the total, so the job card, the dues page, the dashboard
  and the reports always show the same number.
- **ADR-041** **A settled job card takes nothing more.** The excess-receipt path exists
  for a contractor handing back more than *pending*, not for reopening a completed card;
  without the guard, choosing the wrong card conjured stock and billed the contractor for
  it. Further goods need a new job card.
- **ADR-042** **PC releases are published to the PUBLIC `bharti-releases` repo, not the
  private source repo.** The install token was the worst part of the deployment: a
  fine-grained PAT had to be created by hand, pasted into the installer, stored in
  `supervisor/config.json` — and when it expired the office simply stopped seeing updates,
  with nothing on screen to say so. A public feed removes the token from installation and
  from update polling entirely; there is now nothing to create and nothing to renew. The
  source stays private. The cost, accepted deliberately: the built app zip is
  world-downloadable. Business data never travels in a release, and the app still requires
  a sign-in, so what leaks is compiled code, not the business.
- **ADR-043** **The office PC installs updates itself, once nobody is working.** Waiting
  for an admin to notice a banner and press a button meant real installs sat versions
  behind. Applying one restarts the server, so it waits for a genuinely quiet moment —
  `auto_update_idle_minutes` (default 3) with no deliberate user request — rather than a
  clock, because offices keep their own hours. Crucially, screens that refresh on a timer
  (dashboard, stock, health, the update check itself) are excluded from "activity" server
  side: counting them would let one browser tab left open on a desk block every future
  update, and the exclusion lives on the server so a tab running the PREVIOUS version's
  code cannot veto the next one. Admin can turn it off (`auto_update`). Every existing
  safeguard still applies: DB backup first, health gate, automatic rollback.
- **ADR-044** **Every release ships the Node runtime it was built against.** The native
  modules (better-sqlite3, sharp) are compiled for one Node ABI, so "install Node 24 first,
  exactly 24" was both a prerequisite the office could get wrong and a whole class of
  confusing `NODE_MODULE_VERSION` boot failures. The release now carries `node/node.exe` —
  literally the interpreter CI built the modules with — the supervisor runs each release
  with its own, and the installer copies one to the root for the supervisor itself. The
  office PC needs nothing pre-installed. Cost: ~55 MB added to each release zip.
- **ADR-045** **The office PC installs with one line, and a release zip is everything it
  needs.** `irm https://github.com/iodex99/bharti-releases/releases/latest/download/install.ps1 | iex`
  — the stable `releases/latest/download/` URL always serves the newest installer. That
  only works if the installer is a single self-sufficient file, so each release zip now
  also carries the supervisor, the service config and WinSW (2.12.0, the 0.6 MB .NET 4.6.1
  build, pinned by version AND sha256 — it runs as a Windows service), and the installer
  no longer needs a copy of this repo. Offline is the same file: `install.cmd` +
  `install.ps1` + the zip in one folder, double-click. The script asks for admin itself.
  Rules `irm | iex` imposes, enforced by `installer-script.test.ts` and the packager:
  **pure ASCII** (PowerShell 5.1 mangles anything else in transit), **never `exit`** (it
  would close the user's own window), **no `$PSScriptRoot`** (empty when run from a
  string). Re-running is the repair/manual-update path, so it must be safe over a live
  install: stage first while the old copy keeps serving; stop it and free locked files;
  copy the database aside (as `pre-update-install-*`, so the Backups screen lists it);
  move the old release aside rather than deleting it; and on ANY failure put back the
  release folder, `current.txt` and the database, then restart unconditionally — a
  supervisor crash-looping on a bad release still reports the service as Running.
  Rehearsed end to end, including a deliberately broken upgrade.
- **ADR-046** **Rejected pieces go straight back to the contractor; missing pieces are
  deducted from them.** (Client decision, 2026-11-26.) When a checker rejects pieces from a
  contractor's batch they move CHECKING → WIP on the very job line they came from (ref
  `check_reject` — the immutable ref_type CHECK allows no new types, and the pair still
  nets to zero), the card reopens, and the contractor owes them again. Every reason goes
  back, no per-rejection decision for the operator. Opening-stock batches have no
  contractor, so their rejects still go to REJECTED. Missing pieces stay a terminal
  write-off and are ALSO deducted from the contractor. Recorded per (check result,
  reason) in `contractor_adjustments` (migration 006); money is never stored: a job
  line's payable = (stitched − rework − missing) × line rate ÷ 12, rounded once per line,
  computed in ONE place (`jobAccounts.service`) for the job card, dues, analytics,
  dashboard and statements. Fixed pieces come back through a normal receipt and are paid
  once they pass — a piece is paid exactly once. Sent-back rejections are recorded as
  resolved discrepancies (handled, not an open alert); missing stays unresolved.
- **ADR-047** **Every contractor, checker and packer has a ledger, and the PDF statement
  is generated from the same object.** `statements.service` builds work credited,
  deductions and payments with a running balance, an opening balance for a period, and a
  per-job/per-batch breakdown that shows how the amount was derived. Each event's amount
  is the change in the rounded running total of its line (telescoping), so the statement
  equals the dues figure to the paisa while every row still shows its own money. PDFs use
  pdf-lib with built-in Helvetica (pure JS, nothing to install on the office PC); text
  outside WinAnsi becomes "?" and ₹ becomes "Rs." rather than failing. Phones get a
  Share button (Web Share with the file) so the statement goes straight to WhatsApp.
- **ADR-048** **Edit is offered on every list; what can change depends on what came
  after.** Everything is editable while nothing downstream depends on it; after that only
  dates, rates, photos and notes (money re-prices from the rate — it is never stored).
  Stock-moving edits post a reversal plus a fresh take in the same transaction (purchases
  and opening balances post the difference as adjustment in/out), so the ledger stays
  append-only and voids after an edit restore exactly the net taken. Payment edits are
  admin-only (money out, like a void); dispatch edits are admin-only like dispatches.
- **ADR-049** **Phone-first UI conventions.** A bottom tab bar (Home · Jobs · Checking ·
  Dues · Menu) below `lg`; 44px tap targets and 16px inputs below `sm` (iOS zooms into
  smaller fields); one-tap status chips with counts on every list, with the dropdowns and
  dates folded behind one "Filters" button on phones; photos open in an in-app viewer
  (`PhotoThumb` / `ThumbLink`) instead of a new tab; Checking & Packing is four tabs (To
  check · Checking · Packing · Packed); recording a check result packs the passed pieces
  by the checker in the same step by default ("pack now"); the Contractors page became a
  tab of Pending Dues (`/contractors` redirects).
- **ADR-050** **Reference photos live in the list, and phones can shoot them directly.**
  Lists recognise goods by sight: `DataTable`/`MiniTable` take `photos(row)` and render
  them as one big thumbnail at the left of each phone card (others small beneath) or a
  first Photo column on laptops; a row without a photo keeps an empty frame so the text
  stays aligned. Inline thumbnails inside item columns are no longer used for lists.
  The product photo is the code's `models.image_path`, so every stage shows the same
  picture. `ImageInput` keeps ONE hidden file input and sets/clears `capture=environment`
  at click time (Take photo vs From gallery) — touch devices only — and scales photos
  over 1.5 MB to 2000px JPEG in the browser before upload (the server still re-encodes
  to 1600px webp); any failure uploads the original.
- **ADR-051** **Each size of a cloth roll has its own code, fixed by the first cutting of
  that size; cutting happens in one window that starts from the cloth photos.** (Revised
  the same day: v1.0.29 had one code per roll — the owner clarified that HR, PIPE and
  JUMBO of one cloth carry different codes.) The cutting window shows a strip of photo
  tiles of the RAW lots with cloth left (purchase photo; used-up rolls are simply absent)
  and the size lines below. `clothSizes(roll)` = every size cut from the roll, with the
  code of its EARLIEST non-deleted cutting and the cloth per piece / pieces across of its
  LATEST; a later cutting of that size with another code → 409; an edit ignores its own
  batch, so a size's only cutting may still be re-coded; deleting all cuttings frees the
  roll. A roll cut before opens with one line per remembered size (code locked, geometry
  filled, pieces blank); lines left without pieces are not sent. New codes take the
  purchase photo automatically; existing codes keep theirs; a photo box is shown only for
  a roll without a purchase photo.
- **ADR-052** **Receiving goods needs no photo** (supersedes ADR-032). The code's photo —
  the cloth photo from the purchase — identifies returned goods on the receive form and
  in checking; `imagePath` on receipts is optional and old receipt photos are kept.
- **ADR-057** **One short menu** (owner, 2026-12-05: "most of the work is done from the
  Work Register — remove the other things and simplify the whole app"). The menu is one list
  without sections: Home, Cloth Bought, Cutting, Work Register, Payments Due, Stock, (Goods
  Sent Out, Reports — owner/Admin), Names & lists, More. The rarely used screens are folded
  onto two plain hub pages (`/lists`, `/more`, client/src/pages/HubPage.tsx): the five
  lists, and history / corrections / settings (admin-only items filtered by role). Nothing
  is deleted — every route still works (links, alerts, the register's ⋯ corrections). The
  Contractors list is titled "Job Workers", matching the register.
- **ADR-056** **The Work Register: everything after cutting in one Excel-style sheet**
  (owner, 2026-12-02). Purchase and cutting stay as they are; giving out, receiving,
  checking and packing are entered in ONE register. One box = one job card (contractor +
  code + color, owner's choice), one line per size, running totals Given · Back · Defects ·
  OK · Packed; the box turns green when with-contractor, to-check and to-pack are all zero
  (owner's choice: green only after packing). Checker/packer still recorded (pre-filled
  with the box's last checker; packer = checker) so staff pay keeps working. Quantities
  typed register-style: `10` = 10 dz, `10-6` = 10 dz 6 pc, `8pc`; a dot is refused
  (2.5 could mean ½ dz or 5 pc) — `parseQtyText` in shared/units.ts; phones get a number
  pad with a "+ pieces" key (no dash on phone keyboards). Each cell sends the NEW TOTAL
  and the server records the difference (idempotent: a double tap or retry is a no-op;
  totals only go up — corrections stay with the Admin on the detailed records). No new
  tables or ledger rules: sheet.service composes createReceipt / createCheckIssue +
  recordCheckResult / createPackIssue + recordPackResult / editJobCard inside one
  transaction, so FIFO, rework-to-contractor (ADR-046), missing deductions, staff pay
  snapshots and traceability are unchanged. Go-live CHECKING/PACKING opening lots get a
  box each. Laptop = spreadsheet (arrows/Enter/Esc; the "fill in all" button lives in a
  bar above the sheet, never in a cell, so a click or double-click can't record anything);
  phone = one card per box with five big tiles per size. Job Records / Checking Records
  stay as the detail screens (corrections, bundles, history).
  **Revised 2026-12-03 (owner: "it should look like excel only, very plain and simple"):**
  the register is ONE plain spreadsheet on every screen — gridlines, grey header, a row
  per size (contractor, code, colour, size repeated per row), Excel's "Good" green
  (#C6EFCE / #006100) on a finished row, a formula bar with "Fill in all" on laptops;
  no cards, chips or emoji. Phones get the same sheet (sideways scroll, first column
  pinned); tapping a cell opens a plain total editor (now / waiting / new total + number
  pad). Filters are a Show select (Pending / Done / All); cut goods are a small table.
  The scroller is `relative` so absolutely-positioned bits (sr-only labels) cannot escape
  its clip and make a phone zoom the page out.
  **Revised again 2026-12-05 (owner's handwritten note):** the register is JOB WORKER
  BY JOB WORKER — pick the worker in a dropdown, see only their rows (owner's choice).
  Give out starts by picking the cloth from the purchase photos, then size (dropdown) +
  qty rows and the allotment date (asked, then kept out of the sheet). Columns: Qty ·
  Recd · Defect · Packed. Recd and Defect are entered TOGETHER with the receive date
  (`POST /api/sheet/receive`): the receipt and its checking in one transaction —
  defects as typed (rework/missing as before), the REST passes automatically (owner's
  choice: "OK is automatic, Packed stays"); `baseBackPcs` (the total the screen showed)
  makes a repeat save a no-op. Packed is its own small window (date, qty, packer). Each
  number opens a small plain window instead of in-cell typing, so every entry carries
  its own date.
  **Same day, refined:** three steps — all job workers' names → that worker's cloths
  (photo tiles, + Give a new cloth) → ONE GRID PER JOB with Rate/dz · Allotted ·
  Received · Defects · Packed · Checked by · Packed by; the grid (and its tile) turns
  green when complete. Dates: today pre-filled, changeable, always present (owner's
  choice), hidden in the grid. Checker and packer are separate (usually the same
  person) and each entry carries their rate per dozen (`checkRatePaisePerDozen` on
  receive, `packRatePaisePerDozen` on pack), pre-filled from their last rate on that size,
  else their usual rate. The sheet's lines carry checkerName/packerName and last rates.
  **Final shape (owner: "grid view … boxes like calendar blocks"; "only 3 parts: allotment
  on top, below split into 2 — received and defects"):** step 2 = one tile per CLOTH
  (code + colour) of that worker; step 3 = that worker's jobs on the cloth as equal BLOCKS
  in a calendar-like grid, one block per job card: Allotted (per size) on top, Received |
  Defects below. Packing moved INTO the receive window (`packStaffId` +
  `packRatePaisePerDozen` on POST /api/sheet/receive): the good pieces are checked and
  packed in the same transaction (bundles kept aside are left alone), so a block is green
  once everything is back and defects have come back fixed. Leftover checked-unpacked
  pieces (older entries) are packed from the block's ⋯.
  **Then (owner):** tapping a job worker opens ALL their jobs as blocks at once (no cloth
  step) — "+ Give a new cloth" always first, then newest jobs first, older after; each
  block carries its cloth's photo, code · colour and job number.
  **Details (owner: checking/packing details "shown in a simpler way"):** every block has a
  Details button — the job's totals and one plain row per event (date, size, what happened,
  qty, who + rate), read from the documents by `GET /api/sheet/history/:key`; on a phone
  one bordered row per event. A job stays open until rework comes back fixed; missing
  pieces never hold it open (deducted from pay).
- **ADR-055** **Made for older, non-technical users** (owner, 2026-12-01: "the users are
  old and don't have a great sense of technology"). Home is a grid of big task buttons in
  the order goods move (Cloth Bought → Cutting → Contractor Work → Checking & Packing →
  Goods Sent Out → Payments Due → Stock), each with a short plain status ("27dz to do",
  "6 late"); alerts show the top 3 with "Show all"; KPI tiles and charts fold into "How
  the business is doing" (open by default only for the owner). Plain names everywhere,
  identical in the menu, Home and page titles (Purchases → Cloth Bought, Job Work →
  Contractor Work, Dispatches → Goods Sent Out, Pending Dues → Payments Due, Inventory →
  Stock, Discrepancies → Short / Extra Pieces, Traceability → Find a Batch, Vendors →
  Cloth Sellers, Opening Balances → Opening Stock, Audit log → Who Changed What, System
  Health → App Health). Root font 112.5% (18px; all Tailwind sizes are rem so everything
  grows together), no fixed-px tiny text, lightest text grey darkened to gray-500, inputs
  and labels a size up, buttons 48px on phones, a labelled "✕ Close" on every window,
  phone cards in normal-case labels and `cardHide` to drop empty lines; a window's
  full-width submit button is `position: sticky` at the bottom (`[data-modal]` rule in
  index.css) and date/pay pairs stack below `sm`. Routes, API and data unchanged.
- **ADR-054** **One window, fewest entries** (owner's standing rule, 2026-12-01). Screens are
  single pages, not tabs: Checking & Packing stacks To check → Checking → Packing (only
  non-empty sections; "All caught up" when idle) with the Packed register and full history
  folded at the bottom; Pending Dues shows the total and who is owed first, with contractor
  scorecards, all staff and payments folded below; cutting is one window (ADR-051). Every
  form pre-fills what it can: the checking result's Passed = everything not rejected (an
  all-good result is one tap; typing switches it to manual for partial checks), cutting
  remembers each roll's sizes, the checker issue fills quantity/date/pay.
- **ADR-053** **Updates install as soon as they are found** (revises ADR-043's quiet
  wait). The office was never quiet for 3 minutes and stayed on v1.0.28. New setting
  `auto_update_wait_minutes` (default 0; the old `auto_update_idle_minutes` is retired so
  a stored 3 no longer applies). Feed checks reach GitHub at most once per 55 s however
  many screens poll (anonymous API = 60/hour per IP, often shared by an ISP), and fall
  back to the github.com `releases/latest` redirect + fixed asset URLs when the API
  refuses. A version whose update was rolled back is not auto-retried (newer ones are).
