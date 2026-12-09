import React from 'react';
import { Gauge, FileSpreadsheet, Download, RefreshCw, Sparkles, Database, Loader2, FileText, ArrowLeftRight, LogOut, UserCheck, Shield, Users, Sun } from 'lucide-react';
import { WordTableExtractionResult } from '../types';
import { User } from 'firebase/auth';

export type UserRole = 'viewer' | 'admin_user' | 'admin';

interface NavbarProps {
  currentResult: WordTableExtractionResult | null;
  activeTab: 'extractor' | 'db' | 'crud' | 'users' | 'solar' | 'command';
  onTabChange: (tab: 'extractor' | 'db' | 'crud' | 'users' | 'solar' | 'command') => void;
  onLoadSample: () => void;
  onOpenExport: () => void;
  onSaveToDb: () => void;
  isSavingDb: boolean;
  onClear: () => void;
  currentUser?: User | null;
  userRole?: UserRole;
  allowedDomain?: string;
  onSignOut?: () => void;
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
  currentUser,
  userRole = 'viewer',
  allowedDomain,
  onSignOut,
}) => {
  const isViewer = userRole === 'viewer';
  const isAdminUser = userRole === 'admin_user';
  const isAdmin = userRole === 'admin';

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
              <h1 className="text-lg font-bold text-slate-100 tracking-tight">Dashboard</h1>
            </div>
          </div>
        </div>

        {/* View Mode Navigation Tabs based on Role */}
        <div className="flex items-center p-1 bg-slate-950/80 rounded-xl border border-slate-800">
          {/* DB Comparison (Visible to ALL roles) */}
          <button
            onClick={() => onTabChange('db')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'db'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-300" />
            <span>EP resistance comparison-Pre vs Post Monsoon</span>
          </button>

          {/* Solar Data (Visible to ALL roles) */}
          <button
            onClick={() => onTabChange('solar')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'solar'
                ? 'bg-amber-500 text-slate-950 font-bold shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sun className="w-3.5 h-3.5 text-amber-300" />
            <span>Solar Data</span>
          </button>

          {/* Solar Command Centre (Visible to ALL roles) */}
          <button
            onClick={() => onTabChange('command')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'command'
                ? 'bg-amber-500 text-slate-950 font-bold shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Gauge className="w-3.5 h-3.5 text-amber-300" />
            <span>Solar Command Centre</span>
          </button>

          {/* Doc Extractor (Visible to admin_user & admin) */}
          {!isViewer && (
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
          )}

          {/* DB CRUD (Visible to admin_user & admin) */}
          {!isViewer && (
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
          )}

          {/* User Management (Visible ONLY to admin) */}
          {isAdmin && (
            <button
              onClick={() => onTabChange('users')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'users'
                  ? 'bg-purple-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Shield className="w-3.5 h-3.5 text-purple-300" />
              <span>User Management</span>
            </button>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
          {activeTab === 'extractor' && !isViewer && (
            <>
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

          {/* User Account Profile Badge */}
          <div className="flex items-center space-x-2 pl-2 border-l border-slate-800">
            <div
              className="hidden xl:flex items-center space-x-2 px-3 py-1 bg-slate-900/90 border border-slate-700/80 rounded-xl text-xs font-mono"
              title={currentUser ? `Signed in as ${currentUser.email} (${userRole})` : `Access Level: ${userRole}`}
            >
              <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-slate-200 font-semibold truncate max-w-[150px]">
                {currentUser?.email || 'System Admin'}
              </span>

              {isAdmin && (
                <span className="bg-purple-500/20 text-purple-300 border border-purple-500/40 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                  Admin
                </span>
              )}
              {isAdminUser && (
                <span className="bg-blue-500/20 text-blue-300 border border-blue-500/40 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                  Admin User
                </span>
              )}
              {isViewer && (
                <span className="bg-slate-700 text-slate-300 border border-slate-600 text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase">
                  Viewer
                </span>
              )}
            </div>

            {onSignOut && currentUser && (
              <button
                onClick={onSignOut}
                className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-800 hover:bg-rose-900/60 text-slate-200 hover:text-rose-200 text-xs font-bold rounded-xl border border-slate-700 hover:border-rose-500/50 transition-all"
                title="Sign Out"
              >
                <LogOut className="w-3.5 h-3.5 text-rose-400" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};


