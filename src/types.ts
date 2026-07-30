export const ALLOWED_LOCATIONS = [
  'Mangalore',
  'Neriya',
  'Hassan',
  'Devangonthi',
  'IP-1',
  'SV-01',
  'SV-02',
  'SV-03',
  'SV-04',
  'SV-05',
  'SV-06',
  'SV-07',
  'SV-08',
  'SV-09',
  'SV-10',
] as const;

export type AllowedLocation = (typeof ALLOWED_LOCATIONS)[number];

export function normalizeLocation(raw: string | null | undefined): string {
  if (!raw) return 'Mangalore';
  const clean = raw.trim();
  const exact = ALLOWED_LOCATIONS.find((loc) => loc.toLowerCase() === clean.toLowerCase());
  if (exact) return exact;

  const partial = ALLOWED_LOCATIONS.find((loc) => clean.toLowerCase().includes(loc.toLowerCase()));
  if (partial) return partial;

  return 'Mangalore';
}

export interface WordTableRow extends Record<string, string> {
  [key: string]: string;
}

export interface SheetExtractionResult {
  sheet: string;
  location: string | null;
  date: string | null;
  season?: string;
  year?: string;
  equipmentNo?: string;
  permitNo?: string;
  workDoneByName?: string;
  workDoneByDesignation?: string;
  reviewedByName?: string;
  reviewedByDesignation?: string;
  table: WordTableRow[];
}

export interface WordTableExtractionResult {
  metadata?: Record<string, string | null>;
  location: string | null;
  date: string | null;
  season?: string;
  year?: string;
  equipmentNo?: string;
  permitNo?: string;
  workDoneByName?: string;
  workDoneByDesignation?: string;
  reviewedByName?: string;
  reviewedByDesignation?: string;
  table: WordTableRow[];
  fileName?: string;
  fileSize?: number;
  fileType?: string;
  extractedAt?: string;
  warnings?: string[];
  sheet?: string;
  sheets?: SheetExtractionResult[];
  activeSheetIndex?: number;
}

export interface ExtractOptions {
  dedupeRepeatedHeaderRows?: boolean;
  sofficeBin?: string;
  useAiFallbackIfError?: boolean;
}

export type ExportFormat = 'xlsx' | 'csv' | 'json';

export interface ColumnMeta {
  key: string;
  label: string;
  visible: boolean;
  type: 'text' | 'number' | 'status';
}

