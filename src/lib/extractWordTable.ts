import JSZip from 'jszip';
import { DOMParser } from '@xmldom/xmldom';
import { WordTableExtractionResult, WordTableRow } from '../types';
import { extractYearFromDate } from '../components/MetadataHeader';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

export interface ExtractOptions {
  /** Drop data rows that are identical to the header row — handles docs where
   *  a header was retyped on every printed page instead of using Word's
   *  repeat-header-row feature. Default: true. */
  dedupeRepeatedHeaderRows?: boolean;
  /** Path/name of the LibreOffice binary (only used for .doc input). Default: 'soffice'. */
  sofficeBin?: string;
  /** Which labeled metadata fields to pull out of the document body, matched
   *  case-insensitively against the label text before its colon (e.g.
   *  "Equipment No" matches a document line reading "Equipment No: ...").
   *  A field not found in the document comes back as null.
   *  Default: ['Location', 'Date', 'Equipment No', 'HOT Permit No']. */
  fields?: string[];
}

export type WordFileInput = File | Blob | ArrayBuffer | Uint8Array;

// ---------------------------------------------------------------------------
// Input normalization
// ---------------------------------------------------------------------------

async function toArrayBuffer(input: WordFileInput): Promise<ArrayBuffer> {
  if (input instanceof ArrayBuffer) return input;
  if (input instanceof Uint8Array) {
    return input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength) as ArrayBuffer;
  }
  if (typeof Blob !== 'undefined' && input instanceof Blob) {
    return await input.arrayBuffer();
  }
  throw new Error('Unsupported input: expected a File, Blob, ArrayBuffer, or Uint8Array.');
}

function detectFormat(buf: ArrayBuffer): 'docx' | 'doc' | 'unknown' {
  const bytes = new Uint8Array(buf.slice(0, 8));
  // ZIP local-file-header signature -> .docx (and .xlsx/.pptx, any OOXML)
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return 'docx';
  // OLE Compound File signature -> legacy .doc (also legacy .xls/.ppt)
  if (
    bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 && bytes[5] === 0xb1 && bytes[6] === 0x1a && bytes[7] === 0xe1
  ) {
    return 'doc';
  }
  return 'unknown';
}

function isNode(): boolean {
  return typeof process !== 'undefined' && !!(process.versions && process.versions.node);
}

/** Converts a legacy .doc ArrayBuffer to a .docx ArrayBuffer via LibreOffice. Node-only. */
async function convertDocBufferToDocxBuffer(buf: ArrayBuffer, sofficeBin: string): Promise<ArrayBuffer> {
  if (!isNode()) {
    throw new Error(
      'Legacy .doc files can only be converted in Node.js (they require LibreOffice on the machine). ' +
        'Run this in a Node/server context, or convert the file to .docx before calling this function from a browser.'
    );
  }

  const fs = await import('fs');
  const os = await import('os');
  const path = await import('path');
  const { execFile } = await import('child_process');

  const tmpDir: string = fs.mkdtempSync(path.join(os.tmpdir(), 'doc2docx-'));
  const inPath = path.join(tmpDir, 'input.doc');
  fs.writeFileSync(inPath, Buffer.from(buf));

  const profileDir = path.join(tmpDir, 'profile');
  fs.mkdirSync(profileDir, { recursive: true });
  const userInstallationArg = `-env:UserInstallation=file://${profileDir}`;

  await new Promise<void>((resolve, reject) => {
    execFile(
      sofficeBin,
      [userInstallationArg, '--headless', '--norestore', '--convert-to', 'docx', '--outdir', tmpDir, inPath],
      { timeout: 60_000 },
      (err: Error | null, _stdout: string, stderr: string) => {
        if (err) {
          reject(
            new Error(
              `LibreOffice conversion failed (binary: "${sofficeBin}"). Make sure LibreOffice is installed ` +
                `and on PATH, and that no other process is holding an incompatible lock. Original error: ${err.message}\n${stderr || ''}`
            )
          );
        } else {
          resolve();
        }
      }
    );
  });

  const outPath = path.join(tmpDir, 'input.docx');
  if (!fs.existsSync(outPath)) {
    throw new Error(`LibreOffice did not produce the expected output file: ${outPath}`);
  }
  const outBuf: Buffer = fs.readFileSync(outPath);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  return outBuf.buffer.slice(outBuf.byteOffset, outBuf.byteOffset + outBuf.byteLength) as ArrayBuffer;
}

// ---------------------------------------------------------------------------
// Minimal XML/DOM helpers (namespace-aware, no external XPath dependency)
// ---------------------------------------------------------------------------

function childElements(node: any, localName: string): any[] {
  const out: any[] = [];
  for (const child of Array.from(node.childNodes || []) as any[]) {
    if (
      child.nodeType === 1 &&
      (child.localName === localName || child.nodeName === localName || child.nodeName === `w:${localName}`)
    ) {
      out.push(child);
    }
  }
  return out;
}

function firstChildElement(node: any, localName: string): any {
  return childElements(node, localName)[0] || null;
}

/** Concatenates all text within a table cell, turning breaks/tabs/paragraph
 *  boundaries into whitespace/newlines so multi-line cells stay readable. */
function cellText(tcNode: any): string {
  let text = '';
  const walk = (node: any) => {
    for (const child of Array.from(node.childNodes || []) as any[]) {
      if (child.nodeType !== 1) continue;
      const lName = child.localName || child.nodeName.replace(/^w:/, '');
      if (lName === 't') {
        text += child.textContent || '';
      } else if (lName === 'tab') {
        text += '\t';
      } else if (lName === 'br' || lName === 'cr') {
        text += '\n';
      } else if (lName === 'p' && text.length && !text.endsWith('\n')) {
        walk(child);
        text += '\n';
        continue;
      } else {
        walk(child);
      }
    }
  };
  walk(tcNode);
  return text.replace(/\n+$/, '').trim();
}

/** Paragraph text with <w:br> intentionally producing NO character — so a
 *  label's value that wraps across a manual line break (as in "Date:" in the
 *  reference document) is read back as one continuous string. */
function paragraphText(pNode: any): string {
  let text = '';
  const walk = (node: any) => {
    for (const child of Array.from(node.childNodes || []) as any[]) {
      if (child.nodeType !== 1) continue;
      const lName = child.localName || child.nodeName.replace(/^w:/, '');
      if (lName === 't') text += child.textContent || '';
      else if (lName === 'tab') text += ' ';
      else walk(child);
    }
  };
  walk(pNode);
  return text.trim();
}

function getGridSpan(tcNode: any): number {
  const tcPr = firstChildElement(tcNode, 'tcPr');
  if (!tcPr) return 1;
  const gridSpan = firstChildElement(tcPr, 'gridSpan');
  if (!gridSpan) return 1;
  const val = gridSpan.getAttributeNS
    ? gridSpan.getAttributeNS(W_NS, 'val')
    : gridSpan.getAttribute('w:val') || gridSpan.getAttribute('val');
  const n = parseInt(val || '1', 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function getVMerge(tcNode: any): 'restart' | 'continue' | null {
  const tcPr = firstChildElement(tcNode, 'tcPr');
  if (!tcPr) return null;
  const vMerge = firstChildElement(tcPr, 'vMerge');
  if (!vMerge) return null;
  const val = vMerge.getAttributeNS
    ? vMerge.getAttributeNS(W_NS, 'val')
    : vMerge.getAttribute('w:val') || vMerge.getAttribute('val');
  return val === 'restart' ? 'restart' : 'continue';
}

/** Turns a <w:tbl> into a rectangular grid of cell text, expanding gridSpan
 *  (horizontal merge) and vMerge (vertical merge) so no cells are missing. */
function tableToGrid(tblNode: any): string[][] {
  const rows = childElements(tblNode, 'tr');
  const grid: string[][] = [];

  rows.forEach((tr, rowIndex) => {
    const tcs = childElements(tr, 'tc');
    const gridRow: string[] = [];
    let colIndex = 0;

    tcs.forEach((tc) => {
      const span = getGridSpan(tc);
      const vMerge = getVMerge(tc);
      let text: string;

      if (vMerge === 'continue') {
        const aboveRow = grid[rowIndex - 1];
        text = aboveRow && aboveRow[colIndex] !== undefined ? aboveRow[colIndex] : '';
      } else {
        text = cellText(tc);
      }

      for (let i = 0; i < span; i++) {
        gridRow[colIndex] = text;
        colIndex++;
      }
    });

    grid.push(gridRow);
  });

  const width = grid.reduce((max, r) => Math.max(max, r.length), 0);
  for (const r of grid) while (r.length < width) r.push('');
  return grid;
}

/** Matches a run of 1-4 Title-Case-ish words immediately followed by a colon,
 *  e.g. "Location:", "Equipment No:", "HOT Permit No:". Used to find every
 *  label in a paragraph, including cases where two labels share one line
 *  (e.g. "Equipment No: Sonel MRU-120 HOT Permit No: 731, ..."). */
const LABEL_RE = /(?:^|\s)([A-Z][A-Za-z.]*(?:\s[A-Z][A-Za-z.]*){0,3})\s*:\s*/g;

/** Scans one paragraph's text and returns every "Label: value" pair found in
 *  it, splitting correctly even when multiple labels share the same line. */
function extractLabelsFromText(text: string): Array<{ label: string; value: string }> {
  const matches: Array<{ label: string; start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  LABEL_RE.lastIndex = 0;
  while ((m = LABEL_RE.exec(text)) !== null) {
    matches.push({ label: m[1].trim(), start: m.index, end: m.index + m[0].length });
  }

  const pairs: Array<{ label: string; value: string }> = [];
  for (let i = 0; i < matches.length; i++) {
    const valueEnd = i + 1 < matches.length ? matches[i + 1].start : text.length;
    const value = text.slice(matches[i].end, valueEnd).trim();
    if (value) pairs.push({ label: matches[i].label, value });
  }
  return pairs;
}

/** Scans every paragraph in the document body and collects every
 *  "Label: value" pair found anywhere in it (first occurrence of each label
 *  wins). Returns the full set — callers filter down to the fields they want. */
function extractAllLabeledFields(docOrBodyNode: any): Record<string, string> {
  const metadata: Record<string, string> = {};

  const pNodes: any[] = [];
  if (docOrBodyNode.getElementsByTagNameNS) {
    const nsP = docOrBodyNode.getElementsByTagNameNS(W_NS, 'p');
    for (let i = 0; i < nsP.length; i++) pNodes.push(nsP[i]);
  }
  if (pNodes.length === 0 && docOrBodyNode.getElementsByTagName) {
    const tagP = docOrBodyNode.getElementsByTagName('w:p');
    for (let i = 0; i < tagP.length; i++) pNodes.push(tagP[i]);
  }
  if (pNodes.length === 0 && docOrBodyNode.childNodes) {
    for (const child of Array.from(docOrBodyNode.childNodes || []) as any[]) {
      if (child.nodeType === 1 && (child.localName === 'p' || child.nodeName === 'w:p')) {
        pNodes.push(child);
      }
    }
  }

  for (const child of pNodes) {
    const text = paragraphText(child);
    if (!text) continue;

    for (const { label, value } of extractLabelsFromText(text)) {
      if (!(label in metadata)) metadata[label] = value;
    }
  }

  return metadata;
}

/** Picks the requested fields out of the full metadata set, matching field
 *  names case-insensitively and ignoring a trailing period/colon (so
 *  "equipment no" matches a document label of "Equipment No." or "Equipment No:"). */
function pickFields(all: Record<string, string>, fields: string[]): Record<string, string | null> {
  const normalize = (s: string) => s.trim().replace(/[.:]+$/, '').toLowerCase();
  const byNormalized = new Map<string, string>();
  for (const [label, value] of Object.entries(all)) byNormalized.set(normalize(label), value);

  const picked: Record<string, string | null> = {};
  for (const field of fields) {
    picked[field] = byNormalized.get(normalize(field)) ?? null;
  }
  return picked;
}

export function parseTextFallbackTableSegments(text: string): WordTableRow[] {
  const epRegex = /(EP\s*[\-\/]?\s*[\w\d]+)/gi;
  const matches: { pitNo: string; index: number }[] = [];
  let m;
  while ((m = epRegex.exec(text)) !== null) {
    matches.push({ pitNo: m[1], index: m.index });
  }

  if (matches.length === 0) return [];

  const table: WordTableRow[] = [];

  for (let i = 0; i < matches.length; i++) {
    const pitNo = matches[i].pitNo.trim();
    const start = matches[i].index + matches[i].pitNo.length;
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length;

    let segment = text.substring(start, end).replace(/[\r\n]+/g, ' ').trim();

    let externalDamages = 'Good';
    let pitMarkers = 'Available';
    let continuity = 'OK';

    const contMatch = segment.match(/\s+(Not OK|OK|Good|NA|N\/A)\s*$/i);
    if (contMatch) {
      continuity = contMatch[1].toUpperCase().includes('N/A') ? 'NA' : contMatch[1];
      segment = segment.substring(0, contMatch.index).trim();
    }

    const markMatch = segment.match(/\s+(Not Available|Available|OK|NA|N\/A)\s*$/i);
    if (markMatch) {
      pitMarkers = markMatch[1].toUpperCase().includes('N/A') ? 'NA' : markMatch[1];
      segment = segment.substring(0, markMatch.index).trim();
    }

    const damMatch = segment.match(/\s+(Good|Bad|Damaged|OK|NA|N\/A)\s*$/i);
    if (damMatch) {
      externalDamages = damMatch[1].toUpperCase().includes('N/A') ? 'NA' : damMatch[1];
      segment = segment.substring(0, damMatch.index).trim();
    }

    const tokens = segment.split(/\s+/).filter(Boolean);

    function isValueToken(t: string): boolean {
      return /^[\d\.]+$|^\-$|^N\/A$|^NA$/i.test(t);
    }

    function formatValueToken(t: string | undefined): string {
      if (!t) return '';
      if (/^\-$|^N\/A$|^NA$/i.test(t)) return '';
      return t;
    }

    let epValue = '';
    let gridValue = '';
    let descTokens = tokens;

    if (tokens.length >= 2 && isValueToken(tokens[tokens.length - 1]) && isValueToken(tokens[tokens.length - 2])) {
      gridValue = formatValueToken(tokens[tokens.length - 1]);
      epValue = formatValueToken(tokens[tokens.length - 2]);
      descTokens = tokens.slice(0, tokens.length - 2);
    } else if (tokens.length >= 1 && isValueToken(tokens[tokens.length - 1])) {
      epValue = formatValueToken(tokens[tokens.length - 1]);
      gridValue = '';
      descTokens = tokens.slice(0, tokens.length - 1);
    }

    const description = descTokens.join(' ').trim();

    table.push({
      'Earth Pit No.': pitNo,
      'Description': description,
      'EP. Value in ohm': epValue,
      'Grid. Value in ohm': gridValue,
      'Check for External Damages': externalDamages,
      'Check for availability of Pit Markers': pitMarkers,
      'Check continuity of Earthing conductors': continuity,
      'Remarks': '',
    });
  }

  return table;
}

function extractDocBinaryFallback(buf: ArrayBuffer, fileName: string): WordTableExtractionResult {
  const decoderUtf8 = new TextDecoder('utf-8', { fatal: false });
  const strUtf8 = decoderUtf8.decode(buf).replace(/[^\x20-\x7E\t\r\n]/g, ' ');

  const decoderUtf16 = new TextDecoder('utf-16le', { fatal: false });
  const strUtf16 = decoderUtf16.decode(buf).replace(/[^\x20-\x7E\t\r\n]/g, ' ');

  const text = strUtf8 + '\n' + strUtf16;

  let location: string | null = null;
  const locMatch = text.match(/(?:inspection\s+|site\s+)?location\s*[:\-\=]?\s*([A-Za-z0-9_\-\s\(\)]+)/i);
  if (
    locMatch &&
    locMatch[1].trim() &&
    !locMatch[1].toLowerCase().includes('date') &&
    !locMatch[1].toLowerCase().includes('inspection')
  ) {
    location = locMatch[1].trim();
  }

  let date: string | null = null;
  const dateMatch = text.match(/(?:date\s*\(?s?\)?|date\s+of\s+inspection)\s*[:\-\=]?\s*([0-9\.,/\-\s\&\w]+)/i);
  if (dateMatch && dateMatch[1].trim() && /\d/.test(dateMatch[1])) {
    date = dateMatch[1].trim();
  }

  const table = parseTextFallbackTableSegments(text);

  return {
    metadata: {
      Location: location,
      Date: date,
      'Equipment No': null,
      'HOT Permit No': null,
    },
    location,
    date,
    table,
    fileName,
    fileSize: buf.byteLength,
    fileType: 'doc',
    extractedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Extracts the table(s) and Location/Date metadata from a .doc or .docx file.
 *
 * If the document's table is split across multiple `<w:tbl>` blocks that
 * share the same header (common when a header row was retyped per printed
 * page instead of using Word's repeat-header-row feature), their rows are
 * concatenated into a single flat `table` array.
 */
export async function extractTableWithMetadata(
  input: WordFileInput,
  options: ExtractOptions = {}
): Promise<WordTableExtractionResult> {
  const {
    dedupeRepeatedHeaderRows = true,
    sofficeBin = 'soffice',
    fields = ['Location', 'Date', 'Equipment No', 'HOT Permit No'],
  } = options;

  let buf = await toArrayBuffer(input);
  let format = detectFormat(buf);

  if (format === 'doc') {
    // Browser client fallback if running in browser environment
    if (!isNode() && typeof window !== 'undefined') {
      try {
        const formData = new FormData();
        const blob = input instanceof Blob ? input : new Blob([buf], { type: 'application/msword' });
        const fileName = (input as File).name || 'document.doc';
        formData.append('file', blob, fileName);

        const res = await fetch('/api/parse-doc', {
          method: 'POST',
          body: formData,
        });

        if (res.ok) {
          const rawText = await res.text();
          if (rawText.trim() && !rawText.trim().startsWith('<')) {
            const json = JSON.parse(rawText);
            if (json.table && Array.isArray(json.table) && json.table.length > 0) {
              const loc = json.location || null;
              const dt = json.date || null;
              return {
                metadata: {
                  Location: loc,
                  Date: dt,
                  'Equipment No': json.equipmentNo || null,
                  'HOT Permit No': json.permitNo || null,
                },
                location: loc,
                date: dt,
                table: json.table,
                fileName,
                fileSize: buf.byteLength,
                fileType: 'doc',
                extractedAt: new Date().toISOString(),
              };
            }
          }
        }
      } catch (err) {
        console.warn('Server doc conversion notice:', err);
      }
    }

    try {
      buf = await convertDocBufferToDocxBuffer(buf, sofficeBin);
      format = 'docx';
    } catch {
      // Quietly fallback to direct binary text extraction if LibreOffice is not installed
      return extractDocBinaryFallback(buf, (input as File)?.name || 'document.doc');
    }
  }

  if (format !== 'docx') {
    throw new Error('Unrecognized file format: expected a .doc or .docx file (checked by file signature, not extension).');
  }

  const zip = await JSZip.loadAsync(buf);
  const docXmlEntry = zip.file('word/document.xml');
  if (!docXmlEntry) throw new Error('word/document.xml not found — is this a valid .docx?');
  const xml = await docXmlEntry.async('string');

  const doc = new DOMParser({
    onError: (level: string, msg: string) => {
      if (level === 'fatalError') throw new Error(msg);
    },
  }).parseFromString(xml, 'text/xml');

  const body = doc.getElementsByTagNameNS ? doc.getElementsByTagNameNS(W_NS, 'body')[0] : doc;
  const allFields = extractAllLabeledFields(body || doc);
  const metadata = pickFields(allFields, fields);

  let tblNodes: any[] = [];
  if (doc.getElementsByTagNameNS) {
    const nsTbls = doc.getElementsByTagNameNS(W_NS, 'tbl');
    if (nsTbls && nsTbls.length > 0) {
      for (let i = 0; i < nsTbls.length; i++) tblNodes.push(nsTbls[i]);
    }
  }
  if (tblNodes.length === 0 && doc.getElementsByTagName) {
    const tagTbls = doc.getElementsByTagName('w:tbl');
    if (tagTbls && tagTbls.length > 0) {
      for (let i = 0; i < tagTbls.length; i++) tblNodes.push(tagTbls[i]);
    }
  }

  let combinedRecords: WordTableRow[] = [];
  let sharedHeaders: string[] | null = null;

  for (const tblNode of tblNodes) {
    const grid = tableToGrid(tblNode);
    if (!grid.length) continue;

    const headers = grid[0];
    let dataRows = grid.slice(1);

    if (dedupeRepeatedHeaderRows) {
      const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
      const headerNormStr = headers.map(norm).join('|');
      dataRows = dataRows.filter((r) => {
        const rowNormStr = r.map(norm).join('|');
        if (rowNormStr === headerNormStr) return false;
        const firstCell = norm(r[0] || '');
        if (firstCell.includes('earthpitno') || firstCell.includes('slno') || firstCell.includes('earthpit') || firstCell.includes('description')) {
          const isHeaderLike = r.some(c => norm(c).includes('valueinohm') || norm(c).includes('externaldamage') || norm(c).includes('pitmarker'));
          if (isHeaderLike) return false;
        }
        return true;
      });
    }

    if (sharedHeaders === null || sharedHeaders.join('\u0001') === headers.join('\u0001')) {
      sharedHeaders = headers;
      for (const row of dataRows) {
        const record: WordTableRow = {};
        headers.forEach((h, i) => {
          const key = h && h.trim() ? h.trim() : `col_${i + 1}`;
          record[key] = row[i] !== undefined ? row[i] : '';
        });
        combinedRecords.push(record);
      }
    }
  }

  const fileName = (input as File).name || 'document.docx';
  const loc = metadata['Location'] ?? metadata['location'] ?? null;
  const dt = metadata['Date'] ?? metadata['date'] ?? null;
  const eq = metadata['Equipment No'] ?? metadata['Equipment'] ?? undefined;
  const pm = metadata['HOT Permit No'] ?? metadata['Permit No'] ?? undefined;

  return {
    metadata,
    location: loc,
    date: dt,
    equipmentNo: eq || undefined,
    permitNo: pm || undefined,
    year: extractYearFromDate(dt),
    table: combinedRecords,
    fileName,
    fileSize: buf.byteLength,
    fileType: 'docx',
    extractedAt: new Date().toISOString(),
  };
}
