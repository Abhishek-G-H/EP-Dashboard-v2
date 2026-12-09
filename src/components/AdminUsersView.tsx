import React, { useState, useEffect } from 'react';
import { authHeaders } from '../lib/session';
import {
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Trash2,
  Edit2,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  X,
  Users,
  Shield,
  User,
  Info,
  Sun,
  KeyRound,
  Eye,
  EyeOff,
  Save,
  Database,
  Lock,
} from 'lucide-react';

export interface AdminUser {
  id: number;
  username: string;
  role: 'admin' | 'admin_user';
  createdAt: string | null;
  updatedAt: string | null;
}

export interface StuderLocationCred {
  id: number;
  station: string;
  email: string;
  password: string;
  updatedAt: string;
}

interface AdminUsersViewProps {
  currentUserEmail?: string | null;
}

export function AdminUsersView({ currentUserEmail }: AdminUsersViewProps) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<string>('all');

  // Modal / Form state for Admin Users
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [formUsername, setFormUsername] = useState<string>('');
  const [formPassword, setFormPassword] = useState<string>('');
  const [formRole, setFormRole] = useState<'admin' | 'admin_user'>('admin_user');
  const [saving, setSaving] = useState<boolean>(false);

  // Delete confirmation for Admin Users
  const [deletingUser, setDeletingUser] = useState<AdminUser | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  // Studer Location Credentials State
  const [studerLocations, setStuderLocations] = useState<StuderLocationCred[]>([]);
  const [loadingStuderLocs, setLoadingStuderLocs] = useState<boolean>(false);
  const [savingStuderLoc, setSavingStuderLoc] = useState<boolean>(false);
  const [deletingStuderLocId, setDeletingStuderLocId] = useState<number | null>(null);
  const [visiblePasswords, setVisiblePasswords] = useState<Record<number, boolean>>({});
  const [studerLocStatusMsg, setStuderLocStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modal State for Studer Location Credential Add/Edit
  const [isLocModalOpen, setIsLocModalOpen] = useState<boolean>(false);
  const [editingLoc, setEditingLoc] = useState<StuderLocationCred | null>(null);
  const [formLocStation, setFormLocStation] = useState<string>('SV-05');
  const [formLocEmail, setFormLocEmail] = useState<string>('');
  const [formLocPassword, setFormLocPassword] = useState<string>('');

  const fetchUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin-users');
      if (!res.ok) {
        throw new Error(`Server returned status ${res.status}`);
      }
      const data = await res.json();
      if (data.status === 'success' && Array.isArray(data.users)) {
        setUsers(data.users);
      } else {
        throw new Error(data.error || 'Failed to fetch admin users');
      }
    } catch (err: any) {
      console.error('Error loading admin users:', err);
      setError(err.message || 'Could not load admin user list');
    } finally {
      setLoading(false);
    }
  };

  const fetchStuderLocations = async () => {
    setLoadingStuderLocs(true);
    try {
      const res = await fetch('/api/admin/studer-locations', { headers: authHeaders() });
      const data = await res.json();
      if (data.status === 'success' && Array.isArray(data.locations)) {
        setStuderLocations(data.locations);
      }
    } catch (err: any) {
      console.error('Failed to load Studer location credentials:', err);
    } finally {
      setLoadingStuderLocs(false);
    }
  };

  useEffect(() => {
    fetchUsers();
    fetchStuderLocations();
  }, []);

  const togglePasswordVisibility = (id: number) => {
    setVisiblePasswords((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleOpenAddLocModal = () => {
    setEditingLoc(null);
    setFormLocStation('SV-01');
    setFormLocEmail('');
    setFormLocPassword('');
    setIsLocModalOpen(true);
  };

  const handleOpenEditLocModal = (loc: StuderLocationCred) => {
    setEditingLoc(loc);
    setFormLocStation(loc.station);
    setFormLocEmail(loc.email);
    setFormLocPassword(loc.password);
    setIsLocModalOpen(true);
  };

  const handleSaveLocationCred = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formLocStation.trim() || !formLocEmail.trim() || !formLocPassword.trim()) {
      setStuderLocStatusMsg({ type: 'error', text: 'All fields (Station, Email, Password) are required.' });
      return;
    }

    setSavingStuderLoc(true);
    setStuderLocStatusMsg(null);
    try {
      const res = await fetch('/api/admin/studer-locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          station: formLocStation.trim().toUpperCase(),
          email: formLocEmail.trim(),
          password: formLocPassword.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setStuderLocStatusMsg({
          type: 'success',
          text: `Studer Portal credentials for ${formLocStation.trim().toUpperCase()} saved successfully!`,
        });
        setIsLocModalOpen(false);
        fetchStuderLocations();
      } else {
        throw new Error(data.error || 'Failed to save location credentials');
      }
    } catch (err: any) {
      setStuderLocStatusMsg({ type: 'error', text: err.message || 'Error saving location credentials' });
    } finally {
      setSavingStuderLoc(false);
    }
  };

  const handleDeleteLocationCred = async (id: number, stationName: string) => {
    if (!confirm(`Are you sure you want to delete Studer credentials for ${stationName}?`)) return;

    setDeletingStuderLocId(id);
    try {
      const res = await fetch(`/api/admin/studer-locations/${id}`, { method: 'DELETE', headers: authHeaders() });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setStuderLocStatusMsg({ type: 'success', text: `Credentials for ${stationName} deleted.` });
        fetchStuderLocations();
      } else {
        throw new Error(data.error || 'Failed to delete location credential');
      }
    } catch (err: any) {
      setStuderLocStatusMsg({ type: 'error', text: err.message || 'Error deleting location credential' });
    } finally {
      setDeletingStuderLocId(null);
    }
  };

  const handleOpenAddModal = () => {
    setEditingUser(null);
    setFormUsername('');
    setFormPassword('');
    setFormRole('admin_user');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (user: AdminUser) => {
    setEditingUser(user);
    setFormUsername(user.username);
    setFormPassword('');
    setFormRole(user.role);
    setIsModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formUsername.trim()) {
      setError('User ID / Username cannot be empty');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: formUsername.trim(),
          password: formPassword || undefined,
          role: formRole,
        }),
      });

      const data = await res.json();
      if (!res.ok || data.status !== 'success') {
        throw new Error(data.error || 'Failed to save admin user');
      }

      setSuccessMsg(
        editingUser
          ? `Updated role for ${formUsername.trim()} to ${formRole}`
          : `Added ${formUsername.trim()} as ${formRole}`
      );
      setIsModalOpen(false);
      fetchUsers();
    } catch (err: any) {
      setError(err.message || 'Failed to save user');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deletingUser) return;
    setDeleting(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await fetch(`/api/admin-users/${deletingUser.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok || data.status !== 'success') {
        throw new Error(data.error || 'Failed to delete user');
      }

      setSuccessMsg(`Removed ${deletingUser.username} from admin users`);
      setDeletingUser(null);
      fetchUsers();
    } catch (err: any) {
      setError(err.message || 'Failed to delete user');
    } finally {
      setDeleting(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    const matchesSearch = u.username.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRole = roleFilter === 'all' || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  const totalAdmins = users.filter((u) => u.role === 'admin').length;
  const totalAdminUsers = users.filter((u) => u.role === 'admin_user').length;

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="bg-slate-900/90 backdrop-blur-xl rounded-xl border border-slate-800 p-6 shadow-2xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-indigo-400 font-semibold text-sm mb-1">
              <ShieldCheck className="w-4 h-4 text-indigo-400" />
              <span>Role-Based Access Control (RBAC) Management</span>
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Admin User Management</h1>
            <p className="text-slate-400 text-sm mt-1">
              Configure system roles for registered users. Managed users can access specific pages: Viewers (DB Comparison only), Admin Users (All 3 extraction & CRUD pages), and System Admins (Full access + User Management).
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={fetchUsers}
              disabled={loading}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-indigo-400' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              onClick={handleOpenAddModal}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-500 shadow-lg shadow-indigo-600/30 rounded-lg transition-all transform hover:-translate-y-0.5"
            >
              <UserPlus className="w-4 h-4" />
              <span>+ Add Admin User</span>
            </button>
          </div>
        </div>
      </div>

      {/* Notifications */}
      {error && (
        <div className="bg-rose-950/80 border border-rose-800/80 text-rose-200 rounded-lg p-4 flex items-start gap-3 backdrop-blur-md">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="flex-1 text-sm font-medium">{error}</div>
          <button onClick={() => setError(null)} className="text-rose-400 hover:text-rose-200">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-950/80 border border-emerald-800/80 text-emerald-200 rounded-lg p-4 flex items-start gap-3 backdrop-blur-md">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="flex-1 text-sm font-medium">{successMsg}</div>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-400 hover:text-emerald-200">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Stats Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-slate-900/80 backdrop-blur-xl rounded-xl border border-slate-800 p-5 shadow-lg flex items-center gap-4">
          <div className="p-3 bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 rounded-xl">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">System Admins (admin)</div>
            <div className="text-2xl font-bold text-white mt-0.5">{totalAdmins}</div>
            <div className="text-xs text-slate-400 mt-0.5">Full access + Admin user CRUD</div>
          </div>
        </div>

        <div className="bg-slate-900/80 backdrop-blur-xl rounded-xl border border-slate-800 p-5 shadow-lg flex items-center gap-4">
          <div className="p-3 bg-blue-500/10 text-blue-400 border border-blue-500/20 rounded-xl">
            <UserCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Admin Users (admin_user)</div>
            <div className="text-2xl font-bold text-white mt-0.5">{totalAdminUsers}</div>
            <div className="text-xs text-slate-400 mt-0.5">Extractor, DB Comparison & DB CRUD</div>
          </div>
        </div>

        <div className="bg-slate-900/80 backdrop-blur-xl rounded-xl border border-slate-800 p-5 shadow-lg flex items-center gap-4">
          <div className="p-3 bg-slate-800 text-slate-300 border border-slate-700/50 rounded-xl">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Default Viewers (viewer)</div>
            <div className="text-2xl font-bold text-white mt-0.5">All Other Domain Users</div>
            <div className="text-xs text-slate-400 mt-0.5">Restricted to DB Comparison view</div>
          </div>
        </div>
      </div>

      {/* Studer Portal Location Authentication Credentials Table */}
      <div className="bg-slate-900/90 backdrop-blur-xl rounded-xl border border-slate-800 p-6 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded-xl">
              <Sun className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                <span>Studer Portal Location Credentials</span>
                <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-500/20 text-amber-300 rounded-full border border-amber-500/30 flex items-center gap-1">
                  <Database className="w-3 h-3" />
                  <span>Admin DB Stored</span>
                </span>
              </h2>
              <p className="text-slate-400 text-xs mt-0.5">
                Centralized location-specific Studer Portal login credentials stored in PostgreSQL database (<span className="font-mono text-indigo-300">studer_location_credentials</span>). When solar data is requested for a selected station (e.g. SV-05, SV-06, SV-07), backend automatically fetches credentials for that station to authenticate.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={fetchStuderLocations}
              disabled={loadingStuderLocs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingStuderLocs ? 'animate-spin text-amber-400' : ''}`} />
              <span>Reload DB</span>
            </button>
            <button
              onClick={handleOpenAddLocModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-900 bg-amber-400 hover:bg-amber-300 rounded-lg transition-all shadow-md shadow-amber-400/20"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>+ Add Location Credential</span>
            </button>
          </div>
        </div>

        {studerLocStatusMsg && (
          <div
            className={`p-3.5 rounded-lg border text-xs flex items-center justify-between ${
              studerLocStatusMsg.type === 'success'
                ? 'bg-emerald-950/80 border-emerald-800 text-emerald-200'
                : 'bg-rose-950/80 border-rose-800 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {studerLocStatusMsg.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{studerLocStatusMsg.text}</span>
            </div>
            <button onClick={() => setStuderLocStatusMsg(null)} className="opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Location Credentials Table */}
        <div className="overflow-x-auto border border-slate-800 rounded-lg bg-slate-950/40">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-900/80 border-b border-slate-800 text-slate-400 uppercase tracking-wider font-semibold">
              <tr>
                <th className="px-4 py-3">Location / Station</th>
                <th className="px-4 py-3">Studer Portal User Email / ID</th>
                <th className="px-4 py-3">Studer Portal Password</th>
                <th className="px-4 py-3">Last Updated</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              {studerLocations.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    No location credentials configured in Admin DB yet.
                  </td>
                </tr>
              ) : (
                studerLocations.map((loc) => {
                  const isVisible = !!visiblePasswords[loc.id];
                  return (
                    <tr key={loc.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30 rounded-lg">
                          <Sun className="w-3.5 h-3.5 text-amber-400" />
                          <span>{loc.station}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-200">
                        {loc.email}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-300">
                            {isVisible ? loc.password : '••••••••••••'}
                          </span>
                          <button
                            type="button"
                            onClick={() => togglePasswordVisibility(loc.id)}
                            className="p-1 text-slate-400 hover:text-slate-200 transition-colors"
                            title={isVisible ? 'Hide password' : 'Show password'}
                          >
                            {isVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-400 text-[11px] font-mono">
                        {new Date(loc.updatedAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => handleOpenEditLocModal(loc)}
                            className="p-1.5 bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 rounded-lg transition-colors"
                            title="Edit Location Credentials"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteLocationCred(loc.id, loc.station)}
                            disabled={deletingStuderLocId === loc.id}
                            className="p-1.5 bg-rose-950/50 hover:bg-rose-900/60 text-rose-300 border border-rose-800/50 rounded-lg transition-colors disabled:opacity-50"
                            title="Delete Location Credentials"
                          >
                            {deletingStuderLocId === loc.id ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin text-rose-400" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Filters and Table */}
      <div className="bg-slate-900/90 backdrop-blur-xl rounded-xl border border-slate-800 shadow-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 bg-slate-950/60 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by username / email..."
              className="w-full pl-9 pr-4 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto">
            <label className="text-xs font-semibold text-slate-400 uppercase">Role Filter:</label>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Roles ({users.length})</option>
              <option value="admin">System Admin (admin)</option>
              <option value="admin_user">Admin User (admin_user)</option>
            </select>
            <button
              onClick={handleOpenAddModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>+ Add User</span>
            </button>
          </div>
        </div>

        {/* User List Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-950/90 text-slate-300 text-xs font-semibold uppercase tracking-wider border-b border-slate-800">
                <th className="py-3.5 px-4">User Name / Email</th>
                <th className="py-3.5 px-4">Assigned Role</th>
                <th className="py-3.5 px-4">Role Description</th>
                <th className="py-3.5 px-4">Created At</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-sm">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-indigo-400 mb-2" />
                    Loading admin users from database...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    No admin users found matching query.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isPrimaryRoot = u.username.toLowerCase() === 'abhishekgh@petronetmhbl.com';
                  const isCurrent = currentUserEmail?.toLowerCase() === u.username.toLowerCase();

                  return (
                    <tr key={u.id} className="hover:bg-slate-800/50 transition-colors">
                      <td className="py-3.5 px-4 font-medium text-slate-100">
                        <div className="flex items-center gap-2">
                          <User className="w-4 h-4 text-slate-400" />
                          <span className="font-mono text-slate-200">{u.username}</span>
                          {isPrimaryRoot && (
                            <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-500/20 text-amber-300 rounded-full border border-amber-500/30">
                              Primary Root Admin
                            </span>
                          )}
                          {isCurrent && (
                            <span className="px-2 py-0.5 text-[10px] font-bold bg-indigo-500/20 text-indigo-300 rounded-full border border-indigo-500/30">
                              You
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        {u.role === 'admin' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-indigo-500/20 text-indigo-300 rounded-full border border-indigo-500/30">
                            <Shield className="w-3.5 h-3.5 text-indigo-400" />
                            Admin
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-blue-500/20 text-blue-300 rounded-full border border-blue-500/30">
                            <UserCheck className="w-3.5 h-3.5 text-blue-400" />
                            Admin User
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-400 text-xs">
                        {u.role === 'admin'
                          ? 'All 3 main tools + Manage Admin Users'
                          : 'Table Extractor, DB Comparison & DB CRUD'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-400 text-xs">
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : 'Initial'}
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-2">
                        <button
                          onClick={() => handleOpenEditModal(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-indigo-300 bg-indigo-950/60 hover:bg-indigo-900/80 border border-indigo-800/50 rounded-md transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>Edit Role</span>
                        </button>

                        <button
                          onClick={() => setDeletingUser(u)}
                          disabled={isPrimaryRoot}
                          title={isPrimaryRoot ? 'Primary root admin cannot be deleted' : 'Delete user role'}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-300 bg-rose-950/60 hover:bg-rose-900/80 border border-rose-800/50 rounded-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 rounded-xl shadow-2xl border border-slate-800 max-w-md w-full overflow-hidden text-slate-100">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/80">
              <div className="flex items-center gap-2 text-indigo-400 font-semibold">
                <ShieldCheck className="w-5 h-5" />
                <span>{editingUser ? 'Edit User Role' : 'Add New Admin User'}</span>
              </div>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  User ID / Username
                </label>
                <input
                  type="text"
                  required
                  value={formUsername}
                  onChange={(e) => setFormUsername(e.target.value)}
                  placeholder="e.g. user, admin user, or admin"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Password {editingUser ? '(Leave empty to keep existing password)' : ''}
                </label>
                <input
                  type="password"
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  placeholder={editingUser ? '••••••••' : 'Enter password'}
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Assign System Role
                </label>
                <select
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value as 'admin' | 'admin_user')}
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="admin">System Admin (admin) — Can edit admin users & all 3 pages</option>
                  <option value="admin_user">Admin User (admin_user) — Can view & edit Extractor, DB Comparison & DB CRUD</option>
                </select>
              </div>

              <div className="bg-slate-950/80 p-3.5 rounded-lg border border-slate-800 text-xs text-slate-300 flex items-start gap-2">
                <Info className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-slate-200">Role Access Matrix:</strong>
                  <ul className="list-disc ml-4 mt-1 space-y-0.5 text-slate-400">
                    <li><strong className="text-slate-200">Viewer:</strong> DB Comparison only</li>
                    <li><strong className="text-slate-200">Admin User:</strong> Extractor + DB Comparison + DB CRUD</li>
                    <li><strong className="text-slate-200">Admin:</strong> All tools + User Management</li>
                  </ul>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors disabled:opacity-50 shadow-md"
                >
                  {saving && <RefreshCw className="w-4 h-4 animate-spin" />}
                  <span>{editingUser ? 'Update User Role' : 'Add User'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deletingUser && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 rounded-xl shadow-2xl border border-slate-800 max-w-sm w-full p-5 space-y-4 text-slate-100">
            <div className="flex items-center gap-3 text-rose-400">
              <div className="p-2.5 bg-rose-500/10 border border-rose-500/20 rounded-full">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-white">Revoke Admin Access?</h3>
                <p className="text-xs text-slate-400">Confirm removing user role</p>
              </div>
            </div>

            <p className="text-sm text-slate-300">
              Are you sure you want to remove <strong className="text-white">{deletingUser.username}</strong> from the admin users table?
              Their role will revert to default <strong className="text-white">viewer</strong>.
            </p>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
              <button
                onClick={() => setDeletingUser(null)}
                className="px-3.5 py-1.5 text-sm font-medium text-slate-300 hover:bg-slate-800 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteUser}
                disabled={deleting}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors disabled:opacity-50 shadow-md"
              >
                {deleting && <RefreshCw className="w-4 h-4 animate-spin" />}
                <span>Remove Access</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Location Credential Modal */}
      {isLocModalOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 rounded-xl shadow-2xl border border-slate-800 max-w-md w-full overflow-hidden text-slate-100">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/80">
              <div className="flex items-center gap-2 text-amber-400 font-semibold">
                <Sun className="w-5 h-5 text-amber-400" />
                <span>{editingLoc ? 'Edit Location Credentials' : 'Add Location Credentials'}</span>
              </div>
              <button onClick={() => setIsLocModalOpen(false)} className="text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLocationCred} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Location / Station Code
                </label>
                <select
                  value={formLocStation}
                  onChange={(e) => setFormLocStation(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="SV-01">SV-01 (Station 01)</option>
                  <option value="SV-02">SV-02 (Station 02)</option>
                  <option value="SV-03">SV-03 (Station 03)</option>
                  <option value="SV-04">SV-04 (Station 04)</option>
                  <option value="SV-05">SV-05 (Station 05)</option>
                  <option value="SV-06">SV-06 (Station 06)</option>
                  <option value="SV-07">SV-07 (Station 07)</option>
                  <option value="SV-08">SV-08 (Station 08)</option>
                  <option value="SV-09">SV-09 (Station 09)</option>
                  <option value="SV-10">SV-10 (Station 10)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Studer Portal User Email / ID
                </label>
                <input
                  type="email"
                  required
                  value={formLocEmail}
                  onChange={(e) => setFormLocEmail(e.target.value)}
                  placeholder="e.g. rajasekaran@petronetmhbl.com"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100 font-mono placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Studer Portal Password
                </label>
                <input
                  type="password"
                  required
                  value={formLocPassword}
                  onChange={(e) => setFormLocPassword(e.target.value)}
                  placeholder="Enter portal password"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-100 font-mono placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="bg-amber-950/30 p-3 rounded-lg border border-amber-800/40 text-xs text-amber-200/90 flex items-start gap-2">
                <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  When solar data is requested for station <strong className="text-amber-300 font-mono">{formLocStation}</strong>, the backend will automatically authenticate with these credentials to fetch solar data.
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsLocModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingStuderLoc}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-900 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors disabled:opacity-50 shadow-md"
                >
                  {savingStuderLoc && <RefreshCw className="w-4 h-4 animate-spin text-slate-900" />}
                  <span>Save Location Credentials</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
