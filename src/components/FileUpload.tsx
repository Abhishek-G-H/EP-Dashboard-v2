import React, { useState, useRef } from 'react';
import { Upload, FileCode, Sparkles, AlertCircle, CheckCircle2, FileText, Loader2, FileSpreadsheet } from 'lucide-react';
import { extractTableWithMetadata } from '../lib/extractWordTable';
import { extractExcelTableWithMetadata, ExcelTableExtractionResult } from '../lib/extractExcelTable';
import { WordTableExtractionResult, normalizeLocation } from '../types';

interface FileUploadProps {
  onExtractionSuccess: (result: WordTableExtractionResult) => void;
  onLoadSample: () => void;
}

export const FileUpload: React.FC<FileUploadProps> = ({
  onExtractionSuccess,
  onLoadSample,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processFile = async (file: File) => {
    setIsLoading(true);
    setErrorMsg(null);
    setLoadingStep('Reading document binary & structure...');

    try {
      const ext = file.name.split('.').pop()?.toLowerCase();
      if (ext !== 'docx' && ext !== 'doc' && ext !== 'xlsx' && ext !== 'xls') {
        throw new Error('Please select a valid Word (.docx, .doc) or Excel (.xlsx, .xls) document.');
      }

      let result: WordTableExtractionResult | null = null;

      // Excel files (.xlsx / .xls)
      if (ext === 'xlsx' || ext === 'xls') {
        setLoadingStep('Parsing Excel sheets, metadata & data tables...');
        const excelResults: ExcelTableExtractionResult[] = await extractExcelTableWithMetadata(file);

        if (!excelResults || excelResults.length === 0) {
          throw new Error('No sheets or data tables could be parsed from this Excel file.');
        }

        const normalizedSheets = excelResults.map((s) => ({
          ...s,
          location: normalizeLocation(s.location),
        }));

        const firstWithTable = normalizedSheets.find((s) => s.table && s.table.length > 0) || normalizedSheets[0];

        result = {
          sheet: firstWithTable.sheet,
          location: normalizeLocation(firstWithTable.location),
          date: firstWithTable.date,
          table: firstWithTable.table || [],
          sheets: normalizedSheets,
          activeSheetIndex: normalizedSheets.indexOf(firstWithTable),
          fileName: file.name,
          fileSize: file.size,
          fileType: ext,
          extractedAt: new Date().toISOString(),
        };
      } else {
        // Word files (.docx / .doc)
        setLoadingStep('Parsing table cells, merged spans & metadata...');

        // First attempt browser XML extraction for .docx
        if (ext === 'docx') {
          try {
            result = await extractTableWithMetadata(file, {
              dedupeRepeatedHeaderRows: true,
            });
            result.location = normalizeLocation(result.location);
            result.fileName = file.name;
            result.fileSize = file.size;
            result.fileType = 'docx';
          } catch (clientErr) {
            console.warn('Client-side XML extraction notice:', clientErr);
          }
        }

        // If client extraction returned no table or failed, or if it's a legacy .doc file, attempt server parsing pipeline
        if (!result || !result.table || result.table.length === 0) {
          setLoadingStep(
            ext === 'doc'
              ? 'Converting legacy .doc binary via server pipeline...'
              : 'Applying document parsing pipeline...'
          );

          try {
            const formData = new FormData();
            formData.append('file', file);

            const res = await fetch('/api/parse-doc', {
              method: 'POST',
              body: formData,
            });

            const rawText = await res.text();
            if (res.ok && rawText.trim() && !rawText.trim().startsWith('<')) {
              const data = JSON.parse(rawText);
              if (data && data.table && data.table.length > 0) {
                result = {
                  location: normalizeLocation(data.location),
                  date: data.date || null,
                  table: data.table || [],
                  fileName: file.name,
                  fileSize: file.size,
                  fileType: (ext as 'doc' | 'docx') || 'docx',
                  extractedAt: new Date().toISOString(),
                };
              }
            }
          } catch (serverErr) {
            console.warn('Server endpoint notice, using browser client extraction fallback:', serverErr);
          }

          // Final client-side fallback if server pipeline did not return table data
          if (!result || !result.table || result.table.length === 0) {
            setLoadingStep('Running local document table extraction...');
            result = await extractTableWithMetadata(file, {
              dedupeRepeatedHeaderRows: true,
            });
            result.location = normalizeLocation(result.location);
            result.fileName = file.name;
            result.fileSize = file.size;
            result.fileType = (ext as 'doc' | 'docx') || 'docx';
          }
        }
      }

      const totalRows = result.sheets
        ? result.sheets.reduce((acc, s) => acc + (s.table ? s.table.length : 0), 0)
        : result.table ? result.table.length : 0;

      if (totalRows === 0) {
        setErrorMsg('Document parsed, but no data table was found inside the document.');
      } else {
        onExtractionSuccess(result);
      }
    } catch (err: any) {
      console.error('File extraction error:', err);
      setErrorMsg(err.message || 'Error processing document. Please verify the file is valid.');
    } finally {
      setIsLoading(false);
      setLoadingStep('');
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFile(e.target.files[0]);
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto my-6 px-4">
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !isLoading && fileInputRef.current?.click()}
        className={`relative border-2 border-dashed rounded-3xl p-8 sm:p-12 text-center transition-all cursor-pointer group shadow-2xl glass-panel ${
          isDragging
            ? 'border-indigo-400 bg-indigo-500/15 scale-[1.01] shadow-indigo-500/20 shadow-2xl'
            : 'border-white/20 hover:border-indigo-400/80 hover:bg-white/5'
        }`}
      >
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileSelect}
          accept=".docx,.doc,.xlsx,.xls,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
          className="hidden"
        />

        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-6 space-y-4">
            <div className="p-4 accent-gradient rounded-2xl text-white shadow-lg">
              <Loader2 className="w-10 h-10 animate-spin" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Processing Document...
              </h3>
              <p className="text-sm text-slate-300 mt-1">
                {loadingStep}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center space-y-4">
            <div className="p-4 accent-gradient text-white rounded-2xl group-hover:scale-110 transition-transform shadow-xl">
              <Upload className="w-8 h-8 sm:w-10 sm:h-10 stroke-[2]" />
            </div>

            <div className="space-y-1">
              <h3 className="text-lg font-bold text-slate-100 tracking-tight">
                Drag & drop your Word or Excel document here
              </h3>
              <p className="text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
                Supports <span className="font-semibold text-white">.docx</span>, <span className="font-semibold text-white">.doc</span>, and <span className="font-semibold text-white">.xlsx</span> files. Extracts Location, Date & multi-sheet tables seamlessly.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <span className="px-5 py-2.5 glass-button text-white text-xs sm:text-sm font-semibold rounded-xl shadow-md inline-flex items-center space-x-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                <span>Browse File</span>
              </span>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onLoadSample();
                }}
                className="px-5 py-2.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/30 text-xs sm:text-sm font-medium rounded-xl transition-all inline-flex items-center space-x-2 shadow-md"
              >
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>Load Sample Report</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="mt-4 p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl flex items-start space-x-3 text-red-700 dark:text-red-400 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Extraction Error</p>
            <p className="text-xs text-red-600 dark:text-red-300 mt-0.5">{errorMsg}</p>
          </div>
        </div>
      )}
    </div>
  );
};

