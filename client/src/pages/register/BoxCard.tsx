import { formatPaise, formatPieces } from '@shared';
import clsx from 'clsx';
import { PhotoThumb } from '../../components/ui';
import { LineNotes, StatusChips, boxSubtitle, boxTitle } from './parts';
import {
  FIELD_LABEL,
  type Field,
  type SheetBox,
  type SheetLine,
  editable,
  nextField,
  totalOf,
} from './types';

const TILES: Array<Exclude<Field, 'rate'>> = ['given', 'back', 'defect', 'ok', 'packed'];

/**
 * A register box on a phone: the code's photo, who has it, what is still open, and per
 * size five big tiles — Given · Back · Defects · OK · Packed. The tile for the next step
 * is lit; tapping a tile opens the number pad. The whole card turns green when done.
 */
export function BoxCard({
  box,
  canWrite,
  onEdit,
  more,
}: {
  box: SheetBox;
  canWrite: boolean;
  onEdit: (line: SheetLine, field: Field) => void;
  more: React.ReactNode;
}) {
  return (
    <article
      aria-label={`${boxTitle(box)} — ${box.contractorName ?? 'opening stock'}${box.done ? ' — all done' : ''}`}
      className={clsx(
        'rounded-2xl border-2 p-3 shadow-sm',
        box.done ? 'border-emerald-500 bg-emerald-50' : 'border-gray-200 bg-white',
      )}
    >
      <header className="flex items-start gap-3">
        <PhotoThumb src={box.imagePath} title={boxTitle(box)} size={64} />
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-bold leading-tight text-gray-900">{boxTitle(box)}</h3>
          <p className="text-base text-gray-700">{boxSubtitle(box)}</p>
          <div className="mt-1.5">
            <StatusChips box={box} />
          </div>
        </div>
      </header>

      <div className="mt-3 space-y-3">
        {box.lines.map((line) => {
          const next = box.done ? null : nextField(line);
          return (
            <section
              key={line.source}
              aria-label={`Size ${line.sizeCode}`}
              className={clsx(
                'rounded-xl border p-2',
                line.done ? 'border-emerald-300 bg-emerald-50' : 'border-gray-200 bg-gray-50',
              )}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
                <span className="text-lg font-bold text-gray-900">
                  {line.sizeCode} {line.done && <span aria-label="done">✅</span>}
                </span>
                {line.ratePaisePerDozen != null && (
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={() => onEdit(line, 'rate')}
                    className="min-h-[40px] rounded-lg px-2 text-base text-gray-700 underline decoration-dotted disabled:no-underline"
                  >
                    {formatPaise(line.ratePaisePerDozen)}/dz
                  </button>
                )}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {TILES.map((field) => {
                  const value =
                    field === 'given' && line.givenPcs == null ? null : totalOf(line, field);
                  const can = canWrite && editable(box, line, field);
                  const lit = next === field && can;
                  return (
                    <button
                      key={field}
                      type="button"
                      disabled={!can}
                      onClick={() => onEdit(line, field)}
                      aria-label={`${FIELD_LABEL[field]} ${line.sizeCode}: ${value ? formatPieces(value) : 'none'}`}
                      className={clsx(
                        'flex min-h-[64px] flex-col items-center justify-center rounded-lg border px-0.5 text-center',
                        lit
                          ? 'border-amber-400 bg-amber-50 ring-2 ring-amber-400'
                          : 'border-gray-200 bg-white',
                        !can && 'opacity-60',
                      )}
                    >
                      <span className="text-xs font-semibold text-gray-600">
                        {FIELD_LABEL[field]}
                      </span>
                      <span
                        className={clsx(
                          'text-base font-bold leading-tight',
                          field === 'defect' && (value ?? 0) > 0 ? 'text-red-700' : 'text-gray-900',
                        )}
                      >
                        {value ? formatPieces(value) : '—'}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="px-1 pt-1">
                <LineNotes line={line} />
              </div>
            </section>
          );
        })}
      </div>

      <footer className="mt-3 flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-sm text-gray-600">
          {box.lastStaffName ? `Checked by ${box.lastStaffName}` : box.docNo}
        </p>
        {more}
      </footer>
    </article>
  );
}
