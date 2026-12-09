import React, { useState } from 'react';
import { ThemeToggle } from './ThemeToggle';
import {
  ShieldCheck,
  Lock,
  User,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  LogIn,
} from 'lucide-react';

export interface AuthUser {
  id?: number;
  userid: string;
  role: 'admin' | 'admin_user' | 'viewer';
}

interface LoginViewProps {
  onLoginSuccess: (user: AuthUser) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess }) => {
  const [userid, setUserid] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userid.trim() || !password) {
      setError('Please enter both User ID and Password.');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userid: userid.trim(),
          password,
        }),
      });

      const data = await res.json();

      if (!res.ok || data.status !== 'success' || !data.user) {
        throw new Error(data.error || 'Invalid User ID or Password.');
      }

      const authUser: AuthUser = {
        id: data.user.id,
        userid: data.user.userid,
        role: data.user.role,
      };

      localStorage.setItem('pmhbl_auth_user', JSON.stringify({ ...authUser, token: data.token }));
      setSuccessMsg(`Authenticated successfully as ${authUser.userid} (${authUser.role})`);

      setTimeout(() => {
        onLoginSuccess(authUser);
      }, 300);
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please verify your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center py-10 px-4 sm:px-6 lg:px-8 mesh-bg font-sans antialiased">
      <div className="fixed top-4 right-4 z-40"><ThemeToggle /></div>
      <div className="max-w-md w-full space-y-6">
        {/* Header Branding */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center p-3.5 bg-slate-900/90 text-indigo-400 rounded-3xl border border-indigo-500/30 shadow-2xl backdrop-blur-xl ring-1 ring-indigo-500/20">
            <ShieldCheck className="w-8 h-8 stroke-[2.2] text-indigo-400" />
          </div>
          <div>
            <h1 className="text-2xl font-black tracking-tight text-white drop-shadow-sm">
              Petronet MHB Limited Dashboard
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Authorized Access Only
            </p>
          </div>
        </div>

        {/* Main Authentication Card */}
        <div className="bg-slate-900/95 p-6 sm:p-8 rounded-3xl border border-slate-800 shadow-2xl space-y-6 backdrop-blur-2xl ring-1 ring-white/5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div className="flex items-center space-x-2 text-indigo-400 font-bold text-sm">
              <LogIn className="w-4 h-4 text-indigo-400" />
              <span>Sign In to System</span>
            </div>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="p-4 bg-rose-950/90 border border-rose-500/50 rounded-2xl text-rose-200 text-xs flex items-start space-x-3 shadow-xl animate-fadeIn">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-bold block text-rose-300">Access Denied</span>
                <p className="opacity-90 leading-relaxed text-rose-200/90">{error}</p>
              </div>
            </div>
          )}

          {/* Success Banner */}
          {successMsg && (
            <div className="p-4 bg-emerald-950/90 border border-emerald-500/50 rounded-2xl text-emerald-200 text-xs flex items-start space-x-3 shadow-xl animate-fadeIn">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-bold block text-emerald-300">Authentication Successful</span>
                <p className="opacity-90 leading-relaxed text-emerald-200/90">{successMsg}</p>
              </div>
            </div>
          )}

          {/* Sign In Form */}
          <form onSubmit={handleSignIn} className="space-y-4 text-xs">
            <div>
              <label className="block text-slate-300 font-semibold mb-1.5 flex items-center justify-between">
                <span>User ID / Username</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  value={userid}
                  onChange={(e) => setUserid(e.target.value)}
                  placeholder="e.g. user, admin user, or admin"
                  className="w-full bg-slate-950 border border-slate-800 text-slate-100 font-mono rounded-xl px-3.5 py-3 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 pl-10 transition-all placeholder-slate-600"
                />
                <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
              </div>
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1.5">
                <span>Password</span>
              </label>
              <div className="relative">
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full bg-slate-950 border border-slate-800 text-slate-100 font-mono rounded-xl px-3.5 py-3 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 pl-10 transition-all placeholder-slate-600"
                />
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-2xl shadow-xl transition-all transform hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-center space-x-2 disabled:opacity-50 ring-1 ring-indigo-400/30"
            >
              <span>{loading ? 'Verifying Credentials...' : 'Sign In to Portal'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
