import ExcelJS from 'exceljs';

export const TEMPLATE = {
  companyName: "PETRONET MHB LTD",
  companySubtitle: "(Mangalore Bangalore Pipeline)",
  reportTitle: "Maintenance Report/ Earth Pits",
  docNo: "PMHBL/MAINT/ELE/12",
  revisionNo: "00",
  revisionDate: "25.09.2018",
  issueNo: "01",
  equipmentType: "Earth Pits",
  equipmentName: "Earthing/Grounding System",
  limitsText: "Limits: LP < 5\u03a9, EP < 2\u03a9 and IP < 1\u03a9. Grid < 1\u03a9",
  remarks: "",
};

const BODY_FONT = "Times New Roman";
const HEAD_FONT = "Arial";

export const RESULT_COLUMNS = [
  { key: "epNo", label: "Earth Pit No.", width: 12 },
  { key: "description", label: "Description", width: 34 },
  { key: "epValue", label: "EP. Value in ohm", width: 12 },
  { key: "gridValue", label: "Grid. Value in ohm", width: 12 },
  { key: "externalDamage", label: "Check for External Damages", width: 16 },
  { key: "pitMarkers", label: "Check for availability of Pit Markers", width: 18 },
  { key: "continuity", label: "Check continuity of Earthing conductors", width: 18 },
  { key: "remarks", label: "Remarks", width: 16 },
];

const THIN: ExcelJS.BorderStyle = "thin";
const BOX: Partial<ExcelJS.Borders> = {
  top: { style: THIN, color: { argb: "FF000000" } },
  bottom: { style: THIN, color: { argb: "FF000000" } },
  left: { style: THIN, color: { argb: "FF000000" } },
  right: { style: THIN, color: { argb: "FF000000" } },
};

function styleMerged(
  ws: ExcelJS.Worksheet,
  range: string,
  value: string,
  {
    bold = false,
    size = 11,
    font = BODY_FONT,
    align = "left",
    fill = false,
    border = false,
  }: {
    bold?: boolean;
    size?: number;
    font?: string;
    align?: 'left' | 'center' | 'right' | 'justify';
    fill?: boolean;
    border?: boolean;
  } = {}
) {
  ws.mergeCells(range);
  const startCellName = range.split(":")[0];
  const anchor = ws.getCell(startCellName);
  anchor.value = value;
  anchor.font = { name: font, bold, size };
  anchor.alignment = { horizontal: align, vertical: "middle", wrapText: true };
  if (fill) {
    anchor.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9D9D9" } };
  }
  if (border) {
    const [start, end] = range.split(":");
    const startCell = ws.getCell(start);
    const endCell = ws.getCell(end);
    const startCol = Number(startCell.col);
    const endCol = Number(endCell.col);
    const startRow = Number(startCell.row);
    const endRow = Number(endCell.row);
    for (let r = startRow; r <= endRow; r++) {
      for (let c = startCol; c <= endCol; c++) {
        ws.getCell(r, c).border = BOX;
      }
    }
  }
}

export interface PitReportData {
  location?: string;
  dates?: string[] | string;
  equipmentNo?: string;
  hotPermitNo?: string;
  hotPermitDate?: string;
  frequency?: string;
  pits?: Array<{
    epNo?: string | null;
    description?: string | null;
    epValue?: string | number | null;
    gridValue?: string | number | null;
    externalDamage?: string | null;
    pitMarkers?: string | null;
    continuity?: string | null;
    remarks?: string | null;
  }>;
  workDoneBy?: { name?: string; designation?: string };
  reviewedBy?: { name?: string; designation?: string };
}

/**
 * Generates Earth Pit Maintenance Report in ExcelJS format matching exact specification
 */
export async function generateEarthPitReportXlsx(data: PitReportData, filename?: string): Promise<Blob> {
  const t = TEMPLATE;
  const {
    location = "",
    dates = [],
    equipmentNo = "",
    hotPermitNo = "",
    hotPermitDate = "",
    frequency = "Half-Yearly",
    pits = [],
    workDoneBy = {},
    reviewedBy = {},
  } = data;

  const dateStr = Array.isArray(dates) ? dates.filter(Boolean).join(", ") : (dates || "");

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Earth Pit Report");

  const nCols = RESULT_COLUMNS.length; // 8 -> columns A..H
  RESULT_COLUMNS.forEach((col, i) => {
    ws.getColumn(i + 1).width = col.width;
  });
  const lastColLetter = String.fromCharCode("A".charCodeAt(0) + nCols - 1);

  // --- Letterhead / doc-control block (rows 1-3) ------------------------
  styleMerged(ws, "A1:E1", t.companyName, { bold: true, size: 14, font: HEAD_FONT, align: "center", border: true });
  styleMerged(ws, "F1:F1", "Doc. No.", { bold: true, font: HEAD_FONT, border: true });
  styleMerged(ws, `G1:${lastColLetter}1`, t.docNo, { border: true });

  styleMerged(ws, "A2:E2", t.companySubtitle, { bold: true, size: 12, font: HEAD_FONT, align: "center", border: true });
  styleMerged(ws, "F2:F2", "Revision No / Date", { bold: true, font: HEAD_FONT, border: true });
  styleMerged(ws, `G2:${lastColLetter}2`, `${t.revisionNo}  /  ${t.revisionDate}`, { border: true });

  styleMerged(ws, "A3:E3", t.reportTitle, { bold: true, size: 12, font: HEAD_FONT, align: "center", border: true });
  styleMerged(ws, "F3:F3", "Issue No.", { bold: true, font: HEAD_FONT, border: true });
  styleMerged(ws, `G3:${lastColLetter}3`, t.issueNo, { border: true });

  ws.getRow(1).height = 20;
  ws.getRow(2).height = 18;
  ws.getRow(3).height = 18;

  // --- Field block (rows 5-11) -------------------------------------------
  function fieldRow(row: number, label: string, value: string) {
    ws.mergeCells(row, 1, row, nCols);
    const cell = ws.getCell(row, 1);
    cell.value = `${label}: ${value}`;
    cell.font = { name: BODY_FONT, bold: true, size: 11 };
    cell.alignment = { horizontal: "left", vertical: "middle" };
  }

  fieldRow(5, "Location", location);
  fieldRow(6, "Date", dateStr);
  fieldRow(7, "Equipment", t.equipmentType);
  fieldRow(8, "Equipment", t.equipmentName);
  fieldRow(9, "Equipment No", equipmentNo);
  const permit = `${hotPermitNo}${hotPermitDate ? ", " + hotPermitDate : ""}`;
  fieldRow(10, "HOT Permit No", permit);
  fieldRow(11, "Frequency", frequency);

  // --- Results table ------------------------------------------------------
  const headerRow = 13;
  RESULT_COLUMNS.forEach((col, i) => {
    const cell = ws.getCell(headerRow, i + 1);
    cell.value = col.label;
    cell.font = { name: BODY_FONT, bold: true, size: 10 };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9D9D9" } };
    cell.border = BOX;
  });
  ws.getRow(headerRow).height = 30;

  const firstDataRow = headerRow + 1;
  pits.forEach((pit: any, idx: number) => {
    const r = firstDataRow + idx;
    RESULT_COLUMNS.forEach((col, i) => {
      const cell = ws.getCell(r, i + 1);
      const val = pit[col.key];
      cell.value = val != null ? String(val) : "";
      cell.font = { name: BODY_FONT, size: 11 };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = BOX;
    });
  });

  const lastDataRow = pits.length ? firstDataRow + pits.length - 1 : firstDataRow - 1;

  // --- Footer: limits / remarks / sign-off ---------------------------------
  let row = lastDataRow + 2;
  ws.mergeCells(row, 1, row, nCols);
  ws.getCell(row, 1).value = t.limitsText;
  ws.getCell(row, 1).font = { name: BODY_FONT, size: 11 };

  row += 2;
  ws.mergeCells(row, 1, row, nCols);
  ws.getCell(row, 1).value = "Remarks if any:";
  ws.getCell(row, 1).font = { name: BODY_FONT, size: 11 };

  row += 1;
  ws.mergeCells(row, 1, row, nCols);
  ws.getCell(row, 1).value = t.remarks;
  ws.getCell(row, 1).font = { name: BODY_FONT, size: 11 };
  for (let c = 1; c <= nCols; c++) {
    ws.getCell(row, c).border = { bottom: { style: THIN, color: { argb: "FF000000" } } };
  }

  row += 2;
  const half = Math.floor(nCols / 2); // columns A-D vs E-H
  ws.mergeCells(row, 1, row, half);
  ws.getCell(row, 1).value = "Work done by:";
  ws.getCell(row, 1).font = { name: BODY_FONT, size: 11 };
  ws.mergeCells(row, half + 1, row, nCols);
  ws.getCell(row, half + 1).value = "Reviewed by:";
  ws.getCell(row, half + 1).font = { name: BODY_FONT, size: 11 };

  row += 1;
  ws.mergeCells(row, 1, row, half);
  ws.getCell(row, 1).value = `Name: ${workDoneBy.name || ""}`;
  ws.getCell(row, 1).font = { name: BODY_FONT, size: 11 };
  ws.mergeCells(row, half + 1, row, nCols);
  ws.getCell(row, half + 1).value = `Name: ${reviewedBy.name || ""}`;
  ws.getCell(row, half + 1).font = { name: BODY_FONT, size: 11 };

  row += 1;
  ws.mergeCells(row, 1, row, half);
  ws.getCell(row, 1).value = `Designation: ${workDoneBy.designation || ""}`;
  ws.getCell(row, 1).font = { name: BODY_FONT, size: 11 };
  ws.mergeCells(row, half + 1, row, nCols);
  ws.getCell(row, half + 1).value = `Designation: ${reviewedBy.designation || ""}`;
  ws.getCell(row, half + 1).font = { name: BODY_FONT, size: 11 };

  // --- Print setup: repeat rows 1-13
  ws.pageSetup.printTitlesRow = `1:${headerRow}`;
  ws.views = [{ state: "frozen", ySplit: firstDataRow - 1 }];
  ws.pageSetup.orientation = "landscape";
  ws.pageSetup.fitToPage = true;
  ws.pageSetup.fitToWidth = 1;
  ws.pageSetup.fitToHeight = 0;

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

  if (filename && typeof window !== "undefined") {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return blob;
}
