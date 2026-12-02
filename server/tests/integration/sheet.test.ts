import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { runReconciliation } from '../../src/services/reconciliation.service';
import { loginAs, makeTestContext, type TestContext } from '../helpers';

/**
 * Work Register (ADR-056): one box per job, cells Given | Back | Defects | OK | Packed,
 * each saved by its NEW TOTAL. The box turns green only when everything given came back,
 * was checked and was packed — and every save goes through the real job / checking /
 * packing services, so stock, contractor pay, checker/packer pay and reconciliation hold.
 */
let ctx: TestContext;
let admin: string;
let operator: string;
let owner: string;
let modelId = 0;
let cardId = 0;
let lineXS = 0;
let lineS = 0;

type Line = {
  source: string;
  jobCardLineId: number | null;
  givenPcs: number | null;
  backPcs: number;
  defectPcs: number;
  reworkPcs: number;
  missingPcs: number;
  defectsByReason: Record<string, number>;
  okPcs: number;
  packedPcs: number;
  keptAsidePcs: number;
  withContractorPcs: number;
  toCheckPcs: number;
  toPackPcs: number;
  done: boolean;
};
type Box = {
  key: string;
  jobCardId: number | null;
  contractorName: string | null;
  started: boolean;
  done: boolean;
  lastStaffId: number | null;
  lines: Line[];
};

async function sheet(): Promise<{ boxes: Box[]; ready: Array<Record<string, unknown>> }> {
  const res = await request(ctx.app).get('/api/sheet').set('Cookie', owner);
  expect(res.status).toBe(200);
  return res.body;
}
const box = async (key: string) => (await sheet()).boxes.find((b) => b.key === key)!;
const line = async (key: string, lineId: number) =>
  (await box(key)).lines.find((l) => l.jobCardLineId === lineId)!;

const post = (path: string, body: Record<string, unknown>, cookie = operator) =>
  request(ctx.app).post(`/api/sheet/${path}`).set('Cookie', cookie).send(body);

const D = '2026-08-10';

beforeAll(async () => {
  ctx = await makeTestContext();
  admin = await loginAs(ctx.app, 'admin', 'Admin@123');
  operator = await loginAs(ctx.app, 'operator', 'Operator@123');
  owner = await loginAs(ctx.app, 'owner', 'Owner@123');
  ctx.db.exec(`
    INSERT INTO colors (id, name, created_by) VALUES (1, 'Maroon', 1);
    INSERT INTO sizes (id, code, sort_order, created_by) VALUES (1, 'XS', 1, 1), (2, 'S', 2, 1);
    INSERT INTO vendors (id, name, created_by) VALUES (1, 'V1', 1);
    INSERT INTO contractors (id, name, default_rate_paise_per_dozen, created_by) VALUES (1, 'Rafiq', 4000, 1);
    INSERT INTO staff (id, name, role, default_rate_paise_per_dozen, created_by) VALUES
      (1, 'Pooja', 'both', 300, 1), (2, 'Deepa', 'both', 250, 1);
  `);
  const purchase = await request(ctx.app).post('/api/purchases').set('Cookie', operator).send({
    purchaseDate: '2026-08-01',
    receivedDate: '2026-08-01',
    vendorId: 1,
    colorId: 1,
    lenInchC: 360000,
    widthInchC: 4400,
    ratePaisePerYard: 4000,
    notes: '',
  });
  const cut = await request(ctx.app)
    .post('/api/cutting')
    .set('Cookie', operator)
    .send({
      cutDate: '2026-08-02',
      rawLotType: 'purchase',
      rawLotId: purchase.body.id,
      notes: '',
      lines: [
        { sizeId: 1, code: '315', qtyPcs: 120, clothPerPcInchC: 1000, widthCount: 3 },
        { sizeId: 2, code: '315', qtyPcs: 60, clothPerPcInchC: 1000, widthCount: 3 },
      ],
    });
  if (cut.status !== 201) throw new Error(`fixture cutting failed: ${cut.text}`);
  modelId = (ctx.db.prepare("SELECT id FROM models WHERE code = '315'").get() as { id: number }).id;
}, 60_000); // cold start + three password hashes + purchase + cutting
afterAll(() => ctx.cleanup());

describe('Work Register', () => {
  it('shows cut goods as ready to give out, per code + color with every size', async () => {
    const { ready, boxes } = await sheet();
    expect(boxes).toHaveLength(0);
    expect(ready).toHaveLength(1);
    expect(ready[0]).toMatchObject({ modelCode: '315', colorName: 'Maroon' });
    expect(ready[0]!.sizes).toEqual([
      { sizeId: 1, sizeCode: 'XS', availablePcs: 120 },
      { sizeId: 2, sizeCode: 'S', availablePcs: 60 },
    ]);
  });

  it('giving out (the existing job issue) makes ONE box with a line per size', async () => {
    const res = await request(ctx.app)
      .post('/api/jobs')
      .set('Cookie', operator)
      .send({
        issueDate: D,
        contractorId: 1,
        notes: '',
        lines: [
          { modelId, colorId: 1, sizeId: 1, qtyIssuedPcs: 120, ratePaisePerDozen: 4000 },
          { modelId, colorId: 1, sizeId: 2, qtyIssuedPcs: 60, ratePaisePerDozen: 4000 },
        ],
      });
    expect(res.status).toBe(201);
    cardId = res.body.cards[0].id;
    const ids = ctx.db
      .prepare('SELECT id, size_id FROM job_card_lines WHERE job_card_id = ? ORDER BY size_id')
      .all(cardId) as Array<{ id: number }>;
    lineXS = ids[0]!.id;
    lineS = ids[1]!.id;
    const b = await box(`job:${cardId}`);
    expect(b.contractorName).toBe('Rafiq');
    expect(b.started).toBe(false);
    expect(b.done).toBe(false);
    expect(b.lines.map((l) => [l.givenPcs, l.withContractorPcs])).toEqual([
      [120, 120],
      [60, 60],
    ]);
    expect((await sheet()).ready).toHaveLength(0); // everything cut was given out
  });

  it('Given can be changed until goods come back; the rate any time', async () => {
    expect((await post('line', { jobCardLineId: lineS, givenPcs: 48 })).status).toBe(200);
    expect((await line(`job:${cardId}`, lineS)).givenPcs).toBe(48);
    // the 12 taken off went back to cut stock
    expect((await sheet()).ready[0]!.sizes).toEqual([
      { sizeId: 2, sizeCode: 'S', availablePcs: 12 },
    ]);
    expect((await post('line', { jobCardLineId: lineS, givenPcs: 60 })).status).toBe(200);
  });

  it('owner (read-only) cannot write a cell', async () => {
    const res = await post('back', { date: D, jobCardLineId: lineXS, targetPcs: 12 }, owner);
    expect(res.status).toBe(403);
  });

  it('Back records only the difference — repeating the same total changes nothing', async () => {
    const first = await post('back', { date: D, jobCardLineId: lineXS, targetPcs: 60 });
    expect(first.status).toBe(200);
    expect(first.body.changed).toBe(true);
    const again = await post('back', { date: D, jobCardLineId: lineXS, targetPcs: 60 });
    expect(again.body.changed).toBe(false); // the double tap
    const more = await post('back', { date: D, jobCardLineId: lineXS, targetPcs: 96 });
    expect(more.body.changed).toBe(true);
    const receipts = ctx.db
      .prepare(
        `SELECT rl.qty_pcs FROM job_receipt_lines rl WHERE rl.job_card_line_id = ? ORDER BY rl.id`,
      )
      .all(lineXS) as Array<{ qty_pcs: number }>;
    expect(receipts.map((r) => r.qty_pcs)).toEqual([60, 36]);
    const l = await line(`job:${cardId}`, lineXS);
    expect(l).toMatchObject({ backPcs: 96, withContractorPcs: 24, toCheckPcs: 96 });
    expect((await box(`job:${cardId}`)).started).toBe(true);
  });

  it('Back can never go down from the register, and Given is fixed once goods came back', async () => {
    const down = await post('back', { date: D, jobCardLineId: lineXS, targetPcs: 50 });
    expect(down.status).toBe(409);
    expect(down.body.error).toMatch(/can only go up/);
    const given = await post('line', { jobCardLineId: lineXS, givenPcs: 132 });
    expect(given.status).toBe(409);
    expect(given.body.error).toMatch(/Give more/);
    // the rate can still be corrected (dues re-price)
    expect((await post('line', { jobCardLineId: lineXS, ratePaisePerDozen: 4500 })).status).toBe(
      200,
    );
  });

  it('more back than owed asks WHY first, then records the extra with that reason', async () => {
    const ask = await post('back', { date: D, jobCardLineId: lineS, targetPcs: 66 });
    expect(ask.status).toBe(422);
    expect(ask.body).toMatchObject({ needReason: true, extraPcs: 6 });
    expect((await line(`job:${cardId}`, lineS)).backPcs).toBe(0); // nothing saved
    const ok = await post('back', {
      date: D,
      jobCardLineId: lineS,
      targetPcs: 66,
      discrepancyReason: 'other',
    });
    expect(ok.status).toBe(200);
    expect((await line(`job:${cardId}`, lineS)).backPcs).toBe(66);
  });

  it('OK cannot exceed what is waiting to be checked', async () => {
    const res = await post('check', {
      date: D,
      source: `job:${lineXS}`,
      staffId: 1,
      kind: 'ok',
      targetPcs: 200,
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/Only 8dz is waiting to be checked/);
  });

  it('Defects need a reason; they go back to the contractor and come off their pay', async () => {
    const noReason = await post('check', {
      date: D,
      source: `job:${lineXS}`,
      staffId: 1,
      kind: 'defect',
      targetPcs: 6,
    });
    expect(noReason.status).toBe(400);
    const res = await post('check', {
      date: D,
      source: `job:${lineXS}`,
      staffId: 1,
      kind: 'defect',
      targetPcs: 6,
      reason: 'stitching_issue',
    });
    expect(res.status).toBe(200);
    const more = await post('check', {
      date: D,
      source: `job:${lineXS}`,
      staffId: 1,
      kind: 'defect',
      targetPcs: 8,
      reason: 'missing',
    });
    expect(more.status).toBe(200);
    const l = await line(`job:${cardId}`, lineXS);
    expect(l).toMatchObject({ defectPcs: 8, reworkPcs: 6, missingPcs: 2, toCheckPcs: 88 });
    expect(l.defectsByReason).toEqual({ stitching_issue: 6, missing: 2 });
    // rework is owed again by the contractor: 120 given + 6 rework − 96 back
    expect(l.withContractorPcs).toBe(30);
    // the checker's hand-over was made at her usual rate (pay keeps working)
    const issue = ctx.db
      .prepare('SELECT staff_id, rate_paise_per_dozen FROM check_issues ORDER BY id LIMIT 1')
      .get() as { staff_id: number; rate_paise_per_dozen: number };
    expect(issue).toEqual({ staff_id: 1, rate_paise_per_dozen: 300 });
    // contractor payable = (96 back − 6 rework − 2 missing) × ₹45/dz
    const dues = await request(ctx.app).get('/api/jobs').set('Cookie', owner);
    const card = dues.body.items.find((j: { id: number }) => j.id === cardId);
    expect(card.reworkPcs).toBe(6);
    expect(card.missingPcs).toBe(2);
  });

  it('OK by total; the box remembers who checked (pre-fill for checker and packer)', async () => {
    const res = await post('check', {
      date: D,
      source: `job:${lineXS}`,
      staffId: 1,
      kind: 'ok',
      targetPcs: 88,
    });
    expect(res.status).toBe(200);
    const again = await post('check', {
      date: D,
      source: `job:${lineXS}`,
      staffId: 1,
      kind: 'ok',
      targetPcs: 88,
    });
    expect(again.body.changed).toBe(false);
    const b = await box(`job:${cardId}`);
    expect(b.lastStaffId).toBe(1);
    const l = b.lines.find((x) => x.jobCardLineId === lineXS)!;
    expect(l).toMatchObject({ okPcs: 88, toCheckPcs: 0, toPackPcs: 88 });
  });

  it('pieces already handed to another checker are used, and paid to that checker', async () => {
    // old screen: S goods handed to Deepa (staff 2) but no result yet
    const rl = ctx.db
      .prepare(`SELECT id FROM job_receipt_lines WHERE job_card_line_id = ?`)
      .get(lineS) as { id: number };
    const hand = await request(ctx.app).post('/api/checking').set('Cookie', operator).send({
      issueDate: D,
      staffId: 2,
      lotType: 'receipt_line',
      lotId: rl.id,
      qtyPcs: 30,
      notes: '',
    });
    expect(hand.status).toBe(201);
    // Pooja records 66 OK: 36 from the pool (new hand-over to Pooja) + 30 Deepa held
    const res = await post('check', {
      date: D,
      source: `job:${lineS}`,
      staffId: 1,
      kind: 'ok',
      targetPcs: 66,
    });
    expect(res.status).toBe(200);
    const byStaff = ctx.db
      .prepare(
        `SELECT ci.staff_id AS staff, SUM(cr.qty_passed) AS passed FROM check_results cr
         JOIN check_issues ci ON ci.id = cr.check_issue_id WHERE ci.size_id = 2 GROUP BY ci.staff_id`,
      )
      .all() as Array<{ staff: number; passed: number }>;
    expect(byStaff).toEqual([
      { staff: 1, passed: 36 },
      { staff: 2, passed: 30 },
    ]);
  });

  it('Packed cannot exceed checked goods; packs by total; packer pay snapshotted', async () => {
    const tooMuch = await post('pack', {
      date: D,
      source: `job:${lineXS}`,
      staffId: 1,
      targetPcs: 100,
    });
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.body.error).toMatch(/7dz 4pc is checked and waiting/);
    const res = await post('pack', { date: D, source: `job:${lineXS}`, staffId: 1, targetPcs: 88 });
    expect(res.status).toBe(200);
    const again = await post('pack', {
      date: D,
      source: `job:${lineXS}`,
      staffId: 1,
      targetPcs: 88,
    });
    expect(again.body.changed).toBe(false);
    const l = await line(`job:${cardId}`, lineXS);
    expect(l).toMatchObject({ packedPcs: 88, toPackPcs: 0 });
    const fg = ctx.db
      .prepare(
        "SELECT COALESCE(SUM(qty),0) AS q FROM stock_ledger WHERE stage = 'FG' AND size_id = 1",
      )
      .get() as { q: number };
    expect(fg.q).toBe(88);
  });

  it('packing also takes goods kept aside as a bundle', async () => {
    // keep 30 of S aside as a bundle (old screen), then pack all 66 of S from the register
    const ci = ctx.db
      .prepare(
        `SELECT ci.id FROM check_issues ci WHERE ci.size_id = 2 AND ci.staff_id = 1 ORDER BY ci.id LIMIT 1`,
      )
      .get() as { id: number };
    const bundle = await request(ctx.app).post(`/api/packing`).set('Cookie', operator).send({
      issueDate: D,
      staffId: 2,
      lotType: 'check_issue',
      lotId: ci.id,
      qtyPcs: 30,
      kind: 'bundle',
      label: 'Diwali reserve',
      notes: '',
    });
    expect(bundle.status).toBe(201);
    expect((await line(`job:${cardId}`, lineS)).keptAsidePcs).toBe(30);
    const res = await post('pack', { date: D, source: `job:${lineS}`, staffId: 1, targetPcs: 66 });
    expect(res.status).toBe(200);
    const l = await line(`job:${cardId}`, lineS);
    expect(l).toMatchObject({ packedPcs: 66, toPackPcs: 0, keptAsidePcs: 0 });
  });

  it('the box is NOT green while rework is still with the contractor', async () => {
    const b = await box(`job:${cardId}`);
    const xs = b.lines.find((x) => x.jobCardLineId === lineXS)!;
    expect(xs.withContractorPcs).toBe(30); // 24 never returned + 6 rework
    expect(b.done).toBe(false);
  });

  it('turns GREEN once the rest and the rework come back, are checked and packed', async () => {
    // contractor returns the remaining 24 + the 6 fixed = back total 126
    expect((await post('back', { date: D, jobCardLineId: lineXS, targetPcs: 126 })).status).toBe(
      200,
    );
    expect(
      (
        await post('check', {
          date: D,
          source: `job:${lineXS}`,
          staffId: 1,
          kind: 'ok',
          targetPcs: 118,
        })
      ).status,
    ).toBe(200);
    let b = await box(`job:${cardId}`);
    expect(b.done).toBe(false); // checked but not packed yet
    expect(
      (await post('pack', { date: D, source: `job:${lineXS}`, staffId: 1, targetPcs: 118 })).status,
    ).toBe(200);
    b = await box(`job:${cardId}`);
    const xs = b.lines.find((x) => x.jobCardLineId === lineXS)!;
    expect(xs).toMatchObject({
      givenPcs: 120,
      backPcs: 126,
      defectPcs: 8,
      okPcs: 118,
      packedPcs: 118,
      withContractorPcs: 0,
      toCheckPcs: 0,
      toPackPcs: 0,
      done: true,
    });
    expect(b.done).toBe(true);
  });

  it('opening stock waiting for checking gets its own box with the same cells', async () => {
    const ob = await request(ctx.app).post('/api/opening-balances').set('Cookie', admin).send({
      balanceDate: '2026-08-01',
      stage: 'CHECKING',
      modelCode: '900',
      colorId: 1,
      sizeId: 1,
      qty: 24,
      note: '',
    });
    expect(ob.status).toBe(201);
    const key = `opening:${ob.body.id}`;
    let b = await box(key);
    expect(b.contractorName).toBeNull();
    expect(b.lines[0]).toMatchObject({ givenPcs: null, backPcs: 24, toCheckPcs: 24, done: false });
    expect(
      (
        await post('check', {
          date: D,
          source: key,
          staffId: 2,
          kind: 'defect',
          targetPcs: 2,
          reason: 'damage',
        })
      ).status,
    ).toBe(200);
    expect(
      (await post('check', { date: D, source: key, staffId: 2, kind: 'ok', targetPcs: 22 })).status,
    ).toBe(200);
    expect((await post('pack', { date: D, source: key, staffId: 2, targetPcs: 22 })).status).toBe(
      200,
    );
    b = await box(key);
    expect(b.lines[0]).toMatchObject({ okPcs: 22, defectPcs: 2, packedPcs: 22, done: true });
  });

  it('opening stock already checked (waiting for packing) is packed from its box', async () => {
    const ob = await request(ctx.app).post('/api/opening-balances').set('Cookie', admin).send({
      balanceDate: '2026-08-01',
      stage: 'PACKING',
      modelCode: '901',
      colorId: 1,
      sizeId: 2,
      qty: 12,
      note: '',
    });
    const key = `opening:${ob.body.id}`;
    expect((await box(key)).lines[0]).toMatchObject({ okPcs: 12, toCheckPcs: 0, toPackPcs: 12 });
    const check = await post('check', {
      date: D,
      source: key,
      staffId: 1,
      kind: 'ok',
      targetPcs: 13, // already counts as checked (OK = 12): nothing left to check
    });
    expect(check.status).toBe(409);
    expect(check.body.error).toMatch(/already checked/);
    expect((await post('pack', { date: D, source: key, staffId: 1, targetPcs: 12 })).status).toBe(
      200,
    );
    expect((await box(key)).done).toBe(true);
  });

  it('a failed cell saves nothing at all (one transaction)', async () => {
    const before = ctx.db.prepare('SELECT COUNT(*) AS n FROM check_issues').get() as { n: number };
    const res = await post('check', {
      date: D,
      source: `job:${lineXS}`,
      staffId: 99,
      kind: 'ok',
      targetPcs: 1,
    });
    expect(res.status).toBe(400);
    const after = ctx.db.prepare('SELECT COUNT(*) AS n FROM check_issues').get() as { n: number };
    expect(after.n).toBe(before.n);
  });

  it('every piece is still accounted for (reconciliation green)', () => {
    const r = runReconciliation(ctx.db);
    expect(r.checks.filter((c) => !c.ok)).toEqual([]);
    expect(r.ok).toBe(true);
  });
});
