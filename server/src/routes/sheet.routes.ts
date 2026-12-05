import { Router, type Response } from 'express';
import {
  sheetBackSchema,
  sheetCheckSchema,
  sheetLineSchema,
  sheetPackSchema,
  sheetReceiveSchema,
} from '@shared';
import { getDb } from '../db/connection';
import { requireAuth, requireRole } from '../middleware/auth';
import { officeOf } from '../middleware/office';
import { validateBody } from '../middleware/validate';
import {
  jobHistory,
  readyToGive,
  receive,
  setBack,
  setChecked,
  setLine,
  setPacked,
  sheetBoxes,
  type SheetResult,
} from '../services/sheet.service';

/**
 * Work Register (ADR-056). GET is the whole sheet for the active office; each POST saves
 * ONE cell by its new total (see sheet.service). Giving goods out still uses
 * POST /api/jobs, closing a job POST /api/jobs/:id/close — the register calls those.
 */
export function sheetRoutes(): Router {
  const router = Router();

  router.get('/', requireAuth, (req, res) => {
    const db = getDb();
    const office = officeOf(req);
    res.json({
      boxes: sheetBoxes(db, office.id, new Date().toISOString()),
      ready: readyToGive(db, office.id),
    });
  });

  /** Everything that happened on one job (or opening lot) — the block's "Details". */
  router.get('/history/:key', requireAuth, (req, res) => {
    const key = String(req.params.key);
    if (!/^(job|opening):\d{1,12}$/.test(key)) {
      res.status(400).json({ error: 'Unknown job.' });
      return;
    }
    const events = jobHistory(getDb(), officeOf(req), key);
    if (!events) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    res.json({ events });
  });

  const answer = (res: Response, result: SheetResult) => {
    if (!result.ok) {
      res.status(result.code).json({ error: result.error, ...(result.extra ?? {}) });
      return;
    }
    res.json({ changed: result.changed });
  };

  router.post(
    '/back',
    requireRole('admin', 'operator'),
    validateBody(sheetBackSchema),
    (req, res) =>
      answer(res, setBack(getDb(), officeOf(req), req.body, req.user!.id, req.ip ?? null)),
  );
  router.post(
    '/check',
    requireRole('admin', 'operator'),
    validateBody(sheetCheckSchema),
    (req, res) =>
      answer(res, setChecked(getDb(), officeOf(req), req.body, req.user!.id, req.ip ?? null)),
  );
  router.post(
    '/pack',
    requireRole('admin', 'operator'),
    validateBody(sheetPackSchema),
    (req, res) =>
      answer(res, setPacked(getDb(), officeOf(req), req.body, req.user!.id, req.ip ?? null)),
  );
  router.post(
    '/line',
    requireRole('admin', 'operator'),
    validateBody(sheetLineSchema),
    (req, res) =>
      answer(res, setLine(getDb(), officeOf(req), req.body, req.user!.id, req.ip ?? null)),
  );
  router.post(
    '/receive',
    requireRole('admin', 'operator'),
    validateBody(sheetReceiveSchema),
    (req, res) =>
      answer(res, receive(getDb(), officeOf(req), req.body, req.user!.id, req.ip ?? null)),
  );
  return router;
}
