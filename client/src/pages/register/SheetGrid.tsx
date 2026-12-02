import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react';
import { formatPaise, formatPieces, parseQtyText, qtyToText, rupeesToPaise } from '@shared';
import clsx from 'clsx';
import { PhotoThumb } from '../../components/ui';
import { LineNotes, StatusChips, boxSubtitle, boxTitle } from './parts';
import type { StaffOption } from './dialogs';
import {
  FIELD_LABEL,
  type Field,
  type SheetBox,
  type SheetLine,
  editable,
  nextField,
  totalOf,
  waitingFor,
} from './types';

const COLS: Field[] = ['rate', 'given', 'back', 'defect', 'ok', 'packed'];

export type Commit = (box: SheetBox, line: SheetLine, field: Field, value: number) => void;

function display(line: SheetLine, field: Field): string {
  if (field === 'rate')
    return line.ratePaisePerDozen == null ? '—' : formatPaise(line.ratePaisePerDozen);
  if (field === 'given' && line.givenPcs == null) return '—';
  const v = totalOf(line, field);
  return v ? formatPieces(v) : '—';
}

function editText(line: SheetLine, field: Field): string {
  if (field === 'rate') {
    return line.ratePaisePerDozen == null ? '' : String(line.ratePaisePerDozen / 100);
  }
  const v = totalOf(line, field);
  return v ? qtyToText(v) : '';
}

/** "40" / "42.50" → paise; quantities via the register's typing ("10", "10-6", "8pc"). */
function parse(field: Field, text: string): number | null {
  if (field === 'rate') {
    return /^\d{1,6}(\.\d{1,2})?$/.test(text.trim()) ? rupeesToPaise(Number(text.trim())) : null;
  }
  return parseQtyText(text);
}

/** Can "fill in everything that is waiting" be used on this cell? */
function fillable(box: SheetBox, line: SheetLine, field: Field, canWrite: boolean): boolean {
  return (
    canWrite &&
    editable(box, line, field) &&
    waitingFor(line, field) > 0 &&
    (field === 'back' || field === 'ok' || field === 'packed')
  );
}

const WAITING_WORDS: Partial<Record<Field, string>> = {
  back: 'still with the contractor',
  ok: 'waiting to be checked',
  defect: 'waiting to be checked',
  packed: 'checked, waiting to pack',
};

/**
 * The bar above the sheet — like Excel's formula bar: which cell is selected, what it
 * holds, what is waiting, and the big "Fill in all" button. The button lives HERE, never
 * inside a cell, so clicking (or double-clicking) a cell can never record anything.
 */
function SelectionBar({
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
  if (!box || !line || !field) {
    return (
      <p className="text-base text-gray-600">
        👆 Click a cell to select it, then type the new total.
      </p>
    );
  }
  const waiting = waitingFor(line, field);
  const can = fillable(box, line, field, canWrite);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <p className="text-base text-gray-900">
        <b>
          {FIELD_LABEL[field]} · {line.sizeCode} · {box.modelCode} {box.colorName}
        </b>
        {box.contractorName && <span className="text-gray-600"> ({box.contractorName})</span>}
        {' — now '}
        <b>{display(line, field)}</b>
        {waiting > 0 && WAITING_WORDS[field] && (
          <>
            {' · '}
            {WAITING_WORDS[field]}: <b>{formatPieces(waiting)}</b>
          </>
        )}
      </p>
      {can && (
        <button
          type="button"
          // keep the cell selected while pressing the bar's button
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            onCommit(box, line, field, totalOf(line, field as Exclude<Field, 'rate'>) + waiting)
          }
          aria-label={`All ${FIELD_LABEL[field]} ${line.sizeCode} ${box.modelCode} ${box.colorName}`}
          className="min-h-[44px] rounded-xl border-2 border-emerald-500 bg-emerald-50 px-4 text-base font-bold text-emerald-800 hover:bg-emerald-100"
        >
          ✓ Fill in all — {formatPieces(waiting)}
        </button>
      )}
    </div>
  );
}

function focusCell(table: HTMLElement | null, r: number, c: number) {
  table?.querySelector<HTMLElement>(`[data-cell="${r}:${c}"]`)?.focus();
}

/**
 * One cell, Excel-style. Shows the running total; Enter / F2 / a digit starts typing the
 * NEW TOTAL; Enter saves and moves down, Tab saves and moves right, Esc cancels. When
 * something is waiting, a small "+ all" button fills it in one click.
 */
function Cell({
  box,
  line,
  field,
  r,
  c,
  canWrite,
  saving,
  tableRef,
  onCommit,
  onSelect,
}: {
  box: SheetBox;
  line: SheetLine;
  field: Field;
  r: number;
  c: number;
  canWrite: boolean;
  saving: boolean;
  tableRef: React.RefObject<HTMLTableElement | null>;
  onCommit: Commit;
  onSelect: () => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const tdRef = useRef<HTMLTableCellElement>(null);
  const can = canWrite && editable(box, line, field);
  const waiting = waitingFor(line, field);
  const lit = !box.done && nextField(line) === field && can;
  const canFillAll = fillable(box, line, field, canWrite);
  const name = `${FIELD_LABEL[field]} ${line.sizeCode} ${box.modelCode} ${box.colorName}`;

  const start = (initial: string) => {
    if (!can) return;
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
    if (text != null) return; // the input handles its own keys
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
    } else if (e.key === '+' && canFillAll) {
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
      aria-label={`${name}: ${display(line, field)}`}
      aria-readonly={!can}
      onKeyDown={onKey}
      onDoubleClick={() => start(editText(line, field))}
      onFocus={onSelect}
      className={clsx(
        'h-[52px] border-b border-r border-gray-200 px-2 text-right align-middle outline-none focus:ring-2 focus:ring-inset focus:ring-violet-500',
        lit && 'bg-amber-50',
        !can && 'text-gray-500',
        field === 'defect' && line.defectPcs > 0 && 'text-red-700',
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
            'w-full rounded border-2 px-1.5 py-1 text-right text-base font-semibold outline-none',
            bad ? 'border-red-500 bg-red-50' : 'border-violet-500',
          )}
        />
      ) : (
        <span className="flex items-center justify-end gap-1.5">
          <span className="font-semibold">{saving ? '…' : display(line, field)}</span>
        </span>
      )}
      {bad && (
        <span role="alert" className="block text-left text-xs font-semibold text-red-700">
          Type 10, or 10-6 for 10 dz 6 pc
        </span>
      )}
    </td>
  );
}

/**
 * The register on a laptop: a spreadsheet. Each box is a group — a header row (photo,
 * code · color, contractor, what is open, who checks) and one row per size with the
 * cells Rate · Given · Back · Defects · OK · Packed. A finished box is green.
 */
export function SheetGrid({
  boxes,
  canWrite,
  savingKey,
  staff,
  staffFor,
  onStaffChange,
  onCommit,
  moreFor,
}: {
  boxes: SheetBox[];
  canWrite: boolean;
  savingKey: string | null;
  staff: StaffOption[];
  staffFor: (box: SheetBox) => number | null;
  onStaffChange: (box: SheetBox, id: number) => void;
  onCommit: Commit;
  moreFor: (box: SheetBox) => ReactNode;
}) {
  const tableRef = useRef<HTMLTableElement>(null);
  const [sel, setSel] = useState<{ box: string; source: string; field: Field } | null>(null);
  const selBox = sel ? (boxes.find((b) => b.key === sel.box) ?? null) : null;
  const selLine = selBox?.lines.find((l) => l.source === sel?.source) ?? null;
  let r = 0;
  return (
    <>
      <div
        aria-label="Selected cell"
        className="sticky top-14 z-20 mb-2 rounded-xl border-2 border-violet-200 bg-white px-3 py-2 shadow-sm"
      >
        <SelectionBar
          box={selBox}
          line={selLine}
          field={selLine ? (sel?.field ?? null) : null}
          canWrite={canWrite}
          onCommit={onCommit}
        />
      </div>
      <div className="overflow-x-auto rounded-2xl border border-gray-300 bg-white">
        <table
          ref={tableRef}
          role="grid"
          aria-label="Work register"
          className="w-full min-w-[960px] border-separate border-spacing-0 text-base"
        >
          <thead className="sticky top-0 z-10 bg-gray-100">
            <tr className="text-left text-sm font-bold text-gray-700">
              <th className="border-b border-r border-gray-300 px-3 py-2">Size</th>
              {COLS.map((f) => (
                <th
                  key={f}
                  className="w-[11%] border-b border-r border-gray-300 px-2 py-2 text-right"
                >
                  {f === 'rate' ? 'Rate /dz' : FIELD_LABEL[f]}
                </th>
              ))}
              <th className="border-b border-gray-300 px-3 py-2">Still open</th>
            </tr>
          </thead>
          {boxes.map((box) => (
            <tbody
              key={box.key}
              aria-label={`${boxTitle(box)} — ${box.contractorName ?? 'opening stock'}${box.done ? ' — all done' : ''}`}
              className={box.done ? 'bg-emerald-50' : undefined}
            >
              <tr>
                <td
                  colSpan={COLS.length + 2}
                  className={clsx(
                    'border-b border-t-4 px-3 py-2',
                    box.done
                      ? 'border-t-emerald-500 bg-emerald-100'
                      : 'border-t-gray-300 bg-gray-50',
                  )}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <PhotoThumb src={box.imagePath} title={boxTitle(box)} size={48} />
                    <div className="min-w-0">
                      <p className="text-lg font-bold leading-tight text-gray-900">
                        {boxTitle(box)}
                      </p>
                      <p className="text-sm text-gray-700">{boxSubtitle(box)}</p>
                    </div>
                    <StatusChips box={box} />
                    <div className="ml-auto flex items-center gap-2">
                      {canWrite && !box.done && (
                        <label className="flex items-center gap-1.5 text-sm text-gray-700">
                          Checked / packed by
                          <select
                            value={staffFor(box) ?? ''}
                            onChange={(e) => onStaffChange(box, Number(e.target.value))}
                            className="min-h-[36px] rounded-lg border border-gray-400 bg-white px-2 text-base"
                          >
                            {staff.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {moreFor(box)}
                    </div>
                  </div>
                </td>
              </tr>
              {box.lines.map((line) => {
                const row = r++;
                return (
                  <tr
                    key={line.source}
                    className={line.done && !box.done ? 'bg-emerald-50' : undefined}
                  >
                    <th
                      scope="row"
                      className="border-b border-r border-gray-200 px-3 text-left text-base font-bold text-gray-900"
                    >
                      {line.sizeCode} {line.done && <span aria-label="done">✅</span>}
                    </th>
                    {COLS.map((field, c) => (
                      <Cell
                        key={field}
                        box={box}
                        line={line}
                        field={field}
                        r={row}
                        c={c}
                        canWrite={canWrite}
                        saving={savingKey === `${line.source}|${field}`}
                        tableRef={tableRef}
                        onCommit={onCommit}
                        onSelect={() => setSel({ box: box.key, source: line.source, field })}
                      />
                    ))}
                    <td className="border-b border-gray-200 px-3 py-1.5 text-sm text-gray-700">
                      {line.done ? (
                        <span className="font-semibold text-emerald-800">Done</span>
                      ) : (
                        <span>
                          {[
                            line.withContractorPcs > 0 &&
                              `${formatPieces(line.withContractorPcs)} with contractor`,
                            line.toCheckPcs > 0 && `${formatPieces(line.toCheckPcs)} to check`,
                            line.toPackPcs > 0 && `${formatPieces(line.toPackPcs)} to pack`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      )}
                      <LineNotes line={line} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </>
  );
}
