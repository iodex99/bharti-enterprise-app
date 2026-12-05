import { type ReactNode, useState } from 'react';
import {
  CHECK_REJECTION_REASONS,
  JOB_DISCREPANCY_REASONS,
  formatBusinessDate,
  formatPieces,
  label as enumLabel,
  todayIST,
} from '@shared';
import clsx from 'clsx';
import { Button, ErrorText, Modal } from '../../components/ui';
import { DzPcInput, MoneyInput } from '../../components/inputs';
import { type SaveError, toSaveError, useSheetPost } from './save';
import type { SheetBox, SheetLine } from './types';

/** A checker / packer and their usual pay per dozen (paise). */
export type StaffOption = { id: number; name: string; rate: number | null };

/**
 * The rate to pre-fill for a checker or packer: what this person was paid last time on
 * this size, else their usual rate.
 */
function rateFor(
  staff: StaffOption[],
  staffId: number | null,
  last: { id: number | null; rate: number | null },
): number | null {
  if (staffId != null && staffId === last.id && last.rate != null) return last.rate;
  return staff.find((s) => s.id === staffId)?.rate ?? null;
}

/** A person + their rate per dozen, side by side; changing the person refills the rate. */
function WhoAndRate({
  label,
  staff,
  staffId,
  onStaff,
  rate,
  onRate,
  last,
}: {
  label: string;
  staff: StaffOption[];
  staffId: number | null;
  onStaff: (id: number | null) => void;
  rate: number | null;
  onRate: (r: number | null) => void;
  last: { id: number | null; rate: number | null };
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <StaffField
        label={label}
        staff={staff}
        value={staffId}
        onChange={(id) => {
          onStaff(id);
          onRate(rateFor(staff, id, last));
        }}
      />
      <div>
        <span className={LABEL}>Their rate per dozen (₹)</span>
        <MoneyInput
          key={`${staffId}-${rate}`}
          paise={rate}
          onChange={onRate}
          placeholder="e.g. 3"
        />
      </div>
    </div>
  );
}

/** Plain words for the defect reasons (the same list the checking screen uses). */
const DEFECT_WORDS: Record<string, string> = {
  stitching_issue: 'Stitching',
  elastic_issue: 'Elastic',
  color_defect: 'Colour',
  damage: 'Damaged',
  missing: 'Missing',
  other: 'Other',
};

const LABEL = 'mb-1 block text-base font-semibold text-gray-900';
const CTRL = 'min-h-[44px] w-full border border-[#bfbfbf] bg-white px-2 text-base';
const PLAIN_BTN =
  'min-h-[40px] border border-[#bfbfbf] bg-[#f2f2f2] px-3 text-base text-gray-900 hover:bg-gray-200';

function itemName(box: SheetBox, line: SheetLine): string {
  return `${box.modelCode} ${box.colorName} ${line.sizeCode}`;
}

/** A small plain table of facts at the top of a window. */
function Facts({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <table className="w-full border-collapse text-base">
      <tbody>
        {rows.map(([k, v]) => (
          <tr key={k}>
            <th className="w-1/2 border border-[#d4d4d4] bg-[#f2f2f2] px-2 py-1 text-left font-normal">
              {k}
            </th>
            <td className="border border-[#d4d4d4] px-2 py-1 text-right">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DateField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (d: string) => void;
  label: string;
}) {
  const today = todayIST();
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <input
        type="date"
        value={value}
        max={today}
        onChange={(e) => onChange(e.target.value || today)}
        className={CTRL}
      />
    </label>
  );
}

function QtyField({
  label,
  pieces,
  onChange,
  all,
}: {
  label: string;
  pieces: number | null;
  onChange: (p: number | null) => void;
  /** "All (X)" fills in this many */
  all?: number;
}) {
  // DzPcInput keeps its own text — remount it when "All" fills the number in
  const [rev, setRev] = useState(0);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-base font-semibold text-gray-900">{label}</span>
        {all != null && all > 0 && (
          <button
            type="button"
            className={PLAIN_BTN}
            onClick={() => {
              onChange(all);
              setRev((r) => r + 1);
            }}
          >
            All ({formatPieces(all)})
          </button>
        )}
      </div>
      <div role="group" aria-label={label}>
        <DzPcInput key={rev} pieces={pieces} onChange={onChange} />
      </div>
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
            'min-h-[44px] border px-2 text-base',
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

function StaffField({
  label,
  staff,
  value,
  onChange,
}: {
  label: string;
  staff: StaffOption[];
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <select
        value={value ?? ''}
        onChange={(e) => onChange(Number(e.target.value) || null)}
        className={CTRL}
      >
        {staff.length === 0 && <option value="">— add checkers in Names & lists —</option>}
        {staff.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Receive (owner's note: "Recd QTY | Defect QTY — receive date"): what came back now,
 * how many of those are defective and why, and who checked — saved together. The rest
 * counts as OK by itself.
 */
export function ReceiveWindow({
  box,
  line,
  staff,
  defaultStaffId,
  onStaffUsed,
  onClose,
}: {
  box: SheetBox;
  line: SheetLine;
  staff: StaffOption[];
  defaultStaffId: number | null;
  onStaffUsed: (id: number) => void;
  onClose: () => void;
}) {
  const post = useSheetPost();
  const isJob = line.jobCardLineId != null;
  const [date, setDate] = useState(todayIST());
  const [received, setReceived] = useState<number | null>(null);
  const [defect, setDefect] = useState<number | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const lastChecker = { id: line.checkerId, rate: line.checkRatePaisePerDozen };
  const [staffId, setStaffId] = useState<number | null>(
    line.checkerId ?? defaultStaffId ?? staff[0]?.id ?? null,
  );
  const [checkRate, setCheckRate] = useState<number | null>(() =>
    rateFor(staff, line.checkerId ?? defaultStaffId ?? staff[0]?.id ?? null, lastChecker),
  );
  // the good pieces are packed in the same save — usually by the same person
  const lastPacker = { id: line.packerId, rate: line.packRatePaisePerDozen };
  const firstPacker = line.packerId ?? line.checkerId ?? defaultStaffId ?? staff[0]?.id ?? null;
  const [packerId, setPackerId] = useState<number | null>(firstPacker);
  const [packRate, setPackRate] = useState<number | null>(() =>
    rateFor(staff, firstPacker, lastPacker),
  );
  const changeChecker = (id: number | null) => {
    // the packer follows the checker while they are the same person
    if (packerId === staffId) {
      setPackerId(id);
      setPackRate(rateFor(staff, id, lastPacker));
    }
    setStaffId(id);
  };
  const [excessReason, setExcessReason] = useState<string | null>(null);
  const [error, setError] = useState<SaveError | null>(null);
  const recd = received ?? 0;
  const def = defect ?? 0;
  const unchecked = line.toCheckPcs;

  const submit = () => {
    setError(null);
    if (recd === 0 && def === 0 && unchecked === 0) {
      return setError({ message: 'Type how many came back.' });
    }
    if (def > recd + unchecked) {
      return setError({ message: 'Defective can’t be more than what came back.' });
    }
    if (def > 0 && !reason) return setError({ message: 'Pick what was wrong.' });
    if (!staffId) return setError({ message: 'Pick who checked.' });
    if (!packerId) return setError({ message: 'Pick who packed.' });
    post.mutate(
      {
        path: 'receive',
        body: {
          date,
          source: line.source,
          baseBackPcs: line.backPcs,
          receivedPcs: recd,
          defectPcs: def,
          reason: def > 0 ? reason : null,
          staffId,
          checkRatePaisePerDozen: checkRate,
          packStaffId: packerId,
          packRatePaisePerDozen: packRate,
          excessReason,
        },
      },
      {
        onSuccess: () => {
          onStaffUsed(staffId);
          onClose();
        },
        onError: (err) => setError(toSaveError(err)),
      },
    );
  };

  return (
    <Modal title={`Receive — ${itemName(box, line)}`} open onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="text-base text-gray-700">{box.contractorName ?? 'Opening stock'}</p>
        <Facts
          rows={[
            ...(isJob
              ? ([['Given', formatPieces(line.givenPcs ?? 0)]] as Array<[string, ReactNode]>)
              : []),
            ['Received so far', formatPieces(line.backPcs)],
            ['Defects so far', formatPieces(line.defectPcs)],
            ...(isJob
              ? ([['Still at job worker', formatPieces(line.withContractorPcs)]] as Array<
                  [string, ReactNode]
                >)
              : []),
          ]}
        />
        <DateField label="Receive date" value={date} onChange={setDate} />
        {isJob && (
          <QtyField
            label="Received now"
            pieces={received}
            onChange={setReceived}
            all={line.withContractorPcs}
          />
        )}
        {unchecked > 0 && (
          <p className="border border-[#d4d4d4] bg-[#fff2cc] px-2 py-1 text-base text-gray-900">
            {formatPieces(unchecked)} received earlier is not checked yet — it is checked now too.
          </p>
        )}
        <QtyField label="Defective (of these)" pieces={defect} onChange={setDefect} />
        {def > 0 && (
          <div>
            <span className={LABEL}>What was wrong?</span>
            <ReasonList
              label="What was wrong"
              reasons={CHECK_REJECTION_REASONS}
              words={DEFECT_WORDS}
              value={reason}
              onChange={setReason}
            />
            {isJob && (
              <p className="mt-1 text-sm text-gray-600">
                Defective pieces go back to {box.contractorName} to fix; missing ones are cut from
                their pay.
              </p>
            )}
          </div>
        )}
        {recd + unchecked - def > 0 && (
          <p className="text-base text-gray-800">
            OK (passed) and packed: <b>{formatPieces(recd + unchecked - def)}</b>
          </p>
        )}
        <WhoAndRate
          label="Checked by"
          staff={staff}
          staffId={staffId}
          onStaff={changeChecker}
          rate={checkRate}
          onRate={setCheckRate}
          last={lastChecker}
        />
        <WhoAndRate
          label="Packed by"
          staff={staff}
          staffId={packerId}
          onStaff={setPackerId}
          rate={packRate}
          onRate={setPackRate}
          last={lastPacker}
        />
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
        <Button type="submit" className="w-full" disabled={post.isPending}>
          {post.isPending ? 'Saving…' : 'Save'}
        </Button>
      </form>
    </Modal>
  );
}

/** Packed: how many were packed now, on which date, by whom. */
export function PackWindow({
  box,
  line,
  staff,
  defaultStaffId,
  onStaffUsed,
  onClose,
}: {
  box: SheetBox;
  line: SheetLine;
  staff: StaffOption[];
  defaultStaffId: number | null;
  onStaffUsed: (id: number) => void;
  onClose: () => void;
}) {
  const post = useSheetPost();
  const [date, setDate] = useState(todayIST());
  const [now, setNow] = useState<number | null>(null);
  const lastPacker = { id: line.packerId, rate: line.packRatePaisePerDozen };
  // most of the time the checker packs too — unless someone else packed this size before
  const firstPacker = line.packerId ?? line.checkerId ?? defaultStaffId ?? staff[0]?.id ?? null;
  const [staffId, setStaffId] = useState<number | null>(firstPacker);
  const [packRate, setPackRate] = useState<number | null>(() =>
    rateFor(staff, firstPacker, lastPacker),
  );
  const [error, setError] = useState<SaveError | null>(null);
  const qty = now ?? 0;

  const submit = () => {
    setError(null);
    if (qty <= 0) return setError({ message: 'Type how many were packed.' });
    if (qty > line.toPackPcs) {
      return setError({ message: `Only ${formatPieces(line.toPackPcs)} is waiting to be packed.` });
    }
    if (!staffId) return setError({ message: 'Pick who packed.' });
    post.mutate(
      {
        path: 'pack',
        body: {
          date,
          source: line.source,
          staffId,
          targetPcs: line.packedPcs + qty,
          packRatePaisePerDozen: packRate,
        },
      },
      {
        onSuccess: () => {
          onStaffUsed(staffId);
          onClose();
        },
        onError: (err) => setError(toSaveError(err)),
      },
    );
  };

  return (
    <Modal title={`Packed — ${itemName(box, line)}`} open onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="text-base text-gray-700">{box.contractorName ?? 'Opening stock'}</p>
        <Facts
          rows={[
            ['Packed so far', formatPieces(line.packedPcs)],
            ['Waiting to pack', formatPieces(line.toPackPcs)],
          ]}
        />
        <DateField label="Packing date" value={date} onChange={setDate} />
        <QtyField label="Packed now" pieces={now} onChange={setNow} all={line.toPackPcs} />
        <WhoAndRate
          label="Packed by"
          staff={staff}
          staffId={staffId}
          onStaff={setStaffId}
          rate={packRate}
          onRate={setPackRate}
          last={lastPacker}
        />
        {error && <ErrorText>{error.message}</ErrorText>}
        <Button type="submit" className="w-full" disabled={post.isPending}>
          {post.isPending ? 'Saving…' : 'Save'}
        </Button>
      </form>
    </Modal>
  );
}

/**
 * Qty (given) of a line: the allotment date (kept out of the sheet, as the owner asked),
 * the quantity — changeable until anything comes back — and the rate per dozen.
 */
export function GivenWindow({
  box,
  line,
  onClose,
}: {
  box: SheetBox;
  line: SheetLine;
  onClose: () => void;
}) {
  const post = useSheetPost();
  const [qty, setQty] = useState<number | null>(line.givenPcs);
  const [rate, setRate] = useState<number | null>(line.ratePaisePerDozen);
  const [error, setError] = useState<SaveError | null>(null);

  const submit = () => {
    setError(null);
    const body: Record<string, unknown> = { jobCardLineId: line.jobCardLineId };
    if (!box.started && qty != null && qty !== line.givenPcs) {
      if (qty <= 0) return setError({ message: 'Qty must be more than 0.' });
      body.givenPcs = qty;
    }
    if (rate != null && rate !== line.ratePaisePerDozen) body.ratePaisePerDozen = rate;
    if (Object.keys(body).length === 1) return onClose();
    post.mutate(
      { path: 'line', body },
      { onSuccess: onClose, onError: (err) => setError(toSaveError(err)) },
    );
  };

  return (
    <Modal title={`Given — ${itemName(box, line)}`} open onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Facts
          rows={[
            ['Job worker', box.contractorName ?? 'Opening stock'],
            ['Allotment date', formatBusinessDate(box.date)],
            ['Job no.', box.docNo],
          ]}
        />
        {box.started ? (
          <p className="text-base text-gray-800">
            Qty given: <b>{formatPieces(line.givenPcs ?? 0)}</b> — fixed, because goods have already
            come back.
          </p>
        ) : (
          <QtyField label="Qty given" pieces={qty} onChange={setQty} />
        )}
        <div>
          <span className={LABEL}>Job worker's rate per dozen (₹)</span>
          <MoneyInput paise={rate} onChange={setRate} placeholder="e.g. 40" />
        </div>
        {error && <ErrorText>{error.message}</ErrorText>}
        <Button type="submit" className="w-full" disabled={post.isPending}>
          {post.isPending ? 'Saving…' : 'Save'}
        </Button>
      </form>
    </Modal>
  );
}

/** Cloth that came back without stitching (rare; from the row's ⋯). */
export function UnstitchedWindow({ box, onClose }: { box: SheetBox; onClose: () => void }) {
  const post = useSheetPost();
  const lines = box.lines.filter((l) => l.withContractorPcs > 0);
  const [source, setSource] = useState(lines[0]?.source ?? '');
  const [date, setDate] = useState(todayIST());
  const [qty, setQty] = useState<number | null>(null);
  const [error, setError] = useState<SaveError | null>(null);
  const line = lines.find((l) => l.source === source);

  const submit = () => {
    setError(null);
    if (!line || !qty) return setError({ message: 'Type how many came back unstitched.' });
    post.mutate(
      {
        path: 'back',
        body: {
          date,
          jobCardLineId: line.jobCardLineId,
          targetPcs: line.unstitchedPcs + qty,
          returnType: 'unstitched_return',
        },
      },
      { onSuccess: onClose, onError: (err) => setError(toSaveError(err)) },
    );
  };

  return (
    <Modal
      title={`Came back unstitched — ${box.modelCode} ${box.colorName}`}
      open
      onClose={onClose}
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="block">
          <span className={LABEL}>Size</span>
          <select value={source} onChange={(e) => setSource(e.target.value)} className={CTRL}>
            {lines.map((l) => (
              <option key={l.source} value={l.source}>
                {l.sizeCode} — {formatPieces(l.withContractorPcs)} at job worker
              </option>
            ))}
          </select>
        </label>
        <DateField label="Date" value={date} onChange={setDate} />
        <QtyField label="Came back unstitched" pieces={qty} onChange={setQty} />
        {error && <ErrorText>{error.message}</ErrorText>}
        <Button type="submit" className="w-full" disabled={post.isPending}>
          {post.isPending ? 'Saving…' : 'Save'}
        </Button>
      </form>
    </Modal>
  );
}
