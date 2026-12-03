import { useState } from 'react';
import { Link } from 'react-router';
import { Modal } from '../../components/ui';
import type { SheetBox } from './types';

export function boxTitle(box: SheetBox): string {
  return `${box.modelCode} · ${box.colorName}`;
}

const ITEM =
  'flex min-h-[48px] w-full items-center border border-[#d4d4d4] bg-white px-3 text-left text-base text-gray-900 hover:bg-[#f2f2f2] disabled:text-gray-400';

/**
 * "⋯" at the start of a job's rows: the rarer actions, as a plain list — give more of
 * the same, cloth returned unstitched, the full record (corrections), and closing a job
 * whose goods are lost.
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
  const act = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  const who = box.contractorName ?? 'Opening stock';
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`More for ${boxTitle(box)}`}
        className="min-h-[32px] min-w-[32px] border border-[#d4d4d4] bg-[#f2f2f2] px-2 text-base leading-none text-gray-700 hover:bg-gray-200"
      >
        ⋯
      </button>
      {open && (
        <Modal
          title={`${box.modelCode} ${box.colorName} — ${who}`}
          open
          onClose={() => setOpen(false)}
        >
          <div className="space-y-1">
            {canWrite && box.jobCardId != null && (
              <button
                type="button"
                className={ITEM}
                onClick={act(onGiveMore)}
                disabled={!hasCutStock}
              >
                {hasCutStock
                  ? `Give more ${box.modelCode} ${box.colorName} to ${who}`
                  : `No cut ${box.modelCode} ${box.colorName} left to give`}
              </button>
            )}
            {canWrite && box.jobCardId != null && box.withContractorPcs > 0 && !box.closed && (
              <button type="button" className={ITEM} onClick={act(onUnstitched)}>
                Cloth came back without stitching
              </button>
            )}
            <Link
              className={ITEM}
              to={box.jobCardId != null ? `/jobs?open=${box.jobCardId}` : '/checking'}
            >
              Full details / correct a mistake ({box.docNo})
            </Link>
            {isAdmin && box.jobCardId != null && box.withContractorPcs > 0 && !box.closed && (
              <button type="button" className={`${ITEM} text-red-700`} onClick={act(onCloseJob)}>
                Contractor lost the rest — close this job
              </button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
