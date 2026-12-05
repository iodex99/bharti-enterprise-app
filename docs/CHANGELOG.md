# Changelog

Newest first. Every meaningful change gets a line. CI release notes are generated from
commit messages; this file is the human-curated history.

## Unreleased

- 2026-12-05 — **One short menu.** Home, Cloth Bought, Cutting, Work Register, Payments
  Due, Stock (+ Goods Sent Out and Reports for owner/Admin), Names & lists, More. The
  five lists are on one Names & lists page; Short / Extra Pieces, Find a Batch, Job
  Records, Checking Records and the Admin settings are on one More page. Contractors are
  called Job Workers everywhere. Nothing removed — every screen is still one tap away.
  ADR-057.
- 2026-12-05 — **Details on every register block.** One plain list of everything that
  happened on the job — given, received, checked OK, defects and why, missing, packed —
  with dates, who checked/packed and their rates, and the job's totals on top. New
  `GET /api/sheet/history/:key`.
- 2026-12-05 — **Work Register: a job worker opens straight on all their jobs.** No cloth
  step: "Give a new cloth" is always the first block, then the newest jobs, older ones
  after; each block shows its cloth photo, code · colour and job number.
- 2026-12-05 — **Work Register blocks.** After picking the job worker and the cloth, the
  work is shown as calendar-like blocks, one per job: Allotted on top, Received and
  Defects side by side below; the block turns green when everything is back and defects
  are fixed. The receive window also asks who packed (and their rate) — good pieces are
  checked and packed in the same save. Names, rates and dates stay out of the blocks.
- 2026-12-05 — **Work Register: job workers → cloth → one grid per job.** The register
  opens on all the job workers' names; tap one to see their cloths as photos (+ Give a
  new cloth); tap a cloth for that job's grid: Rate/dz · Allotted · Received · Defects ·
  Packed · Checked by · Packed by. The grid turns green when complete, stays open until
  then (defects included). Every entry asks for its date (today filled in), hidden in
  the grid. Checker and packer each with their own rate per dozen on every entry.
- 2026-12-05 — **Work Register by job worker (owner's note).** Pick the job worker at
  the top and see only their sheet: Qty · Recd · Defect · Packed per size, plain Excel,
  green when done. Give out starts from the cloth's purchase photo, then size dropdown +
  qty and the allotment date (kept out of the sheet). Recd and Defect are entered
  together with the receive date; the rest counts as OK by itself. Packed has its own
  small window with a date. New `POST /api/sheet/receive`. ADR-056 (revised).
- 2026-12-03 — **The Work Register now looks like plain Excel.** One sheet on laptop and
  phone: gridlines, a grey header, a row per size, the row turns light green (Excel's
  "Good" style) when done. Laptop: type the new total, Enter; "Fill in all" in the bar
  above. Phone: same sheet, slide sideways, tap a cell for a plain number pad. Show:
  Pending / Done / All. No cards, coloured chips or emoji. ADR-056 (revised).
- 2026-12-02 — **Work Register: everything after cutting in one sheet.** Cut goods wait
  under "Cut and ready to give out"; giving them to a contractor makes a box (contractor
  + code + colour) with a line per size and the running totals Given · Back · Defects ·
  OK · Packed. The box turns green when everything has come back, been checked and
  packed. Laptop: a spreadsheet — type the new total (`10`, `10-6`), Enter saves; "Fill
  in all" in the bar above. Phone: big tiles per size and a number pad with "+ pieces".
  Defects ask what was wrong and go back to the contractor; more back than given asks
  why; checker/packer pre-filled. Each save sends the new total, so a double tap counts
  nothing twice. Job Records / Checking Records remain for detail and corrections.
  Menu: Work Register replaces Contractor Work and Checking & Packing; phone bar: Home ·
  Cutting · Register · Payments · Menu; alerts open the register. ADR-056.
- 2026-12-01 — **Pages never slide sideways on a phone.** The checking result line
  (passed / rejected / rework) refused to wrap, so with bigger text a phone page grew wider
  than the screen: the phone zoomed out, the page could be dragged sideways and taps landed
  off target. It wraps now, and the page as a whole can no longer get wider than the
  screen (`html { overflow-x: hidden }`, `body { overflow-x: clip }`). ADR-055.
- 2026-12-01 — **The main button of every window stays in sight.** With bigger text some
  windows are taller than a phone screen; their Save/Issue/Pack button is now pinned to the
  bottom while the form scrolls under it, and a not-yet-ready main button is solid light
  purple (not see-through). ADR-055.
- 2026-12-01 — On phones the date and pay boxes in the checking, packing, cutting and
  payment windows sit one under the other (full width) instead of squeezed side by side —
  no wrapped labels, and the main button can't be covered by the date box. ADR-055.
- 2026-12-01 — **Made for older users.** Home is now big buttons for each job of work
  (Cloth Bought, Cutting, Contractor Work, Checking & Packing, Goods Sent Out, Payments
  Due, Stock), each saying what is waiting; "Needs attention" shows the top 3; numbers
  and charts fold away at the bottom. Plain names in the menu, Home and page titles
  (Cloth Bought, Contractor Work, Goods Sent Out, Payments Due, Stock, Short / Extra
  Pieces, Find a Batch, Cloth Sellers, Opening Stock, Who Changed What, App Health).
  Everything a size bigger (18px text), darker grey hints, 48px buttons, a labelled
  "✕ Close" on every window, bigger bottom bar (Home · Contractors · Checking ·
  Payments · Menu), phone cards without empty lines or CAPITAL labels. ADR-055.
- 2026-12-01 — **One window instead of tabs; fewer entries.** Checking & Packing is a
  single page listing only what needs doing (To check → Checking → Packing; empty parts
  hidden; "All caught up" when idle), with the Packed register and full history folded
  at the bottom; checked-but-unpacked goods are packed from the Checking list (the
  separate "ready to pack" list is gone). Pending Dues is one page: who is owed first,
  contractor scorecards / all staff / payments folded below. The checking result's
  Passed fills itself in as everything not rejected, so an all-good batch is one tap.
  Old `?tab=` links scroll to / open their section. ADR-054.
- 2026-12-01 — **Updates install straight away; each size of a cloth has its own code;
  cutting in one window.** Auto-update: no 3-minute quiet wait any more (new setting
  `auto_update_wait_minutes`, default 0 — the old `auto_update_idle_minutes` is retired so
  a saved 3 no longer holds updates back); the server asks GitHub at most once a minute
  however many screens poll (every open screen used to ask, burning GitHub's 60-per-hour
  anonymous limit within minutes); when the API refuses, the release is found through the
  plain github.com redirect (no API limit); a version the supervisor rolled back is not
  retried every minute. Cutting: HR / PIPE / JUMBO of one roll each get their OWN code,
  typed the first time that size is cut from the roll and locked after (replaces the
  one-code-per-roll rule of v1.0.29); the form is one window — cloth photo strip on top,
  sizes below, pre-filled for a roll cut before; a size left without pieces is skipped;
  new codes take the purchase photo automatically (a photo box appears only for a roll
  without one). `GET /api/cutting/cloth-sizes` replaces `cloth-code`; raw lots carry
  `cutCodes`. ADR-051 (revised), ADR-053.
- 2026-12-01 — New cutting: after tapping a roll, a banner says what to do — *Cut before as
  code X* (sizes, cloth per piece, pieces across filled in; enter the pieces) or *First
  cutting of this cloth* (type the code and every size's details). ADR-051.
- 2026-12-01 — **Cutting starts from the cloth photos; a cut roll keeps its code and its
  sizes; receiving goods needs no photo.** + New cutting opens on photo tiles of every
  roll still in stock (the purchase photo, colour, length left, width; used-up rolls drop
  out). A roll's first cutting types its code number — one code per cloth, entered once —
  and every later cutting of that roll shows it locked (🔒 on the tile and the form) and
  starts with its sizes, cloth per piece and pieces across filled in, so only the pieces
  are typed. The product photo defaults to the cloth's purchase photo. Server enforces it:
  mixed codes in one cutting → 400, a different code on a cut roll → 409; deleting every
  cutting of a roll frees it. New `GET /api/cutting/cloth-code`; raw lots carry
  `fixedCode`. Receiving goods no longer asks for a photo — the code's photo is shown
  instead (receipt `imagePath` optional; old receipt photos kept). ADR-051, ADR-052.
- 2026-12-01 — **Take a photo with the camera, and reference photos in every list.**
  On a phone every photo box now offers **Take photo** (opens the rear camera directly)
  and **From gallery**; big camera shots are scaled down in the browser before upload
  (quicker on mobile data, never over the 10 MB cap). `DataTable` and `MiniTable` take a
  `photos` prop: a big thumbnail at the left of each phone card, a Photo column first on
  laptops. Wired into Cutting (every size-code's photo, not just the first), Jobs, all four
  Checking & Packing tabs (product + returned-goods photo; the packing tables had none),
  Dispatches, Purchases, Inventory (raw cloth shows the purchase photo), Discrepancies,
  Opening balances and the ledger's per-job/batch breakdown. Server: `imagePath` added to
  raw lots, discrepancies, statement entries/breakdown; `modelImagePath` to opening
  balances and job-line accounts (read-only query additions, no migration). ADR-050.

- 2026-11-26 — **Rework back to the contractor, a ledger + PDF statement for everyone,
  Edit on every list, a Packed register, and a phone-first pass over the whole UI.**
  Rejected pieces now go straight back to the contractor who stitched them (the job card
  reopens) and come off their dues until the fixed pieces pass; missing pieces are deducted
  from the contractor (ADR-046, migration 006). Every contractor, checker and packer has a
  ledger — work, deductions, payments, running balance and a "how this is worked out"
  breakdown — with Download / Share PDF statements (ADR-047, pdf-lib). Edit is now on
  purchases (full edit while the cloth is uncut), job cards (rates/date/notes after goods
  came back), receipts (date/photo/notes), check and pack issues, payments (admin),
  dispatches (admin) and opening balances — all through the ledger (ADR-048). Checking &
  Packing is four tabs with a new **Packed** register and a one-step "pack now"; the
  Contractors page moved under Pending Dues. Phones get a bottom tab bar, bigger tap
  targets, one-tap status chips with counts on every list, filters folded behind one
  button, photo thumbnails that open in-app, and "All pending / All passed / All packed"
  shortcuts (ADR-049). Also: the WIP self-check now accounts for excess receipts.

- 2026-10-04 — **Automatic-update controls, a backup-folder hint that works, and a
  proxy-safe sign-in check.** System Health gains an *Automatic updates* card (on/off and
  the quiet period) — the docs already promised it, but only the server settings existed.
  The Backups page suggested `G:\My Drive\…`; the app runs as a Windows service, which
  cannot see Google Drive's per-user `G:` drive, so it now suggests a plain `C:\BhartiCloud`
  synced via Drive's *Folders from your computer*. The CSRF origin check also accepts
  `X-Forwarded-Host`, so sign-in keeps working through `tailscale serve` should the proxy
  rewrite `Host` (cross-site pages still cannot forge it; tests cover both directions).
  INSTALL_CLIENT.md: Tailscale `--unattended` (else it drops off at the Windows login
  screen) and *Disable key expiry* (else the PC leaves the network after 180 days), a
  Tailscale-only Google account, and step-by-step Google Drive backup setup.

- 2026-10-04 — **Fix: the one-line install failed its own checksum check on the first
  real PC** ("checksums.txt does not list bharti-app-v1.0.24.zip"). In Windows PowerShell
  5.1, `Invoke-WebRequest` returns `.Content` as a byte array for octet-stream downloads,
  and `[string]` of that is `"50 56 100 …"` — so the file name was never found and the
  install refused, correctly, to continue. The installer now saves `checksums.txt` to disk
  and reads it as text, and removes the downloaded zip if a run fails. This was the one
  path the earlier rehearsal could not cover while the feed was empty; it has now been
  rehearsed against the live feed (download → verified → installed → healthy), and a test
  forbids reading `.Content` again.

- 2026-10-04 — **True one-line install** (ADR-045). On the office PC, in any PowerShell
  window:
  `irm https://github.com/iodex99/bharti-releases/releases/latest/download/install.ps1 | iex`.
  No copy of this repository is needed any more: each release zip now also carries the
  supervisor, the service config and WinSW (2.12.0, the 0.6 MB .NET 4.6.1 build, pinned by
  version and sha256), and `install.ps1` / `install.cmd` are published as release assets.
  Offline: those two plus the zip in one folder, double-click `install.cmd`. The installer
  asks for admin rights itself, verifies the download's checksum, adds a desktop shortcut,
  and shows the first-run username and password cleanly (previously garbled: PowerShell
  5.1 read the app's UTF-8 file as ANSI).

  **Re-running is now genuinely safe on a live install** — it is the repair and manual
  upgrade path. A rehearsal of the previous installer found it deleted the *running*
  version's folder in place, so a failure part-way left the office on a half-deleted
  release. Now it stages while the old copy keeps serving, stops it and frees locked
  files, takes a database safety copy (`data\backups\pre-update-install-*`, listed on the
  Backups screen), moves the old release aside, and on any failure restores the release
  folder, `current.txt` and the database and restarts the service unconditionally (a
  supervisor crash-looping on a bad release still reports Running). Rehearsed end to end:
  fresh offline install; re-install over a live, in-use copy with data surviving; and an
  upgrade to a deliberately broken release that rolled back with data intact. Only the
  Windows service registration itself could not be exercised without admin rights.

  `scripts/install-service.ps1` is replaced by `scripts/install.ps1`. New
  `installer-script.test.ts` and a packager check enforce what `irm | iex` needs: pure
  ASCII, never `exit`, no `$PSScriptRoot`. 667 tests.

  Still blocked on one setting: the source repo has no `RELEASES_REPO_TOKEN`, so CI has
  been publishing to itself and the public feed is empty — see INSTALL_CLIENT.md §1.1.

- 2026-09-12 — **One-command install, and the office PC now updates itself**
  (ADR-042…044).

  **Install is one line.** No prerequisites at all: every release now ships the Node
  runtime its native modules were compiled against (`node/node.exe`), the supervisor runs
  each version with its own interpreter, and the installer copies one to the root for
  itself. That deletes the "install Node 24, exactly 24" step *and* the
  `NODE_MODULE_VERSION` boot failures that followed when someone installed 22 or 26.
  PC releases moved to the **public** `bharti-releases` feed, so there is no token to
  create at install and none to expire silently later. Offline installs are one command
  too (`-ZipPath`), replacing the twenty-line manual sequence. The installer now reads
  the version out of the release itself (so `releases\<v>` and `current.txt` cannot
  disagree — the classic manual-install failure), keeps existing config on re-run, and
  waits for `/api/system/health` before reporting success. Release zip: ~70 MB.

  **Updates apply themselves.** Polling went from every 15 minutes to every minute, and
  a new version is applied automatically once nobody has worked for a few minutes,
  instead of waiting for an admin to notice a banner and press a button — a push now
  reaches the office in 6–10 minutes, nearly all of it CI. Applying one restarts the
  server, so "quiet" is measured from real user requests. Screens that refresh on a timer
  (dashboard, stock, health, the update check) are excluded server-side, because
  otherwise one browser tab left open on a desk would block every future update — and
  server-side so that a tab running the *previous* version cannot veto the next one.
  Admin → System Health can turn it off or change the quiet period. All the existing
  safeguards still apply: DB backup first, health gate, automatic rollback.

  Also: the PC updater now selects the `bharti-app-*.zip` asset by name, since the PC and
  dormant Android lines share one releases repo and "first zip wins" would have had the
  office server download an Android web bundle.

  14 new tests (662 total), covering the asset-selection guard and — the one that keeps
  the feature honest — that background polls do not count as user activity.

- 2026-09-12 — **New `docs/INSTALL_CLIENT.md`: step-by-step client installation guide.**
  Written for whoever installs the system at the office (not for someone who knows this
  codebase): pre-visit checklist, two install paths — **A online** via `install-service.ps1`
  + GitHub Releases, **B offline** from a USB stick with the zip built by
  `package-release.mjs` — then first sign-in, Tailscale remote access, business setup
  (offices → users → masters → opening balances), backups, PC migration, a symptom-based
  troubleshooting table and a 19-point go-live checklist.

  Adds practical items the reference docs did not carry: disabling sleep/hibernate on the
  office PC (a sleeping server is the most likely "system is down" call), the native-module
  rule that the **build-time Node major must equal the office PC's** (or boot fails with
  `NODE_MODULE_VERSION`), the `current.txt`-must-match-`releases\<v>` trap in a manual
  install, and an optional LAN firewall rule for in-office desktops.

  Also corrects `DEPLOYMENT.md`, whose banner still announced the Android app as the
  shipped product — contradicting ADR-027 and `release.yml`. Part 1 is now labelled
  dormant and Part 2 is identified as the shipped deployment.

- 2026-07-27 — **Full-system audit: phone-first lists, and nine defects found and fixed**
  (ADR-038…041). The whole system was walked end to end — every login, every permission,
  every workflow — with two independent audits and ~250 new automated checks.

  **Made for phones** (ADR-038): every list becomes stacked cards below tablet width.
  This was not cosmetic — on a 360px screen the "Issue to checker" button and the
  waiting quantity were *off the right edge*, so an operator on a phone could not see
  the work waiting for them. Photo/QR links went from 19px to a 36px finger target, and
  the header no longer squashes the logo. Verified on 360/390/768px: no page scrolls
  sideways and every modal fits.

  **Cutting**: the cloth-batch dropdown no longer lists RM- batch numbers — a roll is
  chosen by *colour, yards left and width*, which is how the cutter recognises it.

  **Money and data-integrity fixes:**
  - A payment booked in the wrong office used to be accepted and then settle nothing —
    the money left and the dues stayed forever. Now refused by name (ADR-039).
  - Checkers were paid for pieces they reported *missing* — pieces that never reached
    them, which also rewarded writing stock off. Pay now follows what was inspected
    (ADR-040).
  - The job card, dues page, dashboard and reports could disagree by a paise or two on
    split deliveries; all four now round the same way (ADR-040).
  - A **fully settled job card** still accepted more goods, inflating the contractor's
    bill with stock from nowhere (ADR-041).
  - Rejections with two reasons wrote **one** discrepancy blaming the first reason for
    everything ("14 pcs damage" when 10 were colour defects). One row per reason now.
  - Traceability and discrepancy-resolve were **not office-scoped** — a branch operator
    could walk head office's finished goods back to the vendor, and an admin could
    resolve another office's discrepancy. Both fixed and covered by a new isolation
    suite.
  - Voiding anything the ledger refused reported *"Invalid request body"* instead of the
    real reason ("60 pcs have already moved on").
  - A voided job card left its FIFO allocations behind; SQLite recycles row ids, so a
    later cutting edit could silently inherit them.
  - A bundle emptied and then given pieces back (child void) was stuck "completed" and
    could never be packed again.
  - The purchase trace still printed cloth in **metres** from the retired column.

  **Test coverage**: RBAC matrix 92 → 376 assertions (it could not even express PUT or
  DELETE before, and covered 23 of ~126 routes); new `office-isolation` suite (16) that
  attacks every read and write across the office boundary; new `workflow-integrity`
  suite (10). 648 unit/integration + 51 E2E green.

- 2026-07-25 — **Checker/packer pay, payment QR codes, dues settled in place, and the
  client's real sizes** (ADR-037, migration 005):
  - Checkers & Packers carry a **rate per dozen** on their master; it fills in (editable)
    when a batch is allotted for checking or packing, and their pay accrues from the
    recorded results.
  - **Pending Dues now settles everyone**: contractors AND checkers/packers, each row
    with a **Record payment** button — part-payments with their date are the normal
    case; the balance stays pending. Payments can be voided by the admin.
  - Contractor and staff masters take a **payment QR code photo**, shown in the dues
    rows and inside the payment dialog.
  - New `staff-dues` report; `/api/staff` routes (dues/analytics/payments).
  - Seed + demo data rebuilt around the client's default sizes **HR, PIPE, JUMBO**,
    with staff rates, QR images and part-paid staff dues in the demo story.

- 2026-07-24 — **Fix: entering demo mode now migrates an existing demo database first.**
  A demo db built by an older app version is missing the newer tables; swapping onto it
  un-migrated made every request fail (found when the E2E server reused a pre-v2 demo db
  — the same thing would happen on a real install after any update). Regression test
  rolls a migration back and proves re-enter heals it. The E2E server also wipes the
  demo sibling directory now, so suite runs are hermetic.

- 2026-07-24 — **Back to the central-PC web app, now multi-office, and the workflow
  reworked end to end** (ADR-027…036). The client runs the system on one office computer
  again; operators enter data from browsers. What changed in the business flow:
  - **Offices**: the admin configures offices in the app; each office's documents, stock
    and numbering stay separate (`BR-RM-0001` style prefixes for offices after the
    first); operators are pinned to one office, admin/owner switch from the top bar and
    create logins per office.
  - **Yards + width**: cloth is bought in yards (1 yd = 36") with its width; cutting
    works out cloth as strips across the width (`ceil(pcs ÷ across) × inches/pc`).
  - **The code number is given at cutting**: no Models master — the code is typed beside
    each size (with the product photo) and that "size-code" (e.g. `315-XS`) follows the
    goods everywhere.
  - **Cutting is final**: the entry consumes cloth and creates pieces in one step (no
    "record actuals"); entries can be edited/deleted until pieces are issued onward.
  - **Job work**: per-dozen cost set at issue; multi-code issues split into one card per
    code + color; unstarted cards can be edited/deleted; receipts REQUIRE a photo of the
    returned goods.
  - **Checking**: one "rejected pieces" entry with a reason dropdown — 'missing' is a
    reason, not a separate box.
  - **Packing folded into checking**: a Pack button on the checked row; the checker packs
    their own goods by default; "keep aside" is a labeled bundle packed later.
  - **Pending dues**: a dedicated view + report of what each contractor is owed.
  Android/local runtime is dormant (ADR-027): PC releases build on every push again
  (1.0.x), the Android workflow is manual-only, and the app-mode E2E project was removed.

- 2026-07-23 — **The system is now an Android app.** Everything runs on one device: the
  screens, the business rules and the database, with no server and no network (the
  internet is used only to look for updates). The server was not rewritten — the same
  route and service files are compiled into a Web Worker where `express` and the Node
  builtins resolve to small shims, so one implementation of the business rules stays
  covered by one test suite (ADR-021/023). Storage is **SQLite compiled to WebAssembly on
  OPFS** (ADR-022), and **photos moved into the database** (migration 003) so one file is
  the whole business — which is what backup, restore and moving to a new device depend on
  (ADR-024).

  **Updates are one tap.** A push to `main` publishes a release; the installed app checks
  every 30 minutes, and the Admin taps *Update now*: the new bundle is downloaded,
  checksum-verified, checked for completeness, swapped in, and the app restarts itself —
  Android installs nothing and the user confirms nothing. **Business data is never part of
  an update** (it lives in storage the swap cannot reach) and a safety copy is taken first
  anyway; a bundle that fails to start twice is rolled back automatically, with a notice
  that stays until someone acknowledges it (ADR-025/026). When the native shell itself
  changes, the app says the app file must be installed rather than pretending otherwise.

  Backups export the whole business to Android's share sheet (Google Drive in one tap),
  restore accepts it back on a new device, and demo mode still works as a second database.
  New: `android-release.yml` (gated on the full suite) publishing bundle + APK + manifest,
  the `app` E2E project running the real bundle in Chromium — including the update drill
  with damaged, incomplete and non-starting releases — and unit tests pinning the shims
  against the real Node modules.

  Follow-ups from the first CI run: switching demo mode fired **two** navigations to
  /login (a router navigation *and* a full reload), which raced each other — now a single
  page load, which is what "everything cached belongs to the old database" actually calls
  for. Releases moved to the **1.1.x** line and the PC pipeline became manual-only:
  running both on every push raced for version tags and, worse, whichever finished last
  became `releases/latest` — the feed installed apps read — where a PC zip has no
  Android manifest and looks like a broken release to every device.

- 2026-07-23 — Six workflow corrections from the owner's real process (migration 002):
  **(1)** the model is now decided at CUTTING — purchases are just vendor + color +
  meters (a hidden RAW-CLOTH bookkeeping model fills the old columns; RAW stock, reports
  and traceability show color/vendor); **(2)** cutting plans enter cloth per piece in
  INCHES plus how many pieces fit across the width — the app computes the cloth needed
  and shows what will be left, refusing over-consumption; **(3)** cutting plans can be
  EDITED and DELETED while still planned (cloth restored, doc number kept);
  **(4)** goods a contractor claims to return now sit in **Pending for checking** —
  checker allotment names the specific received batch, so the contractor ↔ checker
  mapping is explicit, jobs show an "Awaiting check" column, and missing/rejected pieces
  are attributed to the contractor's batch; **(5)** receipts can carry a **photo** of the
  returned goods, visible wherever the batch appears; **(6)** checkers & packers no
  longer have fixed roles — any staff member can do either job (role dropdown removed) —
  and quantities follow the registers' ink colors: **blue = issued out, red = received
  in**. (ADR-016…020.)

- 2026-07-22 — One-file migration to a new computer: a **complete backup** bundles the
  database AND every uploaded photo into one `.zip` (Backups → *Download complete backup*,
  or *Send to Google Drive*). A safe **in-app Restore** replaces all data atomically — it
  copies the current data aside, swaps in the backup, re-checks integrity and rolls back
  automatically on any failure, then signs everyone out to re-authenticate against the
  restored data. Restore refuses a backup from a newer app version, and is blocked in demo
  mode. A **first-run setup wizard** now greets a brand-new install: *start fresh* or
  *move from another computer*. (adm-zip added; ADR-014/015.)

- 2026-07-13 — Discrepancy review workflow: new Production → Discrepancies page listing
  every recorded difference (cutting variance, job excess/shortage, checking
  missing/rejected, packing short) with its source document, item and contractor/staff;
  admin-only Resolve with a mandatory note (acknowledgement only — never a stock
  movement, ADR-013); dashboard discrepancy alerts and the "Unresolved discrepancies"
  tile now open this page instead of Reports; demo data ships with resolved + unresolved
  examples. Dev-only fix: Vite proxy now preserves the Host header so sign-in works on
  the dev server (the CSRF origin guard was rejecting proxied logins).

- 2026-07-11 — Backup schedule moved to 1 PM IST with catch-up/retry: the last successful
  daily backup is tracked in settings and re-attempted hourly and at every start-up until
  the day's backup exists (PC off at 1 PM or a failed run no longer means a missed day);
  Backups page shows the last daily backup date; backup filenames now millisecond-unique.

- 2026-07-11 — Cloud backups, Complete Business Report, filters everywhere: backups now
  mirror automatically into a Google Drive/OneDrive-synced folder (set on the Backups
  page; owner signs into Drive for Desktop once — no API keys); a Complete Business
  Report bundles every report + KPIs + charts into a styled HTML document or a
  multi-sheet Excel workbook with date range; every list gained dropdown filters,
  a date-range filter and click-to-sort column headers.

- 2026-07-11 — In-app demo mode: Admin → System Health buttons to enter/exit/rebuild/
  remove a physically separate demo database (runtime connection switch; sessions,
  uploads and backups all follow the active database; DEMO banner app-wide; login-page
  hint; audited in the real DB). Deployment guide rewritten for no-domain remote access
  (Tailscale with HTTPS via tailscale serve as the primary path).

- 2026-07-11 — Demo mode + hardening: `npm run seed:demo` builds a fully separate demo
  database (data-demo/) with ~3 months of realistic business driven through the service
  layer and verified by the reconciliation checks; `npm run dev:demo` runs against it;
  deleting the folder removes the demo. Edge-case fixes: non-numeric ids in URLs now 404
  (were 500), unknown foreign keys and malformed JSON now return clean 400s, opening
  balances and job cards validate active masters. 22 new hostile-input tests.

- 2026-07-11 — Phase 11: complete staff USER_GUIDE, office DEPLOYMENT guide (installer,
  Cloudflare Tunnel, runbook, go-live checklist), final API/data-model/testing docs,
  security-header assertions; final full verification (unit+integration+E2E) and update
  drill re-run before release.

- 2026-07-11 — Phase 10: installable phone app (PWA) with an update-safe service worker,
  admin System Health panel with live inventory self-checks (conservation re-derived on
  demand), configurable delayed-job threshold.

- 2026-07-11 — Phase 9: owner dashboard — live KPI tiles for all seven stock stages and
  business pulse (open/delayed jobs, pending receipts, unresolved discrepancies, contractor
  dues), alerts panel (delayed jobs, discrepancies, idle checking/packing goods), and four
  charts (production trend, contractor deliveries, rejection reasons, finished goods by
  model) with a colorblind-validated palette.

- 2026-07-11 — Phase 8: batch traceability (finished goods traced back through packer,
  checker, contractor, cutting batch to the cloth purchase and vendor; purchases traced
  forward), 15 filterable reports across inventory/production/contractors/quality/losses/
  management, one-click Excel export on every report (typed columns, totals, Indian
  formats), print view.

- 2026-07-11 — Phase 7: checking (issue to checker, incremental pass/reject/missing results
  with reason breakdowns, REJECTED stage), packing (issue to packer, packed→finished goods,
  shortages with reasons), same-person checker+packer support, admin FG dispatches with
  safe voids, full-chain conservation test proving zero inventory drift from purchase to
  finished goods.

- 2026-07-11 — Phase 6: contractor job work — multi-size job cards with auto-fetched
  editable rates, FIFO issue with recorded allocations, partial receipts (10dz as 2+3+5),
  excess receipts with mandatory reasons, unstitched cloth returns, auto-completion on
  exact match, admin-only discrepancy close with shortage write-off, contractor performance
  analytics (rankings, turnaround, discrepancy %) and payments ledger with dues tracking.

- 2026-07-10 — Phase 5: cutting module — plans consume a selected cloth batch (purchase or
  opening lot) with availability checks; actuals per size enforce variance reasons and allow
  unplanned sizes; CUT inventory tracked per cutting line; variance discrepancies recorded;
  admin void with full stock restore; cutting UI with live variance calculation.

- 2026-07-10 — Phase 4: stock ledger engine (conservation rules enforced at write time:
  genesis/terminal whitelists, balanced transfers, per-lot overdraw rejection, sync-
  transaction-only), purchases module (RM- batches, server-computed totals, financial-only
  edits, admin void with ledger reversal blocked by downstream use, idempotency keys),
  opening balances for go-live stock (all 7 stages), inventory views (summary + per-stage +
  RAW by vendor/lot), purchases & opening-balance & inventory UI, Meters/DzPc inputs.
  First real GitHub Release (v1.0.1) published by the pipeline.

- 2026-07-10 — Phase 3: all six masters (generic audited CRUD service; unique-name/code
  409s; soft delete blocked while referenced with "deactivate instead" guidance; admin-only
  mutations, all roles read), image upload pipeline (sharp → webp 1600px, EXIF stripped,
  auth-gated /uploads serving, traversal-safe), config-driven masters UI with DataTable,
  MoneyInput (₹→paise), ImageInput; masters integration suite + E2E. Update drill upgraded
  for the auth era and passing 13/13 incl. session survival across updates.

- 2026-07-10 — Phase 2: complete schema v1 (masters, documents, stock_ledger, allocations,
  audit, sessions), boot-time transactional migrations with pre-migrate backup + exit-43
  protocol, session auth (lockout, rate limit, sliding expiry), RBAC + exhaustive matrix
  test, audit trail service + admin UI, user management with instant session revocation,
  daily/manual backups + download UI, seed script, login + app shell + admin pages,
  auth E2E incl. forced password change (110 unit/integration + 16 E2E tests).
- 2026-07-10 — Phase 1: self-update pipeline — release.yml builds win32 zips on green main
  → GitHub Releases; zero-dep supervisor.cjs applies staged updates (exit 42), health-gates
  new releases, auto-rolls-back on boot failure/crash-loop WITH database restore; WinSW
  service config + office installer script; in-app update banner + one-click Update Now
  (admin) + status polling through restart; private-repo PAT support; full local drill
  script proving update + rollback against a mock feed.
- 2026-07-10 — Phase 0: monorepo scaffold (Express 5 + React 19 + Tailwind 4 + better-sqlite3
  stack), shared unit/enum/version helpers with unit tests, health endpoint + integration test,
  Playwright smoke E2E, ESLint/Prettier/TS-strict, CI skeleton, living docs tree.
