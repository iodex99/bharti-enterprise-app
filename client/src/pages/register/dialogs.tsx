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
import { Button, ErrorText, Modal } from '../../components/ui';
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

const KEY =
  'min-h-[52px] border border-[#bfbfbf] bg-white text-2xl text-gray-900 active:bg-[#f2f2f2] disabled:text-gray-300';

/**
 * The phone number pad (ADR-056): digits are dozens; "+ pc" starts the loose pieces —
 * "10-6" in the register's typing, without a dash key, which phone keyboards lack.
 * `fresh`: the first key typed replaces what is shown, like typing over an Excel cell.
 */
export function Keypad({
  text,
  fresh,
  onText,
}: {
  text: string;
  fresh: boolean;
  onText: (t: string) => void;
}) {
  const base = fresh ? '' : text;
  const hasPc = base.includes('-');
  const press = (k: string) => {
    if (k === 'back') return onText(base.slice(0, -1));
    if (k === 'pc') return hasPc ? undefined : onText(`${base === '' ? '0' : base}-`);
    const [dz, pc] = base.split('-');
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
    <div className="grid grid-cols-3" role="group" aria-label="Number pad">
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => press(k)}
          disabled={k === 'pc' && hasPc}
          aria-label={k === 'pc' ? 'Add loose pieces' : k === 'back' ? 'Delete' : k}
          className={clsx(KEY, (k === 'pc' || k === 'back') && 'bg-[#f2f2f2] text-lg')}
        >
          {k === 'pc' ? '+ pc' : k === 'back' ? '⌫' : k}
        </button>
      ))}
    </div>
  );
}

function ReasonList({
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
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 sm:grid-cols-3">
      {reasons.map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={value === r}
          onClick={() => onChange(r)}
          className={clsx(
            'min-h-[48px] border px-2 text-base',
            value === r
              ? 'border-[#217346] bg-[#e2efda] font-semibold text-gray-900'
              : 'border-[#bfbfbf] bg-white text-gray-800',
          )}
        >
          {value === r ? '● ' : ''}
          {words?.[r] ?? enumLabel(r)}
        </button>
      ))}
    </div>
  );
}

/**
 * Editing one cell on a phone, Excel-style: the cell shows its total, you type the NEW
 * total on the number pad (or press "All" to add everything waiting), and — only where
 * needed — what was wrong and who did it.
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
  const current =
    field === 'rate'
      ? 0
      : unstitched
        ? line.unstitchedPcs
        : totalOf(line, field as Exclude<Field, 'rate'>);
  const waiting = unstitched ? line.withContractorPcs : waitingFor(line, field);
  const [text, setText] = useState(current ? qtyToText(current) : '');
  const [fresh, setFresh] = useState(true);
  const [rate, setRate] = useState<number | null>(line.ratePaisePerDozen);
  const [reason, setReason] = useState<string | null>(null);
  const [staffId, setStaffId] = useState<number | null>(defaultStaffId ?? staff[0]?.id ?? null);
  const [error, setError] = useState<SaveError | null>(null);
  const [excessReason, setExcessReason] = useState<string | null>(null);

  const total = text === '' ? 0 : parseQtyText(text);
  const added = total == null ? 0 : total - current;
  const needsStaff = field === 'ok' || field === 'defect' || field === 'packed';
  const label = unstitched ? 'Returned unstitched' : FIELD_LABEL[field];
  const capped = field === 'ok' || field === 'defect' || field === 'packed';
  const tooMuch = capped && added > waiting;

  const submit = () => {
    setError(null);
    if (field !== 'rate') {
      if (total == null) return setError({ message: 'Type a number.' });
      if (total < current) {
        return setError({
          message: `It is already ${formatPieces(current)} — it can only go up. To correct a mistake, ask the Admin.`,
        });
      }
      if (total === current) return onClose();
    }
    if (field === 'defect' && !reason) return setError({ message: 'Pick what was wrong.' });
    if (needsStaff && !staffId) return setError({ message: 'Pick who did it.' });
    save.mutate(
      {
        line,
        field,
        value: field === 'rate' ? (rate ?? 0) : (total ?? 0),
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
    <Modal
      title={`${label} — ${box.modelCode} ${box.colorName} ${line.sizeCode}`}
      open
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="space-y-3"
      >
        <p className="text-base text-gray-700">{box.contractorName ?? 'Opening stock'}</p>

        {field === 'rate' ? (
          <div>
            <p className="mb-1 text-base font-semibold text-gray-900">Rate per dozen (₹)</p>
            <MoneyInput paise={rate} onChange={setRate} placeholder="e.g. 40" />
          </div>
        ) : (
          <>
            <table className="w-full border-collapse text-base">
              <tbody>
                <tr>
                  <th className="w-1/2 border border-[#d4d4d4] bg-[#f2f2f2] px-2 py-1 text-left font-normal">
                    {label} now
                  </th>
                  <td className="border border-[#d4d4d4] px-2 py-1 text-right">
                    {current ? formatPieces(current) : '0'}
                  </td>
                </tr>
                {waiting > 0 && field !== 'given' && (
                  <tr>
                    <th className="border border-[#d4d4d4] bg-[#f2f2f2] px-2 py-1 text-left font-normal">
                      Waiting
                    </th>
                    <td className="border border-[#d4d4d4] px-2 py-1 text-right">
                      {formatPieces(waiting)}
                    </td>
                  </tr>
                )}
                <tr>
                  <th className="border border-[#d4d4d4] bg-[#f2f2f2] px-2 py-1 text-left font-semibold">
                    New total
                  </th>
                  <td
                    aria-live="polite"
                    aria-label="New total"
                    className={clsx(
                      'border-2 px-2 py-1 text-right text-xl font-semibold',
                      tooMuch || total == null ? 'border-red-500 text-red-700' : 'border-[#217346]',
                    )}
                  >
                    {total == null ? text : total ? formatPieces(total) : '0'}
                  </td>
                </tr>
              </tbody>
            </table>
            {waiting > 0 && field !== 'given' && field !== 'defect' && (
              <button
                type="button"
                onClick={() => {
                  setText(qtyToText(current + waiting));
                  setFresh(false);
                }}
                className="min-h-[48px] w-full border border-[#bfbfbf] bg-[#f2f2f2] text-base font-semibold text-gray-900"
              >
                All — makes it {formatPieces(current + waiting)}
              </button>
            )}
            <Keypad
              text={text}
              fresh={fresh}
              onText={(t) => {
                setText(t);
                setFresh(false);
              }}
            />
            {tooMuch && (
              <p className="text-base text-red-700">Only {formatPieces(waiting)} is waiting.</p>
            )}
          </>
        )}

        {field === 'defect' && (
          <div>
            <p className="mb-1 text-base font-semibold text-gray-900">What was wrong?</p>
            <ReasonList
              label="What was wrong"
              reasons={CHECK_REJECTION_REASONS}
              words={DEFECT_WORDS}
              value={reason}
              onChange={setReason}
            />
          </div>
        )}

        {needsStaff && (
          <label className="block">
            <span className="mb-1 block text-base font-semibold text-gray-900">
              {field === 'packed' ? 'Packed by' : 'Checked by'}
            </span>
            <select
              value={staffId ?? ''}
              onChange={(e) => setStaffId(Number(e.target.value) || null)}
              className="min-h-[48px] w-full border border-[#bfbfbf] bg-white px-2 text-base"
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
          <div className="border border-[#d4d4d4] p-2">
            <p className="mb-1 text-base font-semibold text-gray-900">{error.message}</p>
            <ReasonList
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
              ? `Save${rate != null ? ` — ${formatPaise(rate)}/dz` : ''}`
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
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (reason) onPick(reason);
        }}
      >
        <p className="text-base text-gray-800">{message}</p>
        <ReasonList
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
