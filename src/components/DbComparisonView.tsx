import React, { useState, useEffect, useMemo } from 'react';
import {
  Database,
  Search,
  RefreshCw,
  Download,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Minus,
  CheckCircle2,
  Calendar,
  MapPin,
  Filter,
  ShieldAlert,
  SlidersHorizontal,
  Table as TableIcon,
  ChevronRight,
  Info,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { ExportReportModal } from './ExportReportModal';
import { ExportDocxReportModal } from './ExportDocxReportModal';


interface DbRecord {
  year: string;
  location: string;
  season: string;
  earthPitNo: string;
  inspectionDate: string | null;
  epValue: string | null;
  gridValue: string | null;
  description: string | null;
  checkForExternalDamage: string | null;
  checkForAvailabilityOfPitMarkers: string | null;
  checkContinuityOfEarthingConductors: string | null;
  remarks: string | null;
  reviewByName: string | null;
  reviewByDesignation: string | null;
  workDoneByName: string | null;
  workDoneByDesignation: string | null;
  equipmentNo: string | null;
  permitNo: string | null;
  createdAt: string;
  updatedAt: string;
}

interface PitComparisonPair {
  earthPitNo: string;
  description: string;
  equipmentNo: string;
  permitNo: string;
  preRecord: DbRecord | null;
  postRecord: DbRecord | null;
  epDelta: number | null;
  gridDelta: number | null;
  isIncreased: boolean;
  isExceededThreshold: boolean; // epValue > 1.0 Ohm
}

export const DbComparisonView: React.FC = () => {
  const [availableYears, setAvailableYears] = useState<string[]>([]);
  const [availableLocations, setAvailableLocations] = useState<string[]>([]);
  const [selectedYear, setSelectedYear] = useState<string>('2024-2025');
  const [selectedLocation, setSelectedLocation] = useState<string>('Mangalore');
  const [customYearInput, setCustomYearInput] = useState<string>('');
  const [customLocationInput, setCustomLocationInput] = useState<string>('');
  const [isCustomYear, setIsCustomYear] = useState<boolean>(false);
  const [isCustomLocation, setIsCustomLocation] = useState<boolean>(false);

  const [isLoadingOptions, setIsLoadingOptions] = useState<boolean>(true);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [rawDbRecords, setRawDbRecords] = useState<DbRecord[]>([]);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterMode, setFilterMode] = useState<'all' | 'increased' | 'exceeded'>('all');

  // Editable threshold limit for earthing resistance (default 1.0 Ohm)
  const [thresholdLimit, setThresholdLimit] = useState<number>(1.0);
  const [thresholdInput, setThresholdInput] = useState<string>('1.0');

  // Modal for exporting formatted Earth Pit report in Excel or Docx
  const [isReportModalOpen, setIsReportModalOpen] = useState<boolean>(false);
  const [isDocxReportModalOpen, setIsDocxReportModalOpen] = useState<boolean>(false);


  // Fetch available years & locations from DB on mount
  const fetchOptions = async () => {
    setIsLoadingOptions(true);
    try {
      const res = await fetch('/api/records/options');
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        const dbYears = data.years || [];
        const dbLocations = data.locations || [];

        setAvailableYears(dbYears);
        setAvailableLocations(dbLocations);

        if (dbYears.length > 0 && !dbYears.includes(selectedYear)) {
          setSelectedYear(dbYears[0]);
        }
        if (dbLocations.length > 0 && !dbLocations.includes(selectedLocation)) {
          setSelectedLocation(dbLocations[0]);
        }
      }
    } catch (err) {
      console.error('Failed to load DB options:', err);
    } finally {
      setIsLoadingOptions(false);
    }
  };

  useEffect(() => {
    fetchOptions();
  }, []);

  // Fetch records for comparison when selectedYear or selectedLocation changes
  const activeYear = isCustomYear ? customYearInput.trim() : selectedYear;
  const activeLocation = isCustomLocation ? customLocationInput.trim() : selectedLocation;

  const fetchComparisonData = async () => {
    if (!activeYear || !activeLocation) return;

    setIsLoadingData(true);
    setErrorMsg(null);
    try {
      // 1st Call: Fetch Pre-Monsoon data for the given year & location
      const preParams = new URLSearchParams({
        year: activeYear,
        location: activeLocation,
        season: 'Pre Monsoon',
      });
      const preRes = await fetch(`/api/records?${preParams.toString()}`);
      const preData = await preRes.json();

      if (!preRes.ok) {
        throw new Error(preData.error || 'Failed to fetch Pre-Monsoon database records');
      }

      const preRecords: DbRecord[] = preData.records || [];

      // 2nd Call: Fetch Post-Monsoon data for the given year & location
      const postParams = new URLSearchParams({
        year: activeYear,
        location: activeLocation,
        season: 'Post Monsoon',
      });
      const postRes = await fetch(`/api/records?${postParams.toString()}`);
      const postData = await postRes.json();

      if (!postRes.ok) {
        throw new Error(postData.error || 'Failed to fetch Post-Monsoon database records');
      }

      const postRecords: DbRecord[] = postData.records || [];

      // Fallback: If both season calls returned empty (e.g. season non-standard), fetch all records for activeYear & activeLocation
      if (preRecords.length === 0 && postRecords.length === 0) {
        const query = new URLSearchParams({
          year: activeYear,
          location: activeLocation,
        });
        const fallbackRes = await fetch(`/api/records/compare?${query.toString()}`);
        const fallbackData = await fallbackRes.json();
        if (fallbackRes.ok && Array.isArray(fallbackData.records)) {
          setRawDbRecords(fallbackData.records);
          return;
        }
      }

      // Combine Pre-Monsoon and Post-Monsoon records keyed by (year + location + season + earthPitNo)
      setRawDbRecords([...preRecords, ...postRecords]);
    } catch (err: any) {
      console.error('Error fetching DB comparison records:', err);
      setErrorMsg(err.message || 'Error connecting to database');
      setRawDbRecords([]);
    } finally {
      setIsLoadingData(false);
    }
  };

  useEffect(() => {
    if (activeYear && activeLocation) {
      fetchComparisonData();
    }
  }, [activeYear, activeLocation]);


  // Pair up Pre-Monsoon and Post-Monsoon records by Earth Pit No
  const pairedData = useMemo<PitComparisonPair[]>(() => {
    const pitMap = new Map<
      string,
      {
        pre: DbRecord | null;
        post: DbRecord | null;
      }
    >();

    for (const record of rawDbRecords) {
      const pitKey = (record.earthPitNo || '').trim().toLowerCase();
      if (!pitKey) continue;

      if (!pitMap.has(pitKey)) {
        pitMap.set(pitKey, { pre: null, post: null });
      }

      const existing = pitMap.get(pitKey)!;
      const seasonLower = (record.season || '').trim().toLowerCase();

      if (seasonLower.includes('pre') || seasonLower.includes('before')) {
        existing.pre = record;
      } else if (seasonLower.includes('post') || seasonLower.includes('after')) {
        existing.post = record;
      } else {
        // Fallback: if season isn't explicitly pre or post, assign to pre if empty, else post
        if (!existing.pre) {
          existing.pre = record;
        } else {
          existing.post = record;
        }
      }
    }

    const pairs: PitComparisonPair[] = [];

    pitMap.forEach((entry, pitKey) => {
      const sampleRec = entry.pre || entry.post;
      if (!sampleRec) return;

      const parseNum = (v: string | number | null | undefined): number | null => {
        if (v === null || v === undefined) return null;
        const str = String(v).replace(/[^0-9.-]/g, '');
        if (!str) return null;
        const num = parseFloat(str);
        return isNaN(num) ? null : num;
      };

      const preEp = parseNum(entry.pre?.epValue);
      const postEp = parseNum(entry.post?.epValue);

      let epDelta: number | null = null;
      let isIncreased = false;

      if (preEp !== null && postEp !== null) {
        epDelta = Number((postEp - preEp).toFixed(2));
        isIncreased = epDelta > 0.001;
      }

      const preGrid = parseNum(entry.pre?.gridValue);
      const postGrid = parseNum(entry.post?.gridValue);
      let gridDelta: number | null = null;
      if (preGrid !== null && postGrid !== null) {
        gridDelta = Number((postGrid - preGrid).toFixed(2));
      }

      const maxEp = Math.max(preEp ?? 0, postEp ?? 0);
      const effectiveThreshold = isNaN(thresholdLimit) || thresholdLimit < 0 ? 1.0 : thresholdLimit;
      const isExceededThreshold = maxEp > effectiveThreshold;

      pairs.push({
        earthPitNo: sampleRec.earthPitNo || pitKey,
        description: sampleRec.description || entry.pre?.description || entry.post?.description || '-',
        equipmentNo: sampleRec.equipmentNo || entry.pre?.equipmentNo || entry.post?.equipmentNo || '-',
        permitNo: sampleRec.permitNo || entry.pre?.permitNo || entry.post?.permitNo || '-',
        preRecord: entry.pre,
        postRecord: entry.post,
        epDelta,
        gridDelta,
        isIncreased,
        isExceededThreshold,
      });
    });

    // Sort naturally by Earth Pit No
    return pairs.sort((a, b) =>
      a.earthPitNo.localeCompare(b.earthPitNo, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [rawDbRecords, thresholdLimit]);

  // Filtered dataset based on search and selected filter mode
  const filteredPairs = useMemo(() => {
    return pairedData.filter((pair) => {
      // Search term filter
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const matchPit = pair.earthPitNo.toLowerCase().includes(term);
        const matchDesc = pair.description.toLowerCase().includes(term);
        const matchEquip = pair.equipmentNo.toLowerCase().includes(term);
        const matchPreRem = (pair.preRecord?.remarks || '').toLowerCase().includes(term);
        const matchPostRem = (pair.postRecord?.remarks || '').toLowerCase().includes(term);

        if (!matchPit && !matchDesc && !matchEquip && !matchPreRem && !matchPostRem) {
          return false;
        }
      }

      // Mode filter
      if (filterMode === 'increased') {
        return pair.isIncreased;
      }
      if (filterMode === 'exceeded') {
        return pair.isExceededThreshold;
      }

      return true;
    });
  }, [pairedData, searchTerm, filterMode]);

  // Summary Metrics
  const metrics = useMemo(() => {
    const totalPits = pairedData.length;
    let preEpSum = 0;
    let preEpCount = 0;
    let postEpSum = 0;
    let postEpCount = 0;
    let increasedCount = 0;
    let exceededCount = 0;

    pairedData.forEach((p) => {
      const parseVal = (v: string | null | undefined): number | null => {
        if (!v) return null;
        const n = parseFloat(String(v).replace(/[^0-9.-]/g, ''));
        return isNaN(n) ? null : n;
      };
      const preNum = parseVal(p.preRecord?.epValue);
      if (preNum !== null) {
        preEpSum += preNum;
        preEpCount++;
      }
      const postNum = parseVal(p.postRecord?.epValue);
      if (postNum !== null) {
        postEpSum += postNum;
        postEpCount++;
      }
      if (p.isIncreased) increasedCount++;
      if (p.isExceededThreshold) exceededCount++;
    });

    const preAvgEp = preEpCount > 0 ? (preEpSum / preEpCount).toFixed(2) : 'N/A';
    const postAvgEp = postEpCount > 0 ? (postEpSum / postEpCount).toFixed(2) : 'N/A';

    return {
      totalPits,
      preAvgEp,
      postAvgEp,
      increasedCount,
      exceededCount,
    };
  }, [pairedData]);

  // Export comparison table to Excel
  const handleExportComparisonExcel = () => {
    if (pairedData.length === 0) return;

    const rows = pairedData.map((p, index) => ({
      'Sl. No.': index + 1,
      'Earth Pit No.': p.earthPitNo,
      'Description / Location': p.description,
      'Pre-Monsoon Date': p.preRecord?.inspectionDate || 'N/A',
      'Pre-Monsoon E/P Value (Ω)': p.preRecord?.epValue ?? 'N/A',
      'Pre-Monsoon Grid Value (Ω)': p.preRecord?.gridValue ?? 'N/A',
      'Pre-Monsoon External Damage': p.preRecord?.checkForExternalDamage || 'N/A',
      'Pre-Monsoon Pit Markers': p.preRecord?.checkForAvailabilityOfPitMarkers || 'N/A',
      'Pre-Monsoon Continuity': p.preRecord?.checkContinuityOfEarthingConductors || 'N/A',
      'Pre-Monsoon Remarks': p.preRecord?.remarks || '',
      'Post-Monsoon Date': p.postRecord?.inspectionDate || 'N/A',
      'Post-Monsoon E/P Value (Ω)': p.postRecord?.epValue ?? 'N/A',
      'Post-Monsoon Grid Value (Ω)': p.postRecord?.gridValue ?? 'N/A',
      'Post-Monsoon External Damage': p.postRecord?.checkForExternalDamage || 'N/A',
      'Post-Monsoon Pit Markers': p.postRecord?.checkForAvailabilityOfPitMarkers || 'N/A',
      'Post-Monsoon Continuity': p.postRecord?.checkContinuityOfEarthingConductors || 'N/A',
      'Post-Monsoon Remarks': p.postRecord?.remarks || '',
      'E/P Delta (Post - Pre) (Ω)': p.epDelta !== null ? p.epDelta : 'N/A',
      'Resistance Trend': p.isIncreased ? 'Increased (+)' : p.epDelta === 0 ? 'No Change' : 'Decreased (-)',
      'Safety Status': p.isExceededThreshold ? `EXCEEDED (>${thresholdLimit} Ω)` : `PASS (<=${thresholdLimit} Ω)`,
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Pre_vs_Post_Monsoon');

    const cleanLoc = activeLocation.replace(/[^a-zA-Z0-9]/g, '_');
    const cleanYr = activeYear.replace(/[^a-zA-Z0-9]/g, '_');
    XLSX.writeFile(workbook, `Earthing_Comparison_${cleanLoc}_${cleanYr}.xlsx`);
  };

  return (
    <div className="space-y-6">
      {/* Top Controls Card */}
      <div className="p-6 bg-slate-900/80 border border-slate-800 rounded-2xl shadow-xl backdrop-blur-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-slate-800">
          <div>
            <div className="flex items-center space-x-2">
              <span className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl border border-emerald-500/30">
                <Database className="w-5 h-5" />
              </span>
              <h2 className="text-xl font-bold text-white tracking-tight">
                Database Records & Comparison
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Select year and location to analyze side-by-side <strong className="text-slate-300">Pre-Monsoon</strong> vs{' '}
              <strong className="text-slate-300">Post-Monsoon</strong> earthing resistance test reports stored in Cloud SQL PostgreSQL.
            </p>
          </div>

          <div className="flex items-center space-x-3 self-end lg:self-center">
            <button
              onClick={fetchComparisonData}
              disabled={isLoadingData}
              className="flex items-center space-x-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 transition-all shadow-sm"
              title="Reload records from database"
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingData ? 'animate-spin text-emerald-400' : ''}`} />
              <span>Refresh DB</span>
            </button>

            <button
              onClick={handleExportComparisonExcel}
              disabled={pairedData.length === 0}
              className="flex items-center space-x-1.5 px-4 py-2 accent-gradient hover:opacity-90 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-lg transition-all"
            >
              <Download className="w-4 h-4" />
              <span>Export Comparison Excel</span>
            </button>

            <button
              onClick={() => setIsReportModalOpen(true)}
              className="flex items-center space-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl shadow-lg transition-all"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export report in Excel</span>
            </button>

            <button
              onClick={() => setIsDocxReportModalOpen(true)}
              className="flex items-center space-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl shadow-lg transition-all"
            >
              <FileText className="w-4 h-4" />
              <span>Export report in Docx</span>
            </button>
          </div>
        </div>

        {/* Selectors Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          {/* Year Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center space-x-1.5">
              <Calendar className="w-3.5 h-3.5 text-indigo-400" />
              <span>Select Year</span>
            </label>
            {!isCustomYear ? (
              <div className="space-y-1">
                <select
                  value={selectedYear}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') {
                      setIsCustomYear(true);
                    } else {
                      setSelectedYear(e.target.value);
                    }
                  }}
                  className="w-full bg-slate-950/80 border border-slate-700 text-slate-100 text-sm rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-inner"
                >
                  {availableYears.length > 0 ? (
                    availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="2024-2025">2024-2025</option>
                      <option value="2023-2024">2023-2024</option>
                      <option value="2025-2026">2025-2026</option>
                    </>
                  )}
                  <option value="__custom__">+ Enter Custom Year...</option>
                </select>
              </div>
            ) : (
              <div className="flex items-center space-x-2">
                <input
                  type="text"
                  placeholder="e.g. 2024-2025"
                  value={customYearInput}
                  onChange={(e) => setCustomYearInput(e.target.value)}
                  className="w-full bg-slate-950/80 border border-slate-700 text-slate-100 text-sm rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  onClick={() => setIsCustomYear(false)}
                  className="text-xs text-slate-400 hover:text-white underline shrink-0 px-1"
                >
                  List
                </button>
              </div>
            )}
          </div>

          {/* Location Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center space-x-1.5">
              <MapPin className="w-3.5 h-3.5 text-rose-400" />
              <span>Select Plant / Location</span>
            </label>
            {!isCustomLocation ? (
              <div className="space-y-1">
                <select
                  value={selectedLocation}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') {
                      setIsCustomLocation(true);
                    } else {
                      setSelectedLocation(e.target.value);
                    }
                  }}
                  className="w-full bg-slate-950/80 border border-slate-700 text-slate-100 text-sm rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-inner"
                >
                  {availableLocations.length > 0 ? (
                    availableLocations.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="Mangalore">Mangalore</option>
                      <option value="Refinery Substation A">Refinery Substation A</option>
                      <option value="Substation B">Substation B</option>
                    </>
                  )}
                  <option value="__custom__">+ Enter Custom Location...</option>
                </select>
              </div>
            ) : (
              <div className="flex items-center space-x-2">
                <input
                  type="text"
                  placeholder="e.g. Mangalore"
                  value={customLocationInput}
                  onChange={(e) => setCustomLocationInput(e.target.value)}
                  className="w-full bg-slate-950/80 border border-slate-700 text-slate-100 text-sm rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  onClick={() => setIsCustomLocation(false)}
                  className="text-xs text-slate-400 hover:text-white underline shrink-0 px-1"
                >
                  List
                </button>
              </div>
            )}
          </div>

          {/* Search Input */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center space-x-1.5">
              <Search className="w-3.5 h-3.5 text-amber-400" />
              <span>Search Pits / Description</span>
            </label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-500" />
              <input
                type="text"
                placeholder="Search Earth Pit #, location..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-slate-950/80 border border-slate-700 text-slate-100 text-sm rounded-xl pl-9 pr-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Filter Mode */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center space-x-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
              <span>Filter Analysis</span>
            </label>
            <select
              value={filterMode}
              onChange={(e) => setFilterMode(e.target.value as any)}
              className="w-full bg-slate-950/80 border border-slate-700 text-slate-100 text-sm rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-inner"
            >
              <option value="all">Show All Pits ({pairedData.length})</option>
              <option value="increased">Only Resistance Increased ({metrics.increasedCount})</option>
              <option value="exceeded">Exceeding Safety Threshold &gt; {thresholdLimit} Ω ({metrics.exceededCount})</option>
            </select>
          </div>
        </div>
      </div>

      {/* Error Alert */}
      {errorMsg && (
        <div className="p-4 bg-rose-950/80 border border-rose-500/50 rounded-2xl text-rose-200 text-sm flex items-center space-x-3">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Dashboard KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Card 1: Total Pits */}
        <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
            <span>Total Pits Cataloged</span>
            <TableIcon className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-2xl font-black text-white mt-2">
            {metrics.totalPits}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 flex items-center space-x-1">
            <span>Querying DB for {activeYear}</span>
          </div>
        </div>

        {/* Card 2: Pre-Monsoon Avg */}
        <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
            <span>Pre-Monsoon Avg E/P</span>
            <span className="px-1.5 py-0.5 bg-blue-500/20 text-blue-300 text-[10px] rounded font-bold">
              PRE
            </span>
          </div>
          <div className="text-2xl font-black text-blue-400 mt-2">
            {metrics.preAvgEp} <span className="text-sm font-normal text-slate-400">Ω</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Initial baseline resistance</div>
        </div>

        {/* Card 3: Post-Monsoon Avg */}
        <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
            <span>Post-Monsoon Avg E/P</span>
            <span className="px-1.5 py-0.5 bg-indigo-500/20 text-indigo-300 text-[10px] rounded font-bold">
              POST
            </span>
          </div>
          <div className="text-2xl font-black text-indigo-400 mt-2">
            {metrics.postAvgEp} <span className="text-sm font-normal text-slate-400">Ω</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Post-monsoon soil test</div>
        </div>

        {/* Card 4: Resistance Trend Count */}
        <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
            <span>Resistance Increased</span>
            <TrendingUp className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black text-amber-400 mt-2">
            {metrics.increasedCount} <span className="text-xs font-normal text-slate-400">pits</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Pits with higher Post value</div>
        </div>

        {/* Card 5: Safety Exceeded Threshold */}
        <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-2xl shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
              <span>Exceeded Threshold</span>
              <ShieldAlert className="w-4 h-4 text-rose-400" />
            </div>
            <div className="text-2xl font-black text-rose-400 mt-2">
              {metrics.exceededCount} <span className="text-xs font-normal text-slate-400">pits</span>
            </div>
          </div>
          <div className="mt-3 pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
            <span className="text-[11px] text-slate-400 font-medium">Limit:</span>
            <div className="flex items-center space-x-1">
              <span className="text-[11px] text-rose-400 font-bold font-mono">&gt;</span>
              <input
                type="number"
                step="0.1"
                min="0"
                value={thresholdInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setThresholdInput(val);
                  const num = parseFloat(val);
                  if (!isNaN(num) && num >= 0) {
                    setThresholdLimit(num);
                  }
                }}
                className="w-16 bg-slate-950 border border-rose-500/40 text-rose-300 font-mono font-bold text-xs rounded px-2 py-0.5 text-center focus:outline-none focus:ring-2 focus:ring-rose-500/80 focus:border-rose-400"
                placeholder="1.0"
                title="Edit earthing safety threshold in Ohms (Ω)"
              />
              <span className="text-[11px] text-slate-400 font-mono">Ω</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Side-by-Side Comparison Table */}
      <div className="p-6 bg-slate-900/80 border border-slate-800 rounded-2xl shadow-xl backdrop-blur-xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center space-x-2">
            <h3 className="text-lg font-bold text-white tracking-tight">
              Pre vs Post Monsoon Comparison Table
            </h3>
            <span className="px-2.5 py-0.5 bg-slate-800 text-slate-300 text-xs rounded-full border border-slate-700">
              {filteredPairs.length} Records
            </span>
          </div>
          <div className="text-xs text-slate-400 hidden sm:block">
            Location: <strong className="text-slate-200">{activeLocation}</strong> | Year:{' '}
            <strong className="text-slate-200">{activeYear}</strong>
          </div>
        </div>

        {isLoadingData ? (
          <div className="py-20 flex flex-col items-center justify-center space-y-3 text-slate-400">
            <RefreshCw className="w-8 h-8 animate-spin text-emerald-400" />
            <p className="text-sm font-medium">Fetching comparison records from Cloud SQL PostgreSQL...</p>
          </div>
        ) : filteredPairs.length === 0 ? (
          <div className="py-16 text-center border border-dashed border-slate-800 rounded-2xl space-y-3">
            <Database className="w-10 h-10 text-slate-600 mx-auto" />
            <h4 className="text-base font-semibold text-slate-300">No matching comparison records found</h4>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              There are no saved inspection records for Year <strong className="text-slate-200">{activeYear}</strong> and Location <strong className="text-slate-200">{activeLocation}</strong>.
              Convert a Word document and click <strong className="text-emerald-400 font-medium">"Save to DB"</strong> on the Extractor tab to store records.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800 shadow-inner">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                {/* Level 1 Header: Grouping */}
                <tr className="bg-slate-950 text-slate-400 font-bold border-b border-slate-800 uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-3 border-r border-slate-800 text-center w-10" rowSpan={2}>
                    #
                  </th>
                  <th className="py-3 px-3 border-r border-slate-800 min-w-[170px]" rowSpan={2}>
                    Earth Pit Details
                  </th>
                  <th className="py-2 px-3 border-r border-slate-800 text-center bg-blue-950/40 text-blue-300" colSpan={2}>
                    PRE-MONSOON INSPECTION
                  </th>
                  <th className="py-2 px-3 border-r border-slate-800 text-center bg-indigo-950/40 text-indigo-300" colSpan={2}>
                    POST-MONSOON INSPECTION
                  </th>
                  <th className="py-2 px-3 text-center bg-slate-950 text-emerald-400" colSpan={2}>
                    COMPARISON
                  </th>
                </tr>
                {/* Level 2 Header: Columns */}
                <tr className="bg-slate-900/90 text-slate-300 font-semibold border-b border-slate-800 text-[10px] tracking-wider">
                  {/* Pre Columns */}
                  <th className="py-2.5 px-3 border-r border-slate-800 bg-blue-950/20 text-right">E/P Value (Ω)</th>
                  <th className="py-2.5 px-3 border-r border-slate-800 bg-blue-950/20 text-right">Grid Value (Ω)</th>

                  {/* Post Columns */}
                  <th className="py-2.5 px-3 border-r border-slate-800 bg-indigo-950/20 text-right">E/P Value (Ω)</th>
                  <th className="py-2.5 px-3 border-r border-slate-800 bg-indigo-950/20 text-right">Grid Value (Ω)</th>

                  {/* Delta / Status */}
                  <th className="py-2.5 px-3 border-r border-slate-800 text-right">Δ E/P (Ω)</th>
                  <th className="py-2.5 px-3 text-left">Trend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 font-mono text-slate-200">
                {filteredPairs.map((pair, idx) => {
                  const pre = pair.preRecord;
                  const post = pair.postRecord;

                  return (
                    <tr
                      key={pair.earthPitNo}
                      className="hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3 px-3 text-center text-slate-500 font-mono text-[11px] border-r border-slate-800/80">
                        {idx + 1}
                      </td>

                      {/* Earth Pit Details */}
                      <td className="py-3 px-3 border-r border-slate-800/80 font-sans">
                        <div className="font-bold text-slate-100 flex items-center space-x-1.5">
                          <span className="px-1.5 py-0.5 bg-slate-800 text-emerald-400 rounded text-[11px] font-mono border border-slate-700">
                            {pair.earthPitNo}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 line-clamp-2 mt-1 font-sans">
                          {pair.description}
                        </div>
                        {pair.equipmentNo && pair.equipmentNo !== '-' && (
                          <div className="text-[10px] text-slate-500 mt-0.5 font-sans">
                            Equipment: {pair.equipmentNo}
                          </div>
                        )}
                      </td>

                      {/* PRE-MONSOON DATA (EP Value & Grid Value) */}
                      <td className="py-3 px-3 border-r border-slate-800/80 bg-blue-950/10 text-right font-bold text-blue-300">
                        {pre?.epValue !== null && pre?.epValue !== undefined ? `${pre.epValue} Ω` : <span className="text-slate-600 font-normal">-</span>}
                      </td>
                      <td className="py-3 px-3 border-r border-slate-800/80 bg-blue-950/10 text-right text-slate-300">
                        {pre?.gridValue !== null && pre?.gridValue !== undefined ? `${pre.gridValue} Ω` : <span className="text-slate-600 font-normal">-</span>}
                      </td>

                      {/* POST-MONSOON DATA (EP Value & Grid Value) */}
                      <td className="py-3 px-3 border-r border-slate-800/80 bg-indigo-950/10 text-right font-bold text-indigo-300">
                        {post?.epValue !== null && post?.epValue !== undefined ? `${post.epValue} Ω` : <span className="text-slate-600 font-normal">-</span>}
                      </td>
                      <td className="py-3 px-3 border-r border-slate-800/80 bg-indigo-950/10 text-right text-slate-300">
                        {post?.gridValue !== null && post?.gridValue !== undefined ? `${post.gridValue} Ω` : <span className="text-slate-600 font-normal">-</span>}
                      </td>

                      {/* DELTA & COMPARISON STATUS */}
                      <td className="py-3 px-3 border-r border-slate-800/80 text-right font-bold font-mono">
                        {pair.epDelta !== null ? (
                          <span
                            className={
                              pair.epDelta > 0
                                ? 'text-amber-400'
                                : pair.epDelta < 0
                                ? 'text-emerald-400'
                                : 'text-slate-400'
                            }
                          >
                            {pair.epDelta > 0 ? `+${pair.epDelta}` : pair.epDelta}
                          </span>
                        ) : (
                          <span className="text-slate-600 font-sans text-[10px] italic">N/A</span>
                        )}
                      </td>

                      <td className="py-3 px-3 font-sans text-[11px]">
                        {pair.epDelta !== null ? (
                          pair.epDelta > 0 ? (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 bg-amber-500/20 text-amber-300 rounded text-[10px] font-medium border border-amber-500/30">
                              <TrendingUp className="w-3 h-3" />
                              <span>Increased</span>
                            </span>
                          ) : pair.epDelta < 0 ? (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 bg-emerald-500/20 text-emerald-300 rounded text-[10px] font-medium border border-emerald-500/30">
                              <TrendingDown className="w-3 h-3" />
                              <span>Improved</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 bg-slate-800 text-slate-300 rounded text-[10px] font-medium">
                              <Minus className="w-3 h-3" />
                              <span>Stable</span>
                            </span>
                          )
                        ) : (
                          <span className="text-slate-500 text-[10px] italic">Single season</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>

            </table>
          </div>
        )}
      </div>

      {/* Export Report Pop-up Modals */}
      <ExportReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        availableYears={availableYears}
        availableLocations={availableLocations}
        initialYear={activeYear}
        initialLocation={activeLocation}
      />

      <ExportDocxReportModal
        isOpen={isDocxReportModalOpen}
        onClose={() => setIsDocxReportModalOpen(false)}
        availableYears={availableYears}
        availableLocations={availableLocations}
        initialYear={activeYear}
        initialLocation={activeLocation}
      />
    </div>
  );
};
