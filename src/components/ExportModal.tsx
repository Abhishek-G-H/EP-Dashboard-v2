import React, { useState } from 'react';
import { Download, FileSpreadsheet, FileText, Code2, Check, Copy, X } from 'lucide-react';
import { exportToExcel, exportToCsv, exportToJson } from '../lib/excelExport';
import { WordTableExtractionResult, ExportFormat } from '../types';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: WordTableExtractionResult;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  data,
}) => {
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const [customFilename, setCustomFilename] = useState<string>('');
  const [sheetName, setSheetName] = useState<string>('Earthing Data');
  const [includeMetadata, setIncludeMetadata] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  if (!isOpen) return null;

  const handleExport = () => {
    const options = {
      includeMetadataBlock: includeMetadata,
      sheetName,
      customFilename,
    };

    if (format === 'xlsx') {
      exportToExcel(data, options);
    } else if (format === 'csv') {
      exportToCsv(data, options);
    } else if (format === 'json') {
      exportToJson(data, options);
    }

    onClose();
  };

  const handleCopyJson = () => {
    const jsonOutput =
      data.sheets && data.sheets.length > 0
        ? data.sheets.map((s) => ({
            sheet: s.sheet,
            location: s.location,
            date: s.date,
            season: s.season || data.season,
            year: s.year || data.year,
            equipmentNo: s.equipmentNo || data.equipmentNo,
            permitNo: s.permitNo || data.permitNo,
            workDoneByName: s.workDoneByName || data.workDoneByName,
            workDoneByDesignation: s.workDoneByDesignation || data.workDoneByDesignation,
            reviewedByName: s.reviewedByName || data.reviewedByName,
            reviewedByDesignation: s.reviewedByDesignation || data.reviewedByDesignation,
            table: s.table,
          }))
        : {
            location: data.location,
            date: data.date,
            season: data.season,
            year: data.year,
            equipmentNo: data.equipmentNo,
            permitNo: data.permitNo,
            workDoneByName: data.workDoneByName,
            workDoneByDesignation: data.workDoneByDesignation,
            reviewedByName: data.reviewedByName,
            reviewedByDesignation: data.reviewedByDesignation,
            table: data.table,
          };

    const jsonStr = JSON.stringify(jsonOutput, null, 2);
    navigator.clipboard.writeText(jsonStr);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };


  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-fade-in">
      <div className="glass-panel border border-white/20 rounded-3xl max-w-lg w-full p-6 shadow-2xl relative text-slate-100">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white glass-button rounded-xl transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Title */}
        <div className="flex items-center space-x-3 mb-5">
          <div className="p-3 accent-gradient text-white rounded-2xl shadow-lg">
            <Download className="w-6 h-6 stroke-[2]" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-100 tracking-tight">
              Export Spreadsheet Data
            </h3>
            <p className="text-xs text-slate-300">
              Configure options to download extracted table records and metadata
            </p>
          </div>
        </div>

        {/* Format Selection Cards */}
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
              Select Output Format
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setFormat('xlsx')}
                className={`p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between ${
                  format === 'xlsx'
                    ? 'border-indigo-400 bg-indigo-500/20 ring-2 ring-indigo-500/30 text-indigo-200 font-bold shadow-lg'
                    : 'border-white/10 glass-button hover:bg-white/10 text-slate-300'
                }`}
              >
                <FileSpreadsheet className="w-5 h-5 mb-2 text-indigo-400" />
                <span className="text-xs font-semibold">Excel (.xlsx)</span>
              </button>

              <button
                type="button"
                onClick={() => setFormat('csv')}
                className={`p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between ${
                  format === 'csv'
                    ? 'border-indigo-400 bg-indigo-500/20 ring-2 ring-indigo-500/30 text-indigo-200 font-bold shadow-lg'
                    : 'border-white/10 glass-button hover:bg-white/10 text-slate-300'
                }`}
              >
                <FileText className="w-5 h-5 mb-2 text-purple-400" />
                <span className="text-xs font-semibold">CSV (.csv)</span>
              </button>

              <button
                type="button"
                onClick={() => setFormat('json')}
                className={`p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between ${
                  format === 'json'
                    ? 'border-indigo-400 bg-indigo-500/20 ring-2 ring-indigo-500/30 text-indigo-200 font-bold shadow-lg'
                    : 'border-white/10 glass-button hover:bg-white/10 text-slate-300'
                }`}
              >
                <Code2 className="w-5 h-5 mb-2 text-pink-400" />
                <span className="text-xs font-semibold">JSON (.json)</span>
              </button>
            </div>
          </div>

          {/* Settings Fields */}
          <div className="space-y-3 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Custom File Name (Optional)
              </label>
              <input
                type="text"
                value={customFilename}
                onChange={(e) => setCustomFilename(e.target.value)}
                placeholder={`${data.location || 'Report'}_Data_${new Date().toISOString().slice(0, 10)}`}
                className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none"
              />
            </div>

            {format === 'xlsx' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Worksheet Name
                </label>
                <input
                  type="text"
                  value={sheetName}
                  onChange={(e) => setSheetName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none"
                />
              </div>
            )}

            <div className="flex items-center space-x-2.5 pt-1">
              <input
                type="checkbox"
                id="incMetadata"
                checked={includeMetadata}
                onChange={(e) => setIncludeMetadata(e.target.checked)}
                className="w-4 h-4 rounded border-white/20 bg-slate-900 text-indigo-500 focus:ring-indigo-500"
              />
              <label htmlFor="incMetadata" className="text-xs text-slate-300 font-medium cursor-pointer select-none">
                Include Location & Date metadata header block at top of spreadsheet
              </label>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between">
          <button
            type="button"
            onClick={handleCopyJson}
            className="flex items-center space-x-1.5 px-3 py-2 text-xs font-medium text-slate-300 glass-button rounded-xl hover:text-white"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied JSON!' : 'Copy Raw JSON'}</span>
          </button>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-300 glass-button rounded-xl hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="flex items-center space-x-2 px-5 py-2.5 accent-gradient hover:opacity-90 text-white text-xs font-bold rounded-xl shadow-lg transition-all"
            >
              <Download className="w-4 h-4" />
              <span>Download File</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
