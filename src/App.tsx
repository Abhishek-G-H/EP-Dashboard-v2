import React, { useState, useEffect } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { auth } from './lib/firebase';
import { Navbar, UserRole } from './components/Navbar';
import { FileUpload } from './components/FileUpload';
import { MetadataHeader } from './components/MetadataHeader';
import { TableEditor } from './components/TableEditor';
import { ExportModal } from './components/ExportModal';
import { RawJsonView } from './components/RawJsonView';
import { DbComparisonView } from './components/DbComparisonView';
import { DbCrudView } from './components/DbCrudView';
import { AdminUsersView } from './components/AdminUsersView';
import { SolarDashboardView } from './components/SolarDashboardView';
import { LoginView } from './components/LoginView';
import { SAMPLE_EARTHING_REPORT } from './lib/sampleData';
import { WordTableExtractionResult, WordTableRow, ALLOWED_LOCATIONS } from './types';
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
  ShieldCheck,
  Building2,
  Sparkles,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  MapPin,
  CalendarDays,
  CloudRain,
} from 'lucide-react';

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [allowedDomain, setAllowedDomain] = useState<string>(''); // Default empty allows all domains

  const [userRole, setUserRole] = useState<UserRole>('viewer');
  const [roleLoading, setRoleLoading] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<'extractor' | 'db' | 'crud' | 'users' | 'solar'>('db');
  const [currentResult, setCurrentResult] = useState<WordTableExtractionResult | null>(null);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [isSavingDb, setIsSavingDb] = useState<boolean>(false);
  const [showSheetMetadataGrid, setShowSheetMetadataGrid] = useState<boolean>(false);
  const [dbSaveStatus, setDbSaveStatus] = useState<{
    type: 'success' | 'error' | null;
    message: string;
    count?: number;
  } | null>(null);

  // Load stored authentication session on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem('pmhbl_auth_user');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.userid) {
          setCurrentUser({
            uid: parsed.userid,
            email: parsed.userid,
            displayName: parsed.userid,
          } as any);
          const role: UserRole = parsed.role || 'viewer';
          setUserRole(role);
          if (role === 'viewer') {
            setActiveTab('db');
          } else if (role === 'admin_user') {
            setActiveTab('extractor');
          } else if (role === 'admin') {
            setActiveTab('extractor');
          }
        }
      }
    } catch (e) {
      console.error('Error restoring session:', e);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleLoginSuccess = (authUser: { userid: string; role: UserRole }) => {
    setCurrentUser({
      uid: authUser.userid,
      email: authUser.userid,
      displayName: authUser.userid,
    } as any);
    setUserRole(authUser.role);
    if (authUser.role === 'viewer') {
      setActiveTab('db');
    } else {
      setActiveTab('extractor');
    }
  };

  const handleSignOut = () => {
    try {
      localStorage.removeItem('pmhbl_auth_user');
      setCurrentUser(null);
      setUserRole('viewer');
      setActiveTab('db');
    } catch (err) {
      console.error('Error signing out:', err);
    }
  };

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
      const activeIdx = currentResult.activeSheetIndex ?? 0;
      updatedSheets = updatedSheets.map((sh, idx) => {
        if (idx === activeIdx) {
          return {
            ...sh,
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
        return sh;
      });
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

  const handleUpdateSingleSheetMetadata = (
    sheetIndex: number,
    field: 'location' | 'year' | 'season' | 'date',
    value: string
  ) => {
    if (!currentResult || !currentResult.sheets) return;

    setDbSaveStatus(null);

    const updatedSheets = currentResult.sheets.map((sh, idx) => {
      if (idx === sheetIndex) {
        return {
          ...sh,
          [field]: value,
        };
      }
      return sh;
    });

    const activeIdx = currentResult.activeSheetIndex ?? 0;
    const activeSheet = updatedSheets[activeIdx] || updatedSheets[0];

    setCurrentResult({
      ...currentResult,
      location: activeSheet.location || currentResult.location,
      year: activeSheet.year || currentResult.year,
      season: activeSheet.season || currentResult.season,
      date: activeSheet.date || currentResult.date,
      sheets: updatedSheets,
    });
  };

  const handleApplyMetadataToAllSheets = (
    location: string,
    year: string,
    season: string
  ) => {
    if (!currentResult || !currentResult.sheets) return;

    setDbSaveStatus(null);

    const updatedSheets = currentResult.sheets.map((sh) => ({
      ...sh,
      location,
      year,
      season,
    }));

    setCurrentResult({
      ...currentResult,
      location,
      year,
      season,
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

    // Validate and sync mandatory fields across all sheets using sheet-level or top-level metadata fallback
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
    const seenCompositeKeys = new Map<string, number>();

    for (const s of sheetsToSave) {
      if (!s.table || s.table.length === 0) continue;

      const sheetYear = s.year || topYear || '';
      const sheetLoc = s.location || topLoc || 'Mangalore';
      const sheetSeason = s.season || topSeason || 'Pre Monsoon';

      for (let idx = 0; idx < s.table.length; idx++) {
        const row = s.table[idx];
        let basePitNo =
          row['earthPitNo'] ||
          row['Earth Pit No.'] ||
          row['Earth Pit No'] ||
          row['Earth Pit #'] ||
          row['Sl. No.'] ||
          row['Sl No'] ||
          row['ID'] ||
          `EP-${idx + 1}`;

        basePitNo = String(basePitNo).trim();

        // Keep natural pit number (e.g. EP-01) without renaming, so PostgreSQL primary key
        // (year, location, season, earthPitNo) accurately updates/merges duplicate entries.
        let finalPitNo = basePitNo;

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
          earthPitNo: finalPitNo,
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

  if (authLoading) {
    return (
      <div className="min-h-screen mesh-bg text-slate-100 flex items-center justify-center font-sans antialiased">
        <div className="flex flex-col items-center space-y-3 p-8 glass-panel rounded-3xl border border-white/10 shadow-2xl">
          <Loader2 className="w-8 h-8 text-indigo-400 animate-spin" />
          <p className="text-xs font-mono text-slate-300">Verifying Authentication & Security Credentials...</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginView
        onLoginSuccess={(authUser) => handleLoginSuccess(authUser as any)}
      />
    );
  }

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
        currentUser={currentUser}
        userRole={userRole}
        allowedDomain={allowedDomain}
        onSignOut={handleSignOut}
      />

      {/* Main App Canvas */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Role-based view guards */}
        {activeTab === 'solar' ? (
          <SolarDashboardView />
        ) : activeTab === 'db' ? (
          <DbComparisonView />
        ) : activeTab === 'users' && userRole === 'admin' ? (
          <AdminUsersView currentUserEmail={currentUser.email || ''} />
        ) : activeTab === 'crud' && userRole !== 'viewer' ? (
          <DbCrudView />
        ) : userRole === 'viewer' ? (
          <DbComparisonView />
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

            {/* Sheet Tabs Selector & Per-Sheet Metadata Manager */}
            {currentResult.sheets && currentResult.sheets.length > 1 && (
              <div className="glass-panel p-4 rounded-2xl border border-white/10 shadow-lg space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <div className="flex items-center space-x-2 text-xs font-bold text-indigo-300">
                    <Layers className="w-4 h-4 text-indigo-400" />
                    <span>Workbook Sheets ({currentResult.sheets.length}):</span>
                  </div>

                  <button
                    onClick={() => setShowSheetMetadataGrid(!showSheetMetadataGrid)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30 rounded-xl text-xs font-semibold transition-all shadow-sm"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>
                      {showSheetMetadataGrid ? 'Hide Per-Sheet Settings' : 'Select Year, Location & Season for Each Sheet'}
                    </span>
                    {showSheetMetadataGrid ? (
                      <ChevronUp className="w-3.5 h-3.5 ml-1" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 ml-1" />
                    )}
                  </button>
                </div>

                {/* Horizontal Sheet Pill Tabs */}
                <div className="flex items-center space-x-2.5 overflow-x-auto scrollbar-thin py-1">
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

                {/* Expandable Per-Sheet Metadata Settings Table */}
                {showSheetMetadataGrid && (
                  <div className="mt-3 pt-3 border-t border-white/10 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-200">
                        Specify Different Year, Location & Season for Each Sheet:
                      </p>
                      {currentResult.location && currentResult.year && currentResult.season && (
                        <button
                          type="button"
                          onClick={() => {
                            handleApplyMetadataToAllSheets(
                              currentResult.location!,
                              currentResult.year!,
                              currentResult.season!
                            );
                          }}
                          className="text-[11px] text-indigo-300 hover:text-indigo-100 underline font-medium flex items-center space-x-1"
                        >
                          <Sparkles className="w-3 h-3 text-amber-300" />
                          <span>Apply Active Sheet ({currentResult.location} • {currentResult.year} • {currentResult.season}) to All</span>
                        </button>
                      )}
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-white/10 bg-slate-950/60 p-2">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-white/10 text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                            <th className="p-2.5">Sheet Name</th>
                            <th className="p-2.5">Location *</th>
                            <th className="p-2.5">Year *</th>
                            <th className="p-2.5">Season *</th>
                            <th className="p-2.5">Extracted Rows</th>
                            <th className="p-2.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {currentResult.sheets.map((sheetObj, idx) => {
                            const isActive = currentResult.activeSheetIndex === idx;
                            const sheetLoc = sheetObj.location || currentResult.location || 'Mangalore';
                            const sheetYr = sheetObj.year || currentResult.year || '';
                            const sheetSn = sheetObj.season || currentResult.season || 'Pre Monsoon';

                            return (
                              <tr
                                key={idx}
                                className={`transition-colors ${
                                  isActive ? 'bg-indigo-500/10' : 'hover:bg-white/5'
                                }`}
                              >
                                <td className="p-2.5 font-bold text-slate-200">
                                  <div className="flex items-center space-x-2">
                                    <span>{sheetObj.sheet}</span>
                                    {isActive && (
                                      <span className="text-[9px] bg-indigo-500/30 text-indigo-200 border border-indigo-400/30 px-1.5 py-0.5 rounded-md uppercase font-mono">
                                        Active
                                      </span>
                                    )}
                                  </div>
                                </td>

                                {/* Location dropdown */}
                                <td className="p-2.5">
                                  <select
                                    value={sheetLoc}
                                    onChange={(e) =>
                                      handleUpdateSingleSheetMetadata(idx, 'location', e.target.value)
                                    }
                                    className="bg-slate-900 border border-indigo-500/40 text-slate-100 font-medium text-xs rounded-lg px-2 py-1 focus:outline-none focus:border-indigo-400 cursor-pointer"
                                  >
                                    {ALLOWED_LOCATIONS.map((loc) => (
                                      <option key={loc} value={loc}>
                                        {loc}
                                      </option>
                                    ))}
                                  </select>
                                </td>

                                {/* Year dropdown */}
                                <td className="p-2.5">
                                  <select
                                    value={sheetYr}
                                    onChange={(e) =>
                                      handleUpdateSingleSheetMetadata(idx, 'year', e.target.value)
                                    }
                                    className="bg-slate-900 border border-cyan-500/40 text-slate-100 font-medium text-xs rounded-lg px-2 py-1 focus:outline-none focus:border-cyan-400 cursor-pointer"
                                  >
                                    {!sheetYr && <option value="">Select Year</option>}
                                    {Array.from({ length: 36 }, (_, i) => (2000 + i).toString()).map((yr) => (
                                      <option key={yr} value={yr}>
                                        {yr}
                                      </option>
                                    ))}
                                  </select>
                                </td>

                                {/* Season buttons */}
                                <td className="p-2.5">
                                  <div className="flex items-center space-x-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleUpdateSingleSheetMetadata(idx, 'season', 'Pre Monsoon')
                                      }
                                      className={`px-2 py-1 text-[11px] font-bold rounded-md border ${
                                        sheetSn === 'Pre Monsoon'
                                          ? 'bg-amber-500/30 text-amber-200 border-amber-400'
                                          : 'bg-white/5 text-slate-400 border-white/10'
                                      }`}
                                    >
                                      Pre
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleUpdateSingleSheetMetadata(idx, 'season', 'Post Monsoon')
                                      }
                                      className={`px-2 py-1 text-[11px] font-bold rounded-md border ${
                                        sheetSn === 'Post Monsoon'
                                          ? 'bg-indigo-500/30 text-indigo-200 border-indigo-400'
                                          : 'bg-white/5 text-slate-400 border-white/10'
                                      }`}
                                    >
                                      Post
                                    </button>
                                  </div>
                                </td>

                                {/* Row Count */}
                                <td className="p-2.5 font-mono text-slate-300">
                                  {sheetObj.table ? sheetObj.table.length : 0} rows
                                </td>

                                {/* Switch Sheet Action */}
                                <td className="p-2.5 text-right">
                                  <button
                                    onClick={() => handleSelectSheet(idx)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                                      isActive
                                        ? 'bg-indigo-600 text-white shadow-sm'
                                        : 'bg-white/10 hover:bg-white/20 text-slate-200'
                                    }`}
                                  >
                                    {isActive ? 'Editing Table' : 'Switch Sheet'}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Editable Metadata Summary Cards */}
            <MetadataHeader
              data={currentResult}
              onUpdateMetadata={handleUpdateMetadata}
              onApplyToAllSheets={handleApplyMetadataToAllSheets}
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

