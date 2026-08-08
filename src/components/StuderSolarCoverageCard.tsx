import React, { useState } from 'react';
import { RefreshCw, Sun, Moon, Info } from 'lucide-react';

interface StuderSolarCoverageCardProps {
  solarCoveragePercent: number | null;
  eAllSolar: number | null;
  eAllConsumer: number | null;
  eAllSrcConsumed: number | null;
  dateRangeText: string;
  daysText: string;
  stationName?: string;
}

export const StuderSolarCoverageCard: React.FC<StuderSolarCoverageCardProps> = ({
  solarCoveragePercent,
  eAllSolar,
  eAllConsumer,
  eAllSrcConsumed,
  dateRangeText,
  daysText,
  stationName = 'SV-05',
}) => {
  const [themeMode, setThemeMode] = useState<'portalLight' | 'dashboardDark'>('dashboardDark');

  const coverage = Math.min(100, Math.max(0, solarCoveragePercent ?? 0));
  
  // SVG Donut Chart Constants
  const radius = 64;
  const strokeWidth = 32;
  const circumference = 2 * Math.PI * radius; // ~402.12
  const strokeDashoffset = circumference - (coverage / 100) * circumference;

  const isLight = themeMode === 'portalLight';

  return (
    <div className="space-y-3">
      {/* Theme & Mode Switcher Bar */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center space-x-2">
          <span className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center space-x-1.5">
            <Sun className="w-4 h-4 text-amber-400" />
            <span>Studer Portal Energy Widget ({stationName})</span>
          </span>
        </div>

        <div className="flex items-center space-x-1 bg-slate-900/80 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setThemeMode('portalLight')}
            className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all flex items-center space-x-1 ${
              isLight
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sun className="w-3 h-3" />
            <span>Portal White Style</span>
          </button>
          <button
            type="button"
            onClick={() => setThemeMode('dashboardDark')}
            className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all flex items-center space-x-1 ${
              !isLight
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Moon className="w-3 h-3" />
            <span>Dark Glass Style</span>
          </button>
        </div>
      </div>

      {/* Main Widget Card */}
      <div
        className={`rounded-2xl p-6 shadow-2xl transition-all border ${
          isLight
            ? 'bg-white text-slate-900 border-gray-300 border-t-4 border-t-black'
            : 'bg-slate-900/90 text-white border-slate-800 backdrop-blur-xl'
        }`}
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {/* Left Side: Solar Coverage Donut Chart */}
          <div className="md:col-span-7 flex flex-col items-center justify-center p-2">
            <h3
              className={`text-sm font-bold mb-3 ${
                isLight ? 'text-gray-900' : 'text-slate-100'
              }`}
            >
              Solar coverage
            </h3>

            {/* Donut Chart SVG */}
            <div className="relative w-56 h-56 flex items-center justify-center">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 160 160">
                {/* Background Ring (Grey) */}
                <circle
                  cx="80"
                  cy="80"
                  r={radius}
                  stroke={isLight ? '#E5E7EB' : '#334155'}
                  strokeWidth={strokeWidth}
                  fill="transparent"
                />

                {/* Solar Coverage Ring (Amber/Orange) */}
                <circle
                  cx="80"
                  cy="80"
                  r={radius}
                  stroke="#FF9800"
                  strokeWidth={strokeWidth}
                  fill="transparent"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="butt"
                  className="transition-all duration-1000 ease-out"
                />
              </svg>

              {/* Center Donut Hole Text */}
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span
                  className={`text-sm font-bold tracking-tight ${
                    isLight ? 'text-black' : 'text-amber-300'
                  }`}
                >
                  {solarCoveragePercent !== null ? `${coverage}%` : '0%'}
                </span>
              </div>
            </div>

            {/* Chart Legend Below */}
            <div
              className={`mt-4 flex items-center justify-center space-x-1.5 text-xs font-medium ${
                isLight ? 'text-gray-700' : 'text-slate-300'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF9800] inline-block shadow-sm"></span>
              <span>Solar coverage</span>
            </div>
          </div>

          {/* Right Side: Detailed Energy Metrics */}
          <div
            className={`md:col-span-5 flex flex-col justify-center space-y-3.5 md:border-l pl-0 md:pl-8 ${
              isLight ? 'border-gray-200 text-gray-900' : 'border-slate-800 text-slate-100'
            }`}
          >
            <div>
              <h4
                className={`text-sm font-bold leading-tight ${
                  isLight ? 'text-gray-900' : 'text-white'
                }`}
              >
                Energy over the entire period
              </h4>
              <p
                className={`text-xs mt-0.5 font-normal ${
                  isLight ? 'text-gray-600' : 'text-slate-400'
                }`}
              >
                {dateRangeText || '01/06/2026 - 30/06/2026'}
              </p>
              <p
                className={`text-xs font-normal ${
                  isLight ? 'text-gray-500' : 'text-slate-500'
                }`}
              >
                {daysText || '30 day(s), 0 missing'}
              </p>
            </div>

            {/* Metric 1: Grid / Genset */}
            <div className="space-y-0.5">
              <div
                className={`text-xs font-bold ${
                  isLight ? 'text-gray-900' : 'text-cyan-300'
                }`}
              >
                Grid/genset [kWh]
              </div>
              <div
                className={`text-sm font-medium tracking-tight ${
                  isLight ? 'text-gray-800' : 'text-white'
                }`}
              >
                {eAllSrcConsumed !== null ? eAllSrcConsumed.toLocaleString() : '0.00'}
              </div>
            </div>

            {/* Metric 2: Consumption */}
            <div className="space-y-0.5">
              <div
                className={`text-xs font-bold ${
                  isLight ? 'text-gray-900' : 'text-indigo-300'
                }`}
              >
                Consumption [kWh]
              </div>
              <div
                className={`text-sm font-medium tracking-tight ${
                  isLight ? 'text-gray-800' : 'text-white'
                }`}
              >
                {eAllConsumer !== null ? eAllConsumer.toLocaleString() : '0.00'}
              </div>
            </div>

            {/* Metric 3: Solar */}
            <div className="space-y-0.5">
              <div
                className={`text-xs font-bold ${
                  isLight ? 'text-gray-900' : 'text-amber-400'
                }`}
              >
                Solar [kWh]
              </div>
              <div
                className={`text-sm font-medium tracking-tight ${
                  isLight ? 'text-gray-800' : 'text-amber-300'
                }`}
              >
                {eAllSolar !== null ? eAllSolar.toLocaleString() : '0.00'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
