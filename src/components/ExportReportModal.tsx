import React, { useState } from 'react';
import { FileSpreadsheet, X, Download, AlertCircle, CheckCircle2, Calendar, MapPin, Sliders } from 'lucide-react';
import { generateEarthPitReportXlsx, PitReportData } from '../lib/generateEarthPitReportXlsx';

interface ExportReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  availableYears: string[];
  availableLocations: string[];
  initialYear?: string;
  initialLocation?: string;
}

export const ExportReportModal: React.FC<ExportReportModalProps> = ({
  isOpen,
  onClose,
  availableYears,
  availableLocations,
  initialYear = '2024-2025',
  initialLocation = 'Mangalore',
}) => {
  const [selectedYear, setSelectedYear] = useState<string>(initialYear);
  const [selectedLocation, setSelectedLocation] = useState<string>(initialLocation);
  const [selectedSeason, setSelectedSeason] = useState<string>('Pre Monsoon');

  const [equipmentNo, setEquipmentNo] = useState<string>('Sonel MRU-120');
  const [hotPermitNo, setHotPermitNo] = useState<string>('731');
  const [frequency, setFrequency] = useState<string>('Half-Yearly');

  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleDownload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedYear.trim() || !selectedLocation.trim()) {
      setErrorMsg('Please select or specify Year and Location.');
      return;
    }

    setIsDownloading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      // 1. Fetch earth pit records from DB API
      const params = new URLSearchParams({
        year: selectedYear.trim(),
        location: selectedLocation.trim(),
      });
      if (selectedSeason && selectedSeason !== 'All Seasons') {
        params.append('season', selectedSeason.trim());
      }

      const res = await fetch(`/api/records?${params.toString()}`);
      const data = await res.json();

      if (!res.ok || data.status !== 'success') {
        throw new Error(data.error || 'Failed to fetch earth pit records from database.');
      }

      const records: any[] = data.records || [];

      if (records.length === 0) {
        throw new Error(
          `No earth pit records found for Year "${selectedYear}", Location "${selectedLocation}"${
            selectedSeason && selectedSeason !== 'All Seasons' ? `, Season "${selectedSeason}"` : ''
          }.`
        );
      }

      // 2. Extract inspection dates
      const uniqueDates = Array.from(
        new Set(
          records
            .map((r) => r.inspectionDate)
            .filter((d): d is string => Boolean(d && d.trim() !== '' && d.trim() !== '-'))
        )
      );

      // 3. Map database records to the exact Excel pit structure
      const pits = records.map((r) => ({
        epNo: r.earthPitNo || '',
        description: r.description || '',
        epValue: r.epValue ?? '',
        gridValue: r.gridValue ?? '',
        externalDamage: r.checkForExternalDamage || 'Good',
        pitMarkers: r.checkForAvailabilityOfPitMarkers || 'Available',
        continuity: r.checkContinuityOfEarthingConductors || 'OK',
        remarks: r.remarks || '',
      }));

      // Extract workDoneBy / reviewedBy if available in records
      const firstRecord = records[0] || {};
      const workDoneBy = {
        name: firstRecord.workDoneByName || '',
        designation: firstRecord.workDoneByDesignation || '',
      };
      const reviewedBy = {
        name: firstRecord.reviewByName || '',
        designation: firstRecord.reviewByDesignation || '',
      };

      const eqNo = firstRecord.equipmentNo || equipmentNo;
      const permitNo = firstRecord.permitNo || hotPermitNo;

      const reportData: PitReportData = {
        location: selectedLocation.trim(),
        dates: uniqueDates.length > 0 ? uniqueDates : [new Date().toLocaleDateString('en-GB')],
        equipmentNo: eqNo,
        hotPermitNo: permitNo,
        frequency: frequency || selectedSeason,
        pits,
        workDoneBy,
        reviewedBy,
      };

      // 4. Generate and trigger download
      const cleanLoc = selectedLocation.replace(/[^a-zA-Z0-9]/g, '_');
      const cleanYr = selectedYear.replace(/[^a-zA-Z0-9]/g, '_');
      const cleanSeason = selectedSeason.replace(/[^a-zA-Z0-9]/g, '_');
      const filename = `ELE-12-Earth_Pit-${cleanLoc}_${cleanSeason}_${cleanYr}.xlsx`;

      await generateEarthPitReportXlsx(reportData, filename);

      setSuccessMsg(`Successfully generated and downloaded "${filename}" (${pits.length} earth pits).`);
      setTimeout(() => {
        onClose();
        setSuccessMsg(null);
      }, 1800);
    } catch (err: any) {
      console.error('Error generating Excel report:', err);
      setErrorMsg(err.message || 'An error occurred while generating the Excel report.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn font-sans">
      <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100 ring-1 ring-white/10">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-950/80 border-b border-slate-800">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl border border-emerald-500/30">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">Export Report in Excel</h3>
              <p className="text-xs text-slate-400">Generate PMHBL Maintenance Report / Earth Pits (.xlsx)</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleDownload} className="p-6 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 bg-rose-950/90 border border-rose-500/50 rounded-xl text-rose-200 flex items-start space-x-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-950/90 border border-emerald-500/50 rounded-xl text-emerald-200 flex items-start space-x-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Year Selector */}
            <div>
              <label className="block text-slate-300 font-semibold mb-1.5 flex items-center space-x-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                <span>Select Year *</span>
              </label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 text-slate-100 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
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
              </select>
            </div>

            {/* Location Selector */}
            <div>
              <label className="block text-slate-300 font-semibold mb-1.5 flex items-center space-x-1.5">
                <MapPin className="w-3.5 h-3.5 text-rose-400" />
                <span>Select Location *</span>
              </label>
              <select
                value={selectedLocation}
                onChange={(e) => setSelectedLocation(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 text-slate-100 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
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
                  </>
                )}
              </select>
            </div>
          </div>

          {/* Season Selector */}
          <div>
            <label className="block text-slate-300 font-semibold mb-1.5 flex items-center space-x-1.5">
              <Sliders className="w-3.5 h-3.5 text-amber-400" />
              <span>Select Season *</span>
            </label>
            <select
              value={selectedSeason}
              onChange={(e) => setSelectedSeason(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 text-slate-100 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
            >
              <option value="Pre Monsoon">Pre Monsoon</option>
              <option value="Post Monsoon">Post Monsoon</option>
              <option value="All Seasons">All Seasons (All Records)</option>
            </select>
          </div>

          {/* Optional Controls Header */}
          <div className="pt-2 border-t border-slate-800">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-2">
              Report Field Defaults
            </span>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-slate-400 text-[10px] mb-1">Equipment No.</label>
                <input
                  type="text"
                  value={equipmentNo}
                  onChange={(e) => setEquipmentNo(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-lg px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-slate-400 text-[10px] mb-1">HOT Permit No.</label>
                <input
                  type="text"
                  value={hotPermitNo}
                  onChange={(e) => setHotPermitNo(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-lg px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-slate-400 text-[10px] mb-1">Frequency</label>
                <input
                  type="text"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-lg px-2.5 py-1.5"
                />
              </div>
            </div>
          </div>

          {/* Modal Footer Actions */}
          <div className="pt-4 flex items-center justify-end space-x-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isDownloading}
              className="px-4 py-2.5 text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 font-semibold rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isDownloading}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shadow-lg transition-all flex items-center space-x-2 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{isDownloading ? 'Fetching & Generating...' : 'Export Report'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
