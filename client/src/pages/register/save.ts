import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError, api } from '../../api/client';

export type SaveError = { message: string; needReason?: boolean; extraPcs?: number };

export function toSaveError(err: unknown): SaveError {
  if (err instanceof ApiError) {
    const body = (err.body ?? {}) as { needReason?: boolean; extraPcs?: number };
    return { message: err.message, needReason: body.needReason, extraPcs: body.extraPcs };
  }
  return { message: 'Could not save — check the connection and try again.' };
}

/** Everything that reads the same records — refreshed after any register save. */
export const SHEET_KEYS = [
  'sheet',
  'jobs',
  'checking',
  'packing',
  'stock',
  'dashboard',
  'contractors',
];

/**
 * POST one register entry (/api/sheet/<path> or any api path). Every entry is either a
 * NEW TOTAL or carries the total the screen showed, so a repeat cannot count twice.
 */
export function useSheetPost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body }: { path: string; body: Record<string, unknown> }) =>
      api.post<{ changed?: boolean }>(path.startsWith('/') ? path : `/api/sheet/${path}`, body),
    onSettled: () => {
      for (const key of SHEET_KEYS) void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
}
