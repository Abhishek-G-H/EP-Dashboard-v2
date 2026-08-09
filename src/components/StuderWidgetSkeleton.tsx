import React from 'react';
import { Sun, RefreshCw, Zap, Activity } from 'lucide-react';

interface StuderWidgetSkeletonProps {
  stationName?: string;
}

export const StuderWidgetSkeleton: React.FC<StuderWidgetSkeletonProps> = ({
  stationName = 'SV-03',
}) => {
  return (
    <div className="space-y-6 animate-pulse">
      {/* Widget Header Skeleton */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center space-x-2">
            <span className="text-xs font-bold text-amber-300/60 uppercase tracking-wider flex items-center space-x-2">
              <RefreshCw className="w-4 h-4 text-amber-400/70 animate-spin" />
              <span>Fetching Studer Portal Data ({stationName})...</span>
            </span>
          </div>

          <div className="flex items-center space-x-1 bg-slate-900/60 p-1 rounded-xl border border-slate-800/80">
            <div className="h-6 w-28 bg-slate-800/60 rounded-lg"></div>
            <div className="h-6 w-28 bg-slate-800/60 rounded-lg"></div>
          </div>
        </div>

        {/* Main Widget Card Skeleton */}
        <div className="rounded-2xl p-6 shadow-2xl border bg-slate-900/90 border-slate-800/90 backdrop-blur-xl">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            {/* Left Donut Area Skeleton */}
            <div className="md:col-span-7 flex flex-col items-center justify-center p-2">
              <div className="h-4 w-28 bg-slate-800 rounded-md mb-4"></div>

              {/* Donut Ring Skeleton */}
              <div className="relative w-56 h-56 flex items-center justify-center">
                <div className="w-48 h-48 rounded-full border-[18px] border-slate-800/80 border-t-amber-500/50 border-r-amber-500/30 animate-spin"></div>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <div className="h-6 w-14 bg-slate-800/90 rounded-md mb-1"></div>
                  <div className="h-3 w-20 bg-slate-800/60 rounded-md"></div>
                </div>
              </div>

              {/* Legend Skeleton */}
              <div className="mt-4 flex items-center justify-center space-x-2">
                <div className="w-2.5 h-2.5 rounded-full bg-amber-500/50"></div>
                <div className="h-3 w-24 bg-slate-800 rounded-md"></div>
              </div>
            </div>

            {/* Right Side Energy Details Skeleton */}
            <div className="md:col-span-5 flex flex-col justify-center space-y-4 md:border-l border-slate-800 pl-0 md:pl-8">
              <div className="space-y-2">
                <div className="h-4 w-44 bg-slate-800 rounded-md"></div>
                <div className="h-3 w-36 bg-slate-800/60 rounded-md"></div>
                <div className="h-3 w-28 bg-slate-800/40 rounded-md"></div>
              </div>

              {/* Metric 1 Skeleton: Grid/Genset */}
              <div className="space-y-1.5 pt-1">
                <div className="h-3 w-28 bg-cyan-900/40 rounded-md"></div>
                <div className="h-5 w-20 bg-slate-800 rounded-md"></div>
              </div>

              {/* Metric 2 Skeleton: Consumption */}
              <div className="space-y-1.5">
                <div className="h-3 w-32 bg-indigo-900/40 rounded-md"></div>
                <div className="h-5 w-24 bg-slate-800 rounded-md"></div>
              </div>

              {/* Metric 3 Skeleton: Solar */}
              <div className="space-y-1.5">
                <div className="h-3 w-24 bg-amber-900/40 rounded-md"></div>
                <div className="h-5 w-24 bg-slate-800 rounded-md"></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom KPI Cards Skeleton (4 Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1 Skeleton: Solar Generated */}
        <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-500/10 via-orange-500/5 to-slate-900 border border-amber-500/30 shadow-xl space-y-3">
          <div className="flex items-center justify-between">
            <div className="h-3.5 w-36 bg-amber-500/20 rounded-md"></div>
            <div className="p-2 bg-amber-500/20 rounded-xl">
              <Sun className="w-4 h-4 text-amber-400/50" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2 pt-1">
            <div className="h-8 w-28 bg-amber-400/20 rounded-lg"></div>
            <div className="h-4 w-8 bg-amber-500/30 rounded"></div>
          </div>
          <div className="h-3 w-44 bg-slate-800/60 rounded"></div>
        </div>

        {/* KPI 2 Skeleton: Total Consumed */}
        <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800/90 shadow-xl space-y-3">
          <div className="flex items-center justify-between">
            <div className="h-3.5 w-36 bg-indigo-500/20 rounded-md"></div>
            <div className="p-2 bg-indigo-500/20 rounded-xl">
              <Zap className="w-4 h-4 text-indigo-400/50" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2 pt-1">
            <div className="h-8 w-28 bg-slate-800 rounded-lg"></div>
            <div className="h-4 w-8 bg-indigo-500/30 rounded"></div>
          </div>
          <div className="h-3 w-40 bg-slate-800/60 rounded"></div>
        </div>

        {/* KPI 3 Skeleton: Source / Grid */}
        <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800/90 shadow-xl space-y-3">
          <div className="flex items-center justify-between">
            <div className="h-3.5 w-36 bg-cyan-500/20 rounded-md"></div>
            <div className="p-2 bg-cyan-500/20 rounded-xl">
              <Activity className="w-4 h-4 text-cyan-400/50" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2 pt-1">
            <div className="h-8 w-24 bg-slate-800 rounded-lg"></div>
            <div className="h-4 w-8 bg-cyan-500/30 rounded"></div>
          </div>
          <div className="h-3 w-44 bg-slate-800/60 rounded"></div>
        </div>

        {/* KPI 4 Skeleton: Solar Coverage */}
        <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800/90 shadow-xl space-y-3">
          <div className="flex items-center justify-between">
            <div className="h-3.5 w-28 bg-emerald-500/20 rounded-md"></div>
            <div className="p-2 bg-emerald-500/20 rounded-xl">
              <Sun className="w-4 h-4 text-emerald-400/50" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2 pt-1">
            <div className="h-8 w-16 bg-emerald-500/20 rounded-lg"></div>
          </div>
          <div className="h-3 w-36 bg-slate-800/60 rounded"></div>
        </div>
      </div>
    </div>
  );
};
