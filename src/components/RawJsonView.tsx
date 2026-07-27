import React, { useState } from 'react';
import { Code2, Copy, Check, ChevronDown, ChevronUp } from 'lucide-react';
import { WordTableExtractionResult } from '../types';

interface RawJsonViewProps {
  data: WordTableExtractionResult;
}

export const RawJsonView: React.FC<RawJsonViewProps> = ({ data }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const formattedOutput =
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

  const jsonString = JSON.stringify(formattedOutput, null, 2);

  const totalItems = Array.isArray(formattedOutput)
    ? formattedOutput.reduce((acc, s) => acc + (s.table ? s.table.length : 0), 0)
    : data.table.length;

  const handleCopy = () => {
    navigator.clipboard.writeText(jsonString);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="w-full glass-panel border border-white/10 rounded-2xl overflow-hidden shadow-xl mb-8 text-slate-100">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full p-4 flex items-center justify-between hover:bg-white/5 transition-colors text-left"
      >
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-indigo-500/20 text-indigo-300 rounded-xl border border-indigo-500/30">
            <Code2 className="w-5 h-5 stroke-[2]" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-100">
              Raw Extracted JSON Payload
            </h4>
            <p className="text-xs text-slate-400">
              Matches sample output schema: location, date, and table records per sheet
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <span className="text-xs font-mono text-indigo-300 bg-indigo-500/20 border border-indigo-500/30 px-2.5 py-1 rounded-lg">
            {totalItems} total records
          </span>
          {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </div>
      </button>

      {isOpen && (
        <div className="border-t border-white/10 p-4 bg-slate-950/60 relative backdrop-blur-md">
          <button
            onClick={handleCopy}
            className="absolute top-6 right-6 flex items-center space-x-1.5 px-3 py-1.5 glass-button text-xs font-medium text-slate-200 rounded-xl transition-colors shadow-md hover:text-white"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied!' : 'Copy JSON'}</span>
          </button>

          <pre className="text-xs font-mono text-slate-300 max-h-96 overflow-y-auto p-4 rounded-xl glass-input border border-white/10 scrollbar-thin scrollbar-thumb-slate-700">
            {jsonString}
          </pre>
        </div>
      )}
    </div>
  );
};

