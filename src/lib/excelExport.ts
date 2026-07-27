import * as XLSX from 'xlsx';
import { WordTableExtractionResult, WordTableRow, SheetExtractionResult } from '../types';

export interface ExportOptions {
  includeMetadataBlock?: boolean;
  sheetName?: string;
  customFilename?: string;
}

/**
 * Clean & format filename
 */
export function getExportFilename(result: WordTableExtractionResult, extension: string, customName?: string): string {
  if (customName && customName.trim()) {
    const clean = customName.trim().replace(/[\/\\?%*:|"<>]/g, '_');
    return clean.endsWith(`.${extension}`) ? clean : `${clean}.${extension}`;
  }

  const loc = result.location ? result.location.replace(/\s+/g, '_') : 'Document';
  const timestamp = new Date().toISOString().slice(0, 10);
  return `${loc}_Table_Data_${timestamp}.${extension}`;
}

/**
 * Export to Excel (.xlsx) with styled metadata header and table rows for all sheets
 */
export function exportToExcel(result: WordTableExtractionResult, options: ExportOptions = {}) {
  const { includeMetadataBlock = true, customFilename } = options;

  const wb = XLSX.utils.book_new();

  const sheetsToExport: SheetExtractionResult[] =
    result.sheets && result.sheets.length > 0
      ? result.sheets
      : [
          {
            sheet: result.sheet || 'Earthing Data',
            location: result.location,
            date: result.date,
            table: result.table,
          },
        ];

  for (const sheetObj of sheetsToExport) {
    const headers = sheetObj.table.length > 0 ? Object.keys(sheetObj.table[0]) : [];
    const sheetData: any[][] = [];

    if (includeMetadataBlock) {
      sheetData.push(['REPORT METADATA SUMMARY']);
      sheetData.push(['Location:', sheetObj.location || 'N/A']);
      sheetData.push(['Date:', sheetObj.date || 'N/A']);
      const yr = sheetObj.year || result.year;
      if (yr) {
        sheetData.push(['Year:', yr]);
      }
      if (sheetObj.season || result.season) {
        sheetData.push(['Season:', sheetObj.season || result.season]);
      }
      if (sheetObj.equipmentNo || result.equipmentNo) {
        sheetData.push(['Equipment No:', sheetObj.equipmentNo || result.equipmentNo]);
      }
      if (sheetObj.permitNo || result.permitNo) {
        sheetData.push(['Permit No:', sheetObj.permitNo || result.permitNo]);
      }
      const wName = sheetObj.workDoneByName || result.workDoneByName;
      const wDesig = sheetObj.workDoneByDesignation || result.workDoneByDesignation;
      if (wName || wDesig) {
        sheetData.push(['Work Done By:', `Name: ${wName || 'N/A'}, Designation: ${wDesig || 'N/A'}`]);
      }
      const rName = sheetObj.reviewedByName || result.reviewedByName;
      const rDesig = sheetObj.reviewedByDesignation || result.reviewedByDesignation;
      if (rName || rDesig) {
        sheetData.push(['Reviewed By:', `Name: ${rName || 'N/A'}, Designation: ${rDesig || 'N/A'}`]);
      }
      sheetData.push(['Sheet Name:', sheetObj.sheet]);
      sheetData.push(['Total Records:', sheetObj.table.length]);
      if (result.fileName) {
        sheetData.push(['Source File:', result.fileName]);
      }
      sheetData.push([]); // Blank row
    }

    // Add Table Headers
    if (headers.length > 0) {
      sheetData.push(headers);
    }

    // Add Table Data Rows
    for (const row of sheetObj.table) {
      const rowValues = headers.map((h) => {
        const val = row[h] ?? '';
        if (val !== '' && !isNaN(Number(val)) && val.trim() !== '-') {
          return Number(val);
        }
        return val;
      });
      sheetData.push(rowValues);
    }

    const ws = XLSX.utils.aoa_to_sheet(sheetData);

    // Set column widths
    const colWidths = headers.map((h) => {
      let maxLen = h.length;
      for (const r of sheetObj.table) {
        const val = String(r[h] || '');
        if (val.length > maxLen) maxLen = val.length;
      }
      return { wch: Math.max(maxLen + 3, 12) };
    });

    ws['!cols'] = colWidths;

    // Clean sheet name (SheetJS limits sheet name length to 31 chars)
    const safeSheetName = (sheetObj.sheet || 'Sheet').slice(0, 31).replace(/[:\\\/\?\*\[\]]/g, '_');
    XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
  }

  // Summary sheet for overall document
  const totalRows = sheetsToExport.reduce((acc, s) => acc + s.table.length, 0);
  const summaryData = [
    ['Metric', 'Value'],
    ['Source File Name', result.fileName || 'N/A'],
    ['Total Sheets Extracted', sheetsToExport.length],
    ['Total Table Rows Across Sheets', totalRows],
    ['Extraction Timestamp', result.extractedAt ? new Date(result.extractedAt).toLocaleString() : new Date().toLocaleString()],
  ];

  sheetsToExport.forEach((s, idx) => {
    summaryData.push([]);
    summaryData.push([`Sheet ${idx + 1}: ${s.sheet}`]);
    summaryData.push(['Location', s.location || 'N/A']);
    summaryData.push(['Date', s.date || 'N/A']);
    summaryData.push(['Row Count', s.table.length]);
  });

  const summaryWs = XLSX.utils.aoa_to_sheet(summaryData);
  summaryWs['!cols'] = [{ wch: 30 }, { wch: 45 }];
  XLSX.utils.book_append_sheet(wb, summaryWs, 'Summary & Index');

  const filename = getExportFilename(result, 'xlsx', customFilename);
  XLSX.writeFile(wb, filename);
}

/**
 * Export to CSV format
 */
export function exportToCsv(result: WordTableExtractionResult, options: ExportOptions = {}) {
  const { includeMetadataBlock = true, customFilename } = options;

  const sheetsToExport: SheetExtractionResult[] =
    result.sheets && result.sheets.length > 0
      ? result.sheets
      : [
          {
            sheet: result.sheet || 'Sheet1',
            location: result.location,
            date: result.date,
            table: result.table,
          },
        ];

  const lines: string[] = [];

  for (const sheetObj of sheetsToExport) {
    if (sheetsToExport.length > 1) {
      lines.push(`"=== SHEET: ${sheetObj.sheet} ==="`);
    }

    if (includeMetadataBlock) {
      lines.push(`"# Location: ${sheetObj.location || ''}"`);
      lines.push(`"# Date: ${sheetObj.date || ''}"`);
      if (sheetObj.year || result.year) lines.push(`"# Year: ${sheetObj.year || result.year}"`);
      if (sheetObj.season || result.season) lines.push(`"# Season: ${sheetObj.season || result.season}"`);
      if (sheetObj.equipmentNo || result.equipmentNo) lines.push(`"# Equipment No: ${sheetObj.equipmentNo || result.equipmentNo}"`);
      if (sheetObj.permitNo || result.permitNo) lines.push(`"# Permit No: ${sheetObj.permitNo || result.permitNo}"`);
      if (sheetObj.workDoneByName || result.workDoneByName || sheetObj.workDoneByDesignation || result.workDoneByDesignation) {
        lines.push(`"# Work Done By: Name: ${sheetObj.workDoneByName || result.workDoneByName || ''}, Designation: ${sheetObj.workDoneByDesignation || result.workDoneByDesignation || ''}"`);
      }
      if (sheetObj.reviewedByName || result.reviewedByName || sheetObj.reviewedByDesignation || result.reviewedByDesignation) {
        lines.push(`"# Reviewed By: Name: ${sheetObj.reviewedByName || result.reviewedByName || ''}, Designation: ${sheetObj.reviewedByDesignation || result.reviewedByDesignation || ''}"`);
      }
      lines.push(`"# Total Records: ${sheetObj.table.length}"`);
      lines.push('');
    }

    const headers = sheetObj.table.length > 0 ? Object.keys(sheetObj.table[0]) : [];

    if (headers.length > 0) {
      lines.push(headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(','));
    }

    for (const row of sheetObj.table) {
      const rowStr = headers
        .map((h) => {
          const val = String(row[h] ?? '');
          return `"${val.replace(/"/g, '""')}"`;
        })
        .join(',');
      lines.push(rowStr);
    }

    lines.push(''); // Blank row between sheets
  }

  const csvContent = lines.join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', getExportFilename(result, 'csv', customFilename));
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Export to JSON matching the exact sample result structure requested by the user
 */
export function exportToJson(result: WordTableExtractionResult, options: ExportOptions = {}) {
  let jsonOutput: any;

  if (result.sheets && result.sheets.length > 0) {
    jsonOutput = result.sheets.map((s) => ({
      sheet: s.sheet,
      location: s.location,
      date: s.date,
      season: s.season || result.season,
      year: s.year || result.year,
      equipmentNo: s.equipmentNo || result.equipmentNo,
      permitNo: s.permitNo || result.permitNo,
      workDoneByName: s.workDoneByName || result.workDoneByName,
      workDoneByDesignation: s.workDoneByDesignation || result.workDoneByDesignation,
      reviewedByName: s.reviewedByName || result.reviewedByName,
      reviewedByDesignation: s.reviewedByDesignation || result.reviewedByDesignation,
      table: s.table,
    }));
  } else {
    jsonOutput = {
      location: result.location,
      date: result.date,
      season: result.season,
      year: result.year,
      equipmentNo: result.equipmentNo,
      permitNo: result.permitNo,
      workDoneByName: result.workDoneByName,
      workDoneByDesignation: result.workDoneByDesignation,
      reviewedByName: result.reviewedByName,
      reviewedByDesignation: result.reviewedByDesignation,
      table: result.table,
    };
  }

  const jsonStr = JSON.stringify(jsonOutput, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', getExportFilename(result, 'json', options.customFilename));
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

