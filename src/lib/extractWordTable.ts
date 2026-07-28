/**
 * extractWordTable.ts
 *
 * Extract the data table from a .doc / .docx file, plus only its
 * "Location" and "Date" metadata fields (other labeled fields in the
 * document, e.g. Equipment/Permit No, are intentionally ignored).
 *
 * Input:  a File, Blob, or ArrayBuffer (works with an <input type="file">
 *         in the browser, a Node Buffer/Uint8Array, or raw bytes).
 * Output: { location, date, table } — table is an array of row objects
 *         keyed by the document's own table header.
 */

import JSZip from 'jszip';
import { DOMParser } from '@xmldom/xmldom';
import { WordTableExtractionResult, ExtractOptions, WordTableRow } from '../types';
import { extractYearFromDate } from '../components/MetadataHeader';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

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
    if (child.nodeType === 1 && (child.localName === localName || child.nodeName === localName || child.nodeName === `w:${localName}`)) {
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
  const val = gridSpan.getAttributeNS ? gridSpan.getAttributeNS(W_NS, 'val') : gridSpan.getAttribute('w:val') || gridSpan.getAttribute('val');
  const n = parseInt(val || '1', 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function getVMerge(tcNode: any): 'restart' | 'continue' | null {
  const tcPr = firstChildElement(tcNode, 'tcPr');
  if (!tcPr) return null;
  const vMerge = firstChildElement(tcPr, 'vMerge');
  if (!vMerge) return null;
  const val = vMerge.getAttributeNS ? vMerge.getAttributeNS(W_NS, 'val') : vMerge.getAttribute('w:val') || vMerge.getAttribute('val');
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

/** Scans the document body's top-level paragraphs (outside any table) for
 *  "Location: ..." and "Date: ..." labeled lines. Only the first match of
 *  each is kept — other labels present in the document are ignored. */
function extractLocationAndDate(docOrBody: any): { location: string | null; date: string | null } {
  let location: string | null = null;
  let date: string | null = null;

  const nodes: any[] = [];
  if (docOrBody.getElementsByTagNameNS) {
    const nsP = docOrBody.getElementsByTagNameNS(W_NS, 'p');
    for (let i = 0; i < nsP.length; i++) nodes.push(nsP[i]);
  }
  if (nodes.length === 0 && docOrBody.getElementsByTagName) {
    const tagP = docOrBody.getElementsByTagName('w:p');
    for (let i = 0; i < tagP.length; i++) nodes.push(tagP[i]);
  }
  if (nodes.length === 0 && docOrBody.childNodes) {
    for (const child of Array.from(docOrBody.childNodes || []) as any[]) {
      if (child.nodeType === 1 && (child.localName === 'p' || child.nodeName === 'w:p')) {
        nodes.push(child);
      }
    }
  }

  for (const p of nodes) {
    const text = paragraphText(p);
    if (!text) continue;

    if (location === null) {
      const m = text.match(/(?:inspection\s+|site\s+)?location\s*[:\-\=]?\s*([A-Za-z0-9_\-\s\(\)]+)/i);
      if (m && m[1].trim() && !m[1].toLowerCase().includes('date') && !m[1].toLowerCase().includes('inspection')) {
        location = m[1].trim();
      }
    }
    if (date === null) {
      const m = text.match(/(?:date\s*\(?s?\)?|date\s+of\s+inspection)\s*[:\-\=]?\s*([0-9\.,/\-\s\&\w]+)/i);
      if (m && m[1].trim() && /\d/.test(m[1])) {
        date = m[1].trim();
      }
    }
    if (location !== null && date !== null) break;
  }

  return { location, date };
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
  if (locMatch && locMatch[1].trim() && !locMatch[1].toLowerCase().includes('date') && !locMatch[1].toLowerCase().includes('inspection')) {
    location = locMatch[1].trim();
  }

  let date: string | null = null;
  const dateMatch = text.match(/(?:date\s*\(?s?\)?|date\s+of\s+inspection)\s*[:\-\=]?\s*([0-9\.,/\-\s\&\w]+)/i);
  if (dateMatch && dateMatch[1].trim() && /\d/.test(dateMatch[1])) {
    date = dateMatch[1].trim();
  }

  const table = parseTextFallbackTableSegments(text);

  return {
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
  const { dedupeRepeatedHeaderRows = true, sofficeBin = 'soffice' } = options;

  let buf = await toArrayBuffer(input);
  let format = detectFormat(buf);

  if (format === 'doc') {
    // If running in browser and soffice isn't available, check if server API endpoint is available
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
              return {
                location: json.location || null,
                date: json.date || null,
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
      // Quietly fallback to direct binary text extraction if LibreOffice / soffice is not installed
      const fallbackResult = extractDocBinaryFallback(buf, (input as File)?.name || 'document.doc');
      return fallbackResult;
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
  let { location, date } = extractLocationAndDate(body || doc);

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

    // Check if table contains metadata
    grid.forEach((row) => {
      row.forEach((cell, colIdx) => {
        const text = cell.trim();
        if (/^location\s*[:\-\=]?/i.test(text) && colIdx + 1 < row.length) {
          if (!location) {
            const val = row[colIdx + 1].trim();
            if (val) location = val;
          }
        }
        if (/^date\s*[:\-\=]?/i.test(text) && colIdx + 1 < row.length) {
          if (!date) {
            const val = row[colIdx + 1].trim();
            if (val) date = val;
          }
        }
      });
    });

    // Skip small metadata title tables (e.g. 1-2 rows & 1-2 cols)
    if (grid.length <= 2 && grid[0].length <= 2) {
      continue;
    }

    const headers = grid[0];
    let dataRows = grid.slice(1);

    if (dedupeRepeatedHeaderRows) {
      const headerKey = headers.join('\u0001');
      dataRows = dataRows.filter((r) => r.join('\u0001') !== headerKey);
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

  return {
    location,
    date,
    year: extractYearFromDate(date),
    table: combinedRecords,
    fileName,
    fileSize: buf.byteLength,
    fileType: 'docx',
    extractedAt: new Date().toISOString(),
  };
}
