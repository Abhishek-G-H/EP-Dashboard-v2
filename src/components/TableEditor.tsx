import React, { useState, useMemo } from 'react';
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  CheckSquare,
  Square,
  Copy,
  Layers,
} from 'lucide-react';
import { WordTableRow } from '../types';

interface TableEditorProps {
  rows: WordTableRow[];
  onUpdateRows: (newRows: WordTableRow[]) => void;
  searchTerm: string;
}

export const TableEditor: React.FC<TableEditorProps> = ({
  rows,
  onUpdateRows,
  searchTerm,
}) => {
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [editingCell, setEditingCell] = useState<{ rowIndex: number; colKey: string } | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  
  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);

  // Extract all columns
  const columns = useMemo(() => {
    if (rows.length === 0) return [];
    return Object.keys(rows[0]);
  }, [rows]);

  // Filter rows by search term
  const filteredRows = useMemo(() => {
    if (!searchTerm.trim()) return rows.map((r, i) => ({ row: r, originalIndex: i }));
    const term = searchTerm.toLowerCase();
    return rows
      .map((r, i) => ({ row: r, originalIndex: i }))
      .filter(({ row }) =>
        Object.values(row).some((val) => String(val).toLowerCase().includes(term))
      );
  }, [rows, searchTerm]);

  // Sort rows
  const sortedRows = useMemo(() => {
    if (!sortCol) return filteredRows;

    return [...filteredRows].sort((a, b) => {
      const valA = a.row[sortCol] || '';
      const valB = b.row[sortCol] || '';

      const numA = parseFloat(valA);
      const numB = parseFloat(valB);

      if (!isNaN(numA) && !isNaN(numB)) {
        return sortDir === 'asc' ? numA - numB : numB - numA;
      }

      return sortDir === 'asc'
        ? valA.localeCompare(valB, undefined, { numeric: true, sensitivity: 'base' })
        : valB.localeCompare(valA, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [filteredRows, sortCol, sortDir]);

  // Pagination slice
  const totalPages = Math.ceil(sortedRows.length / pageSize) || 1;
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, currentPage, pageSize]);

  // Sorting Handler
  const handleSort = (colKey: string) => {
    if (sortCol === colKey) {
      if (sortDir === 'asc') setSortDir('desc');
      else {
        setSortCol(null);
        setSortDir('asc');
      }
    } else {
      setSortCol(colKey);
      setSortDir('asc');
    }
  };

  // Cell Editing
  const startEditing = (rowIndex: number, colKey: string, currentVal: string) => {
    setEditingCell({ rowIndex, colKey });
    setEditValue(currentVal);
  };

  const saveCellEdit = () => {
    if (!editingCell) return;
    const newRows = [...rows];
    newRows[editingCell.rowIndex] = {
      ...newRows[editingCell.rowIndex],
      [editingCell.colKey]: editValue,
    };
    onUpdateRows(newRows);
    setEditingCell(null);
  };

  const cancelCellEdit = () => {
    setEditingCell(null);
  };

  // Row Selection
  const toggleSelectAll = () => {
    if (selectedIndices.length === paginatedRows.length) {
      setSelectedIndices([]);
    } else {
      setSelectedIndices(paginatedRows.map((item) => item.originalIndex));
    }
  };

  const toggleSelectRow = (originalIndex: number) => {
    if (selectedIndices.includes(originalIndex)) {
      setSelectedIndices(selectedIndices.filter((i) => i !== originalIndex));
    } else {
      setSelectedIndices([...selectedIndices, originalIndex]);
    }
  };

  // Add new empty row
  const handleAddRow = () => {
    const newRow: WordTableRow = {};
    columns.forEach((c) => (newRow[c] = ''));
    if (columns.includes('Earth Pit No.')) {
      newRow['Earth Pit No.'] = `EP-${String(rows.length + 1).padStart(2, '0')}`;
    }
    onUpdateRows([newRow, ...rows]);
  };

  // Delete selected rows
  const handleDeleteSelected = () => {
    if (selectedIndices.length === 0) return;
    const newRows = rows.filter((_, idx) => !selectedIndices.includes(idx));
    onUpdateRows(newRows);
    setSelectedIndices([]);
  };

  // Duplicate selected rows
  const handleDuplicateSelected = () => {
    if (selectedIndices.length === 0) return;
    const duplicates = rows.filter((_, idx) => selectedIndices.includes(idx)).map((r) => ({ ...r }));
    onUpdateRows([...duplicates, ...rows]);
    setSelectedIndices([]);
  };

  // Render cell badge based on text content
  const renderCellContent = (value: string, isHeaderKey: string) => {
    const trimmed = value.trim();
    if (trimmed === 'Good' || trimmed === 'Available' || trimmed === 'OK') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
          {trimmed}
        </span>
      );
    }
    if (trimmed.toLowerCase().includes('damaged') || trimmed.toLowerCase().includes('missing')) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20">
          {trimmed}
        </span>
      );
    }
    if (trimmed === '-' || trimmed === '') {
      return <span className="text-slate-400 dark:text-slate-600 text-xs">-</span>;
    }

    // Number styling
    if (!isNaN(Number(trimmed)) && isHeaderKey.toLowerCase().includes('ohm')) {
      return <span className="font-mono text-slate-900 dark:text-slate-100 font-semibold">{trimmed}</span>;
    }

    return <span>{value}</span>;
  };

  return (
    <div className="w-full glass-panel border border-white/10 rounded-2xl shadow-xl overflow-hidden mb-8">
      {/* Table Toolbar */}
      <div className="p-4 bg-slate-900/40 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 backdrop-blur-md">
        <div className="flex items-center space-x-2">
          <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">
            Table Records ({sortedRows.length})
          </span>
          {selectedIndices.length > 0 && (
            <span className="text-xs bg-indigo-500/20 text-indigo-300 font-semibold px-2.5 py-0.5 rounded-md border border-indigo-500/30">
              {selectedIndices.length} selected
            </span>
          )}
        </div>

        <div className="flex items-center space-x-2">
          {selectedIndices.length > 0 && (
            <>
              <button
                onClick={handleDuplicateSelected}
                className="flex items-center space-x-1 px-3 py-1.5 glass-button text-slate-200 text-xs font-medium rounded-xl transition-all"
              >
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Duplicate</span>
              </button>

              <button
                onClick={handleDeleteSelected}
                className="flex items-center space-x-1 px-3 py-1.5 bg-red-600/80 hover:bg-red-500 text-white text-xs font-medium rounded-xl transition-all shadow-md"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete ({selectedIndices.length})</span>
              </button>
            </>
          )}

          <button
            onClick={handleAddRow}
            className="flex items-center space-x-1 px-3.5 py-1.5 accent-gradient hover:opacity-90 text-white text-xs font-semibold rounded-xl transition-all shadow-md"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Row</span>
          </button>
        </div>
      </div>

      {/* Main Table Grid */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm border-collapse">
          <thead>
            <tr className="bg-slate-900/60 text-slate-200 border-b border-white/10 text-xs font-bold uppercase tracking-wider backdrop-blur-md">
              {/* Checkbox Header */}
              <th className="p-3.5 w-10 text-center">
                <button
                  onClick={toggleSelectAll}
                  className="text-slate-400 hover:text-slate-200 transition-colors"
                >
                  {selectedIndices.length > 0 && selectedIndices.length === paginatedRows.length ? (
                    <CheckSquare className="w-4 h-4 text-indigo-400" />
                  ) : (
                    <Square className="w-4 h-4" />
                  )}
                </button>
              </th>

              <th className="p-3.5 w-12 text-center text-slate-400 font-mono font-normal">
                #
              </th>

              {/* Dynamic Column Headers */}
              {columns.map((colKey) => (
                <th
                  key={colKey}
                  onClick={() => handleSort(colKey)}
                  className="p-3.5 cursor-pointer hover:bg-white/10 transition-colors whitespace-nowrap group select-none"
                >
                  <div className="flex items-center space-x-1.5">
                    <span>{colKey}</span>
                    <span className="text-slate-400 group-hover:text-slate-200">
                      {sortCol === colKey ? (
                        sortDir === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-indigo-400" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-indigo-400" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-40 group-hover:opacity-100" />
                      )}
                    </span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-white/5">
            {paginatedRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 2} className="p-8 text-center text-slate-400">
                  No records found. Try adjusting your search term.
                </td>
              </tr>
            ) : (
              paginatedRows.map(({ row, originalIndex }, idx) => {
                const isSelected = selectedIndices.includes(originalIndex);
                const displayIndex = (currentPage - 1) * pageSize + idx + 1;

                return (
                  <tr
                    key={originalIndex}
                    className={`transition-colors ${
                      isSelected
                        ? 'bg-indigo-500/20 border-l-2 border-indigo-400'
                        : idx % 2 === 0
                        ? 'bg-slate-900/30'
                        : 'bg-slate-900/10'
                    } hover:bg-white/10`}
                  >
                    {/* Row Select Checkbox */}
                    <td className="p-3.5 text-center">
                      <button
                        onClick={() => toggleSelectRow(originalIndex)}
                        className="text-slate-400 hover:text-slate-200 transition-colors"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-indigo-400" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </td>

                    {/* Row Index */}
                    <td className="p-3.5 text-center font-mono text-xs text-slate-400">
                      {displayIndex}
                    </td>

                    {/* Dynamic Cells */}
                    {columns.map((colKey) => {
                      const isEditing =
                        editingCell?.rowIndex === originalIndex && editingCell?.colKey === colKey;
                      const cellValue = row[colKey] ?? '';

                      return (
                        <td
                          key={colKey}
                          onDoubleClick={() => startEditing(originalIndex, colKey, cellValue)}
                          className="p-3.5 min-w-[120px] max-w-xs text-slate-200 relative group"
                        >
                          {isEditing ? (
                            <div className="flex items-center space-x-1.5">
                              <input
                                type="text"
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveCellEdit();
                                  if (e.key === 'Escape') cancelCellEdit();
                                }}
                                className="px-2.5 py-1 text-xs glass-input border-indigo-500 rounded focus:outline-none w-full"
                                autoFocus
                              />
                              <button
                                onClick={saveCellEdit}
                                className="p-1 text-emerald-400 hover:bg-emerald-500/20 rounded"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={cancelCellEdit}
                                className="p-1 text-slate-400 hover:bg-white/10 rounded"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between space-x-2">
                              <div className="truncate">{renderCellContent(cellValue, colKey)}</div>
                              <button
                                onClick={() => startEditing(originalIndex, colKey, cellValue)}
                                className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 text-slate-400 hover:text-indigo-300"
                                title="Edit cell"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="p-4 bg-slate-900/50 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-300">
        <div className="flex items-center space-x-3">
          <span>Rows per page:</span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setCurrentPage(1);
            }}
            className="px-2.5 py-1 glass-input rounded-lg focus:outline-none"
          >
            <option value={10} className="bg-slate-900 text-white">10</option>
            <option value={25} className="bg-slate-900 text-white">25</option>
            <option value={50} className="bg-slate-900 text-white">50</option>
            <option value={100} className="bg-slate-900 text-white">100</option>
          </select>
          <span>
            Showing {sortedRows.length > 0 ? (currentPage - 1) * pageSize + 1 : 0} -{' '}
            {Math.min(currentPage * pageSize, sortedRows.length)} of {sortedRows.length}
          </span>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
            disabled={currentPage === 1}
            className="p-1.5 glass-button rounded-lg disabled:opacity-30 hover:text-white transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-medium">
            Page {currentPage} of {totalPages}
          </span>
          <button
            onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
            disabled={currentPage === totalPages}
            className="p-1.5 glass-button rounded-lg disabled:opacity-30 hover:text-white transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
