import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { formatPieces } from '@shared';
import clsx from 'clsx';
import { api } from '../../api/client';
import { useMasterOptions } from '../../api/masters';
import { useAuth } from '../../lib/auth';
import { Spinner } from '../../components/ui';
import { ClothPhoto, CloseJobModal, GiveModal } from './GiveModal';
import {
  GivenWindow,
  PackWindow,
  ReceiveWindow,
  type StaffOption,
  UnstitchedWindow,
} from './dialogs';
import { BoxMore } from './parts';
import { JobBlocks, type Open } from './SheetGrid';
import type { ReadyGroup, SheetBox, SheetData, SheetLine } from './types';

/** The job worker value for go-live opening stock (no contractor). */
const OPENING = 'opening';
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

const TH =
  'border-b border-r border-[#d4d4d4] bg-[#f2f2f2] px-2 py-1 text-left font-semibold text-gray-700';
const TD = 'border-b border-r border-[#d4d4d4] px-2 py-1';
const BACK =
  'mb-3 inline-flex min-h-[40px] items-center border border-[#bfbfbf] bg-[#f2f2f2] px-3 text-base text-gray-900 hover:bg-gray-200';

/** A cloth = a code + colour; its key in the link. */
const clothKey = (b: { modelId: number; colorId: number }) => `${b.modelId}-${b.colorId}`;

/**
 * Work Register (owner, 2026-12-05): 1) all the job workers' names → 2) pick the cloth
 * (the photos of the cloths given to that worker, or give a new cloth) → 3) that worker's
 * work on that cloth as calendar-like BLOCKS, one block per job: Allotted on top, Received
 * and Defects side by side below; a block turns green once the job is complete.
 */
export default function RegisterPage() {
  const { user } = useAuth();
  const canWrite = user?.role === 'admin' || user?.role === 'operator';
  const isAdmin = user?.role === 'admin';
  const [params, setParams] = useSearchParams();
  const worker = params.get('worker') ?? '';
  const cloth = params.get('cloth') ?? '';
  const [defaultStaff, setDefaultStaff] = useState<number | null>(
    () => Number(remembered(STAFF_KEY)) || null,
  );
  const [open, setOpen] = useState<{ box: SheetBox; line: SheetLine; what: Open } | null>(null);
  const [giving, setGiving] = useState<{ preset: ReadyGroup | null } | null>(null);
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
    () =>
      (staffRows ?? []).map((s) => ({
        id: s.id,
        name: s.name as string,
        rate: (s.defaultRatePaisePerDozen as number | undefined) ?? null,
      })),
    [staffRows],
  );

  const boxes = useMemo(() => data?.boxes ?? [], [data]);
  // every job worker: the active ones, plus anyone who still has goods on the register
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
  const boxesOf = (w: string) =>
    boxes.filter((b) => (w === OPENING ? b.contractorId == null : String(b.contractorId) === w));
  const workerName = workers.find((w) => w.id === worker)?.name ?? '';

  const go = (next: { worker?: string; cloth?: string }) => {
    const p = new URLSearchParams();
    if (next.worker) p.set('worker', next.worker);
    if (next.cloth) p.set('cloth', next.cloth);
    setParams(p);
  };
  const staffFor = (b: SheetBox): number | null => {
    const pick = b.lastStaffId ?? defaultStaff ?? staff[0]?.id ?? null;
    return staff.some((s) => s.id === pick) ? pick : (staff[0]?.id ?? null);
  };
  const rememberStaff = (id: number) => {
    setDefaultStaff(id);
    remember(STAFF_KEY, String(id));
  };
  const readyFor = (key: string) => data?.ready.find((g) => clothKey(g) === key) ?? null;

  const windows = (
    <>
      {open?.what === 'receive' && (
        <ReceiveWindow
          box={open.box}
          line={open.line}
          staff={staff}
          defaultStaffId={staffFor(open.box)}
          onStaffUsed={rememberStaff}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.what === 'packed' && (
        <PackWindow
          box={open.box}
          line={open.line}
          staff={staff}
          defaultStaffId={staffFor(open.box)}
          onStaffUsed={rememberStaff}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.what === 'given' && (
        <GivenWindow box={open.box} line={open.line} onClose={() => setOpen(null)} />
      )}
      {giving && data && worker && worker !== OPENING && (
        <GiveModal
          ready={data.ready}
          preset={giving.preset}
          contractorId={Number(worker)}
          contractorName={workerName}
          onClose={() => setGiving(null)}
        />
      )}
      {unstitched && <UnstitchedWindow box={unstitched} onClose={() => setUnstitched(null)} />}
      {closing && <CloseJobModal box={closing} onClose={() => setClosing(null)} />}
    </>
  );

  if (isLoading || !data) {
    return (
      <div className="p-3 sm:p-6">
        <h1 className="mb-3 text-xl font-bold text-gray-900">Work Register</h1>
        <Spinner />
      </div>
    );
  }

  // ---- 1) all the job workers --------------------------------------------------------
  if (!worker || !workers.some((w) => w.id === worker)) {
    return (
      <div className="p-3 sm:p-6">
        <h1 className="mb-1 text-xl font-bold text-gray-900">Work Register</h1>
        <p className="mb-3 text-base text-gray-700">Tap a job worker.</p>
        <div className="relative overflow-x-auto border-l border-t border-[#d4d4d4] bg-white">
          <table
            aria-label="Job workers"
            className="w-full border-separate border-spacing-0 text-base"
          >
            <thead>
              <tr>
                <th className={TH}>Job worker</th>
                <th className={clsx(TH, 'text-right')}>Open jobs</th>
                <th className={clsx(TH, 'text-right')}>At job worker</th>
              </tr>
            </thead>
            <tbody>
              {workers.map((w) => {
                const list = boxesOf(w.id);
                const openJobs = list.filter((b) => !b.done).length;
                const atWorker = list.reduce((s, b) => s + b.withContractorPcs, 0);
                return (
                  <tr key={w.id}>
                    <td className={clsx(TD, 'p-0')}>
                      <button
                        type="button"
                        onClick={() => go({ worker: w.id })}
                        className="min-h-[48px] w-full px-2 text-left text-base font-semibold text-gray-900 hover:bg-[#e2efda]"
                      >
                        {w.name}
                      </button>
                    </td>
                    <td className={clsx(TD, 'text-right')}>{openJobs || ''}</td>
                    <td className={clsx(TD, 'text-right')}>
                      {atWorker ? formatPieces(atWorker) : ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // the worker's cloths: one per code + colour, open ones first
  const mine = boxesOf(worker);
  const cloths = [...new Map(mine.map((b) => [clothKey(b), b])).values()]
    .map((b) => {
      const jobs = mine.filter((x) => clothKey(x) === clothKey(b));
      return { key: clothKey(b), box: b, jobs, done: jobs.every((j) => j.done) };
    })
    .sort((a, b) => Number(a.done) - Number(b.done));
  const chosen = cloths.find((c) => c.key === cloth) ?? null;

  // ---- 2) pick the cloth -------------------------------------------------------------
  if (!chosen) {
    return (
      <div className="p-3 sm:p-6">
        <button type="button" className={BACK} onClick={() => go({})}>
          ← All job workers
        </button>
        <h1 className="mb-1 text-xl font-bold text-gray-900">{workerName}</h1>
        <p className="mb-3 text-base text-gray-700">Tap the cloth.</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
          {canWrite && worker !== OPENING && (
            <button
              type="button"
              onClick={() => setGiving({ preset: null })}
              className="flex aspect-square flex-col items-center justify-center border-2 border-dashed border-[#217346] bg-white text-base font-semibold text-gray-900 hover:bg-[#e2efda]"
            >
              <span className="text-3xl leading-none">+</span>
              Give a new cloth
            </button>
          )}
          {cloths.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => go({ worker, cloth: c.key })}
              aria-label={`${c.box.modelCode} · ${c.box.colorName} — ${c.done ? 'complete' : 'open'}`}
              className={clsx(
                'flex flex-col border-2 text-left',
                c.done
                  ? 'border-[#006100] bg-[#c6efce]'
                  : 'border-[#bfbfbf] bg-white hover:border-[#217346]',
              )}
            >
              <ClothPhoto src={c.box.imagePath} className="aspect-square w-full" />
              <span className="px-2 pt-1 text-base font-semibold text-gray-900">
                {c.box.modelCode} · {c.box.colorName}
              </span>
              <span
                className={clsx('px-2 pb-1 text-sm', c.done ? 'text-[#006100]' : 'text-gray-700')}
              >
                {c.done
                  ? 'Complete'
                  : `${c.jobs.filter((j) => !j.done).length} open of ${c.jobs.length}`}
              </span>
            </button>
          ))}
        </div>
        {cloths.length === 0 && (!canWrite || worker === OPENING) && (
          <p className="text-base text-gray-700">Nothing given to {workerName} yet.</p>
        )}
        {windows}
      </div>
    );
  }

  // ---- 3) the worker's work on that cloth: one block per job ---------------------------
  const ready = readyFor(chosen.key);
  return (
    <div className="p-3 sm:p-6">
      <button type="button" className={BACK} onClick={() => go({ worker })}>
        ← {workerName} — all cloths
      </button>
      <div className="mb-3 flex items-center gap-3">
        <ClothPhoto src={chosen.box.imagePath} className="h-16 w-16 border border-[#d4d4d4]" />
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-gray-900">
            {chosen.box.modelCode} · {chosen.box.colorName}
          </h1>
          <p className="text-base text-gray-700">{workerName}</p>
        </div>
      </div>
      {canWrite && (
        <p className="mb-2 text-sm text-gray-600">
          Tap a number to enter it. A block turns green when everything is back and the defects have
          come back fixed.
        </p>
      )}
      <JobBlocks
        boxes={chosen.jobs}
        canWrite={canWrite}
        onOpen={(box, line, what) => setOpen({ box, line, what })}
        more={(box) => (
          <BoxMore
            box={box}
            isAdmin={isAdmin}
            canWrite={canWrite}
            onUnstitched={() => setUnstitched(box)}
            onPack={() => {
              const line = box.lines.find((l) => l.toPackPcs > 0) ?? box.lines[0]!;
              setOpen({ box, line, what: 'packed' });
            }}
            onCloseJob={() => setClosing(box)}
          />
        )}
        first={
          canWrite && worker !== OPENING && ready ? (
            <button
              type="button"
              onClick={() => setGiving({ preset: ready })}
              className="flex min-h-[10rem] flex-col items-center justify-center border-2 border-dashed border-[#217346] bg-white text-base font-semibold text-gray-900 hover:bg-[#e2efda]"
            >
              <span className="text-3xl leading-none">+</span>
              Give more of this cloth
            </button>
          ) : undefined
        }
      />
      {windows}
    </div>
  );
}
