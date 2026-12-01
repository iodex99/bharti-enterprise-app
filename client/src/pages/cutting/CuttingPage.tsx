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
 * cloth in stock; the CODE NUMBER is typed once — only on a roll's first cutting, after
 * which the roll keeps that code — and becomes the "size-code" used everywhere. Entries
 * can be edited or deleted while none of their pieces have gone to a contractor.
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
  /** the code this roll is fixed to by its first cutting (ADR-051) */
  fixedCode: string | null;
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
  pcs: number | null;
  clothPerPcInchC: number | null;
  widthCount: string;
};

const EMPTY_LINE: PlanLine = {
  sizeId: null,
  pcs: null,
  clothPerPcInchC: null,
  widthCount: '',
};

const lotKeyOf = (l: { lotType: string; lotId: number }) => `${l.lotType}-${l.lotId}`;

/** GET /api/cutting/cloth-code — the roll's fixed code + how it was last cut (ADR-051). */
type ClothInfo = {
  code: string | null;
  imagePath: string | null;
  lines: Array<{ sizeId: number; clothPerPcInchC: number | null; widthCount: number | null }>;
};

/**
 * The cloth picker (ADR-051): every roll still in stock as a photo tile — the photo taken
 * at purchase, its colour, what is left and how wide it is. A roll that is used up drops
 * out of the list on its own (the stock query only returns lots with cloth left). A roll
 * that was cut before shows the code it is fixed to.
 */
function ClothPicker({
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
  if (loading) return <p className="py-6 text-center text-sm text-gray-500">Loading cloth…</p>;
  if (lots.length === 0) {
    return (
      <p className="rounded-xl bg-amber-50 px-4 py-6 text-center text-sm text-amber-800">
        No cloth in stock. Record a purchase first — its photo will show up here.
      </p>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {lots.map((l) => {
        const key = lotKeyOf(l);
        const selected = key === selectedKey;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={selected}
            aria-label={`${l.colorName} · ${formatLen(l.qtyInchC)} left${
              l.fixedCode ? ` · code ${l.fixedCode}` : ''
            } · ${l.purchaseDocNo ?? l.openingDocNo ?? ''}`}
            onClick={() => onPick(key)}
            className={clsx(
              'overflow-hidden rounded-xl border-2 bg-white text-left transition active:scale-[0.98]',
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
                <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-gray-400">
                  <span className="text-3xl" aria-hidden>
                    🧵
                  </span>
                  <span className="text-xs">No photo</span>
                </div>
              )}
              {l.fixedCode && (
                <span className="absolute left-1.5 top-1.5 rounded-md bg-gray-900/80 px-1.5 py-0.5 text-xs font-semibold text-white">
                  🔒 {l.fixedCode}
                </span>
              )}
              {selected && (
                <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-violet-600 text-sm text-white">
                  ✓
                </span>
              )}
            </div>
            <div className="space-y-0.5 p-2">
              <p className="truncate text-sm font-semibold text-gray-900">{l.colorName}</p>
              <p className="text-xs text-gray-600">
                <span className="font-medium text-blue-700">{formatLen(l.qtyInchC)}</span> left
                {l.widthInchC ? ` · ${formatInchC(l.widthInchC)} wide` : ''}
              </p>
              <p className="truncate font-mono text-[11px] text-gray-400">
                {l.purchaseDocNo ?? `${l.openingDocNo ?? ''} (opening)`}
                {l.vendorName ? ` · ${l.vendorName}` : ''}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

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
  const [cutDate, setCutDate] = useState(batch?.cutDate ?? todayIST());
  const [lotKey, setLotKey] = useState(batch ? `${batch.rawLotType}-${batch.rawLotId}` : '');
  // a new cutting opens on the cloth photos; an edit opens on the form
  const [picking, setPicking] = useState(!batch);
  const [notes, setNotes] = useState(batch?.notes ?? '');
  const [typedCode, setTypedCode] = useState(batch?.lines[0]?.code ?? '');
  // undefined = not touched, so the code's existing photo shows until the user changes it
  const [photoOverride, setPhotoOverride] = useState<string | null | undefined>(
    batch ? (batch.lines[0]?.imagePath ?? null) : undefined,
  );
  const [lines, setLines] = useState<PlanLine[]>(
    batch
      ? batch.lines.map((l) => ({
          sizeId: l.sizeId,
          pcs: l.qtyPcs,
          clothPerPcInchC: l.clothPerPcInchC,
          widthCount: String(l.widthCount ?? ''),
        }))
      : [{ ...EMPTY_LINE }],
  );
  const [error, setError] = useState('');
  // the size inputs read their value once when they mount; bumping this remounts them
  // when lines are filled in from the roll's last cutting
  const [linesRev, setLinesRev] = useState(0);

  const { data: rawData, isLoading: lotsLoading } = useQuery({
    queryKey: ['stock', 'raw-lots'],
    queryFn: () => api.get<{ lots: RawLot[] }>('/api/stock/raw'),
    enabled: open,
  });
  const lots = rawData?.lots ?? [];
  const selectedLot = lots.find((l) => lotKeyOf(l) === lotKey) ?? null;

  // the code this roll is fixed to by an earlier cutting (null = first cutting of the roll),
  // and how it was last cut
  const queryClient = useQueryClient();
  const [lotType, lotIdStr] = lotKey.split('-');
  const clothQuery = (key: string) => {
    const [type, id] = key.split('-');
    return {
      queryKey: ['cutting', 'cloth-code', key, batch?.id ?? 0],
      queryFn: () =>
        api.get<ClothInfo>(
          `/api/cutting/cloth-code?lotType=${type}&lotId=${id}&excludeBatchId=${batch?.id ?? 0}`,
        ),
    };
  };
  const { data: fixed, isFetching: fixedLoading } = useQuery({
    ...clothQuery(lotKey),
    enabled: open && !!lotKey,
  });
  const fixedCode = fixed?.code ?? null;
  const code = fixedCode ?? typedCode;
  // The product photo starts as the cloth's PURCHASE photo — that roll is what is being cut.
  // A roll cut before keeps its code's photo (normally that same purchase photo), so a
  // photo someone replaced later is not silently overwritten by a re-cut.
  const purchasePhoto = selectedLot?.imagePath ?? null;
  const defaultPhoto = fixedCode ? (fixed?.imagePath ?? purchasePhoto) : purchasePhoto;
  const photo = photoOverride !== undefined ? photoOverride : defaultPhoto;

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

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        cutDate,
        rawLotType: lotType as 'purchase' | 'opening',
        rawLotId: Number(lotIdStr),
        notes,
        // one cloth = one code: every size line carries the same code and photo
        lines: lines.map((l) => ({
          sizeId: l.sizeId,
          code: code.trim().toUpperCase(),
          qtyPcs: l.pcs,
          clothPerPcInchC: l.clothPerPcInchC,
          widthCount: Number(l.widthCount),
          imagePath: photo,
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

  // the roll being edited may be fully used by this very batch — then it is not "in stock"
  const editingOwnRoll = !!batch && `${batch.rawLotType}-${batch.rawLotId}` === lotKey;
  const summary = selectedLot
    ? {
        photo: selectedLot.imagePath,
        color: selectedLot.colorName,
        detail: `${formatLen(lotAvailable)} available${
          selectedLot.widthInchC ? ` · ${formatInchC(selectedLot.widthInchC)} wide` : ''
        }`,
        doc: selectedLot.purchaseDocNo ?? selectedLot.openingDocNo ?? '',
      }
    : editingOwnRoll && batch
      ? {
          photo: null,
          color: batch.colorName,
          detail: `${formatLen(lotAvailable)} available`,
          doc: batch.rawDocNo,
        }
      : null;

  const title = batch ? `Edit cutting ${batch.docNo}` : 'New cutting';

  if (picking) {
    return (
      <Modal title={title} open={open} onClose={onClose} wide>
        <div className="space-y-3">
          <p className="text-sm text-gray-600">
            Tap the cloth you are cutting. Only cloth still in stock is shown.
          </p>
          <ClothPicker
            lots={lots}
            loading={lotsLoading}
            selectedKey={lotKey}
            onPick={(key) => {
              if (key !== lotKey) {
                setLotKey(key);
                // a different roll: forget any photo choice made for the previous one
                setPhotoOverride(undefined);
                // a roll cut before remembers its sizes, cloth per piece and pieces
                // across — a new cutting starts from them; only the pieces are typed
                if (!batch) {
                  setLines([{ ...EMPTY_LINE }]);
                  setLinesRev((r) => r + 1);
                  void queryClient
                    .fetchQuery(clothQuery(key))
                    .then((info) => {
                      if (info.lines.length === 0) return;
                      setLinesRev((r) => r + 1);
                      setLines((current) =>
                        // the user already started typing — leave their lines alone
                        current.some((l) => l.sizeId || l.pcs || l.clothPerPcInchC)
                          ? current
                          : info.lines.map((t) => ({
                              sizeId: t.sizeId,
                              pcs: null,
                              clothPerPcInchC: t.clothPerPcInchC,
                              widthCount: t.widthCount ? String(t.widthCount) : '',
                            })),
                      );
                    })
                    .catch(() => undefined);
                }
              }
              setError('');
              setPicking(false);
            }}
          />
          {batch && (
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => setPicking(false)}
            >
              Keep the current cloth
            </Button>
          )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={title} open={open} onClose={onClose} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!lotKey) {
            setError('Pick the cloth being cut.');
            return;
          }
          if (fixedLoading) {
            setError('Still checking this cloth — try again in a moment.');
            return;
          }
          if (!code.trim()) {
            setError('Type the code number for this cloth.');
            return;
          }
          for (const l of lines) {
            if (!l.sizeId || !l.pcs || !l.clothPerPcInchC || !Number(l.widthCount)) {
              setError('Every size needs pieces, cloth per piece and pieces across the width.');
              return;
            }
          }
          if (remaining < 0) {
            setError('This cutting needs more cloth than the batch has left.');
            return;
          }
          save.mutate();
        }}
        className="space-y-4"
      >
        {/* the chosen cloth */}
        {summary && (
          <div className="flex items-center gap-3 rounded-xl border border-violet-200 bg-violet-50/50 p-2.5">
            {summary.photo ? (
              <PhotoThumb src={summary.photo} title={`${summary.color} cloth`} size={56} />
            ) : (
              <span
                aria-hidden
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-white text-2xl"
              >
                🧵
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-gray-900">{summary.color}</p>
              <p className="text-xs text-gray-600">{summary.detail}</p>
              <p className="font-mono text-[11px] text-gray-400">{summary.doc}</p>
            </div>
            <Button type="button" variant="ghost" onClick={() => setPicking(true)}>
              Change cloth
            </Button>
          </div>
        )}

        {/* what the user has to do for THIS roll: fill everything in, or just the pieces */}
        {!batch && lotKey && !fixedLoading && (
          <p
            role="status"
            className={clsx(
              'rounded-xl px-3 py-2.5 text-sm',
              fixedCode ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900',
            )}
          >
            {fixedCode ? (
              <>
                <strong>Cut before as code {fixedCode}.</strong> Size, cloth per piece and pieces
                across are filled in from the last cutting — just enter the pieces cut.
              </>
            ) : (
              <>
                <strong>First cutting of this cloth.</strong> Type its code number, then for each
                size the pieces cut, cloth per piece and pieces across the width. They are
                remembered for the next cutting of this roll.
              </>
            )}
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field
            label="Code number"
            hint={
              fixedCode
                ? 'Fixed — this cloth was cut before under this code'
                : 'First cutting of this cloth — the code you type stays with it'
            }
          >
            {fixedCode ? (
              <div
                aria-label="Code number"
                className="flex h-11 items-center gap-2 rounded-lg border border-gray-200 bg-gray-100 px-3 font-semibold text-gray-800"
              >
                <span aria-hidden>🔒</span>
                {fixedCode}
              </div>
            ) : (
              <TextInput
                aria-label="Code number"
                value={typedCode}
                placeholder={fixedLoading ? 'Checking…' : 'e.g. 315'}
                disabled={fixedLoading}
                onChange={(e) => setTypedCode(e.target.value)}
              />
            )}
          </Field>
          <Field label="Cut date">
            <TextInput
              type="date"
              value={cutDate}
              onChange={(e) => setCutDate(e.target.value)}
              required
            />
          </Field>
          <Field label="Notes">
            <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>

        <Field
          label={
            fixedCode
              ? `Photo of code ${fixedCode} (shown everywhere this code appears)`
              : 'Photo for this code — the cloth photo from the purchase (change it if you like)'
          }
        >
          <ImageInput path={photo} onChange={(p) => setPhotoOverride(p)} />
        </Field>

        <div>
          <p className="mb-2 text-sm font-medium text-gray-700">
            Sizes cut{code.trim() ? ` — each becomes ${code.trim().toUpperCase()}-SIZE` : ''}
          </p>
          <div className="space-y-3">
            {lines.map((line, i) => (
              <div key={`${linesRev}-${i}`} className="rounded-xl border border-gray-200 p-3">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="w-24">
                    <Field label="Size">
                      <MasterSelect
                        master="sizes"
                        value={line.sizeId}
                        onChange={(v) => {
                          const next = [...lines];
                          next[i] = { ...line, sizeId: v };
                          setLines(next);
                        }}
                      />
                    </Field>
                  </div>
                  <div className="w-44">
                    <Field label="Pieces cut">
                      <DzPcInput
                        pieces={line.pcs}
                        onChange={(v) => {
                          const next = [...lines];
                          next[i] = { ...line, pcs: v };
                          setLines(next);
                        }}
                      />
                    </Field>
                  </div>
                  <div className="w-28">
                    <Field label="Cloth/pc">
                      <InchesInput
                        ariaLabel={`Cloth per piece ${i + 1}`}
                        inchC={line.clothPerPcInchC}
                        onChange={(v) => {
                          const next = [...lines];
                          next[i] = { ...line, clothPerPcInchC: v };
                          setLines(next);
                        }}
                        placeholder="10"
                      />
                    </Field>
                  </div>
                  <div className="w-24">
                    <Field label="Across width">
                      <TextInput
                        aria-label={`Pieces across width ${i + 1}`}
                        inputMode="numeric"
                        value={line.widthCount}
                        placeholder="3"
                        onChange={(e) => {
                          if (!/^\d{0,4}$/.test(e.target.value)) return;
                          const next = [...lines];
                          next[i] = { ...line, widthCount: e.target.value };
                          setLines(next);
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
            ))}
          </div>
          <Button
            type="button"
            variant="secondary"
            className="mt-2"
            onClick={() => setLines([...lines, { ...EMPTY_LINE }])}
          >
            + Add size
          </Button>
        </div>

        <div className="rounded-xl bg-gray-50 px-4 py-3 text-sm">
          <div className="flex flex-wrap gap-x-8 gap-y-1">
            <span>
              Cloth needed: <strong className="text-blue-700">{formatLen(requiredInchC)}</strong>
            </span>
            <span>
              Batch has: <strong>{formatLen(lotAvailable)}</strong>
            </span>
            <span>
              Left after cutting:{' '}
              <strong className={remaining < 0 ? 'text-red-600' : 'text-emerald-700'}>
                {formatLen(remaining)}
              </strong>
            </span>
          </div>
        </div>

        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={save.isPending} className="w-full">
          {save.isPending ? 'Saving…' : batch ? 'Save changes' : 'Record cutting'}
        </Button>
      </form>
    </Modal>
  );
}
