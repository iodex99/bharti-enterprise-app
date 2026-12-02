import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { formatBusinessDate, formatPieces, todayIST } from '@shared';
import clsx from 'clsx';
import { api } from '../../api/client';
import { useMasterOptions } from '../../api/masters';
import { useAuth } from '../../lib/auth';
import { EmptyState, PageHeader, PhotoThumb, Spinner, useIsCompact } from '../../components/ui';
import { BoxCard } from './BoxCard';
import { CloseJobModal, GiveModal } from './GiveModal';
import { EntrySheet, ReasonDialog, type StaffOption } from './dialogs';
import { BoxMore } from './parts';
import { toSaveError, useSaveCell } from './save';
import { SheetGrid } from './SheetGrid';
import type { Field, ReadyGroup, SheetBox, SheetData, SheetLine } from './types';

type Filter = 'todo' | 'contractor' | 'check' | 'pack' | 'done' | 'all';

const FILTERS: Array<{ key: Filter; label: string; test: (b: SheetBox) => boolean }> = [
  { key: 'todo', label: 'Needs work', test: (b) => !b.done },
  { key: 'contractor', label: '🧵 With contractor', test: (b) => b.withContractorPcs > 0 },
  { key: 'check', label: '🔍 To check', test: (b) => b.toCheckPcs > 0 },
  { key: 'pack', label: '📦 To pack', test: (b) => b.toPackPcs > 0 },
  { key: 'done', label: '✅ Done', test: (b) => b.done },
  { key: 'all', label: 'All', test: () => true },
];

const STAFF_KEY = 'bharti.register.staff';

function rememberedStaff(): number | null {
  try {
    const v = Number(localStorage.getItem(STAFF_KEY));
    return Number.isInteger(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

/**
 * Work Register (ADR-056): everything after cutting, in ONE sheet. A box per job given
 * to a contractor (code + color), a line per size, and the running totals Given · Back ·
 * Defects · OK · Packed. A box turns green when everything given has come back, been
 * checked and been packed. Laptop = spreadsheet; phone = one card per box with big tiles.
 */
export default function RegisterPage() {
  const { user } = useAuth();
  const canWrite = user?.role === 'admin' || user?.role === 'operator';
  const isAdmin = user?.role === 'admin';
  const compact = useIsCompact();
  const [params, setParams] = useSearchParams();
  const filter = (
    FILTERS.some((f) => f.key === params.get('show')) ? params.get('show') : 'todo'
  ) as Filter;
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
        message: `Defects of ${box.modelCode}-${line.sizeCode} ${box.colorName} become ${formatPieces(value)}. What was wrong with the new ones?`,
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
          else setBanner(`${box.modelCode}-${line.sizeCode} ${box.colorName}: ${e.message}`);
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
  const searched = (data?.boxes ?? []).filter(matches);
  const active = FILTERS.find((f) => f.key === filter)!;
  const shown = searched.filter(active.test);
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
    <div className="p-4 sm:p-6">
      <PageHeader
        title="Work Register"
        subtitle="Give out · Back · Defects · OK · Packed — a box turns green when all of it is done"
      />

      {/* the date every new entry gets — loud when it is not today, so nobody backdates by accident */}
      <div
        className={clsx(
          'mb-4 flex flex-wrap items-center gap-2 rounded-xl border-2 px-3 py-2',
          date === today ? 'border-gray-200 bg-white' : 'border-amber-400 bg-amber-50',
        )}
      >
        <label className="flex items-center gap-2 text-base font-semibold text-gray-800">
          📅 Date
          <input
            type="date"
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value || today)}
            className="min-h-[44px] rounded-lg border border-gray-400 bg-white px-2 text-base"
          />
        </label>
        {date === today ? (
          <span className="text-base text-gray-600">(today)</span>
        ) : (
          <>
            <span className="text-base font-semibold text-amber-900">
              not today — {formatBusinessDate(date)}
            </span>
            <button
              type="button"
              onClick={() => setDate(today)}
              className="min-h-[44px] rounded-lg border border-amber-500 bg-white px-3 text-base font-semibold text-amber-900"
            >
              Back to today
            </button>
          </>
        )}
      </div>

      {canWrite && data && data.ready.length > 0 && (
        <section aria-label="Cut and ready to give out" className="mb-5">
          <h2 className="mb-2 text-lg font-bold text-gray-900">✂️ Cut and ready to give out</h2>
          <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {data.ready.map((g) => (
              <div
                key={`${g.modelId}|${g.colorId}`}
                role="group"
                aria-label={`${g.modelCode} · ${g.colorName} — cut and ready`}
                className="flex w-60 shrink-0 flex-col gap-2 rounded-2xl border-2 border-dashed border-violet-300 bg-white p-2.5"
              >
                <div className="flex items-center gap-3">
                  <PhotoThumb src={g.imagePath} title={`${g.modelCode} ${g.colorName}`} size={52} />
                  <div className="min-w-0">
                    <p className="text-lg font-bold leading-tight text-gray-900">
                      {g.modelCode} · {g.colorName}
                    </p>
                    <p className="text-sm text-gray-700">
                      {g.sizes
                        .map((s) => `${s.sizeCode} ${formatPieces(s.availablePcs)}`)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setGive({ group: g, contractorId: null })}
                  className="mt-auto min-h-[48px] rounded-xl bg-violet-600 px-3 text-base font-bold text-white hover:bg-violet-700"
                >
                  Give to a contractor
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {FILTERS.map((f) => {
            const count = searched.filter(f.test).length;
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() =>
                  setParams(f.key === 'todo' ? {} : { show: f.key }, { replace: true })
                }
                className={clsx(
                  'min-h-[44px] shrink-0 rounded-full border-2 px-4 text-base font-semibold',
                  filter === f.key
                    ? 'border-violet-600 bg-violet-600 text-white'
                    : 'border-gray-300 bg-white text-gray-800',
                )}
              >
                {f.label} <span className="opacity-80">{count}</span>
              </button>
            );
          })}
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Find a contractor, code or colour…"
          aria-label="Find a box"
          className="min-h-[48px] w-full rounded-xl border border-gray-400 px-3 text-base sm:ml-auto sm:w-80"
        />
      </div>

      {!compact && canWrite && (
        <p className="mb-2 text-sm text-gray-600">
          Click a cell and type the <b>new total</b>: <b>10</b> = 10 dozen, <b>10-6</b> = 10 dozen 6
          pieces. Enter saves and moves down; Esc cancels. <b>✓ Fill in all</b> in the bar above the
          sheet (or the + key) fills in everything that is waiting.
        </p>
      )}

      {banner && (
        <div
          role="alert"
          className="mb-3 flex items-start justify-between gap-3 rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-base text-red-800"
        >
          <span>⚠️ {banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="font-semibold underline">
            OK
          </button>
        </div>
      )}

      {isLoading && <Spinner />}
      {data && shown.length === 0 && (
        <EmptyState
          title={filter === 'todo' ? 'All caught up ✅ — nothing is waiting' : 'Nothing here'}
          hint={
            data.ready.length > 0
              ? 'Cut goods are ready to give out — see the top of the page.'
              : 'Cut some cloth first, then give it to a contractor from here.'
          }
        />
      )}

      {data &&
        shown.length > 0 &&
        (compact ? (
          <div className="space-y-3">
            {shown.map((box) => (
              <BoxCard
                key={box.key}
                box={box}
                canWrite={canWrite}
                onEdit={(line, field) => setEntry({ box, line, field })}
                more={moreFor(box)}
              />
            ))}
          </div>
        ) : (
          <SheetGrid
            boxes={shown}
            canWrite={canWrite}
            savingKey={savingKey}
            staff={staff}
            staffFor={staffFor}
            onStaffChange={(box, id) => rememberStaff(box, id)}
            onCommit={(box, line, field, value) => commit(box, line, field, value)}
            moreFor={moreFor}
          />
        ))}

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
