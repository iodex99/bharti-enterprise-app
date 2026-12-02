import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError, api } from '../../api/client';
import type { Field, SheetLine } from './types';

/**
 * Saving ONE register cell. Every save sends the NEW TOTAL (never "add this much"), so
 * a double tap or a retry is harmless — the server records only the difference.
 */
export type CellSave = {
  line: SheetLine;
  field: Field;
  /** new running total in pieces (or paise for the rate) */
  value: number;
  date: string;
  /** checker / packer for defects, OK and packed */
  staffId?: number | null;
  /** defects: what was wrong with the new ones */
  reason?: string | null;
  /** back: why more came back than was owed (asked only when the server says so) */
  excessReason?: string | null;
  /** back: cloth returned without stitching */
  unstitched?: boolean;
};

export type SaveError = { message: string; needReason?: boolean; extraPcs?: number };

function request(c: CellSave): Promise<{ changed: boolean }> {
  switch (c.field) {
    case 'rate':
      return api.post('/api/sheet/line', {
        jobCardLineId: c.line.jobCardLineId,
        ratePaisePerDozen: c.value,
      });
    case 'given':
      return api.post('/api/sheet/line', {
        jobCardLineId: c.line.jobCardLineId,
        givenPcs: c.value,
      });
    case 'back':
      return api.post('/api/sheet/back', {
        date: c.date,
        jobCardLineId: c.line.jobCardLineId,
        targetPcs: c.value,
        returnType: c.unstitched ? 'unstitched_return' : 'stitched',
        discrepancyReason: c.excessReason ?? null,
      });
    case 'ok':
    case 'defect':
      return api.post('/api/sheet/check', {
        date: c.date,
        source: c.line.source,
        staffId: c.staffId,
        kind: c.field,
        targetPcs: c.value,
        reason: c.field === 'defect' ? c.reason : null,
      });
    case 'packed':
      return api.post('/api/sheet/pack', {
        date: c.date,
        source: c.line.source,
        staffId: c.staffId,
        targetPcs: c.value,
      });
  }
}

export function toSaveError(err: unknown): SaveError {
  if (err instanceof ApiError) {
    const body = (err.body ?? {}) as { needReason?: boolean; extraPcs?: number };
    return { message: err.message, needReason: body.needReason, extraPcs: body.extraPcs };
  }
  return { message: 'Could not save — check the connection and try again.' };
}

export function useSaveCell() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['sheet'] });
      // the detailed screens and stock read the same records
      for (const key of ['jobs', 'checking', 'packing', 'stock', 'dashboard', 'contractors']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}
