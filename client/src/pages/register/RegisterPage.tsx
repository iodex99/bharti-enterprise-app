import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { formatBusinessDate, formatPieces, todayIST } from '@shared';
import { api } from '../../api/client';
import { useMasterOptions } from '../../api/masters';
import { useAuth } from '../../lib/auth';
import { Spinner, useIsCompact } from '../../components/ui';
import { CloseJobModal, GiveModal } from './GiveModal';
import { EntrySheet, ReasonDialog, type StaffOption } from './dialogs';
import { BoxMore } from './parts';
import { toSaveError, useSaveCell } from './save';
import { SheetGrid } from './SheetGrid';
import type { Field, ReadyGroup, SheetBox, SheetData, SheetLine } from './types';

type Show = 'pending' | 'done' | 'all';

const SHOW: Array<{ key: Show; label: string; test: (b: SheetBox) => boolean }> = [
  { key: 'pending', label: 'Pending', test: (b) => !b.done },
  { key: 'done', label: 'Done', test: (b) => b.done },
  { key: 'all', label: 'All', test: () => true },
];

/** Old links (?show=contractor|check|pack from the Home alerts) still land somewhere sensible. */
const NARROW: Record<string, (b: SheetBox) => boolean> = {
  contractor: (b) => b.withContractorPcs > 0,
  check: (b) => b.toCheckPcs > 0,
  pack: (b) => b.toPackPcs > 0,
};

const STAFF_KEY = 'bharti.register.staff';

function rememberedStaff(): number | null {
  try {
    const v = Number(localStorage.getItem(STAFF_KEY));
    return Number.isInteger(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

const CTRL = 'min-h-[40px] border border-[#bfbfbf] bg-white px-2 text-base';
const TH = 'border border-[#d4d4d4] bg-[#f2f2f2] px-2 py-1 text-left font-semibold text-gray-700';
const TD = 'border border-[#d4d4d4] px-2 py-1';

/**
 * Work Register (ADR-056): everything after cutting in ONE plain spreadsheet — a row per
 * size of each job given to a contractor, with Given · Back · Defects · OK · Packed. A
 * row turns green (Excel's "Good" style) when it is all done.
 */
export default function RegisterPage() {
  const { user } = useAuth();
  const canWrite = user?.role === 'admin' || user?.role === 'operator';
  const isAdmin = user?.role === 'admin';
  const compact = useIsCompact();
  const [params, setParams] = useSearchParams();
  const showParam = params.get('show') ?? '';
  const show = (SHOW.some((s) => s.key === showParam) ? showParam : 'pending') as Show;
  const narrow = NARROW[showParam];
  const [search, setSearch] = useState('');
  const [date, setDate] = useState(todayIST());
  const [banner, setBanner] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [boxStaff, setBoxStaff] = useState<Record<string, number>>({});
  const [defaultStaff, setDefaultStaff] = useState<number | null>(rememberedStaff);
  const [entry, setEntry] = useState<{
    box: SheetBox;
    line: SheetLine;
    field: Field;
    unstitched?: boolean;
  } | null>(null);
  const [ask, setAsk] = useState<{
    kind: 'defect' | 'excess';
    box: SheetBox;
    line: SheetLine;
    value: number;
    message: string;
  } | null>(null);
  const [give, setGive] = useState<{ group: ReadyGroup; contractorId: number | null } | null>(null);
  const [closing, setClosing] = useState<SheetBox | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['sheet'],
    queryFn: () => api.get<SheetData>('/api/sheet'),
    refetchInterval: 30_000,
  });
  const { data: staffRows } = useMasterOptions('staff');
  const staff: StaffOption[] = useMemo(
    () => (staffRows ?? []).map((s) => ({ id: s.id, name: s.name as string })),
    [staffRows],
  );
  const save = useSaveCell();

  const staffFor = (box: SheetBox): number | null => {
    const pick = boxStaff[box.key] ?? box.lastStaffId ?? defaultStaff ?? staff[0]?.id ?? null;
    return staff.some((s) => s.id === pick) ? pick : (staff[0]?.id ?? null);
  };
  const rememberStaff = (box: SheetBox, id: number) => {
    setBoxStaff((m) => ({ ...m, [box.key]: id }));
    setDefaultStaff(id);
    try {
      localStorage.setItem(STAFF_KEY, String(id));
    } catch {
      /* no storage: the default just isn't remembered */
    }
  };

  /** Laptop cell commit: asks the reason where one is needed, then saves the new total. */
  const commit = (
    box: SheetBox,
    line: SheetLine,
    field: Field,
    value: number,
    extra: { reason?: string; excessReason?: string } = {},
  ) => {
    if (field === 'defect' && !extra.reason) {
      setAsk({
        kind: 'defect',
        box,
        line,
        value,
        message: `Defects of ${box.modelCode} ${box.colorName} ${line.sizeCode} become ${formatPieces(value)}. What was wrong with the new ones?`,
      });
      return;
    }
    const staffId = staffFor(box);
    if ((field === 'ok' || field === 'defect' || field === 'packed') && !staffId) {
      setBanner('Add the checkers and packers first (Menu → Names & lists → Checkers & Packers).');
      return;
    }
    setBanner(null);
    setSavingKey(`${line.source}|${field}`);
    save.mutate(
      { line, field, value, date, staffId, reason: extra.reason, excessReason: extra.excessReason },
      {
        onSuccess: () => {
          if (staffId && (field === 'ok' || field === 'defect' || field === 'packed')) {
            rememberStaff(box, staffId);
          }
        },
        onError: (err) => {
          const e = toSaveError(err);
          if (e.needReason) setAsk({ kind: 'excess', box, line, value, message: e.message });
          else setBanner(`${box.modelCode} ${box.colorName} ${line.sizeCode}: ${e.message}`);
        },
        onSettled: () => setSavingKey(null),
      },
    );
  };

  const groupFor = (box: SheetBox): ReadyGroup | undefined =>
    data?.ready.find((g) => g.modelId === box.modelId && g.colorId === box.colorId);

  const q = search.trim().toLowerCase();
  const matches = (b: SheetBox) =>
    !q ||
    [
      b.modelCode,
      b.colorName,
      b.contractorName ?? 'opening',
      b.docNo,
      ...b.lines.map((l) => l.sizeCode),
    ]
      .join(' ')
      .toLowerCase()
      .includes(q);
  const active = SHOW.find((s) => s.key === show)!;
  const shown = (data?.boxes ?? []).filter(
    (b) => matches(b) && active.test(b) && (!narrow || narrow(b)),
  );
  const today = todayIST();

  const moreFor = (box: SheetBox) => (
    <BoxMore
      box={box}
      isAdmin={isAdmin}
      canWrite={canWrite}
      hasCutStock={!!groupFor(box)}
      onGiveMore={() => {
        const g = groupFor(box);
        if (g) setGive({ group: g, contractorId: box.contractorId });
      }}
      onUnstitched={() => {
        const line = box.lines.find((l) => l.withContractorPcs > 0) ?? box.lines[0]!;
        setEntry({ box, line, field: 'back', unstitched: true });
      }}
      onCloseJob={() => setClosing(box)}
    />
  );

  return (
    <div className="p-3 sm:p-6">
      <h1 className="mb-3 text-xl font-bold text-gray-900">Work Register</h1>

      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-base">
        <label className="flex items-center gap-2">
          Date
          <input
            type="date"
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value || today)}
            className={CTRL}
          />
          {date !== today && (
            <span className="text-red-700">
              not today ({formatBusinessDate(date)}){' '}
              <button type="button" className="underline" onClick={() => setDate(today)}>
                use today
              </button>
            </span>
          )}
        </label>
        <label className="flex items-center gap-2">
          Show
          <select
            value={show}
            onChange={(e) =>
              setParams(e.target.value === 'pending' ? {} : { show: e.target.value }, {
                replace: true,
              })
            }
            className={CTRL}
          >
            {SHOW.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label} ({(data?.boxes ?? []).filter((b) => matches(b) && s.test(b)).length})
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Find
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="contractor, code, colour"
            aria-label="Find a box"
            className={`${CTRL} w-56`}
          />
        </label>
      </div>

      {canWrite && data && data.ready.length > 0 && (
        // folded on a phone so the sheet itself is on screen; open on a laptop
        <details aria-label="Cut and ready to give out" className="mb-4" open={!compact}>
          <summary className="mb-1 cursor-pointer text-base font-semibold text-gray-900">
            Cut — ready to give out ({data.ready.length})
          </summary>
          <div className="relative overflow-x-auto">
            <table className="border-collapse text-base">
              <thead>
                <tr>
                  <th className={TH}>Code</th>
                  <th className={TH}>Colour</th>
                  <th className={TH}>Cut pieces</th>
                  <th className={TH}>
                    <span className="sr-only">Give out</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.ready.map((g) => (
                  <tr
                    key={`${g.modelId}|${g.colorId}`}
                    aria-label={`${g.modelCode} · ${g.colorName} — cut and ready`}
                  >
                    <td className={TD}>{g.modelCode}</td>
                    <td className={TD}>{g.colorName}</td>
                    <td className={TD}>
                      {g.sizes
                        .map((s) => `${s.sizeCode} ${formatPieces(s.availablePcs)}`)
                        .join(', ')}
                    </td>
                    <td className={TD}>
                      <button
                        type="button"
                        onClick={() => setGive({ group: g, contractorId: null })}
                        className="border border-[#bfbfbf] bg-[#f2f2f2] px-3 py-1 text-base hover:bg-gray-200"
                      >
                        Give to a contractor
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {!compact && canWrite && (
        <p className="mb-2 text-sm text-gray-600">
          Type the new total in a cell: 10 = 10 dozen, 10-6 = 10 dozen 6 pieces. Enter saves, Esc
          cancels. A row turns green when it is all done.
        </p>
      )}
      {compact && canWrite && (
        <p className="mb-2 text-sm text-gray-600">
          Tap a cell to change it. Slide the sheet sideways to see more. A row turns green when it
          is all done.
        </p>
      )}

      {banner && (
        <div
          role="alert"
          className="mb-2 flex items-start justify-between gap-3 border border-red-400 bg-red-50 px-2 py-1 text-base text-red-800"
        >
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="underline">
            OK
          </button>
        </div>
      )}

      {isLoading && <Spinner />}
      {data && shown.length === 0 && (
        <p className="border border-[#d4d4d4] bg-white px-3 py-4 text-base text-gray-700">
          {show === 'pending' ? 'Nothing pending.' : 'Nothing here.'}{' '}
          {data.ready.length > 0
            ? 'Cut goods are ready to give out (above).'
            : 'Cut some cloth first, then give it to a contractor here.'}
        </p>
      )}

      {data && shown.length > 0 && (
        <SheetGrid
          boxes={shown}
          canWrite={canWrite}
          compact={compact}
          savingKey={savingKey}
          staff={staff}
          staffFor={staffFor}
          onStaffChange={(box, id) => rememberStaff(box, id)}
          onCommit={(box, line, field, value) => commit(box, line, field, value)}
          onTap={(box, line, field) => setEntry({ box, line, field })}
          moreFor={moreFor}
        />
      )}

      {entry && (
        <EntrySheet
          box={entry.box}
          line={entry.line}
          field={entry.field}
          unstitched={entry.unstitched}
          date={date}
          staff={staff}
          defaultStaffId={staffFor(entry.box)}
          onStaffUsed={(id) => rememberStaff(entry.box, id)}
          onClose={() => setEntry(null)}
        />
      )}
      {ask && (
        <ReasonDialog
          kind={ask.kind}
          title={ask.kind === 'defect' ? 'What was wrong?' : 'More came back than was given'}
          message={ask.message}
          onClose={() => setAsk(null)}
          onPick={(reason) => {
            const a = ask;
            setAsk(null);
            commit(
              a.box,
              a.line,
              a.kind === 'defect' ? 'defect' : 'back',
              a.value,
              a.kind === 'defect' ? { reason } : { excessReason: reason },
            );
          }}
        />
      )}
      {give && (
        <GiveModal
          group={give.group}
          contractorId={give.contractorId}
          date={date}
          onClose={() => setGive(null)}
        />
      )}
      {closing && <CloseJobModal box={closing} onClose={() => setClosing(null)} />}
    </div>
  );
}
