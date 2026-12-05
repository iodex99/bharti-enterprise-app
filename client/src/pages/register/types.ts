/** Mirrors server/src/services/sheet.service.ts (GET /api/sheet). */

export type SheetLine = {
  /** 'job:<line id>' or 'opening:<opening id>' — what a cell save refers to */
  source: string;
  jobCardLineId: number | null;
  sizeId: number;
  sizeCode: string;
  ratePaisePerDozen: number | null;
  givenPcs: number | null;
  backPcs: number;
  unstitchedPcs: number;
  writtenOffPcs: number;
  defectPcs: number;
  reworkPcs: number;
  missingPcs: number;
  defectsByReason: Record<string, number>;
  okPcs: number;
  packedPcs: number;
  packLostPcs: number;
  keptAsidePcs: number;
  withContractorPcs: number;
  toCheckPcs: number;
  toPackPcs: number;
  done: boolean;
  /** who checked / packed this size last, and at what rate per dozen (pre-filled) */
  checkerId: number | null;
  checkerName: string | null;
  checkRatePaisePerDozen: number | null;
  packerId: number | null;
  packerName: string | null;
  packRatePaisePerDozen: number | null;
};

export type SheetBox = {
  key: string;
  jobCardId: number | null;
  docNo: string;
  date: string;
  contractorId: number | null;
  contractorName: string | null;
  modelId: number;
  modelCode: string;
  imagePath: string | null;
  colorId: number;
  colorName: string;
  status: string;
  started: boolean;
  closed: boolean;
  lines: SheetLine[];
  withContractorPcs: number;
  toCheckPcs: number;
  toPackPcs: number;
  done: boolean;
  lastStaffId: number | null;
  lastStaffName: string | null;
};

export type ReadyGroup = {
  modelId: number;
  modelCode: string;
  imagePath: string | null;
  colorId: number;
  colorName: string;
  sizes: Array<{ sizeId: number; sizeCode: string; availablePcs: number }>;
};

export type SheetData = { boxes: SheetBox[]; ready: ReadyGroup[] };

/** The editable columns of a line, in the order they appear. */
export type Field = 'rate' | 'given' | 'back' | 'defect' | 'ok' | 'packed';

export const FIELD_LABEL: Record<Field, string> = {
  rate: 'Rate',
  given: 'Given',
  back: 'Back',
  defect: 'Defects',
  ok: 'OK',
  packed: 'Packed',
};

/** Current running total of a quantity cell. */
export function totalOf(line: SheetLine, field: Exclude<Field, 'rate'>): number {
  switch (field) {
    case 'given':
      return line.givenPcs ?? 0;
    case 'back':
      return line.backPcs;
    case 'defect':
      return line.defectPcs;
    case 'ok':
      return line.okPcs;
    case 'packed':
      return line.packedPcs;
  }
}

/** What is waiting for this cell — the "all of it" one-tap amount. */
export function waitingFor(line: SheetLine, field: Field): number {
  switch (field) {
    case 'back':
      return line.withContractorPcs;
    case 'ok':
    case 'defect':
      return line.toCheckPcs;
    case 'packed':
      return line.toPackPcs;
    default:
      return 0;
  }
}

/** Can this cell be typed into? (Given: before anything came back; opening stock: no.) */
export function editable(box: SheetBox, line: SheetLine, field: Field): boolean {
  const isJob = line.jobCardLineId != null;
  switch (field) {
    case 'rate':
      return isJob;
    case 'given':
      return isJob && !box.started;
    case 'back':
      return isJob && !box.closed;
    case 'defect':
    case 'ok':
      return line.toCheckPcs > 0 || totalOf(line, field) > 0;
    case 'packed':
      return line.toPackPcs > 0 || line.packedPcs > 0;
  }
}

/** The next thing to do on a line — that cell is highlighted. */
export function nextField(line: SheetLine): Field | null {
  if (line.toCheckPcs > 0) return 'ok';
  if (line.toPackPcs > 0) return 'packed';
  if (line.withContractorPcs > 0) return 'back';
  return null;
}
