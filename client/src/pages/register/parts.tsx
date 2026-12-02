import { useState } from 'react';
import { Link } from 'react-router';
import { formatBusinessDate, formatPieces, label as enumLabel } from '@shared';
import { Modal } from '../../components/ui';
import type { SheetBox, SheetLine } from './types';

/** What is still open on a box, in plain words — or the green "All done". */
export function StatusChips({ box }: { box: SheetBox }) {
  if (box.done) {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-600 px-3 py-1 text-base font-bold text-white">
        ✅ All done
      </span>
    );
  }
  return (
    <span className="flex flex-wrap gap-1.5">
      {box.withContractorPcs > 0 && (
        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-sm font-semibold text-amber-900">
          🧵 {formatPieces(box.withContractorPcs)} with {box.contractorName ?? 'contractor'}
        </span>
      )}
      {box.toCheckPcs > 0 && (
        <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-sm font-semibold text-sky-900">
          🔍 {formatPieces(box.toCheckPcs)} to check
        </span>
      )}
      {box.toPackPcs > 0 && (
        <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-sm font-semibold text-violet-900">
          📦 {formatPieces(box.toPackPcs)} to pack
        </span>
      )}
      {box.closed && (
        <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-sm font-semibold text-red-800">
          Closed — rest written off
        </span>
      )}
    </span>
  );
}

/** Small print under a line: why Defects is what it is, bundles, unstitched, write-offs. */
export function LineNotes({ line }: { line: SheetLine }) {
  const notes: string[] = [];
  const reasons = Object.entries(line.defectsByReason).filter(([, q]) => q > 0);
  if (reasons.length > 0) {
    notes.push(
      `Defects: ${reasons.map(([r, q]) => `${formatPieces(q)} ${enumLabel(r).toLowerCase()}`).join(', ')}`,
    );
  }
  if (line.unstitchedPcs > 0)
    notes.push(`${formatPieces(line.unstitchedPcs)} came back unstitched`);
  if (line.writtenOffPcs > 0) notes.push(`${formatPieces(line.writtenOffPcs)} written off`);
  if (line.keptAsidePcs > 0)
    notes.push(`${formatPieces(line.keptAsidePcs)} kept aside to pack later`);
  if (line.packLostPcs > 0) notes.push(`${formatPieces(line.packLostPcs)} lost at packing`);
  if (notes.length === 0) return null;
  return <p className="text-sm text-gray-600">{notes.join(' · ')}</p>;
}

export function boxTitle(box: SheetBox): string {
  return `${box.modelCode} · ${box.colorName}`;
}

export function boxSubtitle(box: SheetBox): string {
  return box.contractorName
    ? `${box.contractorName} · given ${formatBusinessDate(box.date)}`
    : `Opening stock · ${formatBusinessDate(box.date)}`;
}

/**
 * "⋯ More" for a box: the rarer actions, in big plain buttons — give more of the same,
 * cloth returned unstitched, the full record (corrections), and closing a job whose
 * goods are lost.
 */
export function BoxMore({
  box,
  isAdmin,
  canWrite,
  hasCutStock,
  onGiveMore,
  onUnstitched,
  onCloseJob,
}: {
  box: SheetBox;
  isAdmin: boolean;
  canWrite: boolean;
  hasCutStock: boolean;
  onGiveMore: () => void;
  onUnstitched: () => void;
  onCloseJob: () => void;
}) {
  const [open, setOpen] = useState(false);
  const item =
    'flex min-h-[52px] w-full items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 text-left text-base font-semibold text-gray-800 hover:bg-gray-50';
  const act = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`More for ${boxTitle(box)}`}
        className="min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 text-base font-semibold text-gray-700 hover:bg-gray-50"
      >
        ⋯ More
      </button>
      {open && (
        <Modal title={boxTitle(box)} open onClose={() => setOpen(false)}>
          <div className="space-y-2">
            {canWrite && box.jobCardId != null && (
              <button
                type="button"
                className={item}
                onClick={act(onGiveMore)}
                disabled={!hasCutStock}
              >
                <span aria-hidden>➕</span>
                {hasCutStock
                  ? `Give more ${box.modelCode} ${box.colorName} to ${box.contractorName}`
                  : `No cut ${box.modelCode} ${box.colorName} left to give`}
              </button>
            )}
            {canWrite && box.jobCardId != null && box.withContractorPcs > 0 && !box.closed && (
              <button type="button" className={item} onClick={act(onUnstitched)}>
                <span aria-hidden>↩️</span>
                Cloth came back without stitching
              </button>
            )}
            <Link
              className={item}
              to={box.jobCardId != null ? `/jobs?open=${box.jobCardId}` : '/checking'}
            >
              <span aria-hidden>📄</span>
              Full details / correct a mistake ({box.docNo})
            </Link>
            {isAdmin && box.jobCardId != null && box.withContractorPcs > 0 && !box.closed && (
              <button type="button" className={`${item} text-red-700`} onClick={act(onCloseJob)}>
                <span aria-hidden>🛑</span>
                Contractor lost the rest — close this job
              </button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
