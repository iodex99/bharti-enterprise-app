# API Reference

All endpoints under `/api`, session-cookie auth, zod-validated bodies, audited mutations.
Roles: **A**dmin, **O**perator, **W**=owner (read-only). `anon` = no session.
Document-creating POSTs accept an optional `Idempotency-Key` header (replays return the
original id with `replayed: true`; reusing a key for a DIFFERENT kind of document is a
409, never another entity's id).

**Office scoping (ADR-028):** every document/stock/report endpoint works within ONE
office. Operators are pinned server-side to `users.office_id`; admin/owner select the
office per request with the `X-Office-Id` header (default 1; the client stores the choice
in localStorage and reloads on switch). Lengths are integer hundredths-of-an-inch
("inch_c", 1 yd = 3600 — ADR-029).

### System
| Method | Path | Roles | Notes |
|---|---|---|---|
> **Device-specific endpoints.** Updates, backups, restore and demo mode are marked
> **(device)** below. On the Node host they are Express routes
> (`routes/system.node.routes.ts`); in the Android app the same URLs are answered on the
> UI thread by `client/src/local/native-ops.ts`, because they need the app shell, storage
> and the share sheet. Request and response shapes are identical, so the screens are the
> same code.

| GET | /api/system/health | anon | `{ ok, version, uptimeSeconds, demoMode }` — supervisor health gate |
| GET | /api/system/version | anon | |
| GET | /api/system/update-status | A O W | update state machine + versions |
| GET | /api/system/update-check | A O W | forces a release-feed poll |
| POST | /api/system/update | A | 202 download→stage→restart; 400 dev/no-update; 409 busy |
| GET | /api/system/reconciliation | A | live ledger conservation checks |
| GET/PUT | /api/system/settings | A | whitelisted keys (delayed_job_days) |
| GET/POST | /api/system/backups | A | list / run now (+cloudDir, lastDailyBackupDate) |
| POST | /api/system/backups/sync | A | copy DB backups into the cloud-synced folder |
| GET | /api/system/backups/download?name= | A | download one daily/manual `.db` |
| GET | /api/system/backups/complete | A | download a complete snapshot (.zip: DB + photos + manifest); 409 in demo |
| POST | /api/system/backups/complete-to-cloud | A | write a complete snapshot into the cloud folder |
| GET | /api/system/restore/candidates | A | complete snapshots found in the cloud folder |
| POST | /api/system/restore/upload | A | multipart `backup`; parks the file, returns {token, manifest, compatible} |
| POST | /api/system/restore/commit | A | `{token}` or `{cloudName}` → atomic swap + auto-rollback; clears sessions; 409 in demo |
| GET | /api/system/setup-state | A O W | `{ needsSetup }` — fresh-install wizard gate |
| POST | /api/system/setup/complete | A | dismiss the setup wizard |
| POST | /api/system/update-apk | A | **(device)** hand the release APK to Android's installer |
| DELETE | /api/system/update-rollback-notice | A | **(device)** acknowledge an automatic rollback |

### Auth & users
| Method | Path | Roles |
|---|---|---|
| POST /api/auth/login (rate-limited) · POST /logout · GET /me · POST /change-password | | anon/all |
| GET/POST /api/users · PATCH /:id · POST /:id/{deactivate,reactivate,reset-password} | | A |
| GET /api/audit?entityType&entityId&limit&offset | | A |

### Masters — /api/masters/{colors,sizes,vendors,contractors,staff}
GET (all roles) · POST, PUT /:id, POST /:id/{deactivate,reactivate}, DELETE /:id (A only;
delete blocked while referenced). `models` is GONE from masters (ADR-030) — product codes
are typed at cutting; pickers read **GET /api/products** (all roles; code + photo, sorted,
RAW-CLOTH sentinel excluded). Contractors and staff carry `imagePath` (their payment QR
code); staff carry `defaultRatePaisePerDozen` (checking/packing pay, ADR-037).

### Offices — /api/offices
GET (all roles; `?includeInactive=1` for admin) · POST, PUT /:id (A only; office 1 cannot
be deactivated). Creating users: operators REQUIRE `officeId`; changing a user's office
revokes their sessions.

### Uploads
POST /api/uploads (A O, multipart `image` → webp path) · GET /uploads/* (all roles).
Bytes are stored in `upload_files` (migration 003), not on disk; the path format is
unchanged. In the Android app the picked file is passed straight to the in-app server, and
the resize/re-encode runs on OffscreenCanvas instead of sharp.

### Transactions
| Path | Create | Extra endpoints | Void |
|---|---|---|---|
| /api/purchases | A O — vendor+color+{lenInchC, widthInchC, ratePaisePerYard}, NO code (given at cutting) | PUT /:id — the whole purchase; color/width locked and length ≥ used once any cloth is cut; length/color changes post adjustment rows (ADR-048) | A, blocked after cutting |
| /api/opening-balances | A — RAW takes widthInchC + no code; other stages take a typed `modelCode` | PUT /:id `{balanceDate, qty, widthInchC?, note}` — qty difference posted as adjustment, never below what was used | A, blocked after consumption |
| /api/cutting | A O — per-line {sizeId, code, qtyPcs, clothPerPcInchC, widthCount, imagePath?}; the entry IS the cutting (consumes RAW + creates CUT, ADR-031); a size already cut from the roll must keep its code (409, ADR-051) | PUT /:id, DELETE /:id — while nothing is issued downstream; doc number kept | A, blocked after issue |
| /api/jobs | A O — lines carry {modelId, colorId, sizeId, qty, ratePaisePerDozen}; returns `{cards:[…]}`, ONE card per code+color (ADR-033) | PUT /:id (unstarted: everything; after receipts: date, notes, rates only — 409 if sizes/qty change), DELETE /:id (receipt-less cards), POST /:id/receipts (partial/excess/unstitched; `imagePath` optional, ADR-052), PUT /receipts/:id `{receiptDate, imagePath?, notes}` (qty fixed), POST /:id/close (A) | A, unstarted only |
| /api/checking | A O — directed: {staffId, lotType, lotId, qtyPcs, ratePaisePerDozen?} names the received batch (rate defaults from the staff master) | GET /pending (batches waiting w/ contractor+photo), POST /:id/results ({qtyPassed, rejections:[{reason, qtyPcs}], packNow?} — 'missing' is a reason, ADR-034; rejects from a contractor's batch go back to that job line, ADR-046; `packNow` allots all waiting passed pieces to the checker in the same transaction and returns `pack`), PUT /:id (checker+qty before results; date/rate/notes always), POST /:id/pack (allot passed pcs to a packer or keep a labeled bundle, ADR-035) | A, before results |
| /api/packing | A O — directed at {lotType ∈ check_issue\|opening\|pack_issue(bundle), lotId}; kind pack\|bundle + label | GET ?kind=, GET /packed (packed-goods register), PUT /:id (packer+qty before results; date/label/rate/notes always), POST /:id/results (packed/short sessions) | A, before results |
| /api/dispatches | A | PUT /:id (A — old take restored, corrected qty taken FIFO) | A (ledger replay, net of edits) |
| /api/contractors/payments | A O — refused (400) if that contractor has no job work in this office (ADR-039) | PUT /:id (A) `{paymentDate, amountPaise, mode, reference, notes}` | A |
| /api/staff/payments | A O — refused (400) if that person has not checked or packed in this office (ADR-039) | PUT /:id (A) | A |

### Work Register — /api/sheet (ADR-056)

Every cell is saved by its **new total**; the server records only the difference inside
ONE transaction through the existing job / checking / packing services (so a repeated
save is a no-op, and any failure saves nothing). A total can only go up (409 otherwise).

| Method & path | Body | Notes |
|---|---|---|
| GET /api/sheet | — | `{boxes, ready}` for the active office. A box = a job card (contractor + code + color) or a go-live CHECKING/PACKING opening lot; per size line: givenPcs, backPcs, defectPcs (rework + missing, with `defectsByReason`), okPcs, packedPcs, withContractorPcs, toCheckPcs, toPackPcs, keptAsidePcs, done. `ready` = CUT stock grouped code+color → sizes. Finished boxes are listed until 45 days after their last entry. |
| POST /api/sheet/back | `{date, jobCardLineId, targetPcs, returnType?, discrepancyReason?}` (A O) | creates a receipt for the difference; more than owed → **422 `{needReason:true, extraPcs}`** until a reason is sent; `unstitched_return` capped at what is owed |
| POST /api/sheet/check | `{date, source, staffId, kind:'ok'\|'defect', targetPcs, reason?}` (A O) | `source` = `job:<lineId>` / `opening:<id>`; defects need a reason ('missing' included). Uses goods the checker already holds, then the received pool (a new check issue at the checker's usual rate), then other checkers' open issues |
| POST /api/sheet/pack | `{date, source, staffId, targetPcs, packRatePaisePerDozen?}` (A O) | packer's own open hand-overs → the checked pool (new pack issue) → bundles kept aside → other packers' open hand-overs |
| GET /api/sheet/history/:key | — (`key` = `job:<id>` / `opening:<id>`) | everything that happened on one job, oldest first: `{events:[{date, at, sizeCode, kind, qtyPcs, by, ratePaisePerDozen, reason}]}` (kind: given, received, unstitched, ok, defect, missing, packed, pack_short, written_off) — the block's Details; 404 for another office's job |
| POST /api/sheet/receive | `{date, source, baseBackPcs, receivedPcs, defectPcs, reason?, staffId, checkRatePaisePerDozen?, packStaffId?, packRatePaisePerDozen?, excessReason?}` (A O) — with `packStaffId` the good pieces are also packed in the same save | received + checking in ONE save: a receipt for `receivedPcs` (dated `date`), then everything received and unchecked is checked — `defectPcs` defective with the reason (rework to the job worker / missing), the rest OK. 409 if Recd changed since the screen showed `baseBackPcs`; 422 `needReason` when more comes back than owed; defects ≤ unchecked |
| POST /api/sheet/line | `{jobCardLineId, givenPcs?, ratePaisePerDozen?}` (A O) | Given only before any receipt (409 "use Give more"); rate any time |

Giving out still uses `POST /api/jobs`; closing a job `POST /api/jobs/:id/close` (A).

### Discrepancies (review workflow)
| Method | Path | Roles | Notes |
|---|---|---|---|
| GET | /api/discrepancies | A O W | all recorded differences with source doc, item, party, `imagePath` (the item's code photo); unresolved first |
| POST | /api/discrepancies/:id/resolve | A | `{ note }` — acknowledgement only, never a stock movement; 409 if already resolved |

### Read models
| Path | Notes |
|---|---|
| GET /api/stock/summary · /raw · /:stage | live inventory (all roles) |
| GET /api/jobs?status&contractorId · /api/jobs/:id/receipts | job list with per-line settlement |
| GET /api/cutting/cloth-sizes?lotType&lotId&excludeBatchId | `{sizes:[{sizeId, sizeCode, code, imagePath, clothPerPcInchC, widthCount}]}` — every size already cut from the roll: its fixed code (first cutting of that size) and how it was last cut (ADR-051) |
| GET /api/stock/raw | RAW lots with cloth left; each carries the purchase `imagePath` and `cutCodes` ("315-HR, 316-PIPE"; null until first cut) |
| GET /api/contractors/analytics | performance + dues |
| GET /api/contractors/dues | pending dues per contractor (ADR-036) |
| GET /api/staff/dues · /analytics · GET/POST /api/staff/payments · POST /payments/:id/void | checker/packer earnings, dues and dated partial payments (ADR-037) |
| GET /api/contractors/:id/statement?from&to · /api/staff/:id/statement?from&to | the person's ledger (ADR-047): party, opening balance, totals (work, rework, missing, paid, closing), per-job/batch breakdown, entries with running balance; junk dates ignored. Entries and breakdown rows carry `imagePath` (the code's photo; null for payments) |
| GET /api/contractors/:id/statement/pdf?from&to · /api/staff/:id/statement/pdf | the same statement as `application/pdf`, `Statement-<Name>-<date>.pdf` |
| GET /api/products | product codes for pickers (typed at cutting) |
| GET /api/reports · /api/reports/:key?filters&format=xlsx | 17-report registry; xlsx export |
| GET /api/reports/full?from&to&format=html|xlsx | Complete Business Report (styled HTML / multi-sheet workbook) |
| GET /api/trace/fg-lots · /fg/:packIssueId · /purchase/:purchaseId | traceability trees |
| GET /api/dashboard · /api/dashboard/alerts | owner dashboard + alert feed |
