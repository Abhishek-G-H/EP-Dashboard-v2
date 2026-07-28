import React from 'react';
import { FileSpreadsheet, Download, RefreshCw, Sparkles, Database, Loader2, FileText, ArrowLeftRight } from 'lucide-react';
import { WordTableExtractionResult } from '../types';

interface NavbarProps {
  currentResult: WordTableExtractionResult | null;
  activeTab: 'extractor' | 'db' | 'crud';
  onTabChange: (tab: 'extractor' | 'db' | 'crud') => void;
  onLoadSample: () => void;
  onOpenExport: () => void;
  onSaveToDb: () => void;
  isSavingDb: boolean;
  onClear: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentResult,
  activeTab,
  onTabChange,
  onLoadSample,
  onOpenExport,
  onSaveToDb,
  isSavingDb,
  onClear,
}) => {
  return (
    <header className="glass-panel sticky top-0 z-30 text-white shadow-xl backdrop-blur-xl border-b border-white/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand Logo & Title */}
        <div className="flex items-center space-x-3 shrink-0">
          <div className="accent-gradient p-2.5 rounded-xl text-white shadow-md">
            <FileSpreadsheet className="w-6 h-6 stroke-[2.2]" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-lg font-bold text-slate-100 tracking-tight">Doc2Excel Converter</h1>
              <span className="bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider">
                v2.0 DB
              </span>
            </div>
            <p className="text-xs text-slate-300 hidden md:block">
              Extract Word tables & compare Pre vs Post Monsoon records
            </p>
          </div>
        </div>

        {/* View Mode Navigation Tabs */}
        <div className="flex items-center p-1 bg-slate-950/80 rounded-xl border border-slate-800">
          <button
            onClick={() => onTabChange('extractor')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'extractor'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Doc Extractor</span>
          </button>

          <button
            onClick={() => onTabChange('db')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'db'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-300" />
            <span>DB Comparison</span>
          </button>

          <button
            onClick={() => onTabChange('crud')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'crud'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Database className="w-3.5 h-3.5 text-indigo-300" />
            <span>DB CRUD</span>
          </button>
        </div>

        {/* Action Controls */}
        <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
          {activeTab === 'extractor' && (
            <>
              <button
                onClick={onLoadSample}
                className="flex items-center space-x-1.5 px-3.5 py-1.5 glass-button text-slate-200 text-xs sm:text-sm font-medium rounded-xl shadow-sm hover:text-white"
                title="Load sample Mangalore Earthing Report with nested tables"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden lg:inline">Load Sample Report</span>
                <span className="lg:hidden">Sample</span>
              </button>

              {currentResult && currentResult.table.length > 0 && (
                <>
                  <button
                    onClick={onSaveToDb}
                    disabled={isSavingDb}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold rounded-xl shadow-lg transition-all border border-emerald-400/40"
                    title="Save converted data into PostgreSQL database"
                  >
                    {isSavingDb ? (
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-200" />
                    ) : (
                      <Database className="w-4 h-4 text-emerald-200" />
                    )}
                    <span className="hidden sm:inline">{isSavingDb ? 'Saving...' : 'Save to DB'}</span>
                  </button>

                  <button
                    onClick={onOpenExport}
                    className="flex items-center space-x-1.5 px-3 py-1.5 accent-gradient hover:opacity-90 text-white text-xs sm:text-sm font-semibold rounded-xl shadow-md transition-all"
                  >
                    <Download className="w-4 h-4" />
                    <span className="hidden sm:inline">Export Excel</span>
                  </button>

                  <button
                    onClick={onClear}
                    className="p-1.5 glass-button text-slate-300 hover:text-white rounded-xl transition-colors"
                    title="Clear current data"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
};

