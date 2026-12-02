import { useState } from 'react';
import {
  CHECK_REJECTION_REASONS,
  JOB_DISCREPANCY_REASONS,
  formatPaise,
  formatPieces,
  label as enumLabel,
  parseQtyText,
  qtyToText,
} from '@shared';
import clsx from 'clsx';
import { Button, ErrorText, Modal, PhotoThumb } from '../../components/ui';
import { MoneyInput } from '../../components/inputs';
import { type SaveError, toSaveError, useSaveCell } from './save';
import {
  FIELD_LABEL,
  type Field,
  type SheetBox,
  type SheetLine,
  totalOf,
  waitingFor,
} from './types';

export type StaffOption = { id: number; name: string };

/** Plain words for the defect reasons (the same list the checking screen uses). */
const DEFECT_WORDS: Record<string, string> = {
  stitching_issue: 'Stitching',
  elastic_issue: 'Elastic',
  color_defect: 'Colour',
  damage: 'Damaged',
  missing: 'Missing',
  other: 'Other',
};

/**
 * The phone number pad (ADR-056): digits build the dozens; "+ pieces" starts the loose
 * pieces — exactly "10-6" in the register's typing, without needing a dash key that a
 * phone's number keyboard does not have.
 */
export function Keypad({ text, onText }: { text: string; onText: (t: string) => void }) {
  const hasPc = text.includes('-');
  const press = (k: string) => {
    if (k === 'back') return onText(text.slice(0, -1));
    if (k === 'pc') return hasPc ? undefined : onText(`${text === '' ? '0' : text}-`);
    const [dz, pc] = text.split('-');
    if (hasPc) {
      const next = `${pc ?? ''}${k}`;
      if (Number(next) > 11 || next.length > 2) return;
      return onText(`${dz}-${next}`);
    }
    if ((dz ?? '').length >= 6) return;
    onText(dz === '0' ? k : `${dz}${k}`);
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'pc', '0', 'back'];
  return (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="Number pad">
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => press(k)}
          disabled={k === 'pc' && hasPc}
          aria-label={k === 'pc' ? 'Add loose pieces' : k === 'back' ? 'Delete' : k}
          className={clsx(
            'min-h-[56px] rounded-xl border text-2xl font-bold active:bg-violet-100 disabled:opacity-40',
            k === 'pc' || k === 'back'
              ? 'border-gray-300 bg-gray-100 text-lg text-gray-700'
              : 'border-gray-300 bg-white text-gray-900',
          )}
        >
          {k === 'pc' ? '+ pieces' : k === 'back' ? '⌫' : k}
        </button>
      ))}
    </div>
  );
}

/** "10-6" → "10 dozen 6 pieces", for the big display above the pad. */
function spoken(text: string): string {
  if (text === '') return '—';
  const [dz, pc] = text.split('-');
  const d = Number(dz || 0);
  const parts = [];
  if (d > 0 || pc === undefined) parts.push(`${d} dozen`);
  if (pc !== undefined) parts.push(`${pc === '' ? '…' : pc} pieces`);
  return parts.join(' ');
}

function ReasonButtons({
  reasons,
  words,
  value,
  onChange,
  label,
}: {
  reasons: readonly string[];
  words?: Record<string, string>;
  value: string | null;
  onChange: (r: string) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {reasons.map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={value === r}
          onClick={() => onChange(r)}
          className={clsx(
            'min-h-[52px] rounded-xl border-2 px-3 text-base font-semibold',
            value === r
              ? 'border-violet-600 bg-violet-600 text-white'
              : 'border-gray-300 bg-white text-gray-800',
          )}
        >
          {words?.[r] ?? enumLabel(r)}
        </button>
      ))}
    </div>
  );
}

const QUESTION: Record<Field, string> = {
  rate: 'Rate per dozen',
  given: 'How many were given in total?',
  back: 'How many came back now?',
  defect: 'How many have a defect now?',
  ok: 'How many passed checking now?',
  packed: 'How many were packed now?',
};

/**
 * One cell, entered on a phone (or from a laptop menu): a question in plain words, what
 * is there now, a one-tap "all of it", the number pad, and — only where needed — who did
 * it and why. The amount typed is what happened NOW; the new total is sent.
 */
export function EntrySheet({
  box,
  line,
  field,
  date,
  staff,
  defaultStaffId,
  unstitched = false,
  onStaffUsed,
  onClose,
}: {
  box: SheetBox;
  line: SheetLine;
  field: Field;
  date: string;
  staff: StaffOption[];
  defaultStaffId: number | null;
  unstitched?: boolean;
  onStaffUsed: (id: number) => void;
  onClose: () => void;
}) {
  const save = useSaveCell();
  const isTotal = field === 'given';
  const current =
    field === 'rate'
      ? 0
      : unstitched
        ? line.unstitchedPcs
        : totalOf(line, field as Exclude<Field, 'rate'>);
  const waiting = unstitched ? line.withContractorPcs : waitingFor(line, field);
  const [text, setText] = useState(isTotal ? qtyToText(current) : '');
  const [rate, setRate] = useState<number | null>(line.ratePaisePerDozen);
  const [reason, setReason] = useState<string | null>(null);
  const [staffId, setStaffId] = useState<number | null>(defaultStaffId ?? staff[0]?.id ?? null);
  const [error, setError] = useState<SaveError | null>(null);
  const [excessReason, setExcessReason] = useState<string | null>(null);

  const amount = text === '' ? null : parseQtyText(text);
  const needsStaff = field === 'ok' || field === 'defect' || field === 'packed';
  const who = box.contractorName ?? 'the contractor';
  const title = `${unstitched ? 'Came back unstitched' : FIELD_LABEL[field]} — ${box.modelCode}-${line.sizeCode} ${box.colorName}`;

  const target = field === 'rate' ? (rate ?? 0) : isTotal ? (amount ?? 0) : current + (amount ?? 0);
  const tooMuch =
    amount != null &&
    !isTotal &&
    (field === 'ok' || field === 'defect' || field === 'packed') &&
    amount > waiting;

  const submit = () => {
    setError(null);
    if (field !== 'rate' && (amount == null || amount <= 0)) {
      setError({ message: 'Type how many first.' });
      return;
    }
    if (field === 'defect' && !reason) {
      setError({ message: 'Tap what was wrong with them.' });
      return;
    }
    if (needsStaff && !staffId) {
      setError({ message: 'Pick who did it.' });
      return;
    }
    save.mutate(
      {
        line,
        field,
        value: target,
        date,
        staffId,
        reason,
        excessReason,
        unstitched,
      },
      {
        onSuccess: () => {
          if (needsStaff && staffId) onStaffUsed(staffId);
          onClose();
        },
        onError: (err) => setError(toSaveError(err)),
      },
    );
  };

  return (
    <Modal title={title} open onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="space-y-4"
      >
        <div className="flex items-center gap-3">
          <PhotoThumb src={box.imagePath} title={`${box.modelCode} ${box.colorName}`} size={56} />
          <div className="min-w-0 text-base">
            <p className="font-bold text-gray-900">
              {box.modelCode}-{line.sizeCode} · {box.colorName}
            </p>
            <p className="text-gray-600">{box.contractorName ?? 'Opening stock'}</p>
          </div>
        </div>

        {field !== 'rate' && (
          <p className="rounded-xl bg-gray-100 px-3 py-2 text-base text-gray-800">
            {unstitched ? 'Returned unstitched so far' : `${FIELD_LABEL[field]} so far`}:{' '}
            <b>{formatPieces(current)}</b>
            {waiting > 0 && !isTotal && (
              <>
                {' · '}
                {field === 'back' || unstitched
                  ? `still with ${who}`
                  : field === 'packed'
                    ? 'checked, waiting to pack'
                    : 'waiting to be checked'}
                : <b>{formatPieces(waiting)}</b>
              </>
            )}
          </p>
        )}

        {field === 'rate' ? (
          <div>
            <p className="mb-2 text-lg font-bold text-gray-900">{QUESTION.rate} (₹)</p>
            <MoneyInput paise={rate} onChange={setRate} placeholder="e.g. 40" />
            <p className="mt-1 text-sm text-gray-600">
              Changing the rate re-works what {who} is owed for this size.
            </p>
          </div>
        ) : (
          <div>
            <p className="mb-2 text-lg font-bold text-gray-900">
              {unstitched ? 'How many came back without stitching?' : QUESTION[field]}
            </p>
            {!isTotal && waiting > 0 && (
              <button
                type="button"
                onClick={() => setText(qtyToText(waiting))}
                className="mb-3 min-h-[52px] w-full rounded-xl border-2 border-emerald-500 bg-emerald-50 px-3 text-lg font-bold text-emerald-800 active:bg-emerald-100"
              >
                ✓ All of it — {formatPieces(waiting)}
              </button>
            )}
            <p
              aria-live="polite"
              className={clsx(
                'mb-3 rounded-xl border-2 px-3 py-3 text-center text-2xl font-bold',
                tooMuch ? 'border-red-400 text-red-700' : 'border-violet-300 text-gray-900',
              )}
            >
              {spoken(text)}
            </p>
            <Keypad text={text} onText={setText} />
            {tooMuch && (
              <p className="mt-2 text-base font-semibold text-red-700">
                Only {formatPieces(waiting)} is waiting here.
              </p>
            )}
          </div>
        )}

        {field === 'defect' && (
          <div>
            <p className="mb-2 text-lg font-bold text-gray-900">What was wrong?</p>
            <ReasonButtons
              label="What was wrong"
              reasons={CHECK_REJECTION_REASONS}
              words={DEFECT_WORDS}
              value={reason}
              onChange={setReason}
            />
            {box.contractorName && (
              <p className="mt-2 text-sm text-gray-600">
                Defective pieces go back to {who} to fix (not paid until fixed). Missing pieces are
                cut from their pay.
              </p>
            )}
          </div>
        )}

        {needsStaff && (
          <label className="block">
            <span className="mb-1 block text-base font-semibold text-gray-800">
              {field === 'packed' ? 'Packed by' : 'Checked by'}
            </span>
            <select
              value={staffId ?? ''}
              onChange={(e) => setStaffId(Number(e.target.value) || null)}
              className="min-h-[48px] w-full rounded-lg border border-gray-400 bg-white px-3 text-base"
            >
              {staff.length === 0 && <option value="">— add checkers in Names & lists —</option>}
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {error?.needReason && (
          <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-3">
            <p className="mb-2 text-base font-bold text-amber-900">{error.message}</p>
            <ReasonButtons
              label="Why did more come back"
              reasons={JOB_DISCREPANCY_REASONS}
              value={excessReason}
              onChange={setExcessReason}
            />
          </div>
        )}
        {error && !error.needReason && <ErrorText>{error.message}</ErrorText>}

        <Button type="submit" className="w-full" disabled={save.isPending || tooMuch}>
          {save.isPending
            ? 'Saving…'
            : field === 'rate'
              ? `Save rate${rate != null ? ` — ${formatPaise(rate)}/dz` : ''}`
              : amount != null && amount > 0
                ? `Save — ${unstitched ? 'unstitched' : FIELD_LABEL[field]} becomes ${formatPieces(target)}`
                : 'Save'}
        </Button>
      </form>
    </Modal>
  );
}

/** Laptop: the reason asked after typing a Defects total, or when more came back than owed. */
export function ReasonDialog({
  kind,
  title,
  message,
  onPick,
  onClose,
}: {
  kind: 'defect' | 'excess';
  title: string;
  message: string;
  onPick: (reason: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<string | null>(null);
  return (
    <Modal title={title} open onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (reason) onPick(reason);
        }}
      >
        <p className="text-base text-gray-800">{message}</p>
        <ReasonButtons
          label={kind === 'defect' ? 'What was wrong' : 'Why did more come back'}
          reasons={kind === 'defect' ? CHECK_REJECTION_REASONS : JOB_DISCREPANCY_REASONS}
          words={kind === 'defect' ? DEFECT_WORDS : undefined}
          value={reason}
          onChange={setReason}
        />
        <Button type="submit" className="w-full" disabled={!reason}>
          Save
        </Button>
      </form>
    </Modal>
  );
}
