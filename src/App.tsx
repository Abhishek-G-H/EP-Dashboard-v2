import React, { useState } from 'react';
import { Navbar } from './components/Navbar';
import { FileUpload } from './components/FileUpload';
import { MetadataHeader } from './components/MetadataHeader';
import { TableEditor } from './components/TableEditor';
import { ExportModal } from './components/ExportModal';
import { RawJsonView } from './components/RawJsonView';
import { DbComparisonView } from './components/DbComparisonView';
import { DbCrudView } from './components/DbCrudView';
import { SAMPLE_EARTHING_REPORT } from './lib/sampleData';
import { WordTableExtractionResult, WordTableRow } from './types';
import {
  FileSpreadsheet,
  Download,
  Table,
  FileText,
  Layers,
  Database,
  Loader2,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState<'extractor' | 'db' | 'crud'>('extractor');
  // Start with sample data pre-loaded for instant interactive experience
  const [currentResult, setCurrentResult] = useState<WordTableExtractionResult | null>(
    SAMPLE_EARTHING_REPORT
  );
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [isSavingDb, setIsSavingDb] = useState<boolean>(false);
  const [dbSaveStatus, setDbSaveStatus] = useState<{
    type: 'success' | 'error' | null;
    message: string;
    count?: number;
  } | null>(null);

  const handleExtractionSuccess = (result: WordTableExtractionResult) => {
    setCurrentResult(result);
    setSearchTerm('');
    setDbSaveStatus(null);
  };

  const handleLoadSample = () => {
    setCurrentResult(SAMPLE_EARTHING_REPORT);
    setSearchTerm('');
    setDbSaveStatus(null);
  };

  const handleClear = () => {
    setCurrentResult(null);
    setSearchTerm('');
    setDbSaveStatus(null);
  };

  const handleSelectSheet = (sheetIndex: number) => {
    if (!currentResult || !currentResult.sheets || !currentResult.sheets[sheetIndex]) return;
    const targetSheet = currentResult.sheets[sheetIndex];
    setCurrentResult({
      ...currentResult,
      sheet: targetSheet.sheet,
      location: targetSheet.location || '',
      date: targetSheet.date || '',
      season: targetSheet.season || '',
      year: targetSheet.year || '',
      equipmentNo: targetSheet.equipmentNo || '',
      permitNo: targetSheet.permitNo || '',
      workDoneByName: targetSheet.workDoneByName || '',
      workDoneByDesignation: targetSheet.workDoneByDesignation || '',
      reviewedByName: targetSheet.reviewedByName || '',
      reviewedByDesignation: targetSheet.reviewedByDesignation || '',
      table: targetSheet.table,
      activeSheetIndex: sheetIndex,
    });
  };

  const handleUpdateMetadata = (
    location: string,
    date: string,
    season?: string,
    equipmentNo?: string,
    permitNo?: string,
    workDoneByName?: string,
    workDoneByDesignation?: string,
    reviewedByName?: string,
    reviewedByDesignation?: string,
    year?: string
  ) => {
    if (!currentResult) return;

    // Clear any previous error/warning banner when header metadata is updated
    setDbSaveStatus(null);

    let updatedSheets = currentResult.sheets;
    if (updatedSheets && updatedSheets.length > 0) {
      const activeIdx = currentResult.activeSheetIndex !== undefined ? currentResult.activeSheetIndex : 0;
      updatedSheets = [...updatedSheets];
      updatedSheets[activeIdx] = {
        ...updatedSheets[activeIdx],
        location,
        date,
        season,
        year,
        equipmentNo,
        permitNo,
        workDoneByName,
        workDoneByDesignation,
        reviewedByName,
        reviewedByDesignation,
      };
    }

    setCurrentResult({
      ...currentResult,
      location,
      date,
      season,
      year,
      equipmentNo,
      permitNo,
      workDoneByName,
      workDoneByDesignation,
      reviewedByName,
      reviewedByDesignation,
      sheets: updatedSheets,
    });
  };

  const handleUpdateRows = (newRows: WordTableRow[]) => {
    if (!currentResult) return;

    let updatedSheets = currentResult.sheets;
    if (updatedSheets && currentResult.activeSheetIndex !== undefined && updatedSheets[currentResult.activeSheetIndex]) {
      updatedSheets = [...updatedSheets];
      updatedSheets[currentResult.activeSheetIndex] = {
        ...updatedSheets[currentResult.activeSheetIndex],
        table: newRows,
      };
    }

    setCurrentResult({
      ...currentResult,
      table: newRows,
      sheets: updatedSheets,
    });
  };

  const handleSaveToDatabase = async () => {
    if (!currentResult) return;

    const topYear = currentResult.year || (currentResult.date ? currentResult.date.match(/\b(19\d\d|20\d\d)\b/)?.[1] : '');
    const topLoc = currentResult.location || '';
    const topSeason = currentResult.season || '';

    const sheetsToSave =
      currentResult.sheets && currentResult.sheets.length > 0
        ? currentResult.sheets
        : [
            {
              sheet: currentResult.sheet || 'Sheet1',
              table: currentResult.table,
              location: currentResult.location,
              date: currentResult.date,
              season: currentResult.season,
              year: currentResult.year,
              equipmentNo: currentResult.equipmentNo,
              permitNo: currentResult.permitNo,
              workDoneByName: currentResult.workDoneByName,
              workDoneByDesignation: currentResult.workDoneByDesignation,
              reviewedByName: currentResult.reviewedByName,
              reviewedByDesignation: currentResult.reviewedByDesignation,
            },
          ];

    // Validate mandatory fields across all sheets using sheet-level or top-level metadata fallback
    for (const s of sheetsToSave) {
      const sheetYear = (s.year || topYear || '').trim();
      const sheetLoc = (s.location || topLoc || '').trim();
      const sheetSeason = (s.season || topSeason || '').trim();

      if (!sheetYear || !sheetLoc || !sheetSeason || sheetYear.includes('-- Select')) {
        setDbSaveStatus({
          type: 'error',
          message:
            'Mandatory fields missing! Please ensure Year, Location, and Monsoon Season are selected in the header metadata before saving to database.',
        });
        return;
      }

      // Sync resolved mandatory metadata onto the sheet object
      s.year = sheetYear;
      s.location = sheetLoc;
      s.season = sheetSeason;
    }

    function formatStringOrNull(val: any): string | null {
      if (val === null || val === undefined) return null;
      const str = String(val).trim();
      return str === '' || str === '-' ? null : str;
    }

    function extractNumeric(val: any): number | null {
      if (val === null || val === undefined || val === '') return null;
      const str = String(val).replace(/[^0-9.-]/g, '');
      const num = parseFloat(str);
      return isNaN(num) ? null : num;
    }

    function getFieldValueByRegex(
      rowObj: Record<string, any>,
      regexes: RegExp[],
      excludeRegex?: RegExp
    ): any {
      for (const rx of regexes) {
        for (const key of Object.keys(rowObj)) {
          if (excludeRegex && excludeRegex.test(key)) continue;
          if (rx.test(key)) {
            const val = rowObj[key];
            if (val !== undefined && val !== null && val !== '') {
              return val;
            }
          }
        }
      }
      return null;
    }

    const formattedRecords: any[] = [];
    for (const s of sheetsToSave) {
      const sheetYear = s.year || currentResult.year || '';
      const sheetLoc = s.location || currentResult.location || 'Mangalore';
      const sheetSeason = s.season || currentResult.season || 'Pre Mansoon';

      for (let idx = 0; idx < s.table.length; idx++) {
        const row = s.table[idx];
        const earthPitNo =
          row['earthPitNo'] ||
          row['Earth Pit No.'] ||
          row['Earth Pit No'] ||
          row['Earth Pit #'] ||
          row['Sl. No.'] ||
          row['Sl No'] ||
          row['ID'] ||
          `EP-${idx + 1}`;

        // Flexible extraction for EP Value
        const rawEp =
          row['epValue'] ??
          row['EP. Value in ohm'] ??
          row['EP Value in ohm'] ??
          row['EP Value'] ??
          row['E/P Value'] ??
          row['EP. Value'] ??
          row['Earth Resistance Value (Ohms)'] ??
          row['Value'] ??
          getFieldValueByRegex(
            row,
            [
              /ep[\.\s]*value/i,
              /e\/p[\.\s]*value/i,
              /earth.*resistance/i,
              /pit.*value/i,
              /ep/i,
            ],
            /pit\s*no|sl\s*no|id|description|date/i
          );

        // Flexible extraction for Grid Value
        const rawGrid =
          row['gridValue'] ??
          row['Grid. Value in ohm'] ??
          row['Grid Value in ohm'] ??
          row['Grid Value'] ??
          row['Grid. Value'] ??
          row['Grid Value (Ohms)'] ??
          row['Grid Resistance'] ??
          getFieldValueByRegex(
            row,
            [
              /grid[\.\s]*value/i,
              /grid.*resistance/i,
              /grid/i,
            ],
            /description|date|pit\s*no|earth\s*pit/i
          );

        formattedRecords.push({
          year: sheetYear,
          location: sheetLoc,
          season: sheetSeason,
          earthPitNo: String(earthPitNo).trim(),
          inspectionDate: s.date || currentResult.date || row['Inspection Date'] || row['Date'] || null,
          epValue: formatStringOrNull(rawEp),
          gridValue: formatStringOrNull(rawGrid),
          description:
            row['description'] ||
            row['Description'] ||
            row['Description / Location'] ||
            row['Details'] ||
            getFieldValueByRegex(row, [/desc/i, /location/i, /detail/i]) ||
            null,
          checkForExternalDamage:
            row['checkForExternalDamage'] ||
            row['Check for External Damages'] ||
            row['Check for external damage'] ||
            row['External Damage'] ||
            getFieldValueByRegex(row, [/external.*damage/i, /damage/i]) ||
            null,
          checkForAvailabilityOfPitMarkers:
            row['checkForAvailabilityOfPitMarkers'] ||
            row['Check for availability of Pit Markers'] ||
            row['Check for availability of pit markers'] ||
            row['Pit Markers'] ||
            getFieldValueByRegex(row, [/pit.*marker/i, /marker/i]) ||
            null,
          checkContinuityOfEarthingConductors:
            row['checkContinuityOfEarthingConductors'] ||
            row['Check continuity of Earthing conductors'] ||
            row['Check continuity of earthing conductors'] ||
            row['Continuity'] ||
            getFieldValueByRegex(row, [/continuity/i, /conductor/i]) ||
            null,
          remarks:
            row['remarks'] ||
            row['Remarks'] ||
            row['Comments'] ||
            getFieldValueByRegex(row, [/remark/i, /comment/i]) ||
            null,
          reviewByName: s.reviewedByName || currentResult.reviewedByName || null,
          reviewByDesignation: s.reviewedByDesignation || currentResult.reviewedByDesignation || null,
          workDoneByName: s.workDoneByName || currentResult.workDoneByName || null,
          workDoneByDesignation: s.workDoneByDesignation || currentResult.workDoneByDesignation || null,
          equipmentNo: s.equipmentNo || currentResult.equipmentNo || null,
          permitNo: s.permitNo || currentResult.permitNo || null,
        });
      }
    }

    setIsSavingDb(true);
    setDbSaveStatus(null);

    try {
      const res = await fetch('/api/records', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ records: formattedRecords }),
      });

      const resData = await res.json();
      if (!res.ok) {
        throw new Error(resData.error || 'Failed to save to database');
      }

      const deduplicatedInfo = resData.totalReceived && resData.uniqueRecordsProcessed && resData.totalReceived > resData.uniqueRecordsProcessed
        ? ` (${resData.totalReceived - resData.uniqueRecordsProcessed} duplicate(s) merged)`
        : '';

      setDbSaveStatus({
        type: 'success',
        message: `Successfully saved ${resData.count || formattedRecords.length} record(s) into PostgreSQL database${deduplicatedInfo}! Key index: ${currentResult.year || ''}_${currentResult.location || ''}_${currentResult.season || ''}. Duplicate entries updated smoothly.`,
        count: resData.count || formattedRecords.length,
      });
    } catch (err: any) {
      console.error('Error saving to DB:', err);
      setDbSaveStatus({
        type: 'error',
        message: err.message || 'An error occurred while saving records into the database.',
      });
    } finally {
      setIsSavingDb(false);
    }
  };

  return (
    <div className="min-h-screen mesh-bg text-slate-100 flex flex-col font-sans antialiased selection:bg-indigo-500 selection:text-white">
      {/* Top Navbar */}
      <Navbar
        currentResult={currentResult}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onLoadSample={handleLoadSample}
        onOpenExport={() => setIsExportOpen(true)}
        onSaveToDb={handleSaveToDatabase}
        isSavingDb={isSavingDb}
        onClear={handleClear}
      />

      {/* Main App Canvas */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'db' ? (
          <DbComparisonView />
        ) : activeTab === 'crud' ? (
          <DbCrudView />
        ) : (
          <>
            {/* Upload Zone */}
            <FileUpload
              onExtractionSuccess={handleExtractionSuccess}
              onLoadSample={handleLoadSample}
            />

        {/* Database Save Status Alert Banner */}
        {dbSaveStatus && (
          <div
            className={`my-6 p-4 rounded-2xl shadow-xl flex items-start justify-between border backdrop-blur-xl transition-all ${
              dbSaveStatus.type === 'success'
                ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-100 shadow-emerald-900/20'
                : 'bg-rose-950/70 border-rose-500/50 text-rose-100 shadow-rose-900/20'
            }`}
          >
            <div className="flex items-start space-x-3">
              {dbSaveStatus.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div>
                <h4 className="text-sm font-bold tracking-tight">
                  {dbSaveStatus.type === 'success'
                    ? 'Saved to PostgreSQL Database'
                    : 'Database Action Alert'}
                </h4>
                <p className="text-xs opacity-90 mt-0.5">{dbSaveStatus.message}</p>
              </div>
            </div>
            <button
              onClick={() => setDbSaveStatus(null)}
              className="p-1 rounded-lg hover:bg-white/10 transition-colors shrink-0"
            >
              <X className="w-4 h-4 opacity-70" />
            </button>
          </div>
        )}

        {/* Current Document View */}
        {currentResult ? (
          <div className="space-y-6">
            {/* Header info bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 glass-panel p-4 rounded-2xl shadow-xl backdrop-blur-xl">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 accent-gradient rounded-xl text-white shadow-md">
                  {currentResult.fileType === 'xlsx' || currentResult.fileType === 'xls' ? (
                    <FileSpreadsheet className="w-5 h-5 stroke-[2]" />
                  ) : (
                    <FileText className="w-5 h-5 stroke-[2]" />
                  )}
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h2 className="text-sm font-bold text-slate-100 tracking-tight">
                      {currentResult.fileName || 'Extracted Document'}
                    </h2>
                    <span className="text-[10px] bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 px-2 py-0.5 rounded-full font-mono uppercase tracking-wider">
                      {currentResult.fileType || 'docx'}
                    </span>
                    {currentResult.sheet && (
                      <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-mono uppercase tracking-wider">
                        Sheet: {currentResult.sheet}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Extracted {currentResult.table.length} data rows with Location & Date fields
                    {currentResult.sheets && currentResult.sheets.length > 1 && (
                      <span> across {currentResult.sheets.length} workbook sheets</span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center space-x-2.5">
                <button
                  onClick={handleSaveToDatabase}
                  disabled={isSavingDb}
                  className="flex items-center space-x-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold rounded-xl shadow-lg transition-all border border-emerald-400/40 transform hover:-translate-y-0.5"
                  title="Save extracted and converted data into PostgreSQL database"
                >
                  {isSavingDb ? (
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-200" />
                  ) : (
                    <Database className="w-4 h-4 text-emerald-200" />
                  )}
                  <span>{isSavingDb ? 'Saving to DB...' : 'Save Converted Data into DB'}</span>
                </button>

                <button
                  onClick={() => setIsExportOpen(true)}
                  className="flex items-center space-x-2 px-4 py-2 accent-gradient hover:opacity-90 text-white text-xs font-bold rounded-xl shadow-lg transition-all transform hover:-translate-y-0.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Excel / CSV</span>
                </button>
              </div>
            </div>

            {/* Sheet Tabs Selector (when multi-sheet workbook is extracted) */}
            {currentResult.sheets && currentResult.sheets.length > 1 && (
              <div className="glass-panel p-3 rounded-2xl border border-white/10 shadow-lg flex items-center space-x-3 overflow-x-auto scrollbar-thin">
                <div className="flex items-center space-x-2 shrink-0 px-2 text-xs font-bold text-indigo-300 border-r border-white/10 pr-4">
                  <Layers className="w-4 h-4 text-indigo-400" />
                  <span>Workbook Sheets:</span>
                </div>
                <div className="flex items-center space-x-2.5">
                  {currentResult.sheets.map((sheetObj, idx) => {
                    const isActive = currentResult.activeSheetIndex === idx;
                    const metaSummary = [sheetObj.location, sheetObj.season, sheetObj.year].filter(Boolean).join(' • ');
                    return (
                      <button
                        key={idx}
                        onClick={() => handleSelectSheet(idx)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-medium transition-all shrink-0 flex items-center space-x-2.5 border ${
                          isActive
                            ? 'bg-indigo-600 text-white border-indigo-400 shadow-md shadow-indigo-600/30 font-bold'
                            : 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/10'
                        }`}
                      >
                        <div className="flex flex-col items-start text-left">
                          <span className="font-semibold text-xs leading-tight">{sheetObj.sheet}</span>
                          <span className={`text-[10px] font-normal leading-tight mt-0.5 ${isActive ? 'text-indigo-100' : 'text-slate-400'}`}>
                            {metaSummary || 'No metadata set'}
                          </span>
                        </div>
                        <span className={`text-[10px] px-2 py-0.5 rounded-md ${isActive ? 'bg-indigo-700/90 text-white' : 'bg-slate-800 text-slate-400'}`}>
                          {sheetObj.table ? sheetObj.table.length : 0} rows
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Editable Metadata Summary Cards */}
            <MetadataHeader
              data={currentResult}
              onUpdateMetadata={handleUpdateMetadata}
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
            />

            {/* Spreadsheet Table Editor */}
            <TableEditor
              rows={currentResult.table}
              onUpdateRows={handleUpdateRows}
              searchTerm={searchTerm}
            />

            {/* Raw JSON View */}
            <RawJsonView data={currentResult} />
          </div>
        ) : (
          <div className="text-center py-12 space-y-3 glass-panel rounded-2xl max-w-xl mx-auto my-8 p-8 border border-white/10 shadow-2xl">
            <div className="inline-flex p-4 accent-gradient rounded-2xl text-white shadow-lg">
              <Table className="w-8 h-8" />
            </div>
            <p className="text-sm text-slate-300 font-medium">
              Upload a Word (.docx, .doc) or Excel (.xlsx) file, or click "Load Sample Report" to inspect extracted tables.
            </p>
          </div>
        )}
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-white/10 py-6 glass-panel text-center text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <p className="font-medium text-slate-300">Word & Excel Table Extractor to Spreadsheet Converter</p>
          <p className="text-slate-400">Extracts grid spans, merged cells, multi-sheet workbooks, Location & Date fields accurately.</p>
        </div>
      </footer>

      {/* Export Modal */}
      {currentResult && (
        <ExportModal
          isOpen={isExportOpen}
          onClose={() => setIsExportOpen(false)}
          data={currentResult}
        />
      )}
    </div>
  );
}

