import {
  Document,
  Packer,
  Header,
  Table,
  TableRow,
  TableCell,
  Paragraph,
  TextRun,
  PageNumber,
  BorderStyle,
  WidthType,
  AlignmentType,
  VerticalAlign,
  TabStopType,
} from 'docx';

const FONT = 'Times New Roman';

export const TEMPLATE = {
  companyName: 'PETRONET MHB LTD',
  companySubtitle: '(Mangalore Bangalore Pipeline)',
  reportTitle: 'Maintenance Report/ Earth Pits',
  docNo: 'PMHBL/MAINT/ELE/12',
  revisionNo: '00',
  revisionDate: '25.09.2018',
  issueNo: '01',
  equipmentType: 'Earth Pits',
  equipmentName: 'Earthing/Grounding System',
  limitsText: 'Limits: LP < 5\u03a9, EP < 2\u03a9 and IP < 1\u03a9. Grid < 1\u03a9',
  remarks: '',
};

const thinBorder = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
const allBorders = {
  top: thinBorder,
  bottom: thinBorder,
  left: thinBorder,
  right: thinBorder,
};

function cellText(
  text: any,
  {
    bold = false,
    size = 22,
    align = AlignmentType.CENTER,
  }: {
    bold?: boolean;
    size?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
  } = {}
) {
  return new Paragraph({
    alignment: align,
    children: [
      new TextRun({ text: text == null ? '' : String(text), bold, size, font: FONT }),
    ],
  });
}

function fieldLine(label: string, value: any, { boldValue = false } = {}) {
  return new Paragraph({
    children: [
      new TextRun({ text: `${label}: `, bold: true, size: 22, font: FONT }),
      new TextRun({ text: value == null ? '' : String(value), bold: boldValue, size: 22, font: FONT }),
    ],
  });
}

function buildPageHeader(cfg: {
  companyName: string;
  companySubtitle: string;
  reportTitle: string;
  docNo: string;
  revisionNo: string;
  revisionDate: string;
  issueNo: string;
}) {
  const {
    companyName,
    companySubtitle,
    reportTitle,
    docNo,
    revisionNo,
    revisionDate,
    issueNo,
  } = cfg;

  const companyCellChildren = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: companyName, bold: true, size: 24, font: 'Arial' })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: companySubtitle, bold: true, size: 24, font: 'Arial' })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: reportTitle, bold: true, size: 20, font: 'Arial' })],
    }),
  ];

  const labelValueRow = (label: string, valueChildren: any) =>
    new TableRow({
      children: [
        new TableCell({
          width: { size: 1800, type: WidthType.DXA },
          borders: allBorders,
          verticalAlign: VerticalAlign.CENTER,
          children: [cellText(label, { size: 20, align: AlignmentType.LEFT })],
        }),
        new TableCell({
          width: { size: 2183, type: WidthType.DXA },
          borders: allBorders,
          verticalAlign: VerticalAlign.CENTER,
          children: [
            Array.isArray(valueChildren)
              ? new Paragraph({ alignment: AlignmentType.LEFT, children: valueChildren })
              : cellText(valueChildren, { size: 20, align: AlignmentType.LEFT }),
          ],
        }),
      ],
    });

  return new Table({
    width: { size: 10528, type: WidthType.DXA },
    columnWidths: [6545, 1800, 2183],
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 6545, type: WidthType.DXA },
            borders: allBorders,
            verticalAlign: VerticalAlign.CENTER,
            rowSpan: 4,
            children: companyCellChildren,
          }),
          new TableCell({
            width: { size: 1800, type: WidthType.DXA },
            borders: allBorders,
            verticalAlign: VerticalAlign.CENTER,
            children: [cellText('Doc. No.', { size: 20, align: AlignmentType.LEFT })],
          }),
          new TableCell({
            width: { size: 2183, type: WidthType.DXA },
            borders: allBorders,
            verticalAlign: VerticalAlign.CENTER,
            children: [cellText(docNo, { size: 20, align: AlignmentType.LEFT })],
          }),
        ],
      }),
      labelValueRow('Revision No / Date', `${revisionNo}  /  ${revisionDate}`),
      labelValueRow('Issue No.', issueNo),
      labelValueRow('Page', [
        new TextRun({ children: [PageNumber.CURRENT], size: 20, font: FONT }),
        new TextRun({ text: ' of ', size: 20, font: FONT }),
        new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 20, font: FONT }),
      ]),
    ],
  });
}

export const RESULT_COLUMNS = [
  { key: 'epNo', label: 'Earth Pit No.', width: 889 },
  { key: 'description', label: 'Description', width: 2693 },
  { key: 'epValue', label: 'EP. Value in ohm', width: 851 },
  { key: 'gridValue', label: 'Grid. Value in ohm', width: 850 },
  { key: 'externalDamage', label: 'Check for External Damages', width: 1276 },
  { key: 'pitMarkers', label: 'Check for availability of Pit Markers', width: 1559 },
  { key: 'continuity', label: 'Check continuity of Earthing conductors', width: 1134 },
  { key: 'remarks', label: 'Remarks', width: 1276 },
];

function buildResultsTable(pits: any[]) {
  const headerRow = new TableRow({
    tableHeader: true,
    children: RESULT_COLUMNS.map(
      (col) =>
        new TableCell({
          width: { size: col.width, type: WidthType.DXA },
          borders: allBorders,
          verticalAlign: VerticalAlign.CENTER,
          children: [cellText(col.label, { bold: true, size: 20 })],
        })
    ),
  });

  const dataRows = pits.map(
    (pit) =>
      new TableRow({
        cantSplit: true,
        children: RESULT_COLUMNS.map(
          (col) =>
            new TableCell({
              width: { size: col.width, type: WidthType.DXA },
              borders: allBorders,
              verticalAlign: VerticalAlign.CENTER,
              children: [cellText(pit[col.key], { size: 22 })],
            })
        ),
      })
  );

  return new Table({
    width: { size: 10528, type: WidthType.DXA },
    columnWidths: RESULT_COLUMNS.map((c) => c.width),
    rows: [headerRow, ...dataRows],
  });
}

function signOffLine(leftLabel: string, leftValue: string, rightLabel: string, rightValue: string) {
  return new Paragraph({
    tabStops: [{ type: TabStopType.LEFT, position: 5500 }],
    children: [
      new TextRun({ text: `${leftLabel}: ${leftValue || ''}`, size: 22, font: FONT }),
      new TextRun({ text: '\t', size: 22, font: FONT }),
      new TextRun({ text: `${rightLabel}: ${rightValue || ''}`, size: 22, font: FONT }),
    ],
  });
}

export interface DocxPitReportData {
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

export async function generateEarthPitReportDocx(data: DocxPitReportData, filename?: string): Promise<Blob> {
  const {
    companyName,
    companySubtitle,
    reportTitle,
    docNo,
    revisionNo,
    revisionDate,
    issueNo,
    equipmentType,
    equipmentName,
    limitsText,
    remarks,
  } = TEMPLATE;

  const {
    location = '',
    dates = [],
    equipmentNo = '',
    hotPermitNo = '',
    hotPermitDate = '',
    frequency = '',
    pits = [],
    workDoneBy = {},
    reviewedBy = {},
  } = data;

  const dateStr = Array.isArray(dates) ? dates.filter(Boolean).join(', ') : (dates || '');

  const pageHeader = new Header({
    children: [
      buildPageHeader({
        companyName,
        companySubtitle,
        reportTitle,
        docNo,
        revisionNo,
        revisionDate,
        issueNo,
      }),
    ],
  });

  const bodyChildren = [
    fieldLine('Location', location, { boldValue: true }),
    fieldLine('Date', dateStr),
    fieldLine('Equipment', equipmentType),
    fieldLine('Equipment', equipmentName, { boldValue: true }),
    fieldLine('Equipment No', equipmentNo),
    fieldLine('HOT Permit No', `${hotPermitNo}${hotPermitDate ? ', ' + hotPermitDate : ''}`),
    new Paragraph({
      children: [
        new TextRun({ text: 'Frequency: ', bold: true, size: 22, font: FONT }),
        new TextRun({ text: frequency, bold: true, size: 22, font: FONT }),
      ],
    }),
    new Paragraph({ children: [] }),
    buildResultsTable(pits),
    new Paragraph({ children: [] }),
    new Paragraph({
      children: [new TextRun({ text: limitsText, size: 22, font: FONT })],
    }),
    new Paragraph({ children: [] }),
    new Paragraph({
      children: [new TextRun({ text: 'Remarks if any:', size: 22, font: FONT })],
    }),
    new Paragraph({
      border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000' } },
      children: [new TextRun({ text: remarks || '\u00A0'.repeat(100), size: 22, font: FONT })],
    }),
    new Paragraph({ children: [] }),
    signOffLine('Work done by', '', 'Reviewed by', ''),
    signOffLine('Name', workDoneBy.name || '', 'Name', reviewedBy.name || ''),
    signOffLine('Designation', workDoneBy.designation || '', 'Designation', reviewedBy.designation || ''),
  ];

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 }, // A4
            margin: { top: 720, bottom: 576, left: 1152, right: 479, header: 648, footer: 0 },
          },
        },
        headers: { default: pageHeader },
        children: bodyChildren,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);

  if (filename && typeof window !== 'undefined') {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return blob;
}
