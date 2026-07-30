import * as XLSX from 'xlsx';

export interface ExtractOptions {
  /** Minimum number of non-empty cells a row must have to be treated as a
   *  table header (rather than a stray label). Default: 3. */
  minHeaderCells?: number;
  /** Only extract these sheets (by name). Default: every sheet in the workbook. */
  sheetNames?: string[];
}

export interface ExcelTableExtractionResult {
  sheet: string;
  location: string | null;
  date: string | null;
  season?: string;
  year?: string;
  table: Record<string, string>[];
}

export type ExcelFileInput = File | Blob | ArrayBuffer | Uint8Array;

// ---------------------------------------------------------------------------
// Input normalization
// ---------------------------------------------------------------------------

async function toArrayBuffer(input: ExcelFileInput): Promise<ArrayBuffer> {
  if (input instanceof ArrayBuffer) return input;
  if (input instanceof Uint8Array) {
    return input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength) as ArrayBuffer;
  }
  if (typeof Blob !== 'undefined' && input instanceof Blob) {
    // File extends Blob in both browsers and modern Node, so this covers both.
    return await input.arrayBuffer();
  }
  throw new Error('Unsupported input: expected a File, Blob, ArrayBuffer, or Uint8Array.');
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type Cell = string | number | boolean | null;

function cellToString(v: Cell): string {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

function isBlankRow(row: Cell[]): boolean {
  if (!row) return true;
  return row.every((c) => cellToString(c) === '');
}

function countNonEmpty(row: Cell[]): number {
  if (!row) return 0;
  let n = 0;
  for (const c of row) if (cellToString(c) !== '') n++;
  return n;
}

/** Finds a "Label: value" row (e.g. "Location:" / "Date:") — the label may
 *  share a row with other labels, so this only reads the cell(s) immediately
 *  after the matching label cell, stopping before the next non-empty label
 *  cell (so it doesn't swallow an adjacent field like "Equipment:"). Returns
 *  both the value and the row index it was found on (needed to know where
 *  the metadata block ends and the data table search should start). */
function findLabeledValue(rows: Cell[][], label: string): { value: string | null; rowIndex: number } {
  const re = new RegExp(`^${label}\\s*:?\\s*$`, 'i');
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    for (let i = 0; i < row.length; i++) {
      const text = cellToString(row[i]);
      if (!text || !re.test(text)) continue;
      // Collect subsequent non-empty cells until the next likely "Label:" cell.
      const parts: string[] = [];
      for (let j = i + 1; j < row.length; j++) {
        const v = cellToString(row[j]);
        if (!v) continue;
        if (/^[A-Za-z][A-Za-z .]*:$/.test(v)) break; // looks like the next label
        parts.push(v);
      }
      if (parts.length) return { value: parts.join(' ').trim(), rowIndex: r };
    }
  }
  return { value: null, rowIndex: -1 };
}

/** Finds the header row: the first row (searched from rowStart onward) with
 *  at least minHeaderCells non-empty cells, immediately followed by at least
 *  one more non-blank row (so a lone label row isn't mistaken for a header). */
function findHeaderRowIndex(rows: Cell[][], rowStart: number, minHeaderCells: number): number {
  for (let i = Math.max(rowStart, 0); i < rows.length; i++) {
    if (!rows[i] || isBlankRow(rows[i])) continue;
    if (countNonEmpty(rows[i]) >= minHeaderCells && rows[i + 1] && !isBlankRow(rows[i + 1])) {
      return i;
    }
  }
  return -1;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Extracts the table and Location/Date metadata from every sheet of an
 * .xlsx file (one result object per sheet).
 */
export async function extractExcelTableWithMetadata(
  input: ExcelFileInput,
  options: ExtractOptions = {}
): Promise<ExcelTableExtractionResult[]> {
  const { minHeaderCells = 3, sheetNames } = options;

  const buf = await toArrayBuffer(input);
  const workbook = XLSX.read(buf, { type: 'array' });

  const targetSheets = sheetNames && sheetNames.length ? sheetNames : workbook.SheetNames;
  const results: ExcelTableExtractionResult[] = [];

  for (const sheetName of targetSheets) {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) continue;

    const rows: Cell[][] = XLSX.utils.sheet_to_json<Cell[]>(worksheet, {
      header: 1,
      defval: null,
      blankrows: true,
    });

    const locationMatch = findLabeledValue(rows, 'Location');
    const dateMatch = findLabeledValue(rows, 'Date');
    const seasonMatch = findLabeledValue(rows, 'Season');
    const yearMatch = findLabeledValue(rows, 'Year');

    const location = locationMatch.value;
    const date = dateMatch.value;
    const season = seasonMatch.value || undefined;
    const year = yearMatch.value || undefined;

    // Start looking for the table header only after the metadata block, so a
    // title/doc-number row above it is never mistaken for the header.
    const searchFrom = Math.max(
      locationMatch.rowIndex,
      dateMatch.rowIndex,
      seasonMatch.rowIndex,
      yearMatch.rowIndex
    ) + 1;

    let headerIdx = findHeaderRowIndex(rows, searchFrom, minHeaderCells);
    if (headerIdx === -1 && minHeaderCells > 2) {
      headerIdx = findHeaderRowIndex(rows, searchFrom, 2);
    }
    if (headerIdx === -1) {
      headerIdx = findHeaderRowIndex(rows, 0, minHeaderCells);
    }
    if (headerIdx === -1) {
      headerIdx = findHeaderRowIndex(rows, 0, 1);
    }

    const table: Record<string, string>[] = [];

    if (headerIdx !== -1) {
      const headerCounts: Record<string, number> = {};
      const headers = rows[headerIdx].map((h, colIdx) => {
        let key = cellToString(h);
        if (!key) key = `col_${colIdx + 1}`;
        if (headerCounts[key]) {
          headerCounts[key]++;
          return `${key} (${headerCounts[key]})`;
        }
        headerCounts[key] = 1;
        return key;
      });

      const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
      const headerNormStr = headers.map(norm).join('|');

      for (let i = headerIdx + 1; i < rows.length; i++) {
        if (!rows[i] || isBlankRow(rows[i])) break; // table ends at the first fully blank row
        const row = rows[i];

        // Skip repeated header rows in the middle of data
        const rowNormStr = row.map(c => norm(cellToString(c))).join('|');
        if (rowNormStr === headerNormStr) continue;
        const firstCell = norm(cellToString(row[0]));
        if (firstCell.includes('earthpitno') || firstCell.includes('slno') || firstCell.includes('earthpit') || firstCell.includes('description')) {
          const isHeaderLike = row.some(c => {
            const cn = norm(cellToString(c));
            return cn.includes('valueinohm') || cn.includes('externaldamage') || cn.includes('pitmarker');
          });
          if (isHeaderLike) continue;
        }

        const record: Record<string, string> = {};
        headers.forEach((hKey, colIdx) => {
          record[hKey] = cellToString(row[colIdx]);
        });
        table.push(record);
      }
    }

    results.push({ sheet: sheetName, location, date, season, year, table });
  }

  return results;
}
