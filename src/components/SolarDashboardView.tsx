import React, { useState, useEffect } from 'react';
import {
  Sun,
  Zap,
  Activity,
  Calendar,
  RefreshCw,
  Copy,
  Check,
  Code2,
  Terminal,
  ShieldAlert,
  Info,
  KeyRound,
  Lock,
  Mail,
  CheckCircle2,
  Settings,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { StuderSolarCoverageCard } from './StuderSolarCoverageCard';
import { SystemDailyEnergyChart, DailySeriesItem } from './SystemDailyEnergyChart';
import { StuderWidgetSkeleton } from './StuderWidgetSkeleton';

interface SolarDataResponse {
  eAllSolar: number | null;
  eAllConsumer: number | null;
  eAllSrcConsumed: number | null;
  solarCoveragePercent: number | null;
  dateRangeText: string;
  daysText: string;
  timestamp?: string;
  series?: Array<{
    name: string;
    userRef: string;
    unit: string;
    points: Array<{ x: string; y: number }>;
  }>;
  dailySeries?: DailySeriesItem[];
}

export const SolarDashboardView: React.FC = () => {
  // Station Selection
  const [station, setStation] = useState<string>('SV-01');

  // Default date range: June 2026 (2026-06-01 to 2026-06-30)
  const [startDate, setStartDate] = useState<string>('2026-06-01');
  const [endDate, setEndDate] = useState<string>('2026-06-30');

  // Studer Portal Authentication Credentials for current station
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [isStationConfigured, setIsStationConfigured] = useState<boolean | null>(null);
  const [showConfigDrawer, setShowConfigDrawer] = useState<boolean>(false);
  const [savingCreds, setSavingCreds] = useState<boolean>(false);
  const [saveCredsSuccess, setSaveCredsSuccess] = useState<string | null>(null);

  const [sessionCookie, setSessionCookie] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [data, setData] = useState<SolarDataResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Check station credentials and load data
  const checkAndLoadStation = async (targetStation: string, start: string, end: string) => {
    setError(null);
    setSaveCredsSuccess(null);
    try {
      const res = await fetch(`/api/admin/studer-credentials?station=${encodeURIComponent(targetStation)}`);
      const resData = await res.json();
      if (resData.status === 'success') {
        setEmail(resData.email || '');
        const configured = Boolean(resData.configured);
        setIsStationConfigured(configured);

        if (configured) {
          fetchSolarData(start, end, targetStation);
        } else {
          setData(null);
          setShowConfigDrawer(true);
        }
      } else {
        setIsStationConfigured(false);
        setShowConfigDrawer(true);
      }
    } catch (e) {
      console.warn('Could not verify station credentials:', e);
      setIsStationConfigured(false);
    }
  };

  useEffect(() => {
    checkAndLoadStation(station, startDate, endDate);
  }, []);

  // Fetch solar data from server proxy
  const fetchSolarData = async (start: string, end: string, targetStation?: string, customEmail?: string, customPass?: string) => {
    const activeStation = targetStation || station;
    setLoading(true);
    setError(null);
    try {
      const requestPayload: any = {
        startDate: start,
        endDate: end,
        station: activeStation,
      };

      if (customEmail && customPass) {
        requestPayload.useCustomCredentials = true;
        requestPayload.email = customEmail;
        requestPayload.password = customPass;
      }

      const response = await fetch('/api/studer/solar', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestPayload),
      });

      let result: any;
      const textResponse = await response.text();
      try {
        result = JSON.parse(textResponse);
      } catch (parseError) {
        setError('Server proxy returned an invalid response. Please check server logs.');
        return;
      }

      if (!response.ok || result.error) {
        const errMsg = result.error || 'Failed to fetch solar data from server';
        if (errMsg.includes('credentials not configured')) {
          setIsStationConfigured(false);
          setShowConfigDrawer(true);
        } else if (errMsg.includes('Authentication failed') || errMsg.includes('Invalid email or password')) {
          setShowConfigDrawer(true);
        }
        setError(errMsg);
        return;
      }

      if (result.sessionCookie) {
        setSessionCookie(result.sessionCookie);
      }

      setIsStationConfigured(true);
      setData(result.data);
    } catch (err: any) {
      setError(err?.message || 'Error communicating with server proxy');
    } finally {
      setLoading(false);
    }
  };

  // Save credentials for the currently selected station directly to the DB
  const handleSaveStationCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError('Please enter both Email and Password for this station.');
      return;
    }

    setSavingCreds(true);
    setError(null);
    setSaveCredsSuccess(null);

    try {
      const res = await fetch('/api/admin/studer-locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          station: station.trim().toUpperCase(),
          email: email.trim(),
          password: password.trim(),
        }),
      });

      const resData = await res.json();
      if (!res.ok || resData.error) {
        throw new Error(resData.error || 'Failed to save credentials to database');
      }

      setSaveCredsSuccess(`Credentials for station ${station} saved to Database successfully!`);
      setIsStationConfigured(true);
      setShowConfigDrawer(false);

      // Immediately fetch solar data using the newly saved credentials
      fetchSolarData(startDate, endDate, station, email.trim(), password.trim());
    } catch (err: any) {
      console.error('Save credentials error:', err);
      setError(err.message || 'Failed to save station credentials');
    } finally {
      setSavingCreds(false);
    }
  };

  const handleStationChange = (newStation: string) => {
    setStation(newStation);
    checkAndLoadStation(newStation, startDate, endDate);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchSolarData(startDate, endDate, station);
  };

  const setPresetRange = (preset: 'last30' | 'lastWeek' | 'yesterday') => {
    const today = new Date();
    const formatDate = (d: Date) => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    let start = '';
    let end = '';

    if (preset === 'yesterday') {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      start = formatDate(y);
      end = formatDate(y);
    } else if (preset === 'lastWeek') {
      const endD = new Date(today);
      const startD = new Date(today);
      startD.setDate(startD.getDate() - 7);
      start = formatDate(startD);
      end = formatDate(endD);
    } else if (preset === 'last30') {
      const endD = new Date(today);
      const startD = new Date(today);
      startD.setDate(startD.getDate() - 30);
      start = formatDate(startD);
      end = formatDate(endD);
    }

    setStartDate(start);
    setEndDate(end);
    fetchSolarData(start, end, station);
  };

  return (
    <div className="space-y-6">
      {/* Date Selector & Controls Card */}
      <div className="glass-panel p-5 rounded-2xl shadow-xl border border-white/10 space-y-4">
        <form onSubmit={handleFormSubmit} className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center space-x-1">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                <span>Station / Location</span>
              </label>
              <select
                value={station}
                onChange={(e) => handleStationChange(e.target.value)}
                className="bg-slate-900/90 border border-slate-700 focus:border-amber-500 text-amber-300 text-xs font-semibold rounded-xl px-3 py-2.5 outline-none transition-all cursor-pointer"
              >
                <option value="SV-01">SV-01 (Petronet Station SV-01)</option>
                <option value="SV-02">SV-02 (Petronet Station SV-02)</option>
                <option value="SV-03">SV-03 (Petronet Station SV-03)</option>
                <option value="SV-04">SV-04 (Petronet Station SV-04)</option>
                <option value="SV-05">SV-05 (Petronet Station SV-05)</option>
                <option value="SV-06">SV-06 (Petronet Station SV-06)</option>
                <option value="SV-07">SV-07 (Petronet Station SV-07)</option>
                <option value="SV-08">SV-08 (Petronet Station SV-08)</option>
                <option value="SV-09">SV-09 (Petronet Station SV-09)</option>
                <option value="SV-10">SV-10 (Petronet Station SV-10)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center space-x-1">
                <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                <span>Start Date</span>
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-slate-900/90 border border-slate-700 focus:border-indigo-500 text-white text-xs font-mono rounded-xl px-3 py-2.5 outline-none transition-all"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center space-x-1">
                <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                <span>End Date</span>
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-slate-900/90 border border-slate-700 focus:border-indigo-500 text-white text-xs font-mono rounded-xl px-3 py-2.5 outline-none transition-all"
                required
              />
            </div>

            {/* Date Range Presets */}
            <div className="flex items-center space-x-1.5 pt-4">
              <button
                type="button"
                onClick={() => setPresetRange('last30')}
                className="px-3 py-2 text-xs font-semibold bg-slate-900/60 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-xl border border-slate-800 transition-all"
              >
                Last 30 Days
              </button>

              <button
                type="button"
                onClick={() => setPresetRange('lastWeek')}
                className="px-3 py-2 text-xs font-semibold bg-slate-900/60 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-xl border border-slate-800 transition-all"
              >
                Last Week
              </button>

              <button
                type="button"
                onClick={() => setPresetRange('yesterday')}
                className="px-3 py-2 text-xs font-semibold bg-slate-900/60 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-xl border border-slate-800 transition-all"
              >
                Yesterday
              </button>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setShowConfigDrawer(!showConfigDrawer)}
              className="flex items-center space-x-1.5 px-3.5 py-2.5 bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white font-semibold text-xs rounded-xl border border-slate-700 transition-all cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              <span>Configure Station Login</span>
              {showConfigDrawer ? <ChevronUp className="w-3.5 h-3.5 ml-1" /> : <ChevronDown className="w-3.5 h-3.5 ml-1" />}
            </button>

            <button
              type="submit"
              disabled={loading}
              className="flex items-center space-x-2 px-5 py-2.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 disabled:opacity-60 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-orange-500/20 transition-all cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Fetching...' : 'Fetch Solar Data'}</span>
            </button>
          </div>
        </form>

        {/* Inline Station Credentials Configuration Panel */}
        {showConfigDrawer && (
          <div className="pt-4 border-t border-slate-800/80 mt-4">
            <div className="p-4 rounded-xl bg-slate-950/70 border border-amber-500/30 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <KeyRound className="w-4 h-4 text-amber-400" />
                  <h4 className="text-xs font-bold text-slate-200">
                    Studer Innotec Portal Credentials for <span className="text-amber-400">{station}</span>
                  </h4>
                </div>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
                  Stored securely in DB
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Enter the email and password for {station} to authenticate with the Studer Innotec Portal and fetch live solar energy data.
              </p>

              <form onSubmit={handleSaveStationCredentials} className="flex flex-wrap items-center gap-3 pt-1">
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Portal Email / Username</label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="e.g. station.auth@company.com"
                      className="w-full bg-slate-900 border border-slate-700 focus:border-amber-500 text-white text-xs rounded-lg pl-9 pr-3 py-2 outline-none"
                      required
                    />
                  </div>
                </div>

                <div className="flex-1 min-w-[200px]">
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Portal Password</label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-3" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-slate-900 border border-slate-700 focus:border-amber-500 text-white text-xs rounded-lg pl-9 pr-3 py-2 outline-none"
                      required
                    />
                  </div>
                </div>

                <div className="pt-5">
                  <button
                    type="submit"
                    disabled={savingCreds}
                    className="flex items-center space-x-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg shadow transition-all cursor-pointer disabled:opacity-50"
                  >
                    {savingCreds ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>{savingCreds ? 'Saving...' : 'Save & Connect'}</span>
                  </button>
                </div>
              </form>

              {saveCredsSuccess && (
                <div className="p-2.5 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-xs flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{saveCredsSuccess}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Missing Credentials Guidance Banner */}
      {isStationConfigured === false && !data && !loading && (
        <div className="p-5 rounded-2xl bg-amber-950/40 border border-amber-500/30 text-amber-200 shadow-xl space-y-2">
          <div className="flex items-center space-x-2 text-amber-300 font-bold text-sm">
            <Info className="w-5 h-5 text-amber-400" />
            <span>Portal Credentials Required for {station}</span>
          </div>
          <p className="text-xs text-amber-200/80">
            Station <strong>{station}</strong> does not have Studer Portal login credentials saved in the database yet. Click <strong>"Configure Station Login"</strong> above or enter credentials to connect and fetch live data.
          </p>
        </div>
      )}

      {/* Error Alert */}
      {error && !error.includes('credentials not configured') && (
        <div className="p-4 rounded-2xl bg-rose-950/80 border border-rose-500/50 text-rose-200 shadow-xl flex items-start space-x-3">
          <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-rose-300">
              Fetch Error from Studer Portal Server
            </h4>
            <p className="text-xs mt-1">{error}</p>
          </div>
        </div>
      )}

      {/* Skeleton Loading State */}
      {loading && <StuderWidgetSkeleton stationName={station} />}

      {/* Main Metric Cards & Studer Portal Widget */}
      {!loading && data && (
        <div className="space-y-6">
          {/* 4 Primary Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Primary Metric: Solar Energy Generated (eAllSolar) */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-500/10 via-orange-500/10 to-slate-900 border border-amber-500/40 shadow-xl space-y-2 relative overflow-hidden group">
              <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                <Sun className="w-24 h-24 text-amber-400" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  Solar Generated (eAllSolar)
                </span>
                <div className="p-2 bg-amber-500/20 rounded-xl text-amber-300 border border-amber-500/30">
                  <Sun className="w-4 h-4" />
                </div>
              </div>
              <div className="flex items-baseline space-x-2 pt-1">
                <span className="text-3xl font-black text-amber-200 tracking-tight">
                  {data.eAllSolar !== null ? data.eAllSolar.toLocaleString() : 'N/A'}
                </span>
                <span className="text-sm font-bold text-amber-400 font-mono">kWh</span>
              </div>
              <p className="text-[11px] text-slate-400 font-medium">
                Total solar power generated during period
              </p>
            </div>

            {/* Metric 2: Total Energy Consumed (eAllConsumer) */}
            <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-300">
                  Total Consumed (eAllConsumer)
                </span>
                <div className="p-2 bg-indigo-500/20 rounded-xl text-indigo-300 border border-indigo-500/30">
                  <Zap className="w-4 h-4" />
                </div>
              </div>
              <div className="flex items-baseline space-x-2 pt-1">
                <span className="text-3xl font-black text-white tracking-tight">
                  {data.eAllConsumer !== null ? data.eAllConsumer.toLocaleString() : 'N/A'}
                </span>
                <span className="text-sm font-bold text-indigo-400 font-mono">kWh</span>
              </div>
              <p className="text-[11px] text-slate-400 font-medium">
                Total system electrical load consumed
              </p>
            </div>

            {/* Metric 3: Grid / Source Consumed (eAllSrcConsumed) */}
            <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
                  Source / Grid (eAllSrcConsumed)
                </span>
                <div className="p-2 bg-cyan-500/20 rounded-xl text-cyan-300 border border-cyan-500/30">
                  <Activity className="w-4 h-4" />
                </div>
              </div>
              <div className="flex items-baseline space-x-2 pt-1">
                <span className="text-3xl font-black text-white tracking-tight">
                  {data.eAllSrcConsumed !== null ? data.eAllSrcConsumed.toLocaleString() : 'N/A'}
                </span>
                <span className="text-sm font-bold text-cyan-400 font-mono">kWh</span>
              </div>
              <p className="text-[11px] text-slate-400 font-medium">
                Auxiliary grid/generator power imported
              </p>
            </div>

            {/* Metric 4: Solar Coverage % */}
            <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                  Solar Coverage
                </span>
                <div className="p-2 bg-emerald-500/20 rounded-xl text-emerald-300 border border-emerald-500/30">
                  <Sun className="w-4 h-4" />
                </div>
              </div>
              <div className="flex items-baseline space-x-1.5 pt-1">
                <span className="text-3xl font-black text-emerald-300 tracking-tight">
                  {data.solarCoveragePercent !== null ? `${data.solarCoveragePercent}%` : 'N/A'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-medium">
                {data.dateRangeText || 'Selected Date Range'}
              </p>
            </div>
          </div>

          {/* Studer Portal Format Pie Chart & Energy Overview Widget */}
          <StuderSolarCoverageCard
            solarCoveragePercent={data.solarCoveragePercent}
            eAllSolar={data.eAllSolar}
            eAllConsumer={data.eAllConsumer}
            eAllSrcConsumed={data.eAllSrcConsumed}
            dateRangeText={data.dateRangeText}
            daysText={data.daysText}
            stationName={station}
          />

          {/* System Daily Energy Bar Chart (GetXtSysE) */}
          <SystemDailyEnergyChart
            dailySeries={data.dailySeries}
            stationName={station}
            dateRangeText={data.dateRangeText}
          />
        </div>
      )}
    </div>
  );
};
