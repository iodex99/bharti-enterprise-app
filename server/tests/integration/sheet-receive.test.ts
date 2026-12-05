import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { runReconciliation } from '../../src/services/reconciliation.service';
import { loginAs, makeTestContext, type TestContext } from '../helpers';

/**
 * The register's Receive (revised 2026-12-05, owner's note: "Recd QTY | Defect QTY,
 * receive date"): goods back AND their checking in one save. The defective ones go
 * back to the job worker (or are missing), the rest count as OK automatically; Packed
 * stays a separate step. A repeated save is refused by `baseBackPcs`.
 */
let ctx: TestContext;
let operator: string;
let owner: string;
let lineId = 0;
let cardId = 0;

type Line = {
  jobCardLineId: number | null;
  backPcs: number;
  defectPcs: number;
  reworkPcs: number;
  missingPcs: number;
  okPcs: number;
  packedPcs: number;
  withContractorPcs: number;
  toCheckPcs: number;
  toPackPcs: number;
  done: boolean;
};

const D = '2026-09-10';
const post = (path: string, body: Record<string, unknown>, cookie = operator) =>
  request(ctx.app).post(`/api/sheet/${path}`).set('Cookie', cookie).send(body);
async function line(): Promise<Line> {
  const res = await request(ctx.app).get('/api/sheet').set('Cookie', owner);
  const box = res.body.boxes.find((b: { jobCardId: number }) => b.jobCardId === cardId);
  return box.lines[0];
}
const recv = (base: number, received: number, defect = 0, reason: string | null = null) =>
  post('receive', {
    date: D,
    source: `job:${lineId}`,
    baseBackPcs: base,
    receivedPcs: received,
    defectPcs: defect,
    reason,
    staffId: 1,
  });

beforeAll(async () => {
  ctx = await makeTestContext();
  operator = await loginAs(ctx.app, 'operator', 'Operator@123');
  owner = await loginAs(ctx.app, 'owner', 'Owner@123');
  ctx.db.exec(`
    INSERT INTO colors (id, name, created_by) VALUES (1, 'Maroon', 1);
    INSERT INTO sizes (id, code, sort_order, created_by) VALUES (1, 'HR', 1, 1);
    INSERT INTO vendors (id, name, created_by) VALUES (1, 'V1', 1);
    INSERT INTO contractors (id, name, default_rate_paise_per_dozen, created_by) VALUES (1, 'Rafiq', 4000, 1);
    INSERT INTO staff (id, name, role, default_rate_paise_per_dozen, created_by) VALUES (1, 'Pooja', 'both', 300, 1);
  `);
  const purchase = await request(ctx.app).post('/api/purchases').set('Cookie', operator).send({
    purchaseDate: '2026-09-01',
    receivedDate: '2026-09-01',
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
      cutDate: '2026-09-02',
      rawLotType: 'purchase',
      rawLotId: purchase.body.id,
      notes: '',
      lines: [{ sizeId: 1, code: '777', qtyPcs: 120, clothPerPcInchC: 1000, widthCount: 3 }],
    });
  if (cut.status !== 201) throw new Error(cut.text);
  const modelId = (
    ctx.db.prepare("SELECT id FROM models WHERE code = '777'").get() as { id: number }
  ).id;
  const job = await request(ctx.app)
    .post('/api/jobs')
    .set('Cookie', operator)
    .send({
      issueDate: '2026-09-03',
      contractorId: 1,
      notes: '',
      lines: [{ modelId, colorId: 1, sizeId: 1, qtyIssuedPcs: 120, ratePaisePerDozen: 4000 }],
    });
  cardId = job.body.cards[0].id;
  lineId = (
    ctx.db.prepare('SELECT id FROM job_card_lines WHERE job_card_id = ?').get(cardId) as {
      id: number;
    }
  ).id;
}, 60_000);
afterAll(() => ctx.cleanup());

describe('Register — Receive (received + defects in one save, OK automatic)', () => {
  it('owner cannot receive', async () => {
    expect((await recv(0, 12, 0, null).set('Cookie', owner)).status).toBe(403);
  });

  it('records the receipt and checks it: the rest is OK straight away', async () => {
    const res = await recv(0, 60);
    expect(res.status).toBe(200);
    const l = await line();
    expect(l).toMatchObject({
      backPcs: 60,
      okPcs: 60,
      defectPcs: 0,
      toCheckPcs: 0,
      toPackPcs: 60,
      withContractorPcs: 60,
    });
    // the receipt is dated as entered, and the checker's hand-over is at her rate
    const r = ctx.db.prepare('SELECT receipt_date FROM job_receipts').get() as {
      receipt_date: string;
    };
    expect(r.receipt_date).toBe(D);
    const ci = ctx.db.prepare('SELECT staff_id, rate_paise_per_dozen FROM check_issues').get() as {
      staff_id: number;
      rate_paise_per_dozen: number;
    };
    expect(ci).toEqual({ staff_id: 1, rate_paise_per_dozen: 300 });
  });

  it('a repeated save (same screen total) saves nothing', async () => {
    const again = await recv(0, 60);
    expect(again.status).toBe(409);
    expect(again.body.error).toMatch(/Already saved/);
    expect((await line()).backPcs).toBe(60);
  });

  it('defects need a reason; they go back to the job worker, the rest is OK', async () => {
    expect((await recv(60, 36, 6)).status).toBe(400); // no reason
    const res = await recv(60, 36, 6, 'stitching_issue');
    expect(res.status).toBe(200);
    const l = await line();
    expect(l).toMatchObject({ backPcs: 96, defectPcs: 6, reworkPcs: 6, okPcs: 90, toCheckPcs: 0 });
    // 120 given + 6 rework − 96 back
    expect(l.withContractorPcs).toBe(30);
  });

  it('missing pieces are a defect reason and come off the pay', async () => {
    const res = await recv(96, 12, 2, 'missing');
    expect(res.status).toBe(200);
    const l = await line();
    expect(l).toMatchObject({ backPcs: 108, missingPcs: 2, okPcs: 100, withContractorPcs: 18 });
  });

  it('defects cannot be more than what came in and is unchecked', async () => {
    const res = await recv(108, 6, 7, 'damage');
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/can't be more than the 6pc/);
    expect((await line()).backPcs).toBe(108); // nothing saved
  });

  it('more back than the job worker had asks why first', async () => {
    const ask = await recv(108, 30);
    expect(ask.status).toBe(422);
    expect(ask.body).toMatchObject({ needReason: true, extraPcs: 12 });
    const ok = await post('receive', {
      date: D,
      source: `job:${lineId}`,
      baseBackPcs: 108,
      receivedPcs: 30,
      defectPcs: 0,
      staffId: 1,
      excessReason: 'other',
    });
    expect(ok.status).toBe(200);
    expect(await line()).toMatchObject({ backPcs: 138, okPcs: 130, withContractorPcs: 0 });
  });

  it('packing then turns the row green', async () => {
    const res = await post('pack', {
      date: D,
      source: `job:${lineId}`,
      staffId: 1,
      targetPcs: 130,
    });
    expect(res.status).toBe(200);
    expect(await line()).toMatchObject({ packedPcs: 130, toPackPcs: 0, done: true });
  });

  it('every piece is still accounted for (reconciliation green)', () => {
    const r = runReconciliation(ctx.db);
    expect(r.checks.filter((c) => !c.ok)).toEqual([]);
  });
});
