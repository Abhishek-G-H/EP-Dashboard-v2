import React, { useState, useEffect, useMemo } from 'react';
import {
  Database,
  Plus,
  Search,
  RefreshCw,
  Pencil,
  Trash2,
  Eye,
  Filter,
  CheckCircle2,
  AlertCircle,
  X,
  FileText,
  Calendar,
  MapPin,
  Tag,
  Hash,
  Activity,
  Layers,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

export interface DbRecord {
  year: string;
  location: string;
  season: string;
  earthPitNo: string;
  inspectionDate?: string | null;
  epValue?: string | null;
  gridValue?: string | null;
  description?: string | null;
  checkForExternalDamage?: string | null;
  checkForAvailabilityOfPitMarkers?: string | null;
  checkContinuityOfEarthingConductors?: string | null;
  remarks?: string | null;
  reviewByName?: string | null;
  reviewByDesignation?: string | null;
  workDoneByName?: string | null;
  workDoneByDesignation?: string | null;
  equipmentNo?: string | null;
  permitNo?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

const DEFAULT_FORM: DbRecord = {
  year: '2025',
  location: 'Mangalore',
  season: 'Pre Monsoon',
  earthPitNo: '',
  inspectionDate: '',
  epValue: '',
  gridValue: '',
  description: '',
  equipmentNo: '',
  permitNo: '',
  checkForExternalDamage: 'OK',
  checkForAvailabilityOfPitMarkers: 'Yes',
  checkContinuityOfEarthingConductors: 'OK',
  remarks: '',
  workDoneByName: '',
  workDoneByDesignation: '',
  reviewByName: '',
  reviewByDesignation: '',
};

export const DbCrudView: React.FC = () => {
  const [records, setRecords] = useState<DbRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Options for filter dropdowns
  const [years, setYears] = useState<string[]>([]);
  const [locations, setLocations] = useState<string[]>([]);

  // Filter state
  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [selectedLocation, setSelectedLocation] = useState<string>('ALL');
  const [selectedSeason, setSelectedSeason] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 15;

  // Modals state
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [editingRecord, setEditingRecord] = useState<DbRecord | null>(null); // null means CREATE mode
  const [form, setForm] = useState<DbRecord>(DEFAULT_FORM);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // View Record Modal
  const [viewingRecord, setViewingRecord] = useState<DbRecord | null>(null);

  // Delete Modal
  const [deletingRecord, setDeletingRecord] = useState<DbRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Multi-row Selection State
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [isBatchDeleteModalOpen, setIsBatchDeleteModalOpen] = useState<boolean>(false);
  const [isBatchDeleting, setIsBatchDeleting] = useState<boolean>(false);

  // Helper to generate composite key for a record
  const getRecordKey = (r: DbRecord) => `${r.year}|${r.location}|${r.season}|${r.earthPitNo}`;

  // Notification Banner
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Fetch filter options (years and locations)
  const fetchOptions = async () => {
    try {
      const res = await fetch('/api/records/options');
      if (res.ok) {
        const data = await res.json();
        setYears(data.years || []);
        setLocations(data.locations || []);
      }
    } catch (e) {
      console.warn('Failed to load filter options:', e);
    }
  };

  // Fetch all records from DB
  const fetchRecords = async () => {
    setLoading(true);
    setError(null);
    try {
      const queryParams = new URLSearchParams();
      if (selectedYear !== 'ALL') queryParams.append('year', selectedYear);
      if (selectedLocation !== 'ALL') queryParams.append('location', selectedLocation);
      if (selectedSeason !== 'ALL') queryParams.append('season', selectedSeason);

      const res = await fetch(`/api/records?${queryParams.toString()}`);
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to fetch database records');
      }
      const data = await res.json();
      setRecords(data.records || []);
    } catch (err: any) {
      console.error('Error loading DB records:', err);
      setError(err.message || 'Error fetching records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOptions();
  }, []);

  useEffect(() => {
    fetchRecords();
    setCurrentPage(1);
  }, [selectedYear, selectedLocation, selectedSeason]);

  // Filtered records based on search query
  const filteredRecords = useMemo(() => {
    if (!searchQuery.trim()) return records;
    const q = searchQuery.toLowerCase().trim();
    return records.filter((r) => {
      return (
        r.earthPitNo.toLowerCase().includes(q) ||
        (r.description && r.description.toLowerCase().includes(q)) ||
        (r.equipmentNo && r.equipmentNo.toLowerCase().includes(q)) ||
        (r.permitNo && r.permitNo.toLowerCase().includes(q)) ||
        (r.remarks && r.remarks.toLowerCase().includes(q)) ||
        (r.workDoneByName && r.workDoneByName.toLowerCase().includes(q)) ||
        (r.location && r.location.toLowerCase().includes(q)) ||
        (r.year && r.year.toLowerCase().includes(q))
      );
    });
  }, [records, searchQuery]);

  // Pagination slice
  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, currentPage]);

  // Selected records list
  const selectedRecordsList = useMemo(() => {
    return records.filter((r) => selectedKeys.has(getRecordKey(r)));
  }, [records, selectedKeys]);

  // Selection states for filtered records
  const isAllFilteredSelected = useMemo(() => {
    if (filteredRecords.length === 0) return false;
    return filteredRecords.every((r) => selectedKeys.has(getRecordKey(r)));
  }, [filteredRecords, selectedKeys]);

  const isSomeFilteredSelected = useMemo(() => {
    if (filteredRecords.length === 0) return false;
    return filteredRecords.some((r) => selectedKeys.has(getRecordKey(r))) && !isAllFilteredSelected;
  }, [filteredRecords, selectedKeys, isAllFilteredSelected]);

  // Toggle single row selection
  const handleToggleSelectRow = (r: DbRecord) => {
    const key = getRecordKey(r);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  // Toggle select all filtered records
  const handleToggleSelectAllFiltered = () => {
    if (isAllFilteredSelected) {
      const filteredKeysSet = new Set(filteredRecords.map(getRecordKey));
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        filteredKeysSet.forEach((k) => next.delete(k));
        return next;
      });
    } else {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        filteredRecords.forEach((r) => next.add(getRecordKey(r)));
        return next;
      });
    }
  };

  // Clear all selections
  const handleDeselectAll = () => {
    setSelectedKeys(new Set());
  };

  // Confirm and process Batch Delete
  const handleBatchDeleteConfirm = async () => {
    if (selectedRecordsList.length === 0) return;

    setIsBatchDeleting(true);
    try {
      const res = await fetch('/api/records', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: selectedRecordsList }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete selected records from database');
      }

      setBanner({
        type: 'success',
        message: `Successfully deleted ${data.deletedCount || selectedRecordsList.length} inspection record(s) from PostgreSQL database!`,
      });

      setSelectedKeys(new Set());
      setIsBatchDeleteModalOpen(false);
      await fetchRecords();
      await fetchOptions();
    } catch (err: any) {
      setBanner({
        type: 'error',
        message: `Error during batch delete: ${err.message}`,
      });
    } finally {
      setIsBatchDeleting(false);
    }
  };

  // Handle open Create Modal
  const handleOpenCreate = () => {
    setEditingRecord(null);
    setForm({
      ...DEFAULT_FORM,
      year: selectedYear !== 'ALL' ? selectedYear : '2025',
      location: selectedLocation !== 'ALL' ? selectedLocation : 'Mangalore',
      season: selectedSeason !== 'ALL' ? selectedSeason : 'Pre Monsoon',
    });
    setIsFormOpen(true);
  };

  // Handle open Edit Modal
  const handleOpenEdit = (record: DbRecord) => {
    setEditingRecord(record);
    setForm({ ...record });
    setIsFormOpen(true);
  };

  // Submit Create or Update
  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.year.trim() || !form.location.trim() || !form.season.trim() || !form.earthPitNo.trim()) {
      alert('Mandatory fields required: Year, Location, Season, and Earth Pit No.');
      return;
    }

    setIsSubmitting(true);
    try {
      // If editing and the primary key changed, delete the old record first
      if (
        editingRecord &&
        (editingRecord.year !== form.year ||
          editingRecord.location !== form.location ||
          editingRecord.season !== form.season ||
          editingRecord.earthPitNo !== form.earthPitNo)
      ) {
        await fetch('/api/records', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            year: editingRecord.year,
            location: editingRecord.location,
            season: editingRecord.season,
            earthPitNo: editingRecord.earthPitNo,
          }),
        });
      }

      const res = await fetch('/api/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: [form] }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save record to database');
      }

      setBanner({
        type: 'success',
        message: editingRecord
          ? `Record for Earth Pit "${form.earthPitNo}" successfully updated in PostgreSQL database!`
          : `New record for Earth Pit "${form.earthPitNo}" successfully created in PostgreSQL database!`,
      });

      setIsFormOpen(false);
      await fetchRecords();
      await fetchOptions();
    } catch (err: any) {
      setBanner({
        type: 'error',
        message: `Error saving record: ${err.message}`,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Delete Record with Prisma ORM
  const handleDeleteConfirm = async () => {
    if (!deletingRecord) return;

    setIsDeleting(true);
    try {
      const res = await fetch('/api/records', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          year: deletingRecord.year,
          location: deletingRecord.location,
          season: deletingRecord.season,
          earthPitNo: deletingRecord.earthPitNo,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete record from database');
      }

      setBanner({
        type: 'success',
        message: `Successfully deleted Earth Pit "${deletingRecord.earthPitNo}" (${deletingRecord.season}, ${deletingRecord.year}) using Prisma ORM!`,
      });

      setDeletingRecord(null);
      await fetchRecords();
      await fetchOptions();
    } catch (err: any) {
      setBanner({
        type: 'error',
        message: `Error deleting record: ${err.message}`,
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="glass-panel p-6 rounded-3xl shadow-xl backdrop-blur-xl border border-white/10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-3">
            <div className="p-3 accent-gradient rounded-2xl text-white shadow-lg">
              <Database className="w-6 h-6 stroke-[2.2]" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-100 tracking-tight">
                Database CRUD Operations Page
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Full Create, Read, Update, and Delete access to <span className="font-mono text-emerald-300 font-semibold">inspection_records</span> table via Prisma ORM
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-3 w-full md:w-auto justify-end">
          <button
            onClick={fetchRecords}
            disabled={loading}
            className="flex items-center space-x-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl transition-all border border-slate-700 shadow-md"
            title="Refresh database records"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-indigo-400' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            onClick={handleOpenCreate}
            className="flex items-center space-x-2 px-5 py-2.5 accent-gradient hover:opacity-90 text-white text-xs font-bold rounded-xl shadow-lg transition-all transform hover:-translate-y-0.5"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Add New Record</span>
          </button>
        </div>
      </div>

      {/* Alert Notification Banner */}
      {banner && (
        <div
          className={`p-4 rounded-2xl shadow-xl flex items-start justify-between border backdrop-blur-xl transition-all ${
            banner.type === 'success'
              ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-100 shadow-emerald-900/20'
              : 'bg-rose-950/80 border-rose-500/50 text-rose-100 shadow-rose-900/20'
          }`}
        >
          <div className="flex items-start space-x-3">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            )}
            <div>
              <h4 className="text-sm font-bold tracking-tight">
                {banner.type === 'success' ? 'Database Operation Success' : 'Database Error'}
              </h4>
              <p className="text-xs opacity-90 mt-0.5">{banner.message}</p>
            </div>
          </div>
          <button
            onClick={() => setBanner(null)}
            className="p-1 rounded-lg hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-4 h-4 opacity-70" />
          </button>
        </div>
      )}

      {/* Filter and Search Controls */}
      <div className="glass-panel p-5 rounded-2xl border border-white/10 shadow-lg space-y-4">
        <div className="flex items-center space-x-2 text-indigo-300 font-bold text-xs uppercase tracking-wider">
          <Filter className="w-4 h-4" />
          <span>Filter & Search Inspection Records</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* Year Filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1.5 flex items-center space-x-1">
              <Calendar className="w-3 h-3 text-indigo-400" />
              <span>Year:</span>
            </label>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="w-full bg-slate-950/80 border border-slate-700 text-slate-100 text-xs rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
            >
              <option value="ALL">All Years ({years.length > 0 ? years.join(', ') : 'All'})</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          {/* Location Filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1.5 flex items-center space-x-1">
              <MapPin className="w-3 h-3 text-indigo-400" />
              <span>Location:</span>
            </label>
            <select
              value={selectedLocation}
              onChange={(e) => setSelectedLocation(e.target.value)}
              className="w-full bg-slate-950/80 border border-slate-700 text-slate-100 text-xs rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
            >
              <option value="ALL">All Locations</option>
              {locations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          {/* Season Filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1.5 flex items-center space-x-1">
              <Tag className="w-3 h-3 text-indigo-400" />
              <span>Monsoon Season:</span>
            </label>
            <select
              value={selectedSeason}
              onChange={(e) => setSelectedSeason(e.target.value)}
              className="w-full bg-slate-950/80 border border-slate-700 text-slate-100 text-xs rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
            >
              <option value="ALL">All Seasons</option>
              <option value="Pre Monsoon">Pre Monsoon</option>
              <option value="Post Monsoon">Post Monsoon</option>
            </select>
          </div>

          {/* Search Box */}
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1.5 flex items-center space-x-1">
              <Search className="w-3 h-3 text-indigo-400" />
              <span>Search Records:</span>
            </label>
            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search Pit No, Description, Equip..."
                className="w-full bg-slate-950/80 border border-slate-700 text-slate-100 text-xs rounded-xl pl-8 pr-8 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Database Grid */}
      <div className="glass-panel rounded-2xl border border-white/10 shadow-xl overflow-hidden">
        {/* Table Top Info */}
        <div className="p-4 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center space-x-2 text-slate-300 font-medium">
            <Layers className="w-4 h-4 text-emerald-400" />
            <span>
              Showing <strong className="text-emerald-300 font-mono">{filteredRecords.length}</strong> record(s) in database
            </span>
          </div>

          <div className="flex items-center space-x-3 text-slate-400 text-[11px]">
            {selectedKeys.size > 0 && (
              <span className="text-amber-300 font-mono font-bold bg-amber-950/60 border border-amber-500/30 px-2 py-0.5 rounded-lg">
                {selectedKeys.size} selected
              </span>
            )}
            <span>
              Primary Key: <span className="text-indigo-300 font-mono">(year, location, season, earth_pit_no)</span>
            </span>
          </div>
        </div>

        {/* Batch Selection Action Bar */}
        {selectedKeys.size > 0 && (
          <div className="p-3 bg-indigo-950/90 border-b border-indigo-500/40 flex flex-wrap items-center justify-between gap-3 text-xs text-indigo-100 animate-fadeIn">
            <div className="flex items-center space-x-2.5 font-bold">
              <span className="px-2.5 py-1 bg-indigo-600 text-white rounded-lg text-xs font-mono shadow">
                {selectedKeys.size} Selected
              </span>
              <span className="text-indigo-200">
                {selectedKeys.size === 1
                  ? '1 row selected for batch actions'
                  : `${selectedKeys.size} rows selected across database`}
              </span>
            </div>

            <div className="flex items-center space-x-2">
              <button
                onClick={handleToggleSelectAllFiltered}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-indigo-200 font-semibold rounded-lg text-[11px] transition-all border border-indigo-700/50"
              >
                {isAllFilteredSelected ? 'Deselect All Filtered' : `Select All Filtered (${filteredRecords.length})`}
              </button>
              <button
                onClick={handleDeselectAll}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-lg text-[11px] transition-all border border-slate-700"
              >
                Clear Selection
              </button>
              <button
                onClick={() => setIsBatchDeleteModalOpen(true)}
                className="flex items-center space-x-1.5 px-4 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-lg text-xs shadow-md transition-all transform hover:scale-[1.02]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Selected ({selectedKeys.size})</span>
              </button>
            </div>
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div className="py-16 text-center space-y-3">
            <RefreshCw className="w-8 h-8 text-indigo-400 animate-spin mx-auto" />
            <p className="text-xs text-slate-300 font-medium">Loading inspection records from database...</p>
          </div>
        ) : error ? (
          <div className="py-12 text-center space-y-3 text-rose-300">
            <AlertCircle className="w-8 h-8 mx-auto text-rose-400" />
            <p className="text-sm font-bold">{error}</p>
            <button
              onClick={fetchRecords}
              className="px-4 py-1.5 bg-rose-900/50 hover:bg-rose-900 text-white text-xs font-bold rounded-xl border border-rose-500/40"
            >
              Retry Loading
            </button>
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <Database className="w-10 h-10 text-slate-600 mx-auto" />
            <p className="text-sm font-bold text-slate-300">No records found matching filters</p>
            <p className="text-xs text-slate-400">
              Try resetting your filter options or click "Add New Record" to create one.
            </p>
            <button
              onClick={handleOpenCreate}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl shadow-md inline-flex items-center space-x-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Create New Record</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-950 text-slate-300 text-[11px] font-bold uppercase tracking-wider border-b border-slate-800">
                  <th className="py-3 px-3 text-center w-10 border-r border-slate-800">
                    <input
                      type="checkbox"
                      checked={isAllFilteredSelected}
                      ref={(el) => {
                        if (el) el.indeterminate = isSomeFilteredSelected;
                      }}
                      onChange={handleToggleSelectAllFiltered}
                      className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      title={isAllFilteredSelected ? 'Deselect all filtered rows' : 'Select all filtered rows'}
                    />
                  </th>
                  <th className="py-3 px-3 text-center w-12 border-r border-slate-800">#</th>
                  <th className="py-3 px-3 border-r border-slate-800">Earth Pit No</th>
                  <th className="py-3 px-3 border-r border-slate-800">Season</th>
                  <th className="py-3 px-3 border-r border-slate-800">Year / Location</th>
                  <th className="py-3 px-3 border-r border-slate-800 text-right">E/P Value (Ω)</th>
                  <th className="py-3 px-3 border-r border-slate-800 text-right">Grid Value (Ω)</th>
                  <th className="py-3 px-3 border-r border-slate-800">Description</th>
                  <th className="py-3 px-3 border-r border-slate-800">Inspection Date</th>
                  <th className="py-3 px-3 border-r border-slate-800">Remarks</th>
                  <th className="py-3 px-3 text-center w-28">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-xs font-mono text-slate-200">
                {paginatedRecords.map((r, idx) => {
                  const globalIdx = (currentPage - 1) * pageSize + idx + 1;
                  const key = getRecordKey(r);
                  const isSelected = selectedKeys.has(key);
                  return (
                    <tr
                      key={`${r.year}-${r.location}-${r.season}-${r.earthPitNo}-${idx}`}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-indigo-950/40 hover:bg-indigo-900/40 border-l-2 border-indigo-500'
                          : 'hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="py-3 px-3 text-center border-r border-slate-800/80">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectRow(r)}
                          className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </td>

                      <td className="py-3 px-3 text-center text-slate-400 text-[11px] border-r border-slate-800/80">
                        {globalIdx}
                      </td>

                      {/* Earth Pit No */}
                      <td className="py-3 px-3 border-r border-slate-800/80 font-bold text-emerald-300">
                        {r.earthPitNo}
                      </td>

                      {/* Season */}
                      <td className="py-3 px-3 border-r border-slate-800/80 font-sans">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            r.season.toLowerCase().includes('pre')
                              ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                              : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                          }`}
                        >
                          {r.season}
                        </span>
                      </td>

                      {/* Year & Location */}
                      <td className="py-3 px-3 border-r border-slate-800/80 font-sans">
                        <div className="font-semibold text-slate-100">{r.location}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{r.year}</div>
                      </td>

                      {/* EP Value */}
                      <td className="py-3 px-3 border-r border-slate-800/80 text-right font-bold text-indigo-300">
                        {r.epValue ?? <span className="text-slate-600 italic">-</span>}
                      </td>

                      {/* Grid Value */}
                      <td className="py-3 px-3 border-r border-slate-800/80 text-right text-slate-300">
                        {r.gridValue ?? <span className="text-slate-600 italic">-</span>}
                      </td>

                      {/* Description */}
                      <td className="py-3 px-3 border-r border-slate-800/80 font-sans text-[11px] text-slate-300 max-w-[180px] truncate">
                        {r.description || <span className="text-slate-600 italic">No description</span>}
                      </td>

                      {/* Inspection Date */}
                      <td className="py-3 px-3 border-r border-slate-800/80 font-mono text-[11px] text-slate-300">
                        {r.inspectionDate || <span className="text-slate-600 italic">-</span>}
                      </td>

                      {/* Remarks */}
                      <td className="py-3 px-3 border-r border-slate-800/80 font-sans text-[11px] text-slate-400 max-w-[150px] truncate">
                        {r.remarks || <span className="text-slate-600 italic">-</span>}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3 text-center font-sans">
                        <div className="flex items-center justify-center space-x-1.5">
                          {/* VIEW Detail */}
                          <button
                            onClick={() => setViewingRecord(r)}
                            title="View Full Details"
                            className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg transition-all border border-slate-700"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {/* EDIT Record */}
                          <button
                            onClick={() => handleOpenEdit(r)}
                            title="Edit Record"
                            className="p-1.5 bg-slate-800 hover:bg-indigo-600 text-indigo-300 hover:text-white rounded-lg transition-all border border-slate-700 hover:border-indigo-500"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          {/* DELETE Record */}
                          <button
                            onClick={() => setDeletingRecord(r)}
                            title="Delete Record with Prisma"
                            className="p-1.5 bg-slate-800 hover:bg-rose-600 text-rose-400 hover:text-white rounded-lg transition-all border border-slate-700 hover:border-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="p-4 bg-slate-950/90 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <div>
              Page <strong className="text-slate-200 font-mono">{currentPage}</strong> of{' '}
              <strong className="text-slate-200 font-mono">{totalPages}</strong>
            </div>

            <div className="flex items-center space-x-2">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 rounded-lg transition-all text-slate-300"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 rounded-lg transition-all text-slate-300"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* CREATE / EDIT MODAL */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6 text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 bg-indigo-600/30 text-indigo-300 rounded-xl border border-indigo-500/40">
                  {editingRecord ? <Pencil className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="text-lg font-bold">
                    {editingRecord ? 'Edit Inspection Record' : 'Create New Inspection Record'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {editingRecord
                      ? `Updating record for Earth Pit "${editingRecord.earthPitNo}"`
                      : 'Add a new earthing inspection entry to PostgreSQL database'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsFormOpen(false)}
                className="p-2 hover:bg-slate-800 rounded-xl text-slate-400 hover:text-slate-200 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="space-y-4 text-xs">
              {/* Primary Key Section */}
              <div className="p-4 bg-slate-950/60 rounded-2xl border border-slate-800 space-y-3">
                <span className="text-[11px] font-bold text-indigo-300 uppercase tracking-wider block">
                  Mandatory Primary Key Fields
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">
                      Earth Pit No <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.earthPitNo}
                      onChange={(e) => setForm({ ...form, earthPitNo: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 text-emerald-300 font-mono font-bold rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      placeholder="e.g. EP-01"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">
                      Monsoon Season <span className="text-rose-400">*</span>
                    </label>
                    <select
                      required
                      value={form.season}
                      onChange={(e) => setForm({ ...form, season: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="Pre Monsoon">Pre Monsoon</option>
                      <option value="Post Monsoon">Post Monsoon</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">
                      Year <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.year}
                      onChange={(e) => setForm({ ...form, year: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 text-slate-100 font-mono rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      placeholder="e.g. 2025"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">
                      Location <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.location}
                      onChange={(e) => setForm({ ...form, location: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      placeholder="e.g. Mangalore"
                    />
                  </div>
                </div>
              </div>

              {/* Inspection Values */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">E/P Value (Ω)</label>
                  <input
                    type="text"
                    value={form.epValue || ''}
                    onChange={(e) => setForm({ ...form, epValue: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 text-indigo-300 font-mono font-bold rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="e.g. 0.45"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Grid Value (Ω)</label>
                  <input
                    type="text"
                    value={form.gridValue || ''}
                    onChange={(e) => setForm({ ...form, gridValue: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 text-slate-100 font-mono rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="e.g. 0.38"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Inspection Date</label>
                  <input
                    type="text"
                    value={form.inspectionDate || ''}
                    onChange={(e) => setForm({ ...form, inspectionDate: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 text-slate-100 font-mono rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="e.g. 15.05.2025"
                  />
                </div>
              </div>

              {/* Description & Equipment */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Description / Location Details</label>
                  <input
                    type="text"
                    value={form.description || ''}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="e.g. Near Transformer T-1"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Equipment No / Permit No</label>
                  <input
                    type="text"
                    value={form.equipmentNo || ''}
                    onChange={(e) => setForm({ ...form, equipmentNo: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="e.g. EQ-99482"
                  />
                </div>
              </div>

              {/* Administrative Sign-off */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Work Done By (Name & Designation)</label>
                  <input
                    type="text"
                    value={form.workDoneByName || ''}
                    onChange={(e) => setForm({ ...form, workDoneByName: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Name / Designation"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Remarks</label>
                  <input
                    type="text"
                    value={form.remarks || ''}
                    onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 text-slate-100 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Additional notes"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2 accent-gradient hover:opacity-90 text-white font-bold rounded-xl shadow-lg transition-all disabled:opacity-50"
                >
                  {isSubmitting ? 'Saving to Database...' : editingRecord ? 'Update Record' : 'Create Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW DETAIL MODAL */}
      {viewingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl max-w-lg w-full p-6 space-y-5 text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <Eye className="w-5 h-5 text-indigo-400" />
                <h3 className="text-base font-bold">Earth Pit Record Detail</h3>
              </div>
              <button
                onClick={() => setViewingRecord(null)}
                className="p-1.5 hover:bg-slate-800 rounded-xl text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex justify-between items-center">
                <span className="text-slate-400 font-semibold">Earth Pit No:</span>
                <span className="font-mono font-bold text-emerald-300 text-sm">{viewingRecord.earthPitNo}</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800">
                  <span className="text-slate-500 block text-[10px]">Season</span>
                  <span className="font-bold text-slate-200">{viewingRecord.season}</span>
                </div>
                <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800">
                  <span className="text-slate-500 block text-[10px]">Year / Location</span>
                  <span className="font-bold text-slate-200">{viewingRecord.location} ({viewingRecord.year})</span>
                </div>
                <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800">
                  <span className="text-slate-500 block text-[10px]">E/P Resistance</span>
                  <span className="font-mono font-bold text-indigo-300">{viewingRecord.epValue ?? '-'} Ω</span>
                </div>
                <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800">
                  <span className="text-slate-500 block text-[10px]">Grid Resistance</span>
                  <span className="font-mono font-bold text-slate-300">{viewingRecord.gridValue ?? '-'} Ω</span>
                </div>
              </div>

              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                <span className="text-slate-500 text-[10px] block">Description</span>
                <p className="text-slate-200">{viewingRecord.description || 'No description specified'}</p>
              </div>

              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                <span className="text-slate-500 text-[10px] block">Remarks</span>
                <p className="text-slate-300">{viewingRecord.remarks || 'None'}</p>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setViewingRecord(null)}
                className="px-5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deletingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl max-w-md w-full p-6 space-y-5 text-slate-100">
            <div className="flex items-center space-x-3 text-rose-400">
              <div className="p-3 bg-rose-500/20 rounded-2xl border border-rose-500/30">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-100">Delete Database Record</h3>
                <p className="text-xs text-slate-400">Prisma ORM Delete Call</p>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Are you sure you want to permanently delete the inspection record for Earth Pit{' '}
              <strong className="text-emerald-300 font-mono">{deletingRecord.earthPitNo}</strong> ({deletingRecord.season}, {deletingRecord.year}, {deletingRecord.location}) from the <span className="font-mono text-indigo-300">inspection_records</span> table?
            </p>

            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-[11px] font-mono text-slate-400 space-y-1">
              <div>Table: inspection_records</div>
              <div>Primary Key Target: {JSON.stringify({ year: deletingRecord.year, location: deletingRecord.location, season: deletingRecord.season, earthPitNo: deletingRecord.earthPitNo })}</div>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                onClick={() => setDeletingRecord(null)}
                disabled={isDeleting}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteConfirm}
                disabled={isDeleting}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-xl shadow-lg transition-all disabled:opacity-50"
              >
                {isDeleting ? 'Deleting via Prisma...' : 'Yes, Delete Record'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* BATCH DELETE CONFIRMATION MODAL */}
      {isBatchDeleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl max-w-md w-full p-6 space-y-5 text-slate-100">
            <div className="flex items-center space-x-3 text-rose-400">
              <div className="p-3 bg-rose-500/20 rounded-2xl border border-rose-500/30">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-100">Batch Delete Selected Records</h3>
                <p className="text-xs text-slate-400">
                  {selectedRecordsList.length} record(s) selected for deletion
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <strong className="text-rose-400 font-mono">{selectedRecordsList.length}</strong> selected inspection record(s) from the <span className="font-mono text-indigo-300">inspection_records</span> PostgreSQL table?
            </p>

            <div className="p-3.5 bg-slate-950 rounded-2xl border border-slate-800 text-[11px] text-slate-300 max-h-48 overflow-y-auto space-y-1.5 font-mono">
              <div className="text-slate-400 font-sans text-[10px] uppercase font-bold tracking-wider mb-1">
                Selected Records Summary:
              </div>
              {selectedRecordsList.slice(0, 10).map((rec, i) => (
                <div key={i} className="truncate text-emerald-300/90 flex items-center justify-between border-b border-slate-900 pb-1">
                  <span className="font-bold">{rec.earthPitNo}</span>
                  <span className="text-slate-400 text-[10px]">
                    {rec.season}, {rec.year} ({rec.location})
                  </span>
                </div>
              ))}
              {selectedRecordsList.length > 10 && (
                <div className="text-slate-500 italic pt-1 text-center font-sans">
                  ...and {selectedRecordsList.length - 10} more records
                </div>
              )}
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2 border-t border-slate-800/80">
              <button
                onClick={() => setIsBatchDeleteModalOpen(false)}
                disabled={isBatchDeleting}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleBatchDeleteConfirm}
                disabled={isBatchDeleting}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-xl shadow-lg transition-all disabled:opacity-50 flex items-center space-x-2"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {isBatchDeleting
                    ? `Deleting ${selectedRecordsList.length} Records...`
                    : `Yes, Delete ${selectedRecordsList.length} Records`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
