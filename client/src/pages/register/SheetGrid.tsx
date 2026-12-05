import type { ReactNode } from 'react';
import { formatPieces, label as enumLabel } from '@shared';
import clsx from 'clsx';
import { PhotoThumb } from '../../components/ui';
import type { SheetBox, SheetLine } from './types';

/**
 * One job worker's sheet (owner's note, 2026-12-05): plain Excel — gridlines, a grey
 * header row, a row per size: Qty (given) · Recd · Defect · Packed · Still open. The
 * dates are asked in the windows and kept out of the sheet. A finished row gets Excel's
 * "Good" style (light green fill, dark green text).
 */

const GRID = 'border-b border-r border-[#d4d4d4]';
const HEAD = `${GRID} whitespace-nowrap bg-[#f2f2f2] px-2 py-1 font-semibold text-gray-700`;
const DONE = 'bg-[#c6efce] text-[#006100]';

export type Open = 'given' | 'receive' | 'packed';

type Col = { label: string; value: (l: SheetLine) => number | null; open: Open };

const COLS: Col[] = [
  { label: 'Qty', value: (l) => l.givenPcs, open: 'given' },
  { label: 'Recd', value: (l) => l.backPcs, open: 'receive' },
  { label: 'Defect', value: (l) => l.defectPcs, open: 'receive' },
  { label: 'Packed', value: (l) => l.packedPcs, open: 'packed' },
];

/** Why the Defect cell says what it says (tooltip). */
function defectText(line: SheetLine): string {
  return Object.entries(line.defectsByReason)
    .filter(([, q]) => q > 0)
    .map(([r, q]) => `${formatPieces(q)} ${enumLabel(r).toLowerCase()}`)
    .join(', ');
}

function stillOpen(line: SheetLine): string {
  if (line.done) return 'Done';
  return [
    line.withContractorPcs > 0 && `${formatPieces(line.withContractorPcs)} at job worker`,
    line.toCheckPcs > 0 && `${formatPieces(line.toCheckPcs)} to check`,
    line.toPackPcs > 0 && `${formatPieces(line.toPackPcs)} to pack`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** Can this cell's window be opened? */
function canOpen(box: SheetBox, line: SheetLine, open: Open): boolean {
  if (open === 'given') return line.jobCardLineId != null;
  if (open === 'receive') {
    return (line.jobCardLineId != null && !box.closed) || line.toCheckPcs > 0;
  }
  return line.toPackPcs > 0;
}

export function SheetGrid({
  boxes,
  canWrite,
  compact,
  onOpen,
  moreFor,
}: {
  boxes: SheetBox[];
  canWrite: boolean;
  compact: boolean;
  onOpen: (box: SheetBox, line: SheetLine, open: Open) => void;
  moreFor: (box: SheetBox) => ReactNode;
}) {
  const rows = boxes.flatMap((box) => box.lines.map((line, i) => ({ box, line, first: i === 0 })));
  return (
    // relative: anything absolutely positioned inside (screen-reader labels) stays in the
    // scroller — otherwise it escapes the clip and the phone zooms the page out
    <div className="relative overflow-x-auto border-l border-t border-[#d4d4d4] bg-white">
      <table
        aria-label="Work register"
        className="w-full border-separate border-spacing-0 text-base"
      >
        <thead>
          <tr>
            {!compact && <th className={clsx(HEAD, 'w-10 text-center')}>#</th>}
            <th className={clsx(HEAD, 'w-12')}>Photo</th>
            {compact ? (
              <th className={clsx(HEAD, 'sticky left-0 z-20 text-left')}>Item</th>
            ) : (
              <>
                <th className={clsx(HEAD, 'text-left')}>Code</th>
                <th className={clsx(HEAD, 'text-left')}>Colour</th>
                <th className={clsx(HEAD, 'text-left')}>Size</th>
              </>
            )}
            {COLS.map((c) => (
              <th key={c.label} className={clsx(HEAD, 'text-right')}>
                {c.label}
              </th>
            ))}
            <th className={clsx(HEAD, 'text-left')}>Still open</th>
            <th className={clsx(HEAD, 'w-12')}>
              <span className="sr-only">More</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ box, line, first }, r) => (
            <tr
              key={line.source}
              aria-label={`${box.modelCode} · ${box.colorName} ${line.sizeCode}${line.done ? ' — done' : ''}`}
              className={clsx(
                line.done && DONE,
                first && r > 0 && '[&>*]:border-t-2 [&>*]:border-t-gray-400',
              )}
            >
              {!compact && (
                <td className={clsx(GRID, 'bg-[#f2f2f2] text-center text-sm text-gray-500')}>
                  {r + 1}
                </td>
              )}
              <td className={clsx(GRID, 'px-1 text-center')}>
                {first && (
                  <PhotoThumb
                    src={box.imagePath}
                    title={`${box.modelCode} ${box.colorName}`}
                    size={32}
                  />
                )}
              </td>
              {compact ? (
                <th
                  scope="row"
                  className={clsx(
                    GRID,
                    'sticky left-0 z-10 whitespace-nowrap px-2 text-left font-normal',
                    line.done ? 'bg-[#c6efce]' : 'bg-white',
                  )}
                >
                  {box.modelCode} {box.colorName} {line.sizeCode}
                </th>
              ) : (
                <>
                  <td className={clsx(GRID, 'whitespace-nowrap px-2')}>{box.modelCode}</td>
                  <td className={clsx(GRID, 'whitespace-nowrap px-2')}>{box.colorName}</td>
                  <th scope="row" className={clsx(GRID, 'px-2 text-left font-normal')}>
                    {line.sizeCode}
                  </th>
                </>
              )}
              {COLS.map((c) => {
                const v = c.value(line);
                const text = v ? formatPieces(v) : '';
                const name = `${c.label} ${line.sizeCode} ${box.modelCode} ${box.colorName}: ${text || 'none'}`;
                const clickable = canWrite && canOpen(box, line, c.open);
                return (
                  <td
                    key={c.label}
                    className={clsx(GRID, 'h-[40px] min-w-[80px] p-0 text-right tabular-nums')}
                    title={c.label === 'Defect' ? defectText(line) || undefined : undefined}
                  >
                    {clickable ? (
                      <button
                        type="button"
                        aria-label={name}
                        onClick={() => onOpen(box, line, c.open)}
                        className="h-full min-h-[40px] w-full whitespace-nowrap px-2 text-right hover:bg-[#e2efda] focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-[#217346]"
                      >
                        {text}
                      </button>
                    ) : (
                      <span aria-label={name} className="block whitespace-nowrap px-2">
                        {text}
                      </span>
                    )}
                  </td>
                );
              })}
              <td className={clsx(GRID, 'whitespace-nowrap px-2 text-sm')}>{stillOpen(line)}</td>
              <td className={clsx(GRID, 'px-1 text-center')}>{first && moreFor(box)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
