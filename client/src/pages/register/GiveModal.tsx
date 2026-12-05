import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { JOB_DISCREPANCY_REASONS, formatPieces, label as enumLabel, todayIST } from '@shared';
import { ApiError, api } from '../../api/client';
import { useMasterOptions } from '../../api/masters';
import { DzPcInput, MoneyInput } from '../../components/inputs';
import { Button, ErrorText, Field, Modal, Select, TextInput } from '../../components/ui';
import { SHEET_KEYS } from './save';
import type { ReadyGroup, SheetBox } from './types';

const invalidateAll = (queryClient: ReturnType<typeof useQueryClient>) => {
  for (const key of SHEET_KEYS) void queryClient.invalidateQueries({ queryKey: [key] });
};

const CTRL = 'min-h-[44px] w-full border border-[#bfbfbf] bg-white px-2 text-base';

type Row = { sizeId: number | null; qty: number | null };

/** The cloth's purchase photo, or "No photo" when there is none (or the file is missing). */
export function ClothPhoto({ src, className }: { src: string | null; className: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <span
        className={`${className} flex items-center justify-center bg-[#f2f2f2] text-sm text-gray-500`}
      >
        No photo
      </span>
    );
  }
  return (
    <img src={src} alt="" className={`${className} object-cover`} onError={() => setBroken(true)} />
  );
}

/**
 * Give out to ONE job worker (owner's note): first pick WHICH CLOTH from the photos taken
 * at purchase, then size (dropdown) + qty rows, the allotment date and the rate. The
 * date is asked here and then kept out of the sheet.
 */
export function GiveModal({
  ready,
  contractorId,
  contractorName,
  preset,
  onClose,
}: {
  ready: ReadyGroup[];
  contractorId: number;
  contractorName: string;
  /** "Give more of this cloth": the cloth is already chosen — straight to sizes */
  preset?: ReadyGroup | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: contractors } = useMasterOptions('contractors');
  const [group, setGroup] = useState<ReadyGroup | null>(preset ?? null);
  const [date, setDate] = useState(todayIST());
  const [rows, setRows] = useState<Row[]>([
    { sizeId: preset && preset.sizes.length === 1 ? preset.sizes[0]!.sizeId : null, qty: null },
  ]);
  const [rate, setRate] = useState<number | null>(null);
  const [error, setError] = useState('');

  const usualRate =
    (contractors?.find((c) => c.id === contractorId)?.defaultRatePaisePerDozen as
      number | undefined) ?? null;
  const effectiveRate = rate ?? usualRate;
  const filled = rows.filter((r) => r.sizeId && r.qty);
  const total = filled.reduce((s, r) => s + (r.qty ?? 0), 0);

  const pick = (g: ReadyGroup) => {
    setGroup(g);
    // one size cut → it is already chosen
    setRows([{ sizeId: g.sizes.length === 1 ? g.sizes[0]!.sizeId : null, qty: null }]);
  };

  const save = useMutation({
    mutationFn: () =>
      api.post('/api/jobs', {
        issueDate: date,
        contractorId,
        notes: '',
        lines: filled.map((r) => ({
          modelId: group!.modelId,
          colorId: group!.colorId,
          sizeId: r.sizeId,
          qtyIssuedPcs: r.qty,
          unitEntered: 'dozens',
          ratePaisePerDozen: effectiveRate ?? 0,
        })),
      }),
    onSuccess: () => {
      invalidateAll(queryClient);
      onClose();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Save failed.'),
  });

  const submit = () => {
    setError('');
    if (!group) return setError('Pick the cloth first.');
    if (filled.length === 0) return setError('Pick a size and type the qty.');
    const seen = new Set<number>();
    for (const r of filled) {
      const size = group.sizes.find((s) => s.sizeId === r.sizeId)!;
      if (seen.has(size.sizeId)) return setError(`${size.sizeCode} is in the list twice.`);
      seen.add(size.sizeId);
      if ((r.qty ?? 0) > size.availablePcs) {
        return setError(`Only ${formatPieces(size.availablePcs)} of ${size.sizeCode} is cut.`);
      }
    }
    save.mutate();
  };

  // step 1 — which cloth? (the photos taken when the cloth was bought)
  if (!group) {
    return (
      <Modal title={`Give out to ${contractorName} — which cloth?`} open onClose={onClose} wide>
        {ready.length === 0 ? (
          <p className="text-base text-gray-800">
            Nothing is cut and waiting. Cut some cloth first (Cutting).
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ready.map((g) => (
              <button
                key={`${g.modelId}|${g.colorId}`}
                type="button"
                onClick={() => pick(g)}
                aria-label={`${g.modelCode} · ${g.colorName} — ${g.sizes.map((s) => `${s.sizeCode} ${formatPieces(s.availablePcs)}`).join(', ')}`}
                className="flex flex-col border border-[#bfbfbf] bg-white text-left hover:border-[#217346]"
              >
                <ClothPhoto src={g.imagePath} className="aspect-square w-full" />
                <span className="px-2 pt-1 text-base font-semibold text-gray-900">
                  {g.modelCode} · {g.colorName}
                </span>
                <span className="px-2 pb-1 text-sm text-gray-700">
                  {g.sizes.map((s) => `${s.sizeCode} ${formatPieces(s.availablePcs)}`).join(', ')}
                </span>
              </button>
            ))}
          </div>
        )}
      </Modal>
    );
  }

  // step 2 — sizes and quantities
  return (
    <Modal title={`Give out to ${contractorName}`} open onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="flex items-center gap-3 border border-[#d4d4d4] p-2">
          <ClothPhoto src={group.imagePath} className="h-14 w-14 border border-[#d4d4d4]" />
          <span className="text-base font-semibold text-gray-900">
            {group.modelCode} · {group.colorName}
          </span>
          <button
            type="button"
            className="ml-auto border border-[#bfbfbf] bg-[#f2f2f2] px-2 py-1 text-sm"
            onClick={() => setGroup(null)}
          >
            Change cloth
          </button>
        </div>
        <label className="block">
          <span className="mb-1 block text-base font-semibold text-gray-900">Allotment date</span>
          <input
            type="date"
            value={date}
            max={todayIST()}
            onChange={(e) => setDate(e.target.value || todayIST())}
            className={CTRL}
          />
        </label>
        <table className="w-full border-collapse text-base">
          <thead>
            <tr>
              <th className="w-[45%] border border-[#d4d4d4] bg-[#f2f2f2] px-2 py-1 text-left font-semibold">
                Size
              </th>
              <th className="border border-[#d4d4d4] bg-[#f2f2f2] px-2 py-1 text-left font-semibold">
                Qty
              </th>
              <th className="w-10 border border-[#d4d4d4] bg-[#f2f2f2]">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <td className="border border-[#d4d4d4] p-1 align-top">
                  <select
                    aria-label={`Size ${i + 1}`}
                    value={row.sizeId ?? ''}
                    onChange={(e) => {
                      const next = [...rows];
                      next[i] = { ...row, sizeId: Number(e.target.value) || null };
                      setRows(next);
                    }}
                    className={CTRL}
                  >
                    <option value="">— size —</option>
                    {group.sizes.map((s) => (
                      <option key={s.sizeId} value={s.sizeId}>
                        {s.sizeCode} ({formatPieces(s.availablePcs)} cut)
                      </option>
                    ))}
                  </select>
                </td>
                <td className="border border-[#d4d4d4] p-1" aria-label={`Qty ${i + 1}`}>
                  <DzPcInput
                    pieces={row.qty}
                    onChange={(p) => {
                      const next = [...rows];
                      next[i] = { ...row, qty: p };
                      setRows(next);
                    }}
                  />
                </td>
                <td className="border border-[#d4d4d4] text-center">
                  {rows.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove row ${i + 1}`}
                      className="px-2 text-base text-gray-700"
                      onClick={() => setRows(rows.filter((_, j) => j !== i))}
                    >
                      ✕
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length < group.sizes.length && (
          <button
            type="button"
            className="border border-[#bfbfbf] bg-[#f2f2f2] px-3 py-1 text-base"
            onClick={() => setRows([...rows, { sizeId: null, qty: null }])}
          >
            + Another size
          </button>
        )}
        <Field
          label="Rate per dozen"
          hint={usualRate != null ? 'The usual rate for this job worker is filled in' : undefined}
        >
          <MoneyInput
            key={`rate-${usualRate}`}
            paise={effectiveRate}
            onChange={setRate}
            placeholder="e.g. 40"
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" className="w-full" disabled={save.isPending}>
          {save.isPending
            ? 'Saving…'
            : total > 0
              ? `Give ${formatPieces(total)} to ${contractorName}`
              : 'Give out'}
        </Button>
      </form>
    </Modal>
  );
}

/** Admin: the contractor lost the rest — write it off and close the job. */
export function CloseJobModal({ box, onClose }: { box: SheetBox; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState<string>('missing_pieces');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const close = useMutation({
    mutationFn: () => api.post(`/api/jobs/${box.jobCardId}/close`, { reason, note }),
    onSuccess: () => {
      invalidateAll(queryClient);
      onClose();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not close.'),
  });
  return (
    <Modal title={`Close — ${box.modelCode} ${box.colorName}`} open onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (note.trim().length < 3) return setError('Write a few words about what happened.');
          close.mutate();
        }}
      >
        <p className="border border-red-300 bg-red-50 px-2 py-1 text-base text-red-800">
          {formatPieces(box.withContractorPcs)} is still with {box.contractorName}. Closing writes
          it off as lost — nothing more can come back on this job.
        </p>
        <Field label="Why">
          <Select value={reason} onChange={(e) => setReason(e.target.value)}>
            {JOB_DISCREPANCY_REASONS.map((r) => (
              <option key={r} value={r}>
                {enumLabel(r)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="What happened">
          <TextInput value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" variant="danger" className="w-full" disabled={close.isPending}>
          {close.isPending ? 'Closing…' : 'Close and write off the rest'}
        </Button>
      </form>
    </Modal>
  );
}
