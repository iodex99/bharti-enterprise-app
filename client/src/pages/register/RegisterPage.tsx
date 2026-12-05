import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useMasterOptions } from '../../api/masters';
import { useAuth } from '../../lib/auth';
import { Spinner, useIsCompact } from '../../components/ui';
import { CloseJobModal, GiveModal } from './GiveModal';
import {
  GivenWindow,
  PackWindow,
  ReceiveWindow,
  type StaffOption,
  UnstitchedWindow,
} from './dialogs';
import { BoxMore } from './parts';
import { type Open, SheetGrid } from './SheetGrid';
import type { SheetBox, SheetData, SheetLine } from './types';

type Show = 'pending' | 'done' | 'all';
const SHOW: Array<{ key: Show; label: string; test: (b: SheetBox) => boolean }> = [
  { key: 'pending', label: 'Pending', test: (b) => !b.done },
  { key: 'done', label: 'Done', test: (b) => b.done },
  { key: 'all', label: 'All', test: () => true },
];

/** The job worker value for go-live opening stock (no contractor). */
const OPENING = 'opening';
const WORKER_KEY = 'bharti.register.worker';
const STAFF_KEY = 'bharti.register.staff';

function remembered(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* no storage: just not remembered */
  }
}

const CTRL = 'min-h-[44px] border border-[#bfbfbf] bg-white px-2 text-base';

/**
 * Work Register, job worker by job worker (owner's note, 2026-12-05): pick the job worker,
 * see their sheet — a plain Excel table, a row per size: Qty · Recd · Defect · Packed.
 * "Give out" starts from the cloth photos taken at purchase. Recd and Defect are entered
 * together with the receive date; the rest counts as OK by itself; a row turns green
 * once everything is packed.
 */
export default function RegisterPage() {
  const { user } = useAuth();
  const canWrite = user?.role === 'admin' || user?.role === 'operator';
  const isAdmin = user?.role === 'admin';
  const compact = useIsCompact();
  const [params, setParams] = useSearchParams();
  const showParam = params.get('show') ?? '';
  const show = (SHOW.some((s) => s.key === showParam) ? showParam : 'pending') as Show;
  const [boxStaff, setBoxStaff] = useState<Record<string, number>>({});
  const [defaultStaff, setDefaultStaff] = useState<number | null>(
    () => Number(remembered(STAFF_KEY)) || null,
  );
  const [open, setOpen] = useState<{ box: SheetBox; line: SheetLine; what: Open } | null>(null);
  const [giving, setGiving] = useState(false);
  const [unstitched, setUnstitched] = useState<SheetBox | null>(null);
  const [closing, setClosing] = useState<SheetBox | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['sheet'],
    queryFn: () => api.get<SheetData>('/api/sheet'),
    refetchInterval: 30_000,
  });
  const { data: contractorRows } = useMasterOptions('contractors');
  const { data: staffRows } = useMasterOptions('staff');
  const staff: StaffOption[] = useMemo(
    () => (staffRows ?? []).map((s) => ({ id: s.id, name: s.name as string })),
    [staffRows],
  );

  // every job worker: the active ones, plus anyone who still has goods on the register
  const boxes = useMemo(() => data?.boxes ?? [], [data]);
  const workers = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of contractorRows ?? []) map.set(String(c.id), c.name as string);
    for (const b of boxes) {
      if (b.contractorId != null) map.set(String(b.contractorId), b.contractorName ?? '');
    }
    const list = [...map.entries()].map(([id, name]) => ({ id, name }));
    list.sort((a, b) => a.name.localeCompare(b.name));
    if (boxes.some((b) => b.contractorId == null))
      list.push({ id: OPENING, name: 'Opening stock' });
    return list;
  }, [contractorRows, boxes]);
  const boxesOf = (worker: string) =>
    boxes.filter((b) =>
      worker === OPENING ? b.contractorId == null : String(b.contractorId) === worker,
    );
  const pendingOf = (worker: string) => boxesOf(worker).filter((b) => !b.done).length;

  // the chosen job worker: from the link, else the last one used, else whoever has work
  const asked = params.get('worker') ?? remembered(WORKER_KEY);
  const worker =
    (asked && workers.some((w) => w.id === asked) ? asked : null) ??
    workers.find((w) => pendingOf(w.id) > 0)?.id ??
    workers[0]?.id ??
    '';
  const workerName = workers.find((w) => w.id === worker)?.name ?? '';
  const setWorker = (id: string) => {
    remember(WORKER_KEY, id);
    const next = new URLSearchParams(params);
    next.set('worker', id);
    setParams(next, { replace: true });
  };
  const setShow = (s: string) => {
    const next = new URLSearchParams(params);
    if (s === 'pending') next.delete('show');
    else next.set('show', s);
    setParams(next, { replace: true });
  };

  const active = SHOW.find((s) => s.key === show)!;
  const shown = boxesOf(worker).filter(active.test);

  const staffFor = (box: SheetBox): number | null => {
    const pick = boxStaff[box.key] ?? box.lastStaffId ?? defaultStaff ?? staff[0]?.id ?? null;
    return staff.some((s) => s.id === pick) ? pick : (staff[0]?.id ?? null);
  };
  const rememberStaff = (box: SheetBox, id: number) => {
    setBoxStaff((m) => ({ ...m, [box.key]: id }));
    setDefaultStaff(id);
    remember(STAFF_KEY, String(id));
  };

  return (
    <div className="p-3 sm:p-6">
      <h1 className="mb-3 text-xl font-bold text-gray-900">Work Register</h1>

      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-base">
        <label className="flex items-center gap-2">
          <span className="font-semibold">Job worker</span>
          <select
            aria-label="Job worker"
            value={worker}
            onChange={(e) => setWorker(e.target.value)}
            className={`${CTRL} min-w-[14rem]`}
          >
            {workers.map((w) => {
              const n = pendingOf(w.id);
              return (
                <option key={w.id} value={w.id}>
                  {w.name}
                  {n > 0 ? ` (${n} pending)` : ''}
                </option>
              );
            })}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Show
          <select value={show} onChange={(e) => setShow(e.target.value)} className={CTRL}>
            {SHOW.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        {canWrite && worker && worker !== OPENING && (
          <button
            type="button"
            onClick={() => setGiving(true)}
            className="min-h-[44px] border border-[#217346] bg-[#e2efda] px-3 text-base font-semibold text-gray-900 hover:bg-[#c6e0b4]"
          >
            Give out to {workerName}
          </button>
        )}
      </div>

      {canWrite && (
        <p className="mb-2 text-sm text-gray-600">
          Click a number to change it. A row turns green when everything is packed.
        </p>
      )}

      {isLoading && <Spinner />}
      {data && shown.length === 0 && (
        <p className="border border-[#d4d4d4] bg-white px-3 py-4 text-base text-gray-700">
          {show === 'pending'
            ? `Nothing pending with ${workerName || 'this job worker'}.`
            : 'Nothing here.'}
        </p>
      )}
      {data && shown.length > 0 && (
        <SheetGrid
          boxes={shown}
          canWrite={canWrite}
          compact={compact}
          onOpen={(box, line, what) => setOpen({ box, line, what })}
          moreFor={(box) => (
            <BoxMore
              box={box}
              isAdmin={isAdmin}
              canWrite={canWrite}
              onUnstitched={() => setUnstitched(box)}
              onCloseJob={() => setClosing(box)}
            />
          )}
        />
      )}

      {open?.what === 'receive' && (
        <ReceiveWindow
          box={open.box}
          line={open.line}
          staff={staff}
          defaultStaffId={staffFor(open.box)}
          onStaffUsed={(id) => rememberStaff(open.box, id)}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.what === 'packed' && (
        <PackWindow
          box={open.box}
          line={open.line}
          staff={staff}
          defaultStaffId={staffFor(open.box)}
          onStaffUsed={(id) => rememberStaff(open.box, id)}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.what === 'given' && (
        <GivenWindow box={open.box} line={open.line} onClose={() => setOpen(null)} />
      )}
      {giving && data && worker !== OPENING && (
        <GiveModal
          ready={data.ready}
          contractorId={Number(worker)}
          contractorName={workerName}
          onClose={() => setGiving(false)}
        />
      )}
      {unstitched && <UnstitchedWindow box={unstitched} onClose={() => setUnstitched(null)} />}
      {closing && <CloseJobModal box={closing} onClose={() => setClosing(null)} />}
    </div>
  );
}
