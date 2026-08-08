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
  Lock,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Download,
  Terminal,
  ExternalLink,
  ShieldAlert,
  Info,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { StuderSolarCoverageCard } from './StuderSolarCoverageCard';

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
}

export const SolarDashboardView: React.FC = () => {
  // Station Selection
  const [station, setStation] = useState<string>('SV-10');

  // Default date range: June 2026 (2026-06-01 to 2026-06-30)
  const [startDate, setStartDate] = useState<string>('2026-06-01');
  const [endDate, setEndDate] = useState<string>('2026-06-30');

  // Studer Portal Authentication Credentials
  const [email, setEmail] = useState<string>('rajasekaran@petronetmhbl.com');
  const [password, setPassword] = useState<string>('Admin@123');
  const [loggingIn, setLoggingIn] = useState<boolean>(false);
  const [loginStatus, setLoginStatus] = useState<string | null>(null);

  // Session cookie input (pre-populated with active session cookie for SV-01 / SV-02 / SV-03 / SV-04 / SV-10)
  const [sessionCookie, setSessionCookie] = useState<string>(
    'ASP.NET_SessionId=0udgq4qdmjydahdplhqc011q; ARRAffinity=9b55f43041093c57fdd3e72dc615b3724e30074039132b6a6e5e9180dd46d55b; ARRAffinitySameSite=9b55f43041093c57fdd3e72dc615b3724e30074039132b6a6e5e9180dd46d55b; _gid=GA1.2.810987645.1786185354; .ASPXAUTH=1EFB918ED5EE50E7B03F672E90040A1539495C7E7E833AA2190304834F0F5EF0EDC63316AE26D2A6413AC1E129313B2B03B5BE464C7DC6C51F0ED0E4533920786BD65CF0AB647F494272ED183C73D5E85F6562AB0BEF3BDABB3794C302BC5EE593A80C0C44533624FCBB28CF278BA6EB4B142707893507A5D5853F0ED8FD981D; _ga_BN9TXT73G5=GS2.1.s1786190619$o2$g1$t1786191724$j60$l0$h0; _ga=GA1.2.1346456516.1786185354'
  );

  const [showCookieSettings, setShowCookieSettings] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [data, setData] = useState<SolarDataResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Tab for API code snippet preview
  const [codeTab, setCodeTab] = useState<'curl' | 'js' | 'python'>('js');
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  // Auto fetch initial data on mount and fetch DB stored credentials
  useEffect(() => {
    const loadStoredCredentials = async () => {
      try {
        const res = await fetch('/api/admin/studer-credentials');
        const data = await res.json();
        if (data.status === 'success') {
          if (data.email) setEmail(data.email);
          if (data.password) setPassword(data.password);
        }
      } catch (e) {
        console.warn('Could not load Studer credentials from Admin DB:', e);
      }
    };

    loadStoredCredentials();
    fetchSolarData('2026-06-01', '2026-06-30', 'SV-10');
  }, []);

  // Fetch solar data from server proxy
  const fetchSolarData = async (start: string, end: string, targetStation?: string) => {
    const activeStation = targetStation || station;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/studer/solar', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          startDate: start,
          endDate: end,
          station: activeStation,
          email,
          password,
          sessionCookie: sessionCookie || undefined,
        }),
      });

      let result: any;
      const textResponse = await response.text();
      try {
        result = JSON.parse(textResponse);
      } catch (parseError) {
        throw new Error('Server proxy returned an invalid non-JSON response. Please check server logs.');
      }

      if (!response.ok || result.error) {
        throw new Error(result.error || 'Failed to fetch solar data from server');
      }

      if (result.sessionCookie) {
        setSessionCookie(result.sessionCookie);
      }

      setData(result.data);
    } catch (err: any) {
      console.error('Error fetching solar data:', err);
      setError(err.message || 'Error communicating with server proxy');
    } finally {
      setLoading(false);
    }
  };

  // Dedicated Login & Session ID Fetcher
  const handlePortalLogin = async () => {
    setLoggingIn(true);
    setLoginStatus(null);
    setError(null);
    try {
      const response = await fetch('/api/studer/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });

      const result = await response.json();

      if (!response.ok || result.error) {
        throw new Error(result.error || 'Portal authentication failed');
      }

      setSessionCookie(result.sessionCookie);
      setLoginStatus('Authentication successful! Fresh session ID & .ASPXAUTH cookie generated.');
      
      // Immediately refresh solar data with new session
      fetchSolarData(startDate, endDate);
    } catch (err: any) {
      console.error('Login error:', err);
      setError(err.message || 'Failed to authenticate with Studer portal');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchSolarData(startDate, endDate);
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
    fetchSolarData(start, end);
  };

  const exportExcel = () => {
    if (!data) return;
    const exportRows = [
      { Metric: 'Solar Energy Generated (eAllSolar)', Value: data.eAllSolar ?? 'N/A', Unit: 'kWh' },
      { Metric: 'Total Energy Consumed (eAllConsumer)', Value: data.eAllConsumer ?? 'N/A', Unit: 'kWh' },
      { Metric: 'Grid / Source Consumed (eAllSrcConsumed)', Value: data.eAllSrcConsumed ?? 'N/A', Unit: 'kWh' },
      { Metric: 'Solar Coverage', Value: data.solarCoveragePercent ?? 'N/A', Unit: '%' },
      { Metric: 'Date Range', Value: data.dateRangeText, Unit: '' },
      { Metric: 'Days Inspected', Value: data.daysText, Unit: '' },
    ];

    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Solar_Report');
    XLSX.writeFile(workbook, `Petronet_Solar_Report_${startDate}_to_${endDate}.xlsx`);
  };

  const getJsSnippet = () => {
    return `// Call your website's backend server proxy endpoint with email & password or sessionCookie
const response = await fetch('/api/studer/solar', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    station: '${station}',      // 'SV-03' (#15540), 'SV-04' (#14099), 'SV-05' (#15581), 'SV-06' (#15534), or 'SV-07' (#15538)
    email: '${email}',
    password: '${password}',
    startDate: '${startDate}', // YYYY-MM-DD
    endDate: '${endDate}'     // YYYY-MM-DD
  })
});

const result = await response.json();
console.log('Solar Energy Generated (eAllSolar):', result.data.eAllSolar, 'kWh');
console.log('Active Session Cookie:', result.sessionCookie);`;
  };

  const getCurlSnippet = () => {
    return `curl -X POST 'https://your-domain.com/api/studer/solar' \\
  -H 'Content-Type: application/json' \\
  -d '{
    "station": "${station}",
    "email": "${email}",
    "password": "${password}",
    "startDate": "${startDate}",
    "endDate": "${endDate}"
  }'`;
  };

  const getPythonSnippet = () => {
    return `import requests

url = "https://your-domain.com/api/studer/solar"
payload = {
    "station": "${station}",
    "email": "${email}",
    "password": "${password}",
    "startDate": "${startDate}",
    "endDate": "${endDate}"
}

response = requests.post(url, json=payload)
data = response.json()

print(f"Solar Generated (eAllSolar): {data['data']['eAllSolar']} kWh")
print(f"Solar Coverage: {data['data']['solarCoveragePercent']}%")`;
  };

  const copySnippet = () => {
    let snippet = getJsSnippet();
    if (codeTab === 'curl') snippet = getCurlSnippet();
    if (codeTab === 'python') snippet = getPythonSnippet();

    navigator.clipboard.writeText(snippet);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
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
                <span>Station</span>
              </label>
              <div>
                <select
                  value={station}
                  onChange={(e) => {
                    const newStation = e.target.value;
                    setStation(newStation);
                    fetchSolarData(startDate, endDate, newStation);
                  }}
                  className="bg-slate-900/90 border border-slate-700 focus:border-amber-500 text-amber-300 text-xs font-semibold rounded-xl px-3 py-2.5 outline-none transition-all cursor-pointer"
                >
                  <option value="SV-01">SV-01</option>
                  <option value="SV-02">SV-02</option>
                  <option value="SV-03">SV-03</option>
                  <option value="SV-04">SV-04</option>
                  <option value="SV-05">SV-05</option>
                  <option value="SV-06">SV-06</option>
                  <option value="SV-07">SV-07</option>
                  <option value="SV-08">SV-08</option>
                  <option value="SV-09">SV-09</option>
                  <option value="SV-10">SV-10</option>
                </select>
              </div>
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

          <div className="flex flex-wrap items-center space-x-2">
            {data && (
              <button
                type="button"
                onClick={exportExcel}
                className="flex items-center space-x-1.5 px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl shadow-md transition-all border border-emerald-400/30"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Export Solar Data</span>
              </button>
            )}

            <a
              href="https://portal.studer-innotec.com/Datalog/Index"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center space-x-1.5 px-3 py-2.5 glass-button text-slate-200 text-xs font-semibold rounded-xl transition-all"
            >
              <span>Open Portal</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-70" />
            </a>

            <button
              type="button"
              onClick={() => setShowCookieSettings(!showCookieSettings)}
              className="p-2.5 glass-button text-slate-300 hover:text-white rounded-xl text-xs font-semibold transition-all flex items-center space-x-1.5"
              title="Configure Session Cookies"
            >
              <Lock className="w-3.5 h-3.5 text-indigo-400" />
              <span className="hidden sm:inline">Portal Session</span>
              {showCookieSettings ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            <button
              type="submit"
              disabled={loading}
              className="flex items-center space-x-2 px-5 py-2.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 disabled:opacity-60 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-orange-500/20 transition-all"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Fetching...' : 'Fetch Solar Data'}</span>
            </button>
          </div>
        </form>

        {/* Collapsible Session Cookie Drawer */}
        {showCookieSettings && (
          <div className="pt-3 border-t border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-200 flex items-center space-x-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                <span>Studer Portal Cookie Header (.ASPXAUTH / Session ID)</span>
              </label>
              <span className="text-[10px] text-slate-400 font-mono">
                Uses active default session if unchanged
              </span>
            </div>
            <textarea
              rows={2}
              value={sessionCookie}
              onChange={(e) => setSessionCookie(e.target.value)}
              className="w-full bg-slate-950/90 border border-slate-800 focus:border-amber-500/60 text-slate-300 text-[11px] font-mono rounded-xl p-2.5 outline-none transition-all"
              placeholder="ASP.NET_SessionId=...; .ASPXAUTH=..."
            />
          </div>
        )}
      </div>

      {/* Error Alert */}
      {error && (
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

      {/* Main Metric Cards & Studer Portal Widget */}
      {data && (
        <div className="space-y-6">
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
        </div>
      )}


    </div>
  );
};
