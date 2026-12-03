import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react';
import {
  formatPaise,
  formatPieces,
  label as enumLabel,
  parseQtyText,
  qtyToText,
  rupeesToPaise,
} from '@shared';
import clsx from 'clsx';
import { PhotoThumb } from '../../components/ui';
import type { StaffOption } from './dialogs';
import {
  FIELD_LABEL,
  type Field,
  type SheetBox,
  type SheetLine,
  editable,
  totalOf,
  waitingFor,
} from './types';

/**
 * The Work Register as a plain spreadsheet (ADR-056, owner: "it should look like excel
 * only, very plain and simple"). Gridlines, a grey header row, one row per size, the
 * cells Rate · Given · Back · Defects · OK · Packed, and what is still open. A finished
 * row gets Excel's own "Good" style (light green fill, dark green text). Same table on a
 * phone: it scrolls sideways with the first column pinned; tapping a cell opens the
 * number pad instead of typing in place.
 */

/** Excel's colours: gridlines, header grey, the "Good" style, the selection green. */
const GRID = 'border-b border-r border-[#d4d4d4]';
const HEAD = `${GRID} whitespace-nowrap bg-[#f2f2f2] px-2 py-1 font-semibold text-gray-700`;
const DONE = 'bg-[#c6efce] text-[#006100]';
const SELECTED = 'outline outline-2 -outline-offset-2 outline-[#217346]';

/** The editable columns, left to right (their index is the keyboard column). */
const EDIT_COLS: Field[] = ['rate', 'given', 'back', 'defect', 'ok', 'packed'];

export type Commit = (box: SheetBox, line: SheetLine, field: Field, value: number) => void;

function display(line: SheetLine, field: Field): string {
  if (field === 'rate') {
    return line.ratePaisePerDozen == null ? '' : formatPaise(line.ratePaisePerDozen);
  }
  if (field === 'given' && line.givenPcs == null) return '';
  const v = totalOf(line, field);
  return v ? formatPieces(v) : '';
}

function editText(line: SheetLine, field: Field): string {
  if (field === 'rate') {
    return line.ratePaisePerDozen == null ? '' : String(line.ratePaisePerDozen / 100);
  }
  const v = totalOf(line, field);
  return v ? qtyToText(v) : '';
}

/** "40" / "42.50" → paise; quantities the register's way ("10", "10-6", "8pc"). */
function parse(field: Field, text: string): number | null {
  if (field === 'rate') {
    return /^\d{1,6}(\.\d{1,2})?$/.test(text.trim()) ? rupeesToPaise(Number(text.trim())) : null;
  }
  return parseQtyText(text);
}

/** Why the Defects cell says what it says — the cell's tooltip and the formula bar. */
export function defectText(line: SheetLine): string {
  return Object.entries(line.defectsByReason)
    .filter(([, q]) => q > 0)
    .map(([r, q]) => `${formatPieces(q)} ${enumLabel(r).toLowerCase()}`)
    .join(', ');
}

function focusCell(table: HTMLElement | null, r: number, c: number) {
  table?.querySelector<HTMLElement>(`[data-cell="${r}:${c}"]`)?.focus();
}

function Cell({
  box,
  line,
  field,
  r,
  c,
  canWrite,
  compact,
  saving,
  selected,
  tableRef,
  onCommit,
  onSelect,
  onTap,
}: {
  box: SheetBox;
  line: SheetLine;
  field: Field;
  r: number;
  c: number;
  canWrite: boolean;
  compact: boolean;
  saving: boolean;
  selected: boolean;
  tableRef: React.RefObject<HTMLTableElement | null>;
  onCommit: Commit;
  onSelect: () => void;
  onTap: () => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const tdRef = useRef<HTMLTableCellElement>(null);
  const can = canWrite && editable(box, line, field);
  const waiting = waitingFor(line, field);
  const name = `${FIELD_LABEL[field]} ${line.sizeCode} ${box.modelCode} ${box.colorName}`;

  const start = (initial: string) => {
    if (!can) return;
    if (compact) return onTap(); // phones: the number pad, never the phone keyboard
    setBad(false);
    setText(initial);
  };
  const finish = (move: 'down' | 'none') => {
    if (text == null) return;
    const trimmed = text.trim();
    if (trimmed === '' || trimmed === editText(line, field)) {
      setText(null);
    } else {
      const value = parse(field, trimmed);
      if (value == null) {
        setBad(true);
        return;
      }
      setText(null);
      if (field === 'rate' ? value !== line.ratePaisePerDozen : value !== totalOf(line, field)) {
        onCommit(box, line, field, value);
      }
    }
    if (move === 'down') focusCell(tableRef.current, r + 1, c);
    else tdRef.current?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLTableCellElement>) => {
    if (text != null) return;
    const moves: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      focusCell(tableRef.current, r + m[0], c + m[1]);
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      start(editText(line, field));
    } else if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      start(e.key);
    } else if (e.key === '+' && can && waiting > 0 && field !== 'defect' && field !== 'given') {
      e.preventDefault();
      onCommit(box, line, field, totalOf(line, field as Exclude<Field, 'rate'>) + waiting);
    }
  };

  return (
    <td
      ref={tdRef}
      data-cell={`${r}:${c}`}
      tabIndex={0}
      role="gridcell"
      aria-label={`${name}: ${display(line, field) || 'empty'}`}
      aria-readonly={!can}
      title={field === 'defect' ? defectText(line) || undefined : undefined}
      onKeyDown={onKey}
      onFocus={onSelect}
      onClick={() => compact && can && onTap()}
      onDoubleClick={() => start(editText(line, field))}
      className={clsx(
        GRID,
        'h-[40px] min-w-[84px] whitespace-nowrap px-2 text-right tabular-nums outline-none',
        selected && SELECTED,
        !can && !line.done && 'text-gray-500',
      )}
    >
      {text != null ? (
        <input
          autoFocus
          aria-label={`New total — ${name}`}
          value={text}
          onChange={(e) => {
            setBad(false);
            setText(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              finish('down');
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setText(null);
              tdRef.current?.focus();
            } else if (e.key === 'Tab') {
              finish('none');
            }
          }}
          onBlur={() => text != null && finish('none')}
          className={clsx(
            'w-full bg-white px-1 text-right outline-none',
            bad && 'bg-red-50 text-red-700',
          )}
        />
      ) : saving ? (
        '…'
      ) : (
        display(line, field)
      )}
      {bad && (
        <span role="alert" className="block text-left text-xs text-red-700">
          Type 10, or 10-6
        </span>
      )}
    </td>
  );
}

/** A read-only number cell (what is still open). */
function Info({
  label,
  line,
  box,
  pcs,
}: {
  label: string;
  line: SheetLine;
  box: SheetBox;
  pcs: number;
}) {
  return (
    <td
      role="gridcell"
      aria-label={`${label} ${line.sizeCode} ${box.modelCode} ${box.colorName}: ${pcs ? formatPieces(pcs) : 'none'}`}
      className={clsx(GRID, 'min-w-[84px] whitespace-nowrap px-2 text-right tabular-nums')}
    >
      {pcs ? formatPieces(pcs) : ''}
    </td>
  );
}

/** Excel's formula bar: the selected cell, its value, and "Fill in all" (laptop). */
function FormulaBar({
  box,
  line,
  field,
  canWrite,
  onCommit,
}: {
  box: SheetBox | null;
  line: SheetLine | null;
  field: Field | null;
  canWrite: boolean;
  onCommit: Commit;
}) {
  const waiting = box && line && field ? waitingFor(line, field) : 0;
  const canFill =
    !!box &&
    !!line &&
    !!field &&
    canWrite &&
    editable(box, line, field) &&
    waiting > 0 &&
    (field === 'back' || field === 'ok' || field === 'packed');
  return (
    <div
      aria-label="Selected cell"
      className={clsx(
        GRID,
        'sticky top-14 z-20 mb-2 flex flex-wrap items-center gap-2 bg-white px-2 py-1',
      )}
    >
      <span className="min-w-[14rem] border-r border-[#d4d4d4] pr-2 text-sm text-gray-600">
        {box && line && field
          ? `${FIELD_LABEL[field]} · ${line.sizeCode} · ${box.modelCode} ${box.colorName}${box.contractorName ? ` · ${box.contractorName}` : ''}`
          : 'Click a cell'}
      </span>
      {box && line && field && (
        <span className="text-base text-gray-900">
          {display(line, field) || '0'}
          {field === 'defect' && defectText(line) ? ` (${defectText(line)})` : ''}
          {waiting > 0 && field !== 'given' && field !== 'rate'
            ? ` — waiting: ${formatPieces(waiting)}`
            : ''}
        </span>
      )}
      {canFill && box && line && field && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            onCommit(box, line, field, totalOf(line, field as Exclude<Field, 'rate'>) + waiting)
          }
          aria-label={`All ${FIELD_LABEL[field]} ${line.sizeCode} ${box.modelCode} ${box.colorName}`}
          className="ml-auto border border-gray-400 bg-[#f2f2f2] px-3 py-1 text-sm font-semibold text-gray-800 hover:bg-gray-200"
        >
          Fill in all ({formatPieces(waiting)})
        </button>
      )}
    </div>
  );
}

export function SheetGrid({
  boxes,
  canWrite,
  compact,
  savingKey,
  staff,
  staffFor,
  onStaffChange,
  onCommit,
  onTap,
  moreFor,
}: {
  boxes: SheetBox[];
  canWrite: boolean;
  compact: boolean;
  savingKey: string | null;
  staff: StaffOption[];
  staffFor: (box: SheetBox) => number | null;
  onStaffChange: (box: SheetBox, id: number) => void;
  onCommit: Commit;
  onTap: (box: SheetBox, line: SheetLine, field: Field) => void;
  moreFor: (box: SheetBox) => ReactNode;
}) {
  const tableRef = useRef<HTMLTableElement>(null);
  const [sel, setSel] = useState<{ source: string; field: Field } | null>(null);
  const rows = boxes.flatMap((box) => box.lines.map((line, i) => ({ box, line, first: i === 0 })));
  const selRow = sel ? rows.find((x) => x.line.source === sel.source) : undefined;

  return (
    <>
      {!compact && (
        <FormulaBar
          box={selRow?.box ?? null}
          line={selRow?.line ?? null}
          field={selRow && sel ? sel.field : null}
          canWrite={canWrite}
          onCommit={onCommit}
        />
      )}
      {/* relative: anything absolutely positioned inside (screen-reader labels) stays in
          the scroller — otherwise it escapes the clip and the phone zooms the page out */}
      <div className="relative overflow-x-auto border-l border-t border-[#d4d4d4] bg-white">
        <table
          ref={tableRef}
          role="grid"
          aria-label="Work register"
          className="w-full border-separate border-spacing-0 text-base"
        >
          <thead>
            <tr>
              <th className={clsx(HEAD, 'w-10 text-center')}>#</th>
              {compact ? (
                <th className={clsx(HEAD, 'sticky left-0 z-20 text-left')}>Item</th>
              ) : (
                <>
                  <th className={clsx(HEAD, 'w-12')}>Photo</th>
                  <th className={clsx(HEAD, 'text-left')}>Contractor</th>
                  <th className={clsx(HEAD, 'text-left')}>Code</th>
                  <th className={clsx(HEAD, 'text-left')}>Colour</th>
                  <th className={clsx(HEAD, 'text-left')}>Size</th>
                </>
              )}
              {EDIT_COLS.map((f) => (
                <th key={f} className={clsx(HEAD, 'text-right')}>
                  {f === 'rate' ? 'Rate/dz' : FIELD_LABEL[f]}
                </th>
              ))}
              <th className={clsx(HEAD, 'text-right')}>At contractor</th>
              <th className={clsx(HEAD, 'text-right')}>To check</th>
              <th className={clsx(HEAD, 'text-right')}>To pack</th>
              <th className={clsx(HEAD, 'text-left')}>Checked by</th>
              <th className={clsx(HEAD, 'w-12')}>
                <span className="sr-only">More</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ box, line, first }, r) => {
              const done = line.done;
              const busy = !done && (line.toCheckPcs > 0 || line.toPackPcs > 0);
              return (
                <tr
                  key={line.source}
                  aria-label={`${box.modelCode} · ${box.colorName} ${line.sizeCode} — ${box.contractorName ?? 'opening stock'}${done ? ' — done' : ''}`}
                  className={clsx(
                    done && DONE,
                    first && r > 0 && '[&>*]:border-t-2 [&>*]:border-t-gray-400',
                  )}
                >
                  <td className={clsx(GRID, 'bg-[#f2f2f2] text-center text-sm text-gray-500')}>
                    {r + 1}
                  </td>
                  {compact ? (
                    <th
                      scope="row"
                      className={clsx(
                        GRID,
                        'sticky left-0 z-10 px-2 text-left font-normal',
                        done ? 'bg-[#c6efce]' : 'bg-white',
                      )}
                    >
                      <span className="block whitespace-nowrap font-semibold">
                        {box.modelCode} {box.colorName} {line.sizeCode}
                      </span>
                      <span className="block whitespace-nowrap text-sm">
                        {box.contractorName ?? 'Opening stock'}
                      </span>
                    </th>
                  ) : (
                    <>
                      <td className={clsx(GRID, 'px-1 text-center')}>
                        {first && (
                          <PhotoThumb
                            src={box.imagePath}
                            title={`${box.modelCode} ${box.colorName}`}
                            size={32}
                          />
                        )}
                      </td>
                      <td className={clsx(GRID, 'whitespace-nowrap px-2')}>
                        {box.contractorName ?? 'Opening stock'}
                      </td>
                      <td className={clsx(GRID, 'whitespace-nowrap px-2')}>{box.modelCode}</td>
                      <td className={clsx(GRID, 'whitespace-nowrap px-2')}>{box.colorName}</td>
                      <th scope="row" className={clsx(GRID, 'px-2 text-left font-normal')}>
                        {line.sizeCode}
                      </th>
                    </>
                  )}
                  {EDIT_COLS.map((field, c) => (
                    <Cell
                      key={field}
                      box={box}
                      line={line}
                      field={field}
                      r={r}
                      c={c}
                      canWrite={canWrite}
                      compact={compact}
                      saving={savingKey === `${line.source}|${field}`}
                      selected={sel?.source === line.source && sel.field === field}
                      tableRef={tableRef}
                      onCommit={onCommit}
                      onSelect={() => setSel({ source: line.source, field })}
                      onTap={() => onTap(box, line, field)}
                    />
                  ))}
                  <Info label="At contractor" line={line} box={box} pcs={line.withContractorPcs} />
                  <Info label="To check" line={line} box={box} pcs={line.toCheckPcs} />
                  <Info label="To pack" line={line} box={box} pcs={line.toPackPcs} />
                  <td className={clsx(GRID, 'px-1')}>
                    {canWrite && busy ? (
                      <select
                        aria-label={`Checked by ${line.sizeCode} ${box.modelCode} ${box.colorName}`}
                        value={staffFor(box) ?? ''}
                        onChange={(e) => onStaffChange(box, Number(e.target.value))}
                        className="w-full min-w-[7rem] bg-transparent px-1 py-1 text-base"
                      >
                        {staff.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="px-1">{box.lastStaffName ?? ''}</span>
                    )}
                  </td>
                  <td className={clsx(GRID, 'px-1 text-center')}>{first && moreFor(box)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
