import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { JOB_DISCREPANCY_REASONS, formatPieces, label as enumLabel } from '@shared';
import { ApiError, api } from '../../api/client';
import { useMasterOptions } from '../../api/masters';
import { DzPcInput, MoneyInput } from '../../components/inputs';
import {
  Button,
  ErrorText,
  Field,
  Modal,
  PhotoThumb,
  Select,
  TextInput,
} from '../../components/ui';
import type { ReadyGroup, SheetBox } from './types';

const invalidateAll = (queryClient: ReturnType<typeof useQueryClient>) => {
  for (const key of ['sheet', 'jobs', 'stock', 'dashboard', 'contractors']) {
    void queryClient.invalidateQueries({ queryKey: [key] });
  }
};

/**
 * Give cut pieces of ONE code + color to a contractor — a new box on the register.
 * Everything that can be known is filled in: the sizes and how many are cut, the
 * contractor's usual rate, the register's date. "All" gives every cut piece of a size.
 */
export function GiveModal({
  group,
  contractorId: fixedContractor,
  date,
  onClose,
}: {
  group: ReadyGroup;
  /** "Give more" from an existing box: the contractor is already known */
  contractorId?: number | null;
  date: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: contractors } = useMasterOptions('contractors');
  const [contractorId, setContractorId] = useState<number | null>(fixedContractor ?? null);
  const [rate, setRate] = useState<number | null>(null);
  const [qty, setQty] = useState<Record<number, number | null>>({});
  // DzPcInput keeps its own text; bumping the key refills it after "All"
  const [rev, setRev] = useState(0);
  const [error, setError] = useState('');

  const contractor = contractors?.find((c) => c.id === contractorId);
  const usualRate = (contractor?.defaultRatePaisePerDozen as number | undefined) ?? null;
  const effectiveRate = rate ?? usualRate;
  const total = group.sizes.reduce((s, x) => s + (qty[x.sizeId] ?? 0), 0);

  const save = useMutation({
    mutationFn: () =>
      api.post('/api/jobs', {
        issueDate: date,
        contractorId,
        notes: '',
        lines: group.sizes
          .filter((s) => (qty[s.sizeId] ?? 0) > 0)
          .map((s) => ({
            modelId: group.modelId,
            colorId: group.colorId,
            sizeId: s.sizeId,
            qtyIssuedPcs: qty[s.sizeId],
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
    if (!contractorId) return setError('Pick the contractor.');
    if (total <= 0) return setError('Type how many of at least one size.');
    for (const s of group.sizes) {
      if ((qty[s.sizeId] ?? 0) > s.availablePcs) {
        return setError(`Only ${formatPieces(s.availablePcs)} of ${s.sizeCode} is cut.`);
      }
    }
    save.mutate();
  };

  return (
    <Modal title={`Give out — ${group.modelCode} ${group.colorName}`} open onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="flex items-center gap-3">
          <PhotoThumb
            src={group.imagePath}
            title={`${group.modelCode} ${group.colorName}`}
            size={56}
          />
          <p className="text-lg font-bold text-gray-900">
            {group.modelCode} · {group.colorName}
          </p>
        </div>
        <Field label="Contractor">
          <Select
            value={contractorId ?? ''}
            disabled={fixedContractor != null}
            onChange={(e) => {
              setContractorId(Number(e.target.value) || null);
              setRate(null);
            }}
          >
            <option value="">— pick the contractor —</option>
            {(contractors ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name as string}
              </option>
            ))}
          </Select>
        </Field>
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-base font-semibold text-gray-800">How many of each size?</p>
            <button
              type="button"
              className="min-h-[44px] rounded-lg border-2 border-emerald-500 bg-emerald-50 px-3 text-base font-bold text-emerald-800"
              onClick={() => {
                setQty(Object.fromEntries(group.sizes.map((s) => [s.sizeId, s.availablePcs])));
                setRev((r) => r + 1);
              }}
            >
              ✓ Give all
            </button>
          </div>
          {group.sizes.map((s) => (
            <div key={s.sizeId} className="rounded-xl border border-gray-200 p-3">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold text-gray-900">{s.sizeCode}</span>
                <span className="text-sm text-gray-600">{formatPieces(s.availablePcs)} cut</span>
              </div>
              <DzPcInput
                key={`${s.sizeId}-${rev}`}
                pieces={qty[s.sizeId] ?? null}
                onChange={(p) => setQty((q) => ({ ...q, [s.sizeId]: p }))}
              />
            </div>
          ))}
        </div>
        <Field
          label="Rate per dozen"
          hint={usualRate != null ? `Usual rate for this contractor is filled in` : undefined}
        >
          <MoneyInput
            key={`rate-${contractorId}-${usualRate}`}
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
              ? `Give ${formatPieces(total)}${contractor ? ` to ${contractor.name as string}` : ''}`
              : 'Give out'}
        </Button>
      </form>
    </Modal>
  );
}

/** Admin: the contractor lost the rest — write it off and close the box. */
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
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (note.trim().length < 3) return setError('Write a few words about what happened.');
          close.mutate();
        }}
      >
        <p className="rounded-xl bg-red-50 px-3 py-2 text-base text-red-800">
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
