import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  clothRequiredInchC,
  formatBusinessDate,
  formatInchC,
  formatLen,
  formatPieces,
  todayIST,
} from '@shared';
import { api, ApiError } from '../../api/client';
import { useAuth } from '../../lib/auth';
import { DataTable } from '../../components/DataTable';
import {
  Badge,
  Button,
  ErrorText,
  Field,
  Modal,
  PageHeader,
  PhotoThumb,
  TextInput,
} from '../../components/ui';
import { DzPcInput, ImageInput, InchesInput } from '../../components/inputs';
import { MasterSelect } from '../../components/MasterSelect';
import { VoidModal } from '../purchases/PurchasesPage';

/**
 * Cutting v2 (ADR-030/031/051): the entry IS the cutting — recording it consumes the
 * cloth and creates the cut pieces at once. A new cutting starts from the photos of the
 * cloth in stock, all in one window. Each SIZE cut from a roll gets its own CODE NUMBER,
 * typed the first time that size is cut from the roll and fixed after; it becomes the
 * "size-code" used everywhere. Entries can be edited or deleted while none of their
 * pieces have gone to a contractor.
 */

type CutLine = {
  id: number;
  sizeId: number;
  sizeCode: string;
  modelId: number | null;
  code: string | null;
  sizeCodeLabel: string;
  imagePath: string | null;
  qtyPcs: number;
  clothPerPcInchC: number | null;
  widthCount: number | null;
  remainingPcs: number;
};

type Batch = {
  id: number;
  docNo: string;
  cutDate: string;
  status: string;
  rawLotType: 'purchase' | 'opening';
  rawLotId: number;
  rawDocNo: string;
  consumedInchC: number;
  colorId: number;
  colorName: string;
  notes: string;
  voidedAt: string | null;
  editable: boolean;
  totalPcs: number;
  lines: CutLine[];
};

type RawLot = {
  lotType: 'purchase' | 'opening';
  lotId: number;
  colorId: number;
  colorName: string;
  purchaseDocNo: string | null;
  openingDocNo: string | null;
  vendorName: string | null;
  widthInchC: number | null;
  qtyInchC: number;
  /** the photo taken at purchase (bill / cloth) */
  imagePath: string | null;
  /** the size-codes this roll was already cut into, e.g. "315-HR, 316-PIPE" (ADR-051) */
  cutCodes: string | null;
};

export default function CuttingPage() {
  const { user } = useAuth();
  const canWrite = user?.role === 'admin' || user?.role === 'operator';
  const isAdmin = user?.role === 'admin';
  const queryClient = useQueryClient();
  const [planOpen, setPlanOpen] = useState(false);
  const [editBatch, setEditBatch] = useState<Batch | null>(null);
  const [deleteBatch, setDeleteBatch] = useState<Batch | null>(null);
  const [voidFor, setVoidFor] = useState<Batch | null>(null);
  const [detail, setDetail] = useState<Batch | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['cutting'],
    queryFn: () => api.get<{ items: Batch[] }>('/api/cutting'),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['cutting'] });
    void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    void queryClient.invalidateQueries({ queryKey: ['stock'] });
    void queryClient.invalidateQueries({ queryKey: ['products'] });
  };

  const doDelete = useMutation({
    mutationFn: (id: number) => api.delete(`/api/cutting/${id}`),
    onSuccess: () => {
      setDeleteBatch(null);
      invalidate();
    },
  });

  return (
    <div className="p-4 sm:p-6">
      <PageHeader
        title="Cutting"
        subtitle="The code number is given here — each size line carries its code and photo"
        action={canWrite && <Button onClick={() => setPlanOpen(true)}>+ New cutting</Button>}
      />

      <DataTable
        columns={[
          {
            key: 'docNo',
            header: 'Batch',
            className: 'whitespace-nowrap font-mono text-xs font-medium',
          },
          {
            key: 'cutDate',
            header: 'Date',
            render: (r) => formatBusinessDate(r.cutDate),
            value: (r) => r.cutDate,
          },
          { key: 'rawDocNo', header: 'Cloth batch', className: 'font-mono text-xs' },
          {
            key: 'lines',
            header: 'Size-codes',
            render: (r) => (
              <span className="text-sm">
                <span className="font-medium">
                  {r.lines.map((l) => l.sizeCodeLabel).join(', ')}
                </span>{' '}
                <span className="text-gray-500">· {r.colorName}</span>
              </span>
            ),
            value: (r) => r.lines.map((l) => l.sizeCodeLabel).join(', '),
          },
          {
            key: 'totalPcs',
            header: 'Pieces cut',
            render: (r) => <span className="font-medium">{formatPieces(r.totalPcs)}</span>,
            value: (r) => r.totalPcs,
          },
          {
            key: 'consumedInchC',
            // register color code: blue = cloth going out of the store
            header: 'Cloth used',
            render: (r) => (
              <span className="font-medium text-blue-700">{formatLen(r.consumedInchC)}</span>
            ),
            value: (r) => r.consumedInchC,
          },
          {
            key: 'status',
            header: 'Status',
            render: (r) =>
              r.voidedAt ? (
                <Badge tone="red">deleted</Badge>
              ) : r.editable ? (
                <Badge tone="green">editable</Badge>
              ) : (
                <Badge tone="gray">in use downstream</Badge>
              ),
          },
        ]}
        rows={data?.items}
        photos={(r) =>
          r.lines.map((l) => ({ src: l.imagePath, title: `${l.sizeCodeLabel} ${r.colorName}` }))
        }
        loading={isLoading}
        emptyTitle="Nothing cut yet"
        emptyHint={canWrite ? 'Press “+ New cutting” to record the first batch.' : undefined}
        quickFilters={[
          { key: 'editable', label: 'Editable', test: (r) => !r.voidedAt && r.editable },
          { key: 'used', label: 'With contractors', test: (r) => !r.voidedAt && !r.editable },
          { key: 'deleted', label: 'Deleted', test: (r) => !!r.voidedAt },
        ]}
        facets={[{ key: 'color', label: 'Color', value: (r) => r.colorName }]}
        dateRange={{ label: 'Cut date', value: (r) => r.cutDate }}
        onRowClick={(row) => setDetail(row)}
        actions={(row) => {
          if (row.voidedAt)
            return (
              <Button variant="ghost" onClick={() => setDetail(row)}>
                Open
              </Button>
            );
          return (
            <div className="flex justify-end gap-1">
              <Button variant="ghost" onClick={() => setDetail(row)}>
                Open
              </Button>
              {canWrite && row.editable && (
                <>
                  <Button variant="ghost" onClick={() => setEditBatch(row)}>
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    className="text-red-600"
                    onClick={() => setDeleteBatch(row)}
                  >
                    Delete
                  </Button>
                </>
              )}
              {isAdmin && !row.editable && (
                <Button variant="ghost" className="text-red-600" onClick={() => setVoidFor(row)}>
                  Void
                </Button>
              )}
            </div>
          );
        }}
      />

      <PlanModal
        key={`new-${String(planOpen)}`}
        open={planOpen}
        batch={null}
        onClose={() => setPlanOpen(false)}
        onDone={invalidate}
      />
      <PlanModal
        key={`edit-${editBatch?.id ?? 'none'}`}
        open={!!editBatch}
        batch={editBatch}
        onClose={() => setEditBatch(null)}
        onDone={invalidate}
      />

      <Modal
        title={`Delete ${deleteBatch?.docNo ?? ''}?`}
        open={!!deleteBatch}
        onClose={() => setDeleteBatch(null)}
      >
        <div className="space-y-4">
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            The cloth this batch used ({deleteBatch ? formatLen(deleteBatch.consumedInchC) : ''})
            goes back to batch {deleteBatch?.rawDocNo}, and its cut pieces are removed. The entry
            stays in history as deleted.
          </p>
          <Button
            variant="danger"
            className="w-full"
            disabled={doDelete.isPending}
            onClick={() => deleteBatch && doDelete.mutate(deleteBatch.id)}
          >
            {doDelete.isPending ? 'Deleting…' : 'Delete cutting entry'}
          </Button>
        </div>
      </Modal>

      <VoidModal
        entity="cutting batch"
        target={
          voidFor
            ? { id: voidFor.id, label: voidFor.docNo, url: `/api/cutting/${voidFor.id}/void` }
            : null
        }
        onClose={() => setVoidFor(null)}
        onDone={invalidate}
      />

      <Modal
        title={`${detail?.docNo ?? ''} — detail`}
        open={!!detail}
        onClose={() => setDetail(null)}
        wide
      >
        {detail && (
          <div className="space-y-3">
            <p className="text-sm text-gray-600">
              Cut on {formatBusinessDate(detail.cutDate)} from cloth batch{' '}
              <span className="font-mono">{detail.rawDocNo}</span> · {detail.colorName} ·{' '}
              <span className="font-medium text-blue-700">{formatLen(detail.consumedInchC)}</span>{' '}
              used
            </p>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-gray-400">
                  <th className="py-1.5">Size-code</th>
                  <th>Photo</th>
                  <th>Pieces</th>
                  <th>Cloth/pc</th>
                  <th>Across width</th>
                  <th>Still in stock</th>
                </tr>
              </thead>
              <tbody>
                {detail.lines.map((l) => (
                  <tr key={l.id} className="border-b border-gray-100">
                    <td className="py-1.5 font-medium">{l.sizeCodeLabel}</td>
                    <td>
                      <PhotoThumb src={l.imagePath} title={l.sizeCodeLabel} size={36} />
                    </td>
                    <td>{formatPieces(l.qtyPcs)}</td>
                    <td>{l.clothPerPcInchC ? formatInchC(l.clothPerPcInchC) : '—'}</td>
                    <td>{l.widthCount ?? '—'}</td>
                    <td>{formatPieces(l.remainingPcs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {detail.notes && <p className="text-sm text-gray-500">Notes: {detail.notes}</p>}
          </div>
        )}
      </Modal>
    </div>
  );
}

type PlanLine = {
  sizeId: number | null;
  /** typed code — ignored for a size this roll was already cut into (its code is fixed) */
  code: string;
  pcs: number | null;
  clothPerPcInchC: number | null;
  widthCount: string;
};

const EMPTY_LINE: PlanLine = {
  sizeId: null,
  code: '',
  pcs: null,
  clothPerPcInchC: null,
  widthCount: '',
};

const lotKeyOf = (l: { lotType: string; lotId: number }) => `${l.lotType}-${l.lotId}`;

/** GET /api/cutting/cloth-sizes — every size the roll was cut into, with its fixed code. */
type ClothSize = {
  sizeId: number;
  sizeCode: string;
  code: string;
  imagePath: string | null;
  clothPerPcInchC: number | null;
  widthCount: number | null;
};

/** A remembered size as a ready-to-use line: only the pieces are left to type. */
const lineFromSize = (s: ClothSize): PlanLine => ({
  sizeId: s.sizeId,
  code: s.code,
  pcs: null,
  clothPerPcInchC: s.clothPerPcInchC,
  widthCount: s.widthCount ? String(s.widthCount) : '',
});

/**
 * The cloth strip at the top of the cutting window (ADR-051): every roll still in stock
 * as a photo tile — the photo taken at purchase, its colour and what is left. Used-up
 * rolls drop out on their own (the stock query only returns lots with cloth left).
 * A roll already cut shows the size-codes it carries.
 */
function ClothStrip({
  lots,
  loading,
  selectedKey,
  onPick,
}: {
  lots: RawLot[];
  loading: boolean;
  selectedKey: string;
  onPick: (key: string) => void;
}) {
  if (loading) return <p className="py-4 text-center text-sm text-gray-500">Loading cloth…</p>;
  if (lots.length === 0) {
    return (
      <p className="rounded-xl bg-amber-50 px-4 py-4 text-center text-sm text-amber-800">
        No cloth in stock. Record a purchase first — its photo will show up here.
      </p>
    );
  }
  return (
    <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-2">
      {lots.map((l) => {
        const key = lotKeyOf(l);
        const selected = key === selectedKey;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={selected}
            aria-label={`${l.colorName} · ${formatLen(l.qtyInchC)} left · ${
              l.cutCodes ? `cut as ${l.cutCodes}` : 'not cut yet'
            } · ${l.purchaseDocNo ?? l.openingDocNo ?? ''}`}
            onClick={() => onPick(key)}
            className={clsx(
              'w-32 shrink-0 snap-start overflow-hidden rounded-xl border-2 bg-white text-left transition active:scale-[0.98]',
              selected
                ? 'border-violet-600 ring-2 ring-violet-200'
                : 'border-gray-200 hover:border-violet-300',
            )}
          >
            <div className="relative aspect-square w-full bg-gray-100">
              {l.imagePath ? (
                <img
                  src={l.imagePath}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center text-gray-400">
                  <span className="text-3xl" aria-hidden>
                    🧵
                  </span>
                  <span className="text-[11px]">No photo</span>
                </div>
              )}
              {selected && (
                <span className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-violet-600 text-sm text-white">
                  ✓
                </span>
              )}
            </div>
            <div className="space-y-0.5 p-1.5">
              <p className="truncate text-sm font-semibold text-gray-900">{l.colorName}</p>
              <p className="text-xs text-gray-600">
                <span className="font-medium text-blue-700">{formatLen(l.qtyInchC)}</span> left
              </p>
              <p className="truncate text-[11px] text-gray-500">
                {l.cutCodes ? `🔒 ${l.cutCodes}` : 'New — not cut yet'}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

/**
 * New / edit cutting — everything in ONE window (owner's request: as few entries and
 * screens as possible). Tap the cloth at the top; below it, one line per size. A size
 * this roll was cut into before comes pre-filled — its code locked, cloth per piece and
 * pieces across remembered — so only the pieces are typed; a size left without pieces is
 * simply not cut this time. A size cut for the first time asks for its code.
 */
function PlanModal({
  open,
  batch,
  onClose,
  onDone,
}: {
  open: boolean;
  batch: Batch | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [cutDate, setCutDate] = useState(batch?.cutDate ?? todayIST());
  const [lotKey, setLotKey] = useState(batch ? `${batch.rawLotType}-${batch.rawLotId}` : '');
  const [notes, setNotes] = useState(batch?.notes ?? '');
  // only offered when the roll has no purchase photo (otherwise that photo is used)
  const [extraPhoto, setExtraPhoto] = useState<string | null>(null);
  const [lines, setLines] = useState<PlanLine[]>(
    batch
      ? batch.lines.map((l) => ({
          sizeId: l.sizeId,
          code: l.code ?? '',
          pcs: l.qtyPcs,
          clothPerPcInchC: l.clothPerPcInchC,
          widthCount: String(l.widthCount ?? ''),
        }))
      : [],
  );
  // the size inputs read their value once when they mount; bumping this remounts them
  // whenever lines are filled in for the user
  const [linesRev, setLinesRev] = useState(0);
  const [error, setError] = useState('');

  const { data: rawData, isLoading: lotsLoading } = useQuery({
    queryKey: ['stock', 'raw-lots'],
    queryFn: () => api.get<{ lots: RawLot[] }>('/api/stock/raw'),
    enabled: open,
  });
  const lots = rawData?.lots ?? [];
  const selectedLot = lots.find((l) => lotKeyOf(l) === lotKey) ?? null;

  const sizesQuery = (key: string) => {
    const [type, id] = key.split('-');
    return {
      queryKey: ['cutting', 'cloth-sizes', key, batch?.id ?? 0],
      queryFn: () =>
        api.get<{ sizes: ClothSize[] }>(
          `/api/cutting/cloth-sizes?lotType=${type}&lotId=${id}&excludeBatchId=${batch?.id ?? 0}`,
        ),
    };
  };
  const { data: sizesData, isFetching: sizesLoading } = useQuery({
    ...sizesQuery(lotKey),
    enabled: open && !!lotKey,
  });
  const remembered = sizesData?.sizes ?? [];
  const fixedFor = (sizeId: number | null) =>
    sizeId ? (remembered.find((s) => s.sizeId === sizeId) ?? null) : null;
  const codeOf = (l: PlanLine) => (fixedFor(l.sizeId)?.code ?? l.code).trim().toUpperCase();

  const pickRoll = (key: string) => {
    if (key === lotKey) return;
    setLotKey(key);
    setError('');
    if (batch) return; // an edit keeps its own lines
    setLines([{ ...EMPTY_LINE }]);
    setLinesRev((r) => r + 1);
    void queryClient
      .fetchQuery(sizesQuery(key))
      .then(({ sizes }) => {
        if (sizes.length === 0) return;
        setLines(sizes.map(lineFromSize));
        setLinesRev((r) => r + 1);
      })
      .catch(() => undefined);
  };

  const setLine = (i: number, patch: Partial<PlanLine>, remount = false) => {
    setLines((current) => current.map((l, j) => (j === i ? { ...l, ...patch } : l)));
    if (remount) setLinesRev((r) => r + 1);
  };

  const lineCost = (l: PlanLine): number =>
    l.pcs && l.clothPerPcInchC && Number(l.widthCount) > 0
      ? clothRequiredInchC(l.pcs, l.clothPerPcInchC, Number(l.widthCount))
      : 0;
  const requiredInchC = lines.reduce((s, l) => s + lineCost(l), 0);

  // when editing on the SAME lot, the batch's own cloth comes back first
  const lotAvailable = useMemo(() => {
    const own =
      batch && `${batch.rawLotType}-${batch.rawLotId}` === lotKey ? batch.consumedInchC : 0;
    return (selectedLot?.qtyInchC ?? 0) + own;
  }, [selectedLot, batch, lotKey]);
  const remaining = lotAvailable - requiredInchC;

  // new codes take the cloth's purchase photo — it IS the cloth being cut
  const purchasePhoto = selectedLot?.imagePath ?? null;
  const newCodePhoto = purchasePhoto ?? extraPhoto;

  const save = useMutation({
    mutationFn: (cutLines: PlanLine[]) => {
      const [lotType, lotId] = lotKey.split('-');
      const payload = {
        cutDate,
        rawLotType: lotType as 'purchase' | 'opening',
        rawLotId: Number(lotId),
        notes,
        lines: cutLines.map((l) => ({
          sizeId: l.sizeId,
          code: codeOf(l),
          qtyPcs: l.pcs,
          clothPerPcInchC: l.clothPerPcInchC,
          widthCount: Number(l.widthCount),
          // an existing code keeps its photo; a new one gets the cloth photo
          imagePath: fixedFor(l.sizeId) || batch ? (extraPhoto ?? null) : newCodePhoto,
        })),
      };
      return batch
        ? api.put(`/api/cutting/${batch.id}`, payload)
        : api.post('/api/cutting', payload);
    },
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Save failed.'),
  });

  // the roll being edited may be used up by this very batch — keep showing it
  const editingOwnRoll = !!batch && `${batch.rawLotType}-${batch.rawLotId}` === lotKey;
  const stripLots: RawLot[] =
    editingOwnRoll && !selectedLot && batch
      ? [
          {
            lotType: batch.rawLotType,
            lotId: batch.rawLotId,
            colorId: batch.colorId,
            colorName: batch.colorName,
            purchaseDocNo: batch.rawDocNo,
            openingDocNo: null,
            vendorName: null,
            widthInchC: null,
            qtyInchC: 0,
            imagePath: null,
            cutCodes: null,
          },
          ...lots,
        ]
      : lots;

  const cutBefore = remembered.length > 0;

  return (
    <Modal
      title={batch ? `Edit cutting ${batch.docNo}` : 'New cutting'}
      open={open}
      onClose={onClose}
      wide
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!lotKey) {
            setError('Tap the cloth being cut.');
            return;
          }
          const cutLines = lines.filter((l) => l.pcs);
          if (cutLines.length === 0) {
            setError('Enter the pieces cut for at least one size.');
            return;
          }
          for (const l of cutLines) {
            if (!l.sizeId || !codeOf(l) || !l.clothPerPcInchC || !Number(l.widthCount)) {
              setError(
                'Every size you cut needs its code, cloth per piece and pieces across the width.',
              );
              return;
            }
          }
          if (remaining < 0) {
            setError('This cutting needs more cloth than the roll has left.');
            return;
          }
          save.mutate(cutLines);
        }}
        className="space-y-4"
      >
        <div>
          <p className="mb-2 text-sm font-semibold text-gray-800">
            Cloth{' '}
            <span className="font-normal text-gray-500">
              {selectedLot?.widthInchC ? `· ${formatInchC(selectedLot.widthInchC)} wide` : ''}
            </span>
          </p>
          <ClothStrip
            lots={stripLots}
            loading={lotsLoading}
            selectedKey={lotKey}
            onPick={pickRoll}
          />
        </div>

        {!lotKey ? (
          <p className="rounded-xl bg-gray-50 px-4 py-6 text-center text-sm text-gray-500">
            👆 Tap the cloth you are cutting.
          </p>
        ) : (
          <>
            {!batch && !sizesLoading && (
              <p
                role="status"
                className={clsx(
                  'rounded-xl px-3 py-2.5 text-sm',
                  cutBefore ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900',
                )}
              >
                {cutBefore ? (
                  <>
                    <strong>Cut before</strong> — codes, cloth per piece and pieces across are
                    filled in. Just enter the pieces for the sizes you cut now.
                  </>
                ) : (
                  <>
                    <strong>First cutting of this cloth</strong> — for each size type its code,
                    pieces, cloth per piece and pieces across. They are remembered for next time.
                  </>
                )}
              </p>
            )}

            <div className="space-y-2">
              {lines.map((line, i) => {
                const fixed = fixedFor(line.sizeId);
                return (
                  <div key={`${linesRev}-${i}`} className="rounded-xl border border-gray-200 p-3">
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="w-24">
                        <Field label="Size">
                          <MasterSelect
                            master="sizes"
                            value={line.sizeId}
                            onChange={(v) => {
                              // a size this roll was cut into before brings its settings
                              const known = fixedFor(v);
                              setLine(
                                i,
                                known ? { ...lineFromSize(known), pcs: line.pcs } : { sizeId: v },
                                !!known,
                              );
                            }}
                          />
                        </Field>
                      </div>
                      <div className="w-24">
                        <Field label="Code">
                          {fixed ? (
                            <div
                              aria-label={`Code ${i + 1}`}
                              title="Fixed — this size was cut from this cloth before"
                              className="flex h-11 items-center gap-1 rounded-lg border border-gray-200 bg-gray-100 px-2 font-semibold text-gray-800"
                            >
                              <span aria-hidden className="text-xs">
                                🔒
                              </span>
                              {fixed.code}
                            </div>
                          ) : (
                            <TextInput
                              aria-label={`Code ${i + 1}`}
                              value={line.code}
                              placeholder="315"
                              onChange={(e) => setLine(i, { code: e.target.value })}
                            />
                          )}
                        </Field>
                      </div>
                      <div className="w-44">
                        <Field label="Pieces cut">
                          <DzPcInput pieces={line.pcs} onChange={(v) => setLine(i, { pcs: v })} />
                        </Field>
                      </div>
                      <div className="w-24">
                        <Field label="Cloth/pc">
                          <InchesInput
                            ariaLabel={`Cloth per piece ${i + 1}`}
                            inchC={line.clothPerPcInchC}
                            onChange={(v) => setLine(i, { clothPerPcInchC: v })}
                            placeholder="10"
                          />
                        </Field>
                      </div>
                      <div className="w-20">
                        <Field label="Across">
                          <TextInput
                            aria-label={`Pieces across width ${i + 1}`}
                            inputMode="numeric"
                            value={line.widthCount}
                            placeholder="3"
                            onChange={(e) => {
                              if (!/^\d{0,4}$/.test(e.target.value)) return;
                              setLine(i, { widthCount: e.target.value });
                            }}
                          />
                        </Field>
                      </div>
                      <div className="ml-auto pb-1 text-right text-sm text-gray-500">
                        {lineCost(line) > 0 && <>uses {formatLen(lineCost(line))}</>}
                      </div>
                      {lines.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          className="text-red-500"
                          aria-label={`Remove size ${i + 1}`}
                          onClick={() => setLines(lines.filter((_, j) => j !== i))}
                        >
                          ✕
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
              <Button
                type="button"
                variant="secondary"
                onClick={() => setLines([...lines, { ...EMPTY_LINE }])}
              >
                + Add size
              </Button>
            </div>

            {!purchasePhoto && !batch && (
              <Field label="This cloth has no photo — add one for its new codes (optional)">
                <ImageInput path={extraPhoto} onChange={setExtraPhoto} />
              </Field>
            )}

            <div className="rounded-xl bg-gray-50 px-4 py-3 text-sm">
              <div className="flex flex-wrap gap-x-8 gap-y-1">
                <span>
                  Cloth needed:{' '}
                  <strong className="text-blue-700">{formatLen(requiredInchC)}</strong>
                </span>
                <span>
                  Roll has: <strong>{formatLen(lotAvailable)}</strong>
                </span>
                <span>
                  Left after cutting:{' '}
                  <strong className={remaining < 0 ? 'text-red-600' : 'text-emerald-700'}>
                    {formatLen(remaining)}
                  </strong>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Cut date">
                <TextInput
                  type="date"
                  value={cutDate}
                  onChange={(e) => setCutDate(e.target.value)}
                  required
                />
              </Field>
              <Field label="Notes (optional)">
                <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>
            </div>
          </>
        )}

        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={save.isPending || !lotKey} className="w-full">
          {save.isPending ? 'Saving…' : batch ? 'Save changes' : 'Record cutting'}
        </Button>
      </form>
    </Modal>
  );
}
