import {
  formatPieces,
  type SheetBackInput,
  type SheetCheckInput,
  type SheetLineInput,
  type SheetPackInput,
  type SheetReceiveInput,
} from '@shared';
import type { Db } from '../db/connection';
import type { Office } from './offices.service';
import type { ServiceResult } from './purchases.service';
import { createReceipt, editJobCard } from './jobs.service';
import { createCheckIssue, recordCheckResult, staffUsable } from './checking.service';
import { createPackIssue, recordPackResult } from './packing.service';

/**
 * The Work Register (ADR-056) — the "Excel" view of everything after cutting.
 *
 * ONE BOX = one job card (contractor + code + color). ONE LINE = one size of it.
 * Cells, all running totals:
 *   Given    pieces handed to the contractor (job_card_lines.qty_issued_pcs)
 *   Back     stitched pieces returned (receipts) — rework returns included
 *   Defects  pieces the checker rejected (rework, back to the contractor) + missing
 *   OK       pieces that passed checking
 *   Packed   pieces packed into finished goods
 * and what is still open on the line:
 *   with contractor = given + sent back for rework − back − returned unstitched − written off
 *   to check        = back − OK − defects
 *   to pack         = OK − packed − lost at packing     (pieces kept aside as a bundle count
 *                                                       here: they are not packed yet)
 * A line is DONE (green) when all three are zero; a box is done when all its lines are.
 *
 * Writing a cell never invents new rules: it calls the same job / checking / packing
 * services the detailed screens use, inside ONE transaction, so stock, contractor pay
 * (ADR-046), checker/packer pay and traceability behave exactly as before. A cell sends
 * the NEW TOTAL; only the difference is recorded, so repeating a save does nothing.
 *
 * Go-live opening stock that was waiting for checking or packing has no contractor; each
 * such lot is a box of its own ("Opening stock") with the same OK / Defects / Packed cells.
 */

export type SheetLine = {
  /** 'job:<job_card_line id>' or 'opening:<opening_balances id>' */
  source: string;
  jobCardLineId: number | null;
  sizeId: number;
  sizeCode: string;
  ratePaisePerDozen: number | null;
  givenPcs: number | null;
  backPcs: number;
  unstitchedPcs: number;
  writtenOffPcs: number;
  defectPcs: number;
  reworkPcs: number;
  missingPcs: number;
  /** reason → pieces, for the Defects cell's explanation */
  defectsByReason: Record<string, number>;
  okPcs: number;
  packedPcs: number;
  packLostPcs: number;
  keptAsidePcs: number;
  withContractorPcs: number;
  toCheckPcs: number;
  toPackPcs: number;
  done: boolean;
  /** who checked this size last, at what rate per dozen — the pre-filled checker */
  checkerId: number | null;
  checkerName: string | null;
  checkRatePaisePerDozen: number | null;
  /** who packed it last, at what rate — the pre-filled packer (else the checker) */
  packerId: number | null;
  packerName: string | null;
  packRatePaisePerDozen: number | null;
};

export type SheetBox = {
  /** 'job:<job_card id>' or 'opening:<opening_balances id>' */
  key: string;
  jobCardId: number | null;
  docNo: string;
  date: string;
  contractorId: number | null;
  contractorName: string | null;
  modelId: number;
  modelCode: string;
  imagePath: string | null;
  colorId: number;
  colorName: string;
  /** job card status (open / partially_received / completed / closed_with_discrepancy) */
  status: string;
  /** goods have come back, so Given is fixed history */
  started: boolean;
  closed: boolean;
  lines: SheetLine[];
  withContractorPcs: number;
  toCheckPcs: number;
  toPackPcs: number;
  done: boolean;
  /** who checked this box's goods last — the pre-filled checker and packer */
  lastStaffId: number | null;
  lastStaffName: string | null;
};

export type ReadyToGive = {
  modelId: number;
  modelCode: string;
  imagePath: string | null;
  colorId: number;
  colorName: string;
  sizes: Array<{ sizeId: number; sizeCode: string; availablePcs: number }>;
};

/**
 * A finished box stays on the register this many days after the last entry was MADE on it
 * (when it was typed in, not its business date — registers are often written up late),
 * then leaves; it stays in the job and checking records for good.
 */
const DONE_DAYS_SHOWN = 45;

type Totals = {
  back: number;
  unstitched: number;
  writtenOff: number;
  ok: number;
  rejected: number;
  missing: number;
  packed: number;
  packLost: number;
  keptAside: number;
  reasons: Record<string, number>;
  lastCheckIssueId: number;
  lastStaffId: number | null;
  lastStaffName: string | null;
  lastCheckRate: number | null;
  lastPackIssueId: number;
  packerId: number | null;
  packerName: string | null;
  lastPackRate: number | null;
};

const emptyTotals = (): Totals => ({
  back: 0,
  unstitched: 0,
  writtenOff: 0,
  ok: 0,
  rejected: 0,
  missing: 0,
  packed: 0,
  packLost: 0,
  keptAside: 0,
  reasons: {},
  lastCheckIssueId: 0,
  lastStaffId: null,
  lastStaffName: null,
  lastCheckRate: null,
  lastPackIssueId: 0,
  packerId: null,
  packerName: null,
  lastPackRate: null,
});

/**
 * Every check issue tagged with the register line its goods came from. A check issue is
 * directed at ONE received batch (one allocation), so the tag is exact.
 */
const CHECK_SRC = `
  SELECT ci.id AS ciId, ci.staff_id AS staffId,
         CASE a.checking_lot_type
           WHEN 'receipt_line' THEN 'job:' || rl.job_card_line_id
           ELSE 'opening:' || a.checking_lot_id END AS src
  FROM check_issues ci
  JOIN check_allocations a ON a.check_issue_id = ci.id
  LEFT JOIN job_receipt_lines rl
    ON a.checking_lot_type = 'receipt_line' AND rl.id = a.checking_lot_id
  WHERE ci.office_id = ? AND ci.voided_at IS NULL`;

/** Every packing allocation tagged with its register line (through its check issue). */
const PACK_SRC = `
  SELECT pa.pack_issue_id AS piId, pa.qty_pcs AS aq,
         CASE pa.packing_lot_type
           WHEN 'check_issue' THEN cs.src
           ELSE 'opening:' || pa.packing_lot_id END AS src
  FROM pack_allocations pa
  LEFT JOIN check_src cs ON pa.packing_lot_type = 'check_issue' AND cs.ciId = pa.packing_lot_id`;

function totalsBySource(db: Db, officeId: number): Map<string, Totals> {
  const map = new Map<string, Totals>();
  const t = (src: string): Totals => {
    let x = map.get(src);
    if (!x) {
      x = emptyTotals();
      map.set(src, x);
    }
    return x;
  };

  for (const r of db
    .prepare(
      `SELECT rl.job_card_line_id AS lineId,
              SUM(CASE WHEN rl.return_type = 'stitched' THEN rl.qty_pcs ELSE 0 END) AS back,
              SUM(CASE WHEN rl.return_type = 'unstitched_return' THEN rl.qty_pcs ELSE 0 END) AS unstitched
       FROM job_receipt_lines rl
       JOIN job_receipts r ON r.id = rl.job_receipt_id AND r.voided_at IS NULL
       JOIN job_cards j ON j.id = r.job_card_id AND j.office_id = ? AND j.voided_at IS NULL
       GROUP BY rl.job_card_line_id`,
    )
    .all(officeId) as Array<{ lineId: number; back: number; unstitched: number }>) {
    const x = t(`job:${r.lineId}`);
    x.back = r.back;
    x.unstitched = r.unstitched;
  }

  for (const r of db
    .prepare(
      `SELECT lot_id AS lineId, SUM(-qty) AS q FROM stock_ledger
       WHERE office_id = ? AND ref_type = 'job_shortage' AND lot_type = 'job_line'
       GROUP BY lot_id`,
    )
    .all(officeId) as Array<{ lineId: number; q: number }>) {
    t(`job:${r.lineId}`).writtenOff = r.q;
  }

  for (const r of db
    .prepare(
      `WITH check_src AS (${CHECK_SRC})
       SELECT cs.src, SUM(cr.qty_passed) AS ok, SUM(cr.qty_rejected) AS rejected,
              SUM(cr.qty_missing) AS missing
       FROM check_results cr JOIN check_src cs ON cs.ciId = cr.check_issue_id
       GROUP BY cs.src`,
    )
    .all(officeId) as Array<{ src: string; ok: number; rejected: number; missing: number }>) {
    const x = t(r.src);
    x.ok = r.ok;
    x.rejected = r.rejected;
    x.missing = r.missing;
    if (r.missing > 0) x.reasons.missing = r.missing;
  }

  for (const r of db
    .prepare(
      `WITH check_src AS (${CHECK_SRC})
       SELECT cs.src, rr.reason, SUM(rr.qty_pcs) AS q
       FROM check_result_rejections rr
       JOIN check_results cr ON cr.id = rr.check_result_id
       JOIN check_src cs ON cs.ciId = cr.check_issue_id
       GROUP BY cs.src, rr.reason`,
    )
    .all(officeId) as Array<{ src: string; reason: string; q: number }>) {
    t(r.src).reasons[r.reason] = r.q;
  }

  // the latest checker of each line — pre-filled as checker AND packer next time
  for (const r of db
    .prepare(
      `WITH check_src AS (${CHECK_SRC})
       SELECT cs.src, cs.ciId, cs.staffId, s.name, ci.rate_paise_per_dozen AS rate
       FROM check_src cs JOIN staff s ON s.id = cs.staffId
       JOIN check_issues ci ON ci.id = cs.ciId`,
    )
    .all(officeId) as Array<{
    src: string;
    ciId: number;
    staffId: number;
    name: string;
    rate: number;
  }>) {
    const x = t(r.src);
    if (r.ciId > x.lastCheckIssueId) {
      x.lastCheckIssueId = r.ciId;
      x.lastStaffId = r.staffId;
      x.lastStaffName = r.name;
      x.lastCheckRate = r.rate;
    }
  }

  // the latest packer of each line, and the rate they were paid
  for (const r of db
    .prepare(
      `WITH check_src AS (${CHECK_SRC}), pack_src AS (${PACK_SRC})
       SELECT ps.src, p.id, p.staff_id AS staffId, s.name, p.rate_paise_per_dozen AS rate
       FROM pack_issues p
       JOIN pack_src ps ON ps.piId = p.id
       JOIN staff s ON s.id = p.staff_id
       WHERE p.kind = 'pack' AND p.voided_at IS NULL AND p.office_id = ? AND ps.src IS NOT NULL`,
    )
    .all(officeId, officeId) as Array<{
    src: string;
    id: number;
    staffId: number;
    name: string;
    rate: number;
  }>) {
    const x = t(r.src);
    if (r.id > x.lastPackIssueId) {
      x.lastPackIssueId = r.id;
      x.packerId = r.staffId;
      x.packerName = r.name;
      x.lastPackRate = r.rate;
    }
  }

  // packed / lost at packing, attributed through the allocation (one per pack issue in
  // practice; the share keeps it exact if there were ever several)
  const packedRaw = new Map<string, { packed: number; lost: number }>();
  for (const r of db
    .prepare(
      `WITH check_src AS (${CHECK_SRC}), pack_src AS (${PACK_SRC})
       SELECT ps.src, pr.qty_packed AS packed, pr.qty_short AS lost, ps.aq, p.qty_pcs AS pq
       FROM pack_results pr
       JOIN pack_issues p ON p.id = pr.pack_issue_id AND p.voided_at IS NULL AND p.office_id = ?
       JOIN pack_src ps ON ps.piId = p.id
       WHERE ps.src IS NOT NULL`,
    )
    .all(officeId, officeId) as Array<{
    src: string;
    packed: number;
    lost: number;
    aq: number;
    pq: number;
  }>) {
    const acc = packedRaw.get(r.src) ?? { packed: 0, lost: 0 };
    acc.packed += (r.packed * r.aq) / r.pq;
    acc.lost += (r.lost * r.aq) / r.pq;
    packedRaw.set(r.src, acc);
  }
  for (const [src, v] of packedRaw) {
    const x = t(src);
    x.packed = Math.round(v.packed);
    x.packLost = Math.round(v.lost);
  }

  // pieces kept aside in a labelled bundle (still to be packed)
  for (const r of db
    .prepare(
      `WITH check_src AS (${CHECK_SRC}), pack_src AS (${PACK_SRC})
       SELECT ps.src, SUM(
                (SELECT COALESCE(SUM(sl.qty),0) FROM stock_ledger sl
                 WHERE sl.stage = 'PACKING' AND sl.lot_type = 'pack_issue' AND sl.lot_id = p.id)
                * ps.aq * 1.0 / p.qty_pcs) AS q
       FROM pack_issues p JOIN pack_src ps ON ps.piId = p.id
       WHERE p.kind = 'bundle' AND p.voided_at IS NULL AND p.office_id = ? AND ps.src IS NOT NULL
       GROUP BY ps.src`,
    )
    .all(officeId, officeId) as Array<{ src: string; q: number }>) {
    t(r.src).keptAside = Math.round(r.q);
  }
  return map;
}

function finishLine(
  base: Pick<
    SheetLine,
    'source' | 'jobCardLineId' | 'sizeId' | 'sizeCode' | 'ratePaisePerDozen' | 'givenPcs'
  >,
  x: Totals,
  /** opening stock: pieces that were waiting at go-live at this stage */
  opening?: { stage: 'CHECKING' | 'PACKING'; qty: number },
): SheetLine {
  const defectPcs = x.rejected + x.missing;
  let back = x.back;
  let ok = x.ok;
  if (opening?.stage === 'CHECKING') back = opening.qty;
  if (opening?.stage === 'PACKING') ok = opening.qty;
  const withContractorPcs =
    base.givenPcs == null
      ? 0
      : Math.max(0, base.givenPcs + x.rejected - x.back - x.unstitched - x.writtenOff);
  const toCheckPcs = opening?.stage === 'PACKING' ? 0 : Math.max(0, back - x.ok - defectPcs);
  const toPackPcs = Math.max(0, ok - x.packed - x.packLost);
  return {
    ...base,
    backPcs: back,
    unstitchedPcs: x.unstitched,
    writtenOffPcs: x.writtenOff,
    defectPcs,
    reworkPcs: x.rejected,
    missingPcs: x.missing,
    defectsByReason: x.reasons,
    okPcs: ok,
    packedPcs: x.packed,
    packLostPcs: x.packLost,
    keptAsidePcs: x.keptAside,
    withContractorPcs,
    toCheckPcs,
    toPackPcs,
    done: withContractorPcs === 0 && toCheckPcs === 0 && toPackPcs === 0,
    checkerId: x.lastStaffId,
    checkerName: x.lastStaffName,
    checkRatePaisePerDozen: x.lastCheckRate,
    packerId: x.packerId,
    packerName: x.packerName,
    packRatePaisePerDozen: x.lastPackRate,
  };
}

function boxTotals(
  lines: SheetLine[],
): Pick<SheetBox, 'withContractorPcs' | 'toCheckPcs' | 'toPackPcs' | 'done'> {
  return {
    withContractorPcs: lines.reduce((s, l) => s + l.withContractorPcs, 0),
    toCheckPcs: lines.reduce((s, l) => s + l.toCheckPcs, 0),
    toPackPcs: lines.reduce((s, l) => s + l.toPackPcs, 0),
    done: lines.length > 0 && lines.every((l) => l.done),
  };
}

/** The whole register for one office: open boxes first, then recently finished ones. */
export function sheetBoxes(db: Db, officeId: number, nowIso: string): SheetBox[] {
  const totals = totalsBySource(db, officeId);
  const cards = db
    .prepare(
      `SELECT j.id, j.doc_no AS docNo, j.issue_date AS date, j.status, j.contractor_id AS contractorId,
              ct.name AS contractorName, j.model_id AS modelId, m.code AS modelCode,
              m.image_path AS imagePath, j.color_id AS colorId, c.name AS colorName,
              (SELECT COUNT(*) FROM job_receipts r WHERE r.job_card_id = j.id AND r.voided_at IS NULL) AS receipts
       FROM job_cards j
       JOIN contractors ct ON ct.id = j.contractor_id
       JOIN models m ON m.id = j.model_id
       JOIN colors c ON c.id = j.color_id
       WHERE j.office_id = ? AND j.voided_at IS NULL
       ORDER BY j.issue_date DESC, j.id DESC`,
    )
    .all(officeId) as Array<{
    id: number;
    docNo: string;
    date: string;
    status: string;
    contractorId: number;
    contractorName: string;
    modelId: number;
    modelCode: string;
    imagePath: string | null;
    colorId: number;
    colorName: string;
    receipts: number;
  }>;
  const lineRows = db
    .prepare(
      `SELECT l.id, l.job_card_id AS cardId, l.size_id AS sizeId, s.code AS sizeCode,
              l.qty_issued_pcs AS given, l.rate_paise_per_dozen AS rate
       FROM job_card_lines l
       JOIN job_cards j ON j.id = l.job_card_id AND j.office_id = ? AND j.voided_at IS NULL
       JOIN sizes s ON s.id = l.size_id
       ORDER BY s.sort_order, s.code`,
    )
    .all(officeId) as Array<{
    id: number;
    cardId: number;
    sizeId: number;
    sizeCode: string;
    given: number;
    rate: number;
  }>;
  const linesByCard = new Map<number, typeof lineRows>();
  for (const l of lineRows) {
    const list = linesByCard.get(l.cardId) ?? [];
    list.push(l);
    linesByCard.set(l.cardId, list);
  }

  const boxes: SheetBox[] = [];
  for (const c of cards) {
    const lines = (linesByCard.get(c.id) ?? []).map((l) =>
      finishLine(
        {
          source: `job:${l.id}`,
          jobCardLineId: l.id,
          sizeId: l.sizeId,
          sizeCode: l.sizeCode,
          ratePaisePerDozen: l.rate,
          givenPcs: l.given,
        },
        totals.get(`job:${l.id}`) ?? emptyTotals(),
      ),
    );
    const last = lines
      .map((l) => totals.get(l.source))
      .filter((x): x is Totals => !!x && x.lastStaffId != null)
      .sort((a, b) => b.lastCheckIssueId - a.lastCheckIssueId)[0];
    boxes.push({
      key: `job:${c.id}`,
      jobCardId: c.id,
      docNo: c.docNo,
      date: c.date,
      contractorId: c.contractorId,
      contractorName: c.contractorName,
      modelId: c.modelId,
      modelCode: c.modelCode,
      imagePath: c.imagePath,
      colorId: c.colorId,
      colorName: c.colorName,
      status: c.status,
      started: c.receipts > 0,
      closed: c.status === 'closed_with_discrepancy',
      lines,
      ...boxTotals(lines),
      lastStaffId: last?.lastStaffId ?? null,
      lastStaffName: last?.lastStaffName ?? null,
    });
  }

  // go-live opening stock waiting for checking or packing — one box per lot
  const openings = db
    .prepare(
      `SELECT o.id, o.doc_no AS docNo, o.balance_date AS date, o.stage, o.qty, o.model_id AS modelId,
              m.code AS modelCode, m.image_path AS imagePath, o.color_id AS colorId,
              c.name AS colorName, o.size_id AS sizeId, s.code AS sizeCode
       FROM opening_balances o
       JOIN models m ON m.id = o.model_id
       JOIN colors c ON c.id = o.color_id
       JOIN sizes s ON s.id = o.size_id
       WHERE o.office_id = ? AND o.voided_at IS NULL AND o.stage IN ('CHECKING', 'PACKING')
       ORDER BY o.balance_date DESC, o.id DESC`,
    )
    .all(officeId) as Array<{
    id: number;
    docNo: string;
    date: string;
    stage: 'CHECKING' | 'PACKING';
    qty: number;
    modelId: number;
    modelCode: string;
    imagePath: string | null;
    colorId: number;
    colorName: string;
    sizeId: number;
    sizeCode: string;
  }>;
  for (const o of openings) {
    const x = totals.get(`opening:${o.id}`) ?? emptyTotals();
    const line = finishLine(
      {
        source: `opening:${o.id}`,
        jobCardLineId: null,
        sizeId: o.sizeId,
        sizeCode: o.sizeCode,
        ratePaisePerDozen: null,
        givenPcs: null,
      },
      x,
      { stage: o.stage, qty: o.qty },
    );
    boxes.push({
      key: `opening:${o.id}`,
      jobCardId: null,
      docNo: o.docNo,
      date: o.date,
      contractorId: null,
      contractorName: null,
      modelId: o.modelId,
      modelCode: o.modelCode,
      imagePath: o.imagePath,
      colorId: o.colorId,
      colorName: o.colorName,
      status: line.done ? 'completed' : 'open',
      started: true,
      closed: false,
      lines: [line],
      ...boxTotals([line]),
      lastStaffId: x.lastStaffId,
      lastStaffName: x.lastStaffName,
    });
  }

  // finished boxes stay a while so people see them turn green, then leave the register
  const cutoff = new Date(Date.parse(nowIso) - DONE_DAYS_SHOWN * 86_400_000).toISOString();
  return boxes.filter((b) => !b.done || lastEntryAt(db, b) >= cutoff);
}

/** When the last entry on a box was typed in (UTC ISO). Asked for finished boxes only. */
function lastEntryAt(db: Db, box: SheetBox): string {
  const [kind, raw] = box.key.split(':');
  const id = Number(raw);
  // the received batches (job) or the opening lot (opening) the box's goods sit in
  const lots =
    kind === 'job'
      ? `SELECT 'receipt_line' AS t, rl.id AS i FROM job_receipt_lines rl
           JOIN job_card_lines l ON l.id = rl.job_card_line_id AND l.job_card_id = $id`
      : `SELECT 'opening' AS t, $id AS i`;
  const row = db
    .prepare(
      `WITH lots AS (${lots}),
            cis AS (SELECT a.check_issue_id AS ci FROM check_allocations a
                    JOIN lots ON lots.t = a.checking_lot_type AND lots.i = a.checking_lot_id)
       SELECT MAX(d) AS d FROM (
         SELECT created_at AS d FROM job_cards WHERE $kind = 'job' AND id = $id
         UNION ALL SELECT created_at FROM opening_balances WHERE $kind = 'opening' AND id = $id
         UNION ALL SELECT r.created_at FROM job_receipts r WHERE $kind = 'job' AND r.job_card_id = $id
         UNION ALL SELECT cr.created_at FROM check_results cr JOIN cis ON cis.ci = cr.check_issue_id
         UNION ALL SELECT pr.created_at FROM pack_results pr
           JOIN pack_allocations pa ON pa.pack_issue_id = pr.pack_issue_id
           WHERE (pa.packing_lot_type = 'check_issue' AND pa.packing_lot_id IN (SELECT ci FROM cis))
              OR ($kind = 'opening' AND pa.packing_lot_type = 'opening' AND pa.packing_lot_id = $id))`,
    )
    .get({ id, kind }) as { d: string | null };
  return row.d ?? '';
}

/** One thing that happened on a job, for the block's "Details" (owner, 2026-12-05). */
export type JobEvent = {
  date: string;
  /** when it was typed in — orders events on the same date */
  at: string;
  sizeCode: string;
  kind:
    | 'given'
    | 'received'
    | 'unstitched'
    | 'ok'
    | 'defect'
    | 'missing'
    | 'packed'
    | 'pack_short'
    | 'written_off';
  qtyPcs: number;
  /** who did it (checker / packer), if anyone */
  by: string | null;
  /** their pay per dozen (checker, packer) or the job worker's rate (given) */
  ratePaisePerDozen: number | null;
  /** defect reason, short reason, or the close note */
  reason: string | null;
};

/**
 * Everything that happened on ONE job (or one go-live opening lot), oldest first: given,
 * received, checked (OK / defects by reason / missing, with the checker and rate), packed
 * (with the packer and rate), written off. Read from the documents themselves.
 */
export function jobHistory(db: Db, office: Office, key: string): JobEvent[] | null {
  const [kind, raw] = key.split(':');
  const id = Number(raw);
  const events: JobEvent[] = [];
  // the received batches / opening lot whose checking belongs to this job
  let lotsSql: string;
  if (kind === 'job') {
    const card = db
      .prepare(
        `SELECT j.id, j.issue_date, j.created_at, j.closed_at, j.close_note
         FROM job_cards j WHERE j.id = ? AND j.office_id = ? AND j.voided_at IS NULL`,
      )
      .get(id, office.id) as
      | {
          id: number;
          issue_date: string;
          created_at: string;
          closed_at: string | null;
          close_note: string;
        }
      | undefined;
    if (!card) return null;
    for (const r of db
      .prepare(
        `SELECT s.code AS sizeCode, l.qty_issued_pcs AS qty, l.rate_paise_per_dozen AS rate
         FROM job_card_lines l JOIN sizes s ON s.id = l.size_id
         WHERE l.job_card_id = ? ORDER BY s.sort_order, s.code`,
      )
      .all(id) as Array<{ sizeCode: string; qty: number; rate: number }>) {
      events.push({
        date: card.issue_date,
        at: card.created_at,
        sizeCode: r.sizeCode,
        kind: 'given',
        qtyPcs: r.qty,
        by: null,
        ratePaisePerDozen: r.rate,
        reason: null,
      });
    }
    for (const r of db
      .prepare(
        `SELECT r.receipt_date AS date, r.created_at AS at, s.code AS sizeCode, rl.qty_pcs AS qty,
                rl.return_type AS type
         FROM job_receipt_lines rl
         JOIN job_receipts r ON r.id = rl.job_receipt_id AND r.voided_at IS NULL
         JOIN job_card_lines l ON l.id = rl.job_card_line_id
         JOIN sizes s ON s.id = l.size_id
         WHERE r.job_card_id = ?`,
      )
      .all(id) as Array<{
      date: string;
      at: string;
      sizeCode: string;
      qty: number;
      type: string;
    }>) {
      events.push({
        date: r.date,
        at: r.at,
        sizeCode: r.sizeCode,
        kind: r.type === 'stitched' ? 'received' : 'unstitched',
        qtyPcs: r.qty,
        by: null,
        ratePaisePerDozen: null,
        reason: null,
      });
    }
    for (const r of db
      .prepare(
        `SELECT s.code AS sizeCode, -sl.qty AS qty, sl.created_at AS at
         FROM stock_ledger sl
         JOIN job_card_lines l ON l.id = sl.lot_id AND l.job_card_id = ?
         JOIN sizes s ON s.id = l.size_id
         WHERE sl.ref_type = 'job_shortage' AND sl.lot_type = 'job_line'`,
      )
      .all(id) as Array<{ sizeCode: string; qty: number; at: string }>) {
      events.push({
        date: (card.closed_at ?? r.at).slice(0, 10),
        at: r.at,
        sizeCode: r.sizeCode,
        kind: 'written_off',
        qtyPcs: r.qty,
        by: null,
        ratePaisePerDozen: null,
        reason: card.close_note || null,
      });
    }
    lotsSql = `SELECT 'receipt_line' AS t, rl.id AS i FROM job_receipt_lines rl
               JOIN job_card_lines l ON l.id = rl.job_card_line_id AND l.job_card_id = ${id}`;
  } else {
    const o = db
      .prepare(
        'SELECT id FROM opening_balances WHERE id = ? AND office_id = ? AND voided_at IS NULL',
      )
      .get(id, office.id);
    if (!o) return null;
    lotsSql = `SELECT 'opening' AS t, ${id} AS i`;
  }

  // checking: each result session, split into OK / defects by reason / missing
  const checks = db
    .prepare(
      `WITH lots AS (${lotsSql})
       SELECT cr.id, cr.result_date AS date, cr.created_at AS at, cr.qty_passed AS ok,
              cr.qty_missing AS missing, st.name AS by, ci.rate_paise_per_dozen AS rate,
              s.code AS sizeCode
       FROM check_results cr
       JOIN check_issues ci ON ci.id = cr.check_issue_id AND ci.voided_at IS NULL
       JOIN check_allocations a ON a.check_issue_id = ci.id
       JOIN lots ON lots.t = a.checking_lot_type AND lots.i = a.checking_lot_id
       JOIN staff st ON st.id = ci.staff_id
       JOIN sizes s ON s.id = ci.size_id`,
    )
    .all() as Array<{
    id: number;
    date: string;
    at: string;
    ok: number;
    missing: number;
    by: string;
    rate: number;
    sizeCode: string;
  }>;
  const rejectionsOf = db.prepare(
    'SELECT reason, qty_pcs AS qty FROM check_result_rejections WHERE check_result_id = ?',
  );
  for (const c of checks) {
    const base = {
      date: c.date,
      at: c.at,
      sizeCode: c.sizeCode,
      by: c.by,
      ratePaisePerDozen: c.rate,
    };
    if (c.ok > 0) events.push({ ...base, kind: 'ok', qtyPcs: c.ok, reason: null });
    for (const r of rejectionsOf.all(c.id) as Array<{ reason: string; qty: number }>) {
      events.push({ ...base, kind: 'defect', qtyPcs: r.qty, reason: r.reason });
    }
    if (c.missing > 0)
      events.push({ ...base, kind: 'missing', qtyPcs: c.missing, reason: 'missing' });
  }

  // packing: results of "pack" hand-overs made from this job's checked pieces
  const packs = db
    .prepare(
      `WITH lots AS (${lotsSql}),
            cis AS (SELECT a.check_issue_id AS ci FROM check_allocations a
                    JOIN lots ON lots.t = a.checking_lot_type AND lots.i = a.checking_lot_id)
       SELECT DISTINCT pr.id, pr.result_date AS date, pr.created_at AS at, pr.qty_packed AS packed,
              pr.qty_short AS short, pr.short_reason AS shortReason, st.name AS by,
              p.rate_paise_per_dozen AS rate, s.code AS sizeCode
       FROM pack_results pr
       JOIN pack_issues p ON p.id = pr.pack_issue_id AND p.voided_at IS NULL
       JOIN pack_allocations pa ON pa.pack_issue_id = p.id
       JOIN staff st ON st.id = p.staff_id
       JOIN sizes s ON s.id = p.size_id
       WHERE (pa.packing_lot_type = 'check_issue' AND pa.packing_lot_id IN (SELECT ci FROM cis))
          OR (${kind === 'opening' ? 1 : 0} = 1 AND pa.packing_lot_type = 'opening' AND pa.packing_lot_id = ${id})`,
    )
    .all() as Array<{
    id: number;
    date: string;
    at: string;
    packed: number;
    short: number;
    shortReason: string | null;
    by: string;
    rate: number;
    sizeCode: string;
  }>;
  for (const k of packs) {
    const base = {
      date: k.date,
      at: k.at,
      sizeCode: k.sizeCode,
      by: k.by,
      ratePaisePerDozen: k.rate,
    };
    if (k.packed > 0) events.push({ ...base, kind: 'packed', qtyPcs: k.packed, reason: null });
    if (k.short > 0) {
      events.push({ ...base, kind: 'pack_short', qtyPcs: k.short, reason: k.shortReason });
    }
  }

  const order: Record<JobEvent['kind'], number> = {
    given: 0,
    received: 1,
    unstitched: 1,
    ok: 2,
    defect: 2,
    missing: 2,
    packed: 3,
    pack_short: 3,
    written_off: 4,
  };
  return events.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.at.localeCompare(b.at) ||
      order[a.kind] - order[b.kind] ||
      a.sizeCode.localeCompare(b.sizeCode),
  );
}

/** Cut pieces not yet given to anyone, grouped code + color → sizes. */
export function readyToGive(db: Db, officeId: number): ReadyToGive[] {
  const rows = db
    .prepare(
      `SELECT l.model_id AS modelId, m.code AS modelCode, m.image_path AS imagePath,
              l.color_id AS colorId, c.name AS colorName, l.size_id AS sizeId, s.code AS sizeCode,
              SUM(l.qty) AS availablePcs
       FROM stock_ledger l
       JOIN models m ON m.id = l.model_id
       JOIN colors c ON c.id = l.color_id
       JOIN sizes s ON s.id = l.size_id
       WHERE l.stage = 'CUT' AND l.office_id = ?
       GROUP BY l.model_id, l.color_id, l.size_id
       HAVING SUM(l.qty) > 0
       ORDER BY m.code, c.name, s.sort_order, s.code`,
    )
    .all(officeId) as Array<{
    modelId: number;
    modelCode: string;
    imagePath: string | null;
    colorId: number;
    colorName: string;
    sizeId: number;
    sizeCode: string;
    availablePcs: number;
  }>;
  const groups = new Map<string, ReadyToGive>();
  for (const r of rows) {
    const key = `${r.modelId}|${r.colorId}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        modelId: r.modelId,
        modelCode: r.modelCode,
        imagePath: r.imagePath,
        colorId: r.colorId,
        colorName: r.colorName,
        sizes: [],
      };
      groups.set(key, g);
    }
    g.sizes.push({ sizeId: r.sizeId, sizeCode: r.sizeCode, availablePcs: r.availablePcs });
  }
  return [...groups.values()];
}

// ---------------------------------------------------------------------------
// writing a cell
// ---------------------------------------------------------------------------

/** Thrown inside the transaction to roll everything back and answer with this error. */
class SheetStop extends Error {
  constructor(
    public code: number,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export type SheetResult =
  | { ok: true; changed: boolean }
  | { ok: false; code: number; error: string; extra?: Record<string, unknown> };

function run(db: Db, fn: () => boolean): SheetResult {
  try {
    let changed = false;
    db.transaction(() => {
      changed = fn();
    })();
    return { ok: true, changed };
  } catch (err) {
    if (err instanceof SheetStop) {
      return { ok: false, code: err.code, error: err.message, extra: err.extra };
    }
    throw err;
  }
}

/** Unwrap a service result inside the transaction — any failure undoes the whole cell. */
function must<T extends object>(r: ServiceResult<T>): T {
  if (!r.ok) throw new SheetStop(r.code, r.error);
  return r;
}

const bal = (db: Db, sql: string, ...params: unknown[]): number =>
  (db.prepare(sql).get(...params) as { b: number }).b;

type ParsedSource = { kind: 'job'; id: number } | { kind: 'opening'; id: number };

function parseSource(source: string): ParsedSource {
  const [kind, raw] = source.split(':');
  return { kind: kind === 'opening' ? 'opening' : 'job', id: Number(raw) };
}

function jobLine(db: Db, office: Office, lineId: number) {
  const row = db
    .prepare(
      `SELECT l.id, l.job_card_id AS cardId, l.size_id AS sizeId, l.qty_issued_pcs AS given,
              l.rate_paise_per_dozen AS rate, j.status, j.issue_date AS issueDate, j.notes
       FROM job_card_lines l
       JOIN job_cards j ON j.id = l.job_card_id AND j.office_id = ? AND j.voided_at IS NULL
       WHERE l.id = ?`,
    )
    .get(office.id, lineId) as
    | {
        id: number;
        cardId: number;
        sizeId: number;
        given: number;
        rate: number;
        status: string;
        issueDate: string;
        notes: string;
      }
    | undefined;
  if (!row) throw new SheetStop(404, 'That line of the register was not found.');
  return row;
}

/** The checking lots (received batches / opening lot) behind one register line. */
function checkingLots(
  db: Db,
  office: Office,
  src: ParsedSource,
): Array<{ lotType: 'receipt_line' | 'opening'; lotId: number }> {
  if (src.kind === 'job') {
    jobLine(db, office, src.id);
    return (
      db
        .prepare(
          `SELECT rl.id FROM job_receipt_lines rl
           JOIN job_receipts r ON r.id = rl.job_receipt_id AND r.voided_at IS NULL
           WHERE rl.job_card_line_id = ? AND rl.return_type = 'stitched'
           ORDER BY r.receipt_date, rl.id`,
        )
        .all(src.id) as Array<{ id: number }>
    ).map((r) => ({ lotType: 'receipt_line' as const, lotId: r.id }));
  }
  const o = db
    .prepare(
      `SELECT stage FROM opening_balances WHERE id = ? AND office_id = ? AND voided_at IS NULL`,
    )
    .get(src.id, office.id) as { stage: string } | undefined;
  if (!o || (o.stage !== 'CHECKING' && o.stage !== 'PACKING')) {
    throw new SheetStop(404, 'That opening stock was not found.');
  }
  return o.stage === 'CHECKING' ? [{ lotType: 'opening', lotId: src.id }] : [];
}

/** Check issues (not voided) whose goods came from these lots, oldest first. */
function checkIssuesOf(
  db: Db,
  lots: Array<{ lotType: string; lotId: number }>,
): Array<{ id: number; staffId: number; status: string }> {
  const out: Array<{ id: number; staffId: number; status: string }> = [];
  const q = db.prepare(
    `SELECT ci.id, ci.staff_id AS staffId, ci.status FROM check_issues ci
     JOIN check_allocations a ON a.check_issue_id = ci.id
     WHERE a.checking_lot_type = ? AND a.checking_lot_id = ? AND ci.voided_at IS NULL
     ORDER BY ci.id`,
  );
  for (const lot of lots) {
    out.push(...(q.all(lot.lotType, lot.lotId) as typeof out));
  }
  return out.sort((a, b) => a.id - b.id);
}

function lineTotalsNow(db: Db, office: Office, src: ParsedSource): SheetLine {
  const totals = totalsBySource(db, office.id).get(`${src.kind}:${src.id}`) ?? emptyTotals();
  if (src.kind === 'job') {
    const l = jobLine(db, office, src.id);
    return finishLine(
      {
        source: `job:${l.id}`,
        jobCardLineId: l.id,
        sizeId: l.sizeId,
        sizeCode: '',
        ratePaisePerDozen: l.rate,
        givenPcs: l.given,
      },
      totals,
    );
  }
  const o = db
    .prepare('SELECT stage, qty, size_id AS sizeId FROM opening_balances WHERE id = ?')
    .get(src.id) as { stage: 'CHECKING' | 'PACKING'; qty: number; sizeId: number };
  return finishLine(
    {
      source: `opening:${src.id}`,
      jobCardLineId: null,
      sizeId: o.sizeId,
      sizeCode: '',
      ratePaisePerDozen: null,
      givenPcs: null,
    },
    totals,
    { stage: o.stage, qty: o.qty },
  );
}

const lowerError = (what: string, now: number) =>
  new SheetStop(
    409,
    `${what} is already ${formatPieces(now)} — it can only go up here. To correct a mistake, ask the Admin (Full details).`,
    { currentPcs: now },
  );

/** WIP the contractor still holds on a job line (what can still come back). */
function owedOn(db: Db, lineId: number): number {
  return bal(
    db,
    `SELECT COALESCE(SUM(qty),0) AS b FROM stock_ledger
     WHERE stage = 'WIP' AND lot_type = 'job_line' AND lot_id = ?`,
    lineId,
  );
}

/**
 * Record `qty` more pieces back on a job line (one receipt). More than owed needs a
 * reason (422 asks for it); a closed job takes nothing; unstitched is capped at owed.
 */
function addReceipt(
  db: Db,
  office: Office,
  line: ReturnType<typeof jobLine>,
  qty: number,
  date: string,
  returnType: 'stitched' | 'unstitched_return',
  excessReason: string | null | undefined,
  userId: number,
  ip: string | null,
): void {
  const owed = owedOn(db, line.id);
  const stitched = returnType === 'stitched';
  if (line.status === 'closed_with_discrepancy') {
    throw new SheetStop(
      409,
      'This job was closed (the rest was written off) — nothing more can come back on it.',
    );
  }
  if (!stitched && qty > owed) {
    throw new SheetStop(
      409,
      `Only ${formatPieces(owed)} is still with the contractor — that is the most that can come back unstitched.`,
    );
  }
  if (stitched && qty > owed && !excessReason) {
    // more than was owed: allowed, but someone must say why (the server records it)
    throw new SheetStop(
      422,
      `That is ${formatPieces(qty - owed)} more than the contractor still had. Why?`,
      { needReason: true, extraPcs: qty - owed },
    );
  }
  must(
    createReceipt(
      db,
      office,
      line.cardId,
      {
        receiptDate: date,
        imagePath: null,
        notes: '',
        lines: [
          {
            jobCardLineId: line.id,
            qtyPcs: qty,
            returnType,
            discrepancyReason: stitched && qty > owed ? (excessReason as never) : null,
            discrepancyNote: '',
          },
        ],
      },
      userId,
      ip,
    ),
  );
}

/** Back cell: pieces returned by the contractor (stitched, or cloth returned unstitched). */
export function setBack(
  db: Db,
  office: Office,
  input: SheetBackInput,
  userId: number,
  ip: string | null,
): SheetResult {
  return run(db, () => {
    const line = jobLine(db, office, input.jobCardLineId);
    const now = lineTotalsNow(db, office, { kind: 'job', id: line.id });
    const stitched = input.returnType === 'stitched';
    const current = stitched ? now.backPcs : now.unstitchedPcs;
    const delta = input.targetPcs - current;
    if (delta < 0) throw lowerError(stitched ? 'Back' : 'Returned unstitched', current);
    if (delta === 0) return false;
    addReceipt(
      db,
      office,
      line,
      delta,
      input.date,
      input.returnType,
      input.discrepancyReason,
      userId,
      ip,
    );
    return true;
  });
}

type CheckPositions = {
  issues: Array<{ id: number; staffId: number; remaining: number }>;
  pool: Array<{ lotType: 'receipt_line' | 'opening'; lotId: number; available: number }>;
  waiting: number;
};

/**
 * Where a line's unchecked pieces are: with a checker already (an open check issue), or
 * still in the "received, not given to a checker" pool.
 */
function checkPositions(
  db: Db,
  office: Office,
  lots: Array<{ lotType: 'receipt_line' | 'opening'; lotId: number }>,
): CheckPositions {
  const issues = checkIssuesOf(db, lots)
    .filter((i) => i.status === 'open')
    .map((i) => ({
      id: i.id,
      staffId: i.staffId,
      remaining: bal(
        db,
        `SELECT COALESCE(SUM(qty),0) AS b FROM stock_ledger
         WHERE stage = 'CHECKING' AND lot_type = 'check_issue' AND lot_id = ?`,
        i.id,
      ),
    }))
    .filter((i) => i.remaining > 0);
  const pool = lots
    .map((lot) => ({
      ...lot,
      available: bal(
        db,
        `SELECT COALESCE(SUM(qty),0) AS b FROM stock_ledger
         WHERE stage = 'CHECKING' AND office_id = ? AND staff_id IS NULL AND lot_type = ? AND lot_id = ?`,
        office.id,
        lot.lotType,
        lot.lotId,
      ),
    }))
    .filter((lot) => lot.available > 0);
  const waiting =
    issues.reduce((s, i) => s + i.remaining, 0) + pool.reduce((s, p) => s + p.available, 0);
  return { issues, pool, waiting };
}

/**
 * Record `qty` checked pieces (passed, or defective with a reason) on a line: 1) goods
 * this checker already holds, 2) the pool (a new hand-over to this checker, paid at their
 * usual rate), 3) goods someone else was given — they did the checking.
 */
function placeCheck(
  db: Db,
  office: Office,
  lots: Array<{ lotType: 'receipt_line' | 'opening'; lotId: number }>,
  opts: {
    kind: 'ok' | 'defect';
    qty: number;
    reason: string | null | undefined;
    staffId: number;
    date: string;
    /** the checker's pay per dozen for a NEW hand-over; null = their usual rate */
    rate?: number | null;
  },
  userId: number,
  ip: string | null,
): void {
  const { issues, pool, waiting } = checkPositions(db, office, lots);
  if (opts.qty > waiting) {
    throw new SheetStop(
      409,
      waiting === 0
        ? 'Nothing is waiting to be checked here — enter what came back first.'
        : `Only ${formatPieces(waiting)} is waiting to be checked.`,
      { waitingPcs: waiting },
    );
  }
  const isOk = opts.kind === 'ok';
  let left = opts.qty;
  const record = (checkIssueId: number, qty: number) => {
    must(
      recordCheckResult(
        db,
        office,
        checkIssueId,
        {
          resultDate: opts.date,
          qtyPassed: isOk ? qty : 0,
          rejections: isOk ? [] : [{ reason: opts.reason as never, qtyPcs: qty }],
          notes: '',
        },
        userId,
        ip,
      ),
    );
    left -= qty;
  };
  for (const i of issues.filter((x) => x.staffId === opts.staffId)) {
    if (left > 0) record(i.id, Math.min(i.remaining, left));
  }
  for (const lot of pool) {
    if (left <= 0) break;
    const qty = Math.min(lot.available, left);
    const issue = must(
      createCheckIssue(
        db,
        office,
        {
          issueDate: opts.date,
          staffId: opts.staffId,
          lotType: lot.lotType,
          lotId: lot.lotId,
          qtyPcs: qty,
          ratePaisePerDozen: opts.rate ?? null,
          notes: '',
        },
        userId,
        ip,
      ),
    );
    record(issue.id, qty);
  }
  for (const i of issues.filter((x) => x.staffId !== opts.staffId)) {
    if (left > 0) record(i.id, Math.min(i.remaining, left));
  }
  if (left !== 0) throw new SheetStop(409, 'Could not place every piece — nothing was saved.');
}

/** OK / Defects cell: the checker's result for this line's goods. */
export function setChecked(
  db: Db,
  office: Office,
  input: SheetCheckInput,
  userId: number,
  ip: string | null,
): SheetResult {
  const staffError = staffUsable(db, input.staffId, 'Checker');
  if (staffError) return { ok: false, code: 400, error: staffError };
  return run(db, () => {
    const src = parseSource(input.source);
    const lots = checkingLots(db, office, src);
    const now = lineTotalsNow(db, office, src);
    const isOk = input.kind === 'ok';
    const current = isOk ? now.okPcs : now.defectPcs;
    const delta = input.targetPcs - current;
    if (delta < 0) throw lowerError(isOk ? 'OK' : 'Defects', current);
    if (delta === 0) return false;
    if (src.kind === 'opening' && lots.length === 0) {
      throw new SheetStop(
        409,
        'This opening stock was already checked — it is waiting to be packed.',
      );
    }
    placeCheck(
      db,
      office,
      lots,
      {
        kind: input.kind,
        qty: delta,
        reason: input.reason,
        staffId: input.staffId,
        date: input.date,
      },
      userId,
      ip,
    );
    return true;
  });
}

/**
 * Receive (ADR-056, revised 2026-12-05 — "Recd QTY | Defect QTY, receive date"): goods
 * back from the job worker and their checking, in ONE save. `receivedPcs` more come back
 * (a receipt dated `date`); then everything received and not yet checked is checked at
 * once — `defectPcs` defective (with the reason: back to the job worker / missing), the
 * REST passes (OK is automatic). `baseBackPcs` is the Received total the screen showed:
 * if it has changed (a double tap, or someone else just saved), nothing is saved.
 */
export function receive(
  db: Db,
  office: Office,
  input: SheetReceiveInput,
  userId: number,
  ip: string | null,
): SheetResult {
  const staffError =
    staffUsable(db, input.staffId, 'Checker') ??
    (input.packStaffId != null ? staffUsable(db, input.packStaffId, 'Packer') : null);
  if (staffError) return { ok: false, code: 400, error: staffError };
  return run(db, () => {
    const src = parseSource(input.source);
    let changed = false;
    if (input.receivedPcs > 0) {
      if (src.kind !== 'job') {
        throw new SheetStop(
          409,
          'Opening stock was never given out — nothing can be received on it.',
        );
      }
      const line = jobLine(db, office, src.id);
      const before = lineTotalsNow(db, office, src).backPcs;
      if (before !== input.baseBackPcs) {
        throw new SheetStop(
          409,
          `Already saved — received is now ${formatPieces(before)}. Look at the row again before adding more.`,
          { currentPcs: before },
        );
      }
      addReceipt(
        db,
        office,
        line,
        input.receivedPcs,
        input.date,
        'stitched',
        input.excessReason,
        userId,
        ip,
      );
      changed = true;
    }
    const lots = checkingLots(db, office, src);
    const { waiting } = checkPositions(db, office, lots);
    if (input.defectPcs > waiting) {
      throw new SheetStop(
        409,
        waiting === 0
          ? 'Nothing is waiting to be checked here.'
          : `Defects can't be more than the ${formatPieces(waiting)} received and not yet checked.`,
        { waitingPcs: waiting },
      );
    }
    const check = {
      staffId: input.staffId,
      date: input.date,
      rate: input.checkRatePaisePerDozen ?? null,
    };
    if (input.defectPcs > 0) {
      placeCheck(
        db,
        office,
        lots,
        { ...check, kind: 'defect', qty: input.defectPcs, reason: input.reason },
        userId,
        ip,
      );
    }
    const okPcs = waiting - input.defectPcs;
    if (okPcs > 0) {
      placeCheck(db, office, lots, { ...check, kind: 'ok', qty: okPcs, reason: null }, userId, ip);
    }
    // packed in the same save (owner: the block is Allotted · Received · Defects only —
    // good pieces are packed as they are checked, by the packer named in the window).
    // Bundles deliberately kept aside are left alone.
    let packed = 0;
    if (input.packStaffId != null) {
      const pos = packPositions(db, office, src, lots);
      packed =
        pos.pool.reduce((s, p) => s + p.available, 0) +
        pos.held.filter((p) => p.kind === 'pack').reduce((s, p) => s + p.held, 0);
      if (packed > 0) {
        placePack(
          db,
          office,
          pos,
          {
            staffId: input.packStaffId,
            qty: packed,
            date: input.date,
            rate: input.packRatePaisePerDozen ?? null,
            bundles: false,
          },
          userId,
          ip,
        );
      }
    }
    return changed || waiting > 0 || packed > 0;
  });
}

type PackPositions = {
  pool: Array<{ lotType: 'check_issue' | 'opening'; lotId: number; available: number }>;
  held: Array<{ id: number; staffId: number; kind: string; held: number }>;
};

/**
 * Where a line's checked-but-unpacked pieces are: the checked pool per check issue (or
 * the opening lot), packers' open hand-overs, and bundles kept aside.
 */
function packPositions(
  db: Db,
  office: Office,
  src: ParsedSource,
  lots: Array<{ lotType: 'receipt_line' | 'opening'; lotId: number }>,
): PackPositions {
  const checkIssueIds = checkIssuesOf(db, lots).map((i) => i.id);
  const poolLots: Array<{ lotType: 'check_issue' | 'opening'; lotId: number }> = [
    ...checkIssueIds.map((lotId) => ({ lotType: 'check_issue' as const, lotId })),
  ];
  if (src.kind === 'opening' && lots.length === 0) {
    poolLots.push({ lotType: 'opening', lotId: src.id });
  }
  const pool = poolLots
    .map((lot) => ({
      ...lot,
      available: bal(
        db,
        `SELECT COALESCE(SUM(qty),0) AS b FROM stock_ledger
         WHERE stage = 'PACKING' AND office_id = ? AND staff_id IS NULL AND lot_type = ? AND lot_id = ?`,
        office.id,
        lot.lotType,
        lot.lotId,
      ),
    }))
    .filter((lot) => lot.available > 0);
  const packIssues = new Map<number, { id: number; staffId: number; kind: string }>();
  const q = db.prepare(
    `SELECT p.id, p.staff_id AS staffId, p.kind FROM pack_issues p
     JOIN pack_allocations pa ON pa.pack_issue_id = p.id
     WHERE pa.packing_lot_type = ? AND pa.packing_lot_id = ? AND p.voided_at IS NULL
       AND p.office_id = ? AND (p.kind = 'bundle' OR p.status = 'open')`,
  );
  for (const t of poolLots) {
    for (const p of q.all(t.lotType, t.lotId, office.id) as Array<{
      id: number;
      staffId: number;
      kind: string;
    }>) {
      packIssues.set(p.id, p);
    }
  }
  const held = [...packIssues.values()]
    .map((p) => ({
      ...p,
      held: bal(
        db,
        `SELECT COALESCE(SUM(qty),0) AS b FROM stock_ledger
         WHERE stage = 'PACKING' AND lot_type = 'pack_issue' AND lot_id = ?`,
        p.id,
      ),
    }))
    .filter((p) => p.held > 0)
    .sort((a, b) => a.id - b.id);
  return { pool, held };
}

/**
 * Pack `qty` pieces of a line: 1) pieces this packer already holds, 2) the checked pool
 * (a new hand-over at the packer's rate), 3) bundles kept aside (only when asked —
 * pieces kept aside are not packed by accident), 4) pieces another packer holds.
 */
function placePack(
  db: Db,
  office: Office,
  pos: PackPositions,
  opts: { staffId: number; qty: number; date: string; rate: number | null; bundles: boolean },
  userId: number,
  ip: string | null,
): void {
  let left = opts.qty;
  const packFrom = (packIssueId: number, qty: number) => {
    must(
      recordPackResult(
        db,
        office,
        packIssueId,
        { resultDate: opts.date, qtyPacked: qty, qtyShort: 0, shortReason: null, notes: '' },
        userId,
        ip,
      ),
    );
    left -= qty;
  };
  const allot = (lotType: 'check_issue' | 'opening' | 'pack_issue', lotId: number, qty: number) =>
    must(
      createPackIssue(
        db,
        office,
        {
          issueDate: opts.date,
          staffId: opts.staffId,
          lotType,
          lotId,
          qtyPcs: qty,
          kind: 'pack',
          label: '',
          ratePaisePerDozen: opts.rate,
          notes: '',
        },
        userId,
        ip,
      ),
    ).id;
  for (const p of pos.held.filter((x) => x.kind === 'pack' && x.staffId === opts.staffId)) {
    if (left > 0) packFrom(p.id, Math.min(p.held, left));
  }
  for (const lot of pos.pool) {
    if (left <= 0) break;
    const qty = Math.min(lot.available, left);
    packFrom(allot(lot.lotType, lot.lotId, qty), qty);
  }
  if (opts.bundles) {
    for (const b of pos.held.filter((x) => x.kind === 'bundle')) {
      if (left <= 0) break;
      const qty = Math.min(b.held, left);
      packFrom(allot('pack_issue', b.id, qty), qty);
    }
  }
  for (const p of pos.held.filter((x) => x.kind === 'pack' && x.staffId !== opts.staffId)) {
    if (left > 0) packFrom(p.id, Math.min(p.held, left));
  }
  if (left !== 0) throw new SheetStop(409, 'Could not place every piece — nothing was saved.');
}

/** Packed cell: checked goods packed into finished goods. */
export function setPacked(
  db: Db,
  office: Office,
  input: SheetPackInput,
  userId: number,
  ip: string | null,
): SheetResult {
  const staffError = staffUsable(db, input.staffId, 'Packer');
  if (staffError) return { ok: false, code: 400, error: staffError };
  return run(db, () => {
    const src = parseSource(input.source);
    const lots = checkingLots(db, office, src);
    const now = lineTotalsNow(db, office, src);
    const delta = input.targetPcs - now.packedPcs;
    if (delta < 0) throw lowerError('Packed', now.packedPcs);
    if (delta === 0) return false;
    const pos = packPositions(db, office, src, lots);
    const waiting =
      pos.pool.reduce((s, p) => s + p.available, 0) + pos.held.reduce((s, p) => s + p.held, 0);
    if (delta > waiting) {
      throw new SheetStop(
        409,
        waiting === 0
          ? 'Nothing is waiting to be packed here — enter OK first.'
          : `Only ${formatPieces(waiting)} is checked and waiting to be packed.`,
        { waitingPcs: waiting },
      );
    }
    placePack(
      db,
      office,
      pos,
      {
        staffId: input.staffId,
        qty: delta,
        date: input.date,
        rate: input.packRatePaisePerDozen ?? null,
        bundles: true,
      },
      userId,
      ip,
    );
    return true;
  });
}

/** Given / rate cells: Given only before anything came back; the rate any time. */
export function setLine(
  db: Db,
  office: Office,
  input: SheetLineInput,
  userId: number,
  ip: string | null,
): SheetResult {
  return run(db, () => {
    const line = jobLine(db, office, input.jobCardLineId);
    const lines = db
      .prepare(
        `SELECT id, size_id AS sizeId, qty_issued_pcs AS qty, unit_entered AS unit,
                rate_paise_per_dozen AS rate
         FROM job_card_lines WHERE job_card_id = ? ORDER BY id`,
      )
      .all(line.cardId) as Array<{
      id: number;
      sizeId: number;
      qty: number;
      unit: 'dozens' | 'pieces';
      rate: number;
    }>;
    const started =
      bal(
        db,
        'SELECT COUNT(*) AS b FROM job_receipts WHERE job_card_id = ? AND voided_at IS NULL',
        line.cardId,
      ) > 0 || line.status === 'closed_with_discrepancy';
    const newGiven = input.givenPcs ?? line.given;
    const newRate = input.ratePaisePerDozen ?? line.rate;
    if (newGiven === line.given && newRate === line.rate) return false;
    if (newGiven !== line.given && started) {
      throw new SheetStop(
        409,
        'Goods have already come back on this job, so Given is fixed. To give more, use "Give more".',
      );
    }
    must(
      editJobCard(
        db,
        office,
        line.cardId,
        {
          issueDate: line.issueDate,
          notes: line.notes,
          lines: lines.map((l) => ({
            sizeId: l.sizeId,
            qtyIssuedPcs: l.id === line.id ? newGiven : l.qty,
            unitEntered: l.unit,
            ratePaisePerDozen: l.id === line.id ? newRate : l.rate,
          })),
        },
        userId,
        ip,
      ),
    );
    return true;
  });
}
