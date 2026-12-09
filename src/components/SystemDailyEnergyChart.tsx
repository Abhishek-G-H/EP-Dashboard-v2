import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { BarChart3, Maximize2, Zap } from 'lucide-react';

export interface DailySeriesPoint {
  x: string;
  y: number;
}

export interface DailySeriesItem {
  name: string;
  unit?: string;
  userRef?: string;
  points: DailySeriesPoint[];
}

interface SystemDailyEnergyChartProps {
  dailySeries?: DailySeriesItem[];
  stationName: string;
  dateRangeText?: string;
}

export const SystemDailyEnergyChart: React.FC<SystemDailyEnergyChartProps> = ({
  dailySeries,
  stationName,
  dateRangeText,
}) => {
  const chartData = useMemo(() => {
    if (!dailySeries || dailySeries.length === 0) return [];

    // Map by date string ISO (YYYY-MM-DD)
    const dateMap: Record<string, { dateLabel: string; rawDate: string; grid: number; consumption: number; solar: number }> = {};

    dailySeries.forEach((series) => {
      const sName = series.name?.toLowerCase() || '';
      let key: 'grid' | 'consumption' | 'solar' = 'solar';
      if (sName.includes('grid') || sName.includes('genset') || sName.includes('src')) key = 'grid';
      else if (sName.includes('consumption') || sName.includes('consumer') || sName.includes('out')) key = 'consumption';
      else if (sName.includes('solar')) key = 'solar';

      (series.points || []).forEach((pt) => {
        if (!pt.x) return;
        const dateObj = new Date(pt.x);
        const isoDate = pt.x.split('T')[0];

        // Format DD/MM/YY
        const day = String(dateObj.getDate()).padStart(2, '0');
        const month = String(dateObj.getMonth() + 1).padStart(2, '0');
        const year = String(dateObj.getFullYear()).slice(-2);
        const dateLabel = `${day}/${month}/${year}`;

        if (!dateMap[isoDate]) {
          dateMap[isoDate] = { dateLabel, rawDate: isoDate, grid: 0, consumption: 0, solar: 0 };
        }

        dateMap[isoDate][key] = Math.round((pt.y || 0) * 100) / 100;
      });
    });

    return Object.values(dateMap).sort((a, b) => a.rawDate.localeCompare(b.rawDate));
  }, [dailySeries]);

  if (!dailySeries || dailySeries.length === 0 || chartData.length === 0) {
    return (
      <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-xl text-center space-y-2">
        <BarChart3 className="w-8 h-8 text-slate-500 mx-auto" />
        <h3 className="text-sm font-semibold text-slate-300">System : Daily energy [kWh]</h3>
        <p className="text-xs text-slate-500">No daily energy time-series data available for {stationName}.</p>
      </div>
    );
  }

  // Custom Studer-style Tooltip matching the portal screenshot
  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const dataPoint = payload[0].payload;
      return (
        <div className="bg-slate-900 border border-slate-700/80 rounded-xl p-3 shadow-2xl text-slate-100 text-xs min-w-[190px]">
          <div className="text-center font-bold text-slate-300 pb-1.5 border-b border-slate-700/60 mb-2 tracking-wide font-mono">
            {dataPoint.dateLabel}
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center space-x-1.5 text-slate-200">
                <span className="w-2.5 h-2.5 rounded-full bg-[#00b0ff] inline-block"></span>
                <span>Grid/genset [kWh]</span>
              </span>
              <span className="font-bold text-cyan-300 font-mono ml-2">{dataPoint.grid}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center space-x-1.5 text-slate-200">
                <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444] inline-block"></span>
                <span>Consumption [kWh]</span>
              </span>
              <span className="font-bold text-rose-300 font-mono ml-2">{dataPoint.consumption}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center space-x-1.5 text-slate-200">
                <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b] inline-block"></span>
                <span>Solar [kWh]</span>
              </span>
              <span className="font-bold text-amber-300 font-mono ml-2">{dataPoint.solar}</span>
            </div>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800/80 shadow-2xl space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
        <div>
          <div className="flex items-center space-x-2">
            <Zap className="w-4 h-4 text-amber-400" />
            <h3 className="text-base font-bold text-slate-100">
              System : Daily energy [kWh] ({stationName})
            </h3>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            {dateRangeText || 'Daily breakdown of Grid, Consumption, and Solar generation'}
          </p>
        </div>

        <div className="flex items-center space-x-3 text-xs font-semibold">
          <div className="flex items-center space-x-1.5 text-slate-300">
            <span className="w-3 h-3 rounded bg-[#00b0ff]"></span>
            <span>Grid/genset</span>
          </div>
          <div className="flex items-center space-x-1.5 text-slate-300">
            <span className="w-3 h-3 rounded bg-[#ef4444]"></span>
            <span>Consumption</span>
          </div>
          <div className="flex items-center space-x-1.5 text-slate-300">
            <span className="w-3 h-3 rounded bg-[#f59e0b]"></span>
            <span>Solar</span>
          </div>
        </div>
      </div>

      {/* Chart Container */}
      <div className="h-80 w-full pt-2">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 10, right: 10, left: -10, bottom: 25 }}
            barCategoryGap="18%"
            barGap={2}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="dateLabel"
              tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'monospace' }}
              tickLine={{ stroke: 'var(--chart-axisline)' }}
              axisLine={{ stroke: 'var(--chart-axisline)' }}
              dy={8}
            />
            <YAxis
              tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'monospace' }}
              tickLine={{ stroke: 'var(--chart-axisline)' }}
              axisLine={{ stroke: 'var(--chart-axisline)' }}
            />
            <Tooltip content={<CustomTooltip />} />
            <Bar dataKey="grid" name="Grid/genset [kWh]" fill="#00b0ff" radius={[3, 3, 0, 0]} />
            <Bar dataKey="consumption" name="Consumption [kWh]" fill="#ef4444" radius={[3, 3, 0, 0]} />
            <Bar dataKey="solar" name="Solar [kWh]" fill="#f59e0b" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
