import React, { useState, useEffect } from 'react';
import { MapPin, Calendar, CloudRain, Search, Edit2, Check, Wrench, FileCheck, UserCheck, ShieldCheck, CalendarDays, Sparkles } from 'lucide-react';
import { WordTableExtractionResult, ALLOWED_LOCATIONS, normalizeLocation } from '../types';

export function extractYearFromDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  // Try matching 4-digit year e.g. 2020-2039
  const match4 = dateStr.match(/\b(19\d\d|20\d\d)\b/);
  if (match4) return match4[1];
  // Try matching 2-digit year after dot, slash, or dash at end of a token e.g. 29.04.26
  const match2 = dateStr.match(/[\.\/\-]\s*(\d{2})\b/);
  if (match2) {
    const yr = parseInt(match2[1], 10);
    if (!isNaN(yr)) {
      return yr < 50 ? `20${yr < 10 ? '0' + yr : yr}` : `19${yr}`;
    }
  }
  return '';
}

interface MetadataHeaderProps {
  data: WordTableExtractionResult;
  onUpdateMetadata: (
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
  ) => void;
  onApplyToAllSheets?: (location: string, year: string, season: string) => void;
  searchTerm: string;
  onSearchChange: (term: string) => void;
}

export const MetadataHeader: React.FC<MetadataHeaderProps> = ({
  data,
  onUpdateMetadata,
  onApplyToAllSheets,
  searchTerm,
  onSearchChange,
}) => {
  const [isEditingDate, setIsEditingDate] = useState(false);
  const [applySuccess, setApplySuccess] = useState(false);
  const [locValue, setLocValue] = useState<string>(normalizeLocation(data.location));
  const [dateValue, setDateValue] = useState(data.date || '');
  const [yearValue, setYearValue] = useState<string>(data.year || extractYearFromDate(data.date));
  const [equipmentNoValue, setEquipmentNoValue] = useState<string>(data.equipmentNo || '');
  const [permitNoValue, setPermitNoValue] = useState<string>(data.permitNo || '');
  const [workDoneByName, setWorkDoneByName] = useState<string>(data.workDoneByName || '');
  const [workDoneByDesignation, setWorkDoneByDesignation] = useState<string>(data.workDoneByDesignation || '');
  const [reviewedByName, setReviewedByName] = useState<string>(data.reviewedByName || '');
  const [reviewedByDesignation, setReviewedByDesignation] = useState<string>(data.reviewedByDesignation || '');

  // Auto-detect or default season
  const initialSeason =
    data.season ||
    (data.date?.toLowerCase().includes('oct') ||
    data.date?.toLowerCase().includes('nov') ||
    data.sheet?.toLowerCase().includes('oct')
      ? 'Post Monsoon'
      : 'Pre Monsoon');

  const [seasonValue, setSeasonValue] = useState<string>(initialSeason);

  useEffect(() => {
    const normLoc = normalizeLocation(data.location);
    const autoYear = data.year || extractYearFromDate(data.date);
    setLocValue(normLoc);
    setDateValue(data.date || '');
    setYearValue(autoYear);
    setEquipmentNoValue(data.equipmentNo || '');
    setPermitNoValue(data.permitNo || '');
    setWorkDoneByName(data.workDoneByName || '');
    setWorkDoneByDesignation(data.workDoneByDesignation || '');
    setReviewedByName(data.reviewedByName || '');
    setReviewedByDesignation(data.reviewedByDesignation || '');

    let normSeason = data.season;
    if (!normSeason) {
      normSeason =
        data.date?.toLowerCase().includes('oct') ||
        data.date?.toLowerCase().includes('nov') ||
        data.sheet?.toLowerCase().includes('oct')
          ? 'Post Monsoon'
          : 'Pre Monsoon';
    }
    setSeasonValue(normSeason);

    if (data.location !== normLoc || data.year !== autoYear || data.season !== normSeason) {
      onUpdateMetadata(
        normLoc,
        data.date || '',
        normSeason,
        data.equipmentNo,
        data.permitNo,
        data.workDoneByName,
        data.workDoneByDesignation,
        data.reviewedByName,
        data.reviewedByDesignation,
        autoYear
      );
    }
  }, [
    data.activeSheetIndex,
    data.location,
    data.date,
    data.season,
    data.year,
    data.sheet,
    data.equipmentNo,
    data.permitNo,
    data.workDoneByName,
    data.workDoneByDesignation,
    data.reviewedByName,
    data.reviewedByDesignation,
  ]);

  const handleLocationSelect = (newLoc: string) => {
    setLocValue(newLoc);
    onUpdateMetadata(
      newLoc,
      dateValue,
      seasonValue,
      equipmentNoValue,
      permitNoValue,
      workDoneByName,
      workDoneByDesignation,
      reviewedByName,
      reviewedByDesignation,
      yearValue
    );
  };

  const saveDate = () => {
    setIsEditingDate(false);
    const autoYear = extractYearFromDate(dateValue) || yearValue;
    setYearValue(autoYear);
    onUpdateMetadata(
      locValue,
      dateValue,
      seasonValue,
      equipmentNoValue,
      permitNoValue,
      workDoneByName,
      workDoneByDesignation,
      reviewedByName,
      reviewedByDesignation,
      autoYear
    );
  };

  const handleYearChange = (val: string) => {
    setYearValue(val);
    onUpdateMetadata(
      locValue,
      dateValue,
      seasonValue,
      equipmentNoValue,
      permitNoValue,
      workDoneByName,
      workDoneByDesignation,
      reviewedByName,
      reviewedByDesignation,
      val
    );
  };

  const handleSeasonSelect = (selectedSeason: 'Pre Monsoon' | 'Post Monsoon') => {
    setSeasonValue(selectedSeason);
    onUpdateMetadata(
      locValue,
      dateValue,
      selectedSeason,
      equipmentNoValue,
      permitNoValue,
      workDoneByName,
      workDoneByDesignation,
      reviewedByName,
      reviewedByDesignation,
      yearValue
    );
  };

  const handleEquipmentNoChange = (val: string) => {
    setEquipmentNoValue(val);
    onUpdateMetadata(
      locValue,
      dateValue,
      seasonValue,
      val,
      permitNoValue,
      workDoneByName,
      workDoneByDesignation,
      reviewedByName,
      reviewedByDesignation,
      yearValue
    );
  };

  const handlePermitNoChange = (val: string) => {
    setPermitNoValue(val);
    onUpdateMetadata(
      locValue,
      dateValue,
      seasonValue,
      equipmentNoValue,
      val,
      workDoneByName,
      workDoneByDesignation,
      reviewedByName,
      reviewedByDesignation,
      yearValue
    );
  };

  const handleWorkDoneByNameChange = (val: string) => {
    setWorkDoneByName(val);
    onUpdateMetadata(
      locValue,
      dateValue,
      seasonValue,
      equipmentNoValue,
      permitNoValue,
      val,
      workDoneByDesignation,
      reviewedByName,
      reviewedByDesignation,
      yearValue
    );
  };

  const handleWorkDoneByDesignationChange = (val: string) => {
    setWorkDoneByDesignation(val);
    onUpdateMetadata(
      locValue,
      dateValue,
      seasonValue,
      equipmentNoValue,
      permitNoValue,
      workDoneByName,
      val,
      reviewedByName,
      reviewedByDesignation,
      yearValue
    );
  };

  const handleReviewedByNameChange = (val: string) => {
    setReviewedByName(val);
    onUpdateMetadata(
      locValue,
      dateValue,
      seasonValue,
      equipmentNoValue,
      permitNoValue,
      workDoneByName,
      workDoneByDesignation,
      val,
      reviewedByDesignation,
      yearValue
    );
  };

  const handleReviewedByDesignationChange = (val: string) => {
    setReviewedByDesignation(val);
    onUpdateMetadata(
      locValue,
      dateValue,
      seasonValue,
      equipmentNoValue,
      permitNoValue,
      workDoneByName,
      workDoneByDesignation,
      reviewedByName,
      val,
      yearValue
    );
  };

  // Generate list of selectable years (2000 to 2035 + current/extracted year)
  const currentYearStr = new Date().getFullYear().toString();
  const baseYears = Array.from({ length: 36 }, (_, i) => (2000 + i).toString());
  const extractedYr = extractYearFromDate(dateValue);
  const yearOptions = Array.from(
    new Set([
      ...baseYears,
      currentYearStr,
      ...(yearValue ? [yearValue] : []),
      ...(extractedYr ? [extractedYr] : [])
    ])
  )
    .filter(y => /^\d{4}$/.test(y))
    .sort((a, b) => parseInt(a, 10) - parseInt(b, 10));

  // Calculate quick stats from table
  const totalRows = data.table.length;
  const headers = totalRows > 0 ? Object.keys(data.table[0]) : [];

  return (
    <div className="w-full glass-panel rounded-2xl p-5 sm:p-6 shadow-xl mb-6 space-y-5 border border-white/10">
      {/* Active Sheet Banner in Multi-Sheet Mode */}
      {data.sheets && data.sheets.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-indigo-950/60 border border-indigo-500/30 text-xs text-indigo-200 shadow-sm">
          <div className="flex items-center space-x-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>
              Configuring Sheet: <strong className="text-white font-bold">{data.sheet || `Sheet ${(data.activeSheetIndex ?? 0) + 1}`}</strong>
              <span className="opacity-75"> (Sheet {(data.activeSheetIndex ?? 0) + 1} of {data.sheets.length})</span>
            </span>
          </div>
          {onApplyToAllSheets && (
            <button
              type="button"
              onClick={() => {
                onApplyToAllSheets(locValue, yearValue, seasonValue);
                setApplySuccess(true);
                setTimeout(() => setApplySuccess(false), 3000);
              }}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg transition-all border border-indigo-400/50 shadow-md flex items-center space-x-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>{applySuccess ? '✓ Applied to All Sheets!' : `Apply Location/Year/Season to All ${data.sheets.length} Sheets`}</span>
            </button>
          )}
        </div>
      )}

      {/* Row 1: Location, Year, Season */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* Location Card with Restricted Dropdown (Mandatory) */}
        <div className="glass-card rounded-xl p-3.5 flex items-center space-x-3 border border-indigo-500/20">
          <div className="p-2.5 bg-indigo-500/20 text-indigo-300 rounded-lg border border-indigo-500/30 shrink-0">
            <MapPin className="w-5 h-5 stroke-[2]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Location <span className="text-rose-400 font-bold">*</span>
              </p>
              {locValue ? (
                <span className="text-[10px] text-emerald-400 font-medium lowercase">✓ set</span>
              ) : (
                <span className="text-[10px] text-rose-400/90 font-medium lowercase">(mandatory)</span>
              )}
            </div>
            <div className="mt-1">
              <select
                value={locValue}
                onChange={(e) => handleLocationSelect(e.target.value)}
                required
                className="w-full bg-slate-900/80 border border-indigo-500/40 text-slate-100 font-bold text-sm rounded-lg px-2.5 py-1 focus:outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400 cursor-pointer shadow-inner"
              >
                {ALLOWED_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc} className="bg-slate-900 text-slate-100">
                    {loc}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Year Card (Mandatory Dropdown) */}
        <div className="glass-card rounded-xl p-3.5 flex items-center space-x-3 border border-cyan-500/20">
          <div className="p-2.5 bg-cyan-500/20 text-cyan-300 rounded-lg border border-cyan-500/30 shrink-0">
            <CalendarDays className="w-5 h-5 stroke-[2]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Year <span className="text-rose-400 font-bold">*</span>
              </p>
              {yearValue ? (
                <span className="text-[10px] text-emerald-400 font-medium lowercase">✓ set</span>
              ) : (
                <span className="text-[10px] text-rose-400/90 font-medium lowercase">(mandatory)</span>
              )}
            </div>
            <div className="mt-1">
              <select
                value={yearValue}
                onChange={(e) => handleYearChange(e.target.value)}
                required
                className="w-full bg-slate-900/80 border border-cyan-500/40 text-slate-100 font-bold text-sm rounded-lg px-2.5 py-1 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 cursor-pointer shadow-inner"
              >
                {!yearValue && <option value="">-- Select Year * --</option>}
                {yearOptions.map((yr) => (
                  <option key={yr} value={yr} className="bg-slate-900 text-slate-100">
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Monsoon Season Card (Mandatory) */}
        <div className="glass-card rounded-xl p-3.5 flex items-center space-x-3 border border-amber-500/20">
          <div className="p-2.5 bg-amber-500/20 text-amber-300 rounded-lg border border-amber-500/30 shrink-0">
            <CloudRain className="w-5 h-5 stroke-[2]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Season <span className="text-rose-400 font-bold">*</span>
              </p>
              {seasonValue ? (
                <span className="text-[10px] text-emerald-400 font-medium lowercase">✓ set</span>
              ) : (
                <span className="text-[10px] text-rose-400/90 font-medium lowercase">(mandatory)</span>
              )}
            </div>
            <div className="flex items-center space-x-1.5 mt-1">
              <button
                type="button"
                onClick={() => handleSeasonSelect('Pre Monsoon')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all border flex-1 ${
                  seasonValue === 'Pre Monsoon'
                    ? 'bg-amber-500/30 text-amber-200 border-amber-400/80 shadow-md shadow-amber-500/20'
                    : 'bg-white/5 text-slate-400 border-white/10 hover:bg-white/10 hover:text-slate-200'
                }`}
              >
                Pre
              </button>
              <button
                type="button"
                onClick={() => handleSeasonSelect('Post Monsoon')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all border flex-1 ${
                  seasonValue === 'Post Monsoon'
                    ? 'bg-indigo-500/30 text-indigo-200 border-indigo-400/80 shadow-md shadow-indigo-500/20'
                    : 'bg-white/5 text-slate-400 border-white/10 hover:bg-white/10 hover:text-slate-200'
                }`}
              >
                Post
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Inspection Date, Equipment No, Permit No */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* Date Card */}
        <div className="glass-card rounded-xl p-3.5 flex items-center space-x-3 border border-purple-500/20">
          <div className="p-2.5 bg-purple-500/20 text-purple-300 rounded-lg border border-purple-500/30 shrink-0">
            <Calendar className="w-5 h-5 stroke-[2]" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Inspection Date(s)
            </p>
            {isEditingDate ? (
              <div className="flex items-center space-x-2 mt-1">
                <input
                  type="text"
                  value={dateValue}
                  onChange={(e) => {
                    const newDate = e.target.value;
                    setDateValue(newDate);
                    const autoY = extractYearFromDate(newDate);
                    if (autoY) setYearValue(autoY);
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && saveDate()}
                  className="px-2.5 py-1 text-sm glass-input rounded-lg focus:outline-none w-full"
                  autoFocus
                />
                <button
                  onClick={saveDate}
                  className="p-1.5 accent-gradient text-white rounded-lg hover:opacity-90 transition-opacity"
                >
                  <Check className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center space-x-2 mt-1 group">
                <span className="text-sm font-bold text-slate-100 truncate">
                  {data.date || 'Not Specified'}
                </span>
                <button
                  onClick={() => setIsEditingDate(true)}
                  className="text-slate-400 hover:text-purple-300 transition-colors p-1"
                  title="Edit Date"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Equipment No Card (Optional) */}
        <div className="glass-card rounded-xl p-3.5 flex items-center space-x-3 border border-blue-500/20">
          <div className="p-2.5 bg-blue-500/20 text-blue-300 rounded-lg border border-blue-500/30 shrink-0">
            <Wrench className="w-5 h-5 stroke-[2]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Equipment No
              </p>
              <span className="text-[10px] text-slate-500 font-normal lowercase">(optional)</span>
            </div>
            <div className="mt-1">
              <input
                type="text"
                value={equipmentNoValue}
                onChange={(e) => handleEquipmentNoChange(e.target.value)}
                placeholder="Enter Eq. No..."
                className="w-full bg-slate-900/80 border border-blue-500/30 focus:border-blue-400 text-slate-100 font-bold text-sm rounded-lg px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-blue-400 placeholder:text-slate-600 shadow-inner"
              />
            </div>
          </div>
        </div>

        {/* Permit No Card (Optional) */}
        <div className="glass-card rounded-xl p-3.5 flex items-center space-x-3 border border-teal-500/20">
          <div className="p-2.5 bg-teal-500/20 text-teal-300 rounded-lg border border-teal-500/30 shrink-0">
            <FileCheck className="w-5 h-5 stroke-[2]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Permit No
              </p>
              <span className="text-[10px] text-slate-500 font-normal lowercase">(optional)</span>
            </div>
            <div className="mt-1">
              <input
                type="text"
                value={permitNoValue}
                onChange={(e) => handlePermitNoChange(e.target.value)}
                placeholder="Enter Permit..."
                className="w-full bg-slate-900/80 border border-teal-500/30 focus:border-teal-400 text-slate-100 font-bold text-sm rounded-lg px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-teal-400 placeholder:text-slate-600 shadow-inner"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Middle Row: Personnel / Signatures (Work Done By & Reviewed By) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* Work Done By Card */}
        <div className="glass-card rounded-xl p-3.5 border border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <div className="p-1.5 bg-violet-500/20 text-violet-300 rounded-lg border border-violet-500/30">
                <UserCheck className="w-4 h-4 stroke-[2]" />
              </div>
              <p className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Work Done By
              </p>
            </div>
            <span className="text-[10px] text-slate-500 lowercase">(optional)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-400 font-medium block mb-0.5">Name</label>
              <input
                type="text"
                value={workDoneByName}
                onChange={(e) => handleWorkDoneByNameChange(e.target.value)}
                placeholder="Enter Name..."
                className="w-full bg-slate-900/80 border border-violet-500/30 focus:border-violet-400 text-slate-100 font-medium text-xs rounded-lg px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-violet-400 placeholder:text-slate-600 shadow-inner"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 font-medium block mb-0.5">Designation</label>
              <input
                type="text"
                value={workDoneByDesignation}
                onChange={(e) => handleWorkDoneByDesignationChange(e.target.value)}
                placeholder="Enter Designation..."
                className="w-full bg-slate-900/80 border border-violet-500/30 focus:border-violet-400 text-slate-100 font-medium text-xs rounded-lg px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-violet-400 placeholder:text-slate-600 shadow-inner"
              />
            </div>
          </div>
        </div>

        {/* Reviewed By Card */}
        <div className="glass-card rounded-xl p-3.5 border border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <div className="p-1.5 bg-emerald-500/20 text-emerald-300 rounded-lg border border-emerald-500/30">
                <ShieldCheck className="w-4 h-4 stroke-[2]" />
              </div>
              <p className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Reviewed By
              </p>
            </div>
            <span className="text-[10px] text-slate-500 lowercase">(optional)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-400 font-medium block mb-0.5">Name</label>
              <input
                type="text"
                value={reviewedByName}
                onChange={(e) => handleReviewedByNameChange(e.target.value)}
                placeholder="Enter Name..."
                className="w-full bg-slate-900/80 border border-emerald-500/30 focus:border-emerald-400 text-slate-100 font-medium text-xs rounded-lg px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-emerald-400 placeholder:text-slate-600 shadow-inner"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 font-medium block mb-0.5">Designation</label>
              <input
                type="text"
                value={reviewedByDesignation}
                onChange={(e) => handleReviewedByDesignationChange(e.target.value)}
                placeholder="Enter Designation..."
                className="w-full bg-slate-900/80 border border-emerald-500/30 focus:border-emerald-400 text-slate-100 font-medium text-xs rounded-lg px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-emerald-400 placeholder:text-slate-600 shadow-inner"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
        <div className="glass-card p-3.5 rounded-xl border border-white/10">
          <p className="text-xs text-slate-400 font-medium">Total Rows Extracted</p>
          <p className="text-xl font-bold text-slate-100 mt-1">{totalRows}</p>
        </div>

        <div className="glass-card p-3.5 rounded-xl border border-white/10">
          <p className="text-xs text-slate-400 font-medium">Total Columns</p>
          <p className="text-xl font-bold text-slate-100 mt-1">{headers.length}</p>
        </div>

        <div className="glass-card p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10">
          <p className="text-xs text-emerald-300 font-medium">Selected Season</p>
          <p className="text-xl font-bold text-emerald-200 mt-1">{seasonValue}</p>
        </div>
      </div>

      {/* Bottom Row: Search Input */}
      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
          <Search className="w-4 h-4" />
        </div>
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filter table rows (e.g., 'EP-01', 'Transformer', 'Good', 'SCADA')..."
          className="w-full pl-10 pr-12 py-2.5 glass-input text-slate-100 text-sm rounded-xl focus:outline-none placeholder:text-slate-400"
        />
        {searchTerm && (
          <button
            onClick={() => onSearchChange('')}
            className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-xs text-slate-400 hover:text-slate-200"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
};
