import { formatPieces, label as enumLabel } from '@shared';
import clsx from 'clsx';
import { ClothPhoto } from './GiveModal';
import type { SheetBox, SheetLine } from './types';

/**
 * ONE JOB = ONE BLOCK (owner, 2026-12-05: "grid view … boxes like calendar blocks"). A
 * job worker's work on a cloth is laid out like the days of a calendar — equal blocks
 * side by side — each with three parts: Allotted across the top, Received and Defects
 * side by side below. The whole block turns green (Excel's "Good" colours) once the job is
 * complete — everything back, defects come back fixed, good pieces packed; until then it
 * stays white. Dates, checker, packer and rates are asked in the entry windows.
 */

export type Open = 'given' | 'receive' | 'packed';

/** Why the Defects number says what it says (tooltip). */
function defectText(line: SheetLine): string {
  return Object.entries(line.defectsByReason)
    .filter(([, q]) => q > 0)
    .map(([r, q]) => `${formatPieces(q)} ${enumLabel(r).toLowerCase()}`)
    .join(', ');
}

/** What is still open on a job, in plain words. */
function stillOpen(box: SheetBox): string {
  return [
    box.withContractorPcs > 0 && `${formatPieces(box.withContractorPcs)} at job worker`,
    box.toCheckPcs > 0 && `${formatPieces(box.toCheckPcs)} to check`,
    box.toPackPcs > 0 && `${formatPieces(box.toPackPcs)} to pack`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** Can this number's window be opened? */
function canOpen(box: SheetBox, line: SheetLine, open: Open): boolean {
  if (open === 'given') return line.jobCardLineId != null;
  if (open === 'receive') {
    return (line.jobCardLineId != null && !box.closed) || line.toCheckPcs > 0;
  }
  return line.toPackPcs > 0;
}

/** One size's number inside a part; tappable when it can be entered. */
function SizeValue({
  label,
  line,
  value,
  onTap,
  title,
}: {
  label: string;
  line: SheetLine;
  value: number | null;
  onTap: (() => void) | null;
  title?: string;
}) {
  const name = `${label} ${line.sizeCode}: ${value ? formatPieces(value) : 'none'}`;
  const body = (
    <>
      <span className="text-sm">{line.sizeCode}</span>
      <span className="tabular-nums">{value ? formatPieces(value) : '—'}</span>
    </>
  );
  const cls = 'flex min-h-[40px] w-full items-center justify-between gap-2 px-2 text-base';
  return onTap ? (
    <button
      type="button"
      aria-label={name}
      title={title}
      onClick={onTap}
      className={clsx(
        cls,
        'hover:bg-[#e2efda] focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-[#217346]',
      )}
    >
      {body}
    </button>
  ) : (
    <span aria-label={name} title={title} className={cls}>
      {body}
    </span>
  );
}

/** One of the block's three parts: a heading and one number per size. */
function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <p className="px-2 pt-1 text-xs font-semibold uppercase tracking-wide opacity-80">{title}</p>
      <div className="flex flex-col">{children}</div>
    </div>
  );
}

/**
 * The block (owner: "only 3 parts — allotment on top, and below split into 2: received
 * and defects"). Names, rates and dates are asked in the entry windows, not shown here.
 */
export function JobBlock({
  box,
  canWrite,
  onOpen,
  onDetails,
  more,
}: {
  box: SheetBox;
  canWrite: boolean;
  onOpen: (line: SheetLine, open: Open) => void;
  /** everything that happened on the job — dates, checker, packer, rates */
  onDetails: () => void;
  /** the block's "⋯" (unstitched, pack waiting, corrections, close) */
  more?: React.ReactNode;
}) {
  const tap = (line: SheetLine, open: Open) =>
    canWrite && canOpen(box, line, open) ? () => onOpen(line, open) : null;
  const rule = box.done ? 'border-[#006100]' : 'border-[#bfbfbf]';
  return (
    <section
      role="group"
      aria-label={`${box.modelCode} ${box.colorName} ${box.docNo}${box.done ? ' — complete' : ''}`}
      title={box.done ? 'Complete' : `Open: ${stillOpen(box)}`}
      className={clsx(
        'flex flex-col border-2',
        rule,
        box.done ? 'bg-[#c6efce] text-[#006100]' : 'bg-white text-gray-900',
      )}
    >
      {/* which cloth: all of a job worker's jobs sit side by side, so each block says it */}
      <div className={clsx('flex items-center gap-2 border-b p-1.5', rule)}>
        <ClothPhoto src={box.imagePath} className="h-12 w-12 shrink-0 border border-[#d4d4d4]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold leading-tight">
            {box.modelCode} · {box.colorName}
          </p>
          <p className="text-xs">{box.docNo}</p>
        </div>
        <button
          type="button"
          onClick={onDetails}
          aria-label={`Details of ${box.modelCode} ${box.colorName} ${box.docNo}`}
          className="min-h-[32px] border border-[#d4d4d4] bg-[#f2f2f2] px-2 text-sm text-gray-800 hover:bg-gray-200"
        >
          Details
        </button>
        {more}
      </div>
      {/* 1 — allotment, across the top */}
      <div className={clsx('border-b', rule)}>
        <Part title={box.jobCardId != null ? 'Allotted' : 'Opening stock'}>
          {box.lines.map((line) => (
            <SizeValue
              key={line.source}
              label="Allotted"
              line={line}
              value={line.givenPcs ?? line.backPcs}
              onTap={tap(line, 'given')}
            />
          ))}
        </Part>
      </div>
      {/* 2 and 3 — received | defects, side by side */}
      <div className="grid flex-1 grid-cols-2">
        <div className={clsx('border-r', rule)}>
          <Part title="Received">
            {box.lines.map((line) => (
              <SizeValue
                key={line.source}
                label="Received"
                line={line}
                value={line.backPcs}
                onTap={tap(line, 'receive')}
              />
            ))}
          </Part>
        </div>
        <Part title="Defects">
          {box.lines.map((line) => (
            <SizeValue
              key={line.source}
              label="Defects"
              line={line}
              value={line.defectPcs}
              title={defectText(line) || undefined}
              onTap={tap(line, 'receive')}
            />
          ))}
        </Part>
      </div>
    </section>
  );
}

/** All of a job worker's jobs: equal blocks side by side, like a calendar. */
export function JobBlocks({
  boxes,
  canWrite,
  onOpen,
  first,
  more,
  onDetails,
}: {
  boxes: SheetBox[];
  canWrite: boolean;
  onOpen: (box: SheetBox, line: SheetLine, open: Open) => void;
  onDetails: (box: SheetBox) => void;
  more?: (box: SheetBox) => React.ReactNode;
  /** an extra block at the start — "+ Give a new cloth" */
  first?: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {first}
      {boxes.map((box) => (
        <JobBlock
          key={box.key}
          box={box}
          canWrite={canWrite}
          onOpen={(line, open) => onOpen(box, line, open)}
          more={more?.(box)}
          onDetails={() => onDetails(box)}
        />
      ))}
    </div>
  );
}
