# Feature Matrix

Status: ✅ done · 🚧 in progress · ⬜ planned

| Module | Status | Notes |
|---|---|---|
| Monorepo scaffold + CI | ✅ | Phase 0 |
| Self-update (supervisor, releases, banner) | ✅ | Phase 1 |
| Auth, sessions, RBAC, audit | ✅ | Phase 2 |
| Users admin | ✅ | Phase 2 |
| Masters: Colors / Sizes / Vendors / Contractors / Staff (Models removed → v2) | ✅ | Phase 3, v2 |
| Image uploads (model refs, purchase refs) | ✅ | Phase 3 |
| Stock ledger engine (7 stages) | ✅ | Phase 4 |
| Raw material purchases + RAW stock | ✅ | Phase 4 |
| Opening balances | ✅ | Phase 4 |
| Void-with-reversals | ✅ | Phase 4 |
| Cutting plan/actual + variance + CUT stock | ✅ | Phase 5 |
| Job cards + partial receipts + discrepancies + WIP | ✅ | Phase 6 |
| Contractor analytics + rankings | ✅ | Phase 6 |
| Contractor payments (dues, statements) | ✅ | Phase 6 |
| Checking (pass/reject/missing) + REJECTED stage | ✅ | Phase 7 |
| Packing + FG inventory + dispatch | ✅ | Phase 7 |
| Traceability tree (FG ↔ vendor) | ✅ | Phase 8 |
| Reports (~15) + Excel export + print | ✅ | Phase 8 |
| Dashboard + alerts | ✅ | Phase 9 |
| Discrepancy review page + admin resolve (acknowledgement-only) | ✅ | post-ship |
| Complete backup (DB+photos zip) + one-click download + send-to-Drive | ✅ | post-ship |
| In-app restore (atomic swap + auto-rollback) + first-run setup wizard | ✅ | post-ship |
| Model decided at cutting (purchases are vendor+color+meters) | ✅ | post-ship |
| Cutting geometry: inches/pc × width count → computed consumption + remaining | ✅ | post-ship |
| Cutting plan edit + delete (while planned) | ✅ | post-ship |
| Pending-for-checking pool + directed checker allotment (contractor mapping) | ✅ | post-ship |
| Receipt photos (returned goods) | ✅ | post-ship |
| Staff either-or (no fixed checker/packer roles) | ✅ | post-ship |
| Register ink colors (blue = issued out, red = received in) | ✅ | post-ship |
| **Android app: whole system on one device (no server)** | ✅ | app pivot |
| SQLite-WASM on OPFS + in-app server in a worker | ✅ | app pivot |
| Photos stored in the database (one file = whole business) | ✅ | app pivot |
| One-tap in-app update (verify → swap → restart) | ✅ | app pivot |
| Automatic rollback when an update will not start | ✅ | app pivot |
| APK path when the native shell changes (minNativeVersion) | ✅ | app pivot |
| Backup/restore + move-to-a-new-device via Android share sheet | ✅ | app pivot |
| Demo mode on the device (second database) | ✅ | app pivot |
| PWA install + polish | ✅ | Phase 10 |
| Backups (daily + pre-update + UI) | ✅ | Phase 2 |
| Deployment docs (WinSW + Cloudflare Tunnel) | ✅ | Phase 11 |
| **Back to the central-PC web app (Android dormant)** | ✅ | v2 (ADR-027) |
| Multi-office: offices admin, per-office data + doc numbers, operator pinning, office switcher | ✅ | v2 (ADR-028) |
| Cloth in yards + width (inch_c integers; rate per yard) | ✅ | v2 (ADR-029) |
| Code number typed at cutting + product photo → "size-code" everywhere | ✅ | v2 (ADR-030) |
| Cutting is final (no actuals); edit/delete until issued | ✅ | v2 (ADR-031) |
| ~~Job receipts require a photo of the returned goods~~ — replaced by the code's photo | ↩ | v2 (ADR-032 → ADR-052) |
| Combined issue → one job card per code+color; job edit/delete; cost per dozen at issue | ✅ | v2 (ADR-033) |
| Checking: single rejected box, 'missing' as a dropdown reason | ✅ | v2 (ADR-034) |
| Packing from the checking row (checker packs by default); labeled bundles kept aside | ✅ | v2 (ADR-035) |
| Pending dues view + report | ✅ | v2 (ADR-036) |
| Checker/packer rates per dozen + earnings + dues | ✅ | v3 (ADR-037) |
| Payment QR codes on contractor + staff masters (shown when paying) | ✅ | v3 (ADR-037) |
| Record payments on the Dues page (partial, dated; contractors AND staff) | ✅ | v3 (ADR-037) |
| Client's default sizes HR / PIPE / JUMBO in seed + demo | ✅ | v3 |
| Rejected pieces go back to the contractor (rework, card reopens); missing deducted | ✅ | v4 (ADR-046) |
| Ledger per contractor / checker / packer with "how it's worked out" + period filter | ✅ | v4 (ADR-047) |
| PDF payment statements (Download + Share on phones) | ✅ | v4 (ADR-047) |
| Edit on every list (full while unused; dates/rates/photos/notes after) | ✅ | v4 (ADR-048) |
| Packed-goods register; "pack now" with the check result | ✅ | v4 (ADR-049) |
| Contractors under Pending Dues; Payments tab with admin edit/void | ✅ | v4 (ADR-049) |
| Phone UI: bottom tab bar, status chips with counts, folded filters, in-app photo viewer | ✅ | v4 (ADR-049) |
| Take photo with the camera or pick from gallery (phones); big photos shrunk before upload | ✅ | v4 (ADR-050) |
| Reference photos in every list (all size-codes on cutting; packing, stock, ledgers…) | ✅ | v4 (ADR-050) |
| New cutting starts from photo tiles of the cloth in stock | ✅ | v4 (ADR-051) |
| Each size of a cloth keeps its own code after its first cutting; cloth per pc/across remembered | ✅ | v4 (ADR-051) |
| Cutting in one window (cloth photo strip + sizes) | ✅ | v4 (ADR-051) |
| Updates install straight away; GitHub limit-proof checks | ✅ | v4 (ADR-053) |
| One window instead of tabs: Checking & Packing, Pending Dues | ✅ | v4 (ADR-054) |
| Made for older users: big-button Home, plain names, bigger text & buttons | ✅ | v4 (ADR-055) |
| Work Register: give out · back · defects · OK · packed in one sheet, green when done | ✅ | v4 (ADR-056) |
| One short menu; Names & lists and More hub pages | ✅ | v4 (ADR-057) |
| Checking result pre-fills Passed (all-good = one tap) | ✅ | v4 (ADR-054) |
| Receiving goods without a photo (the code's photo is shown) | ✅ | v4 (ADR-052) |
