import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Cloud,
  Download,
  FileJson,
  HardDrive,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { PassportRecord } from '../types/passport';
import {
  exportHistoryToCSV,
  exportHistoryToJSON,
  formatProcessedDateTime,
} from '../utils/passport';

interface HistoryPanelProps {
  records: PassportRecord[];
  activePassportNumber: string;
  userEmail: string | null;
  isCloudLoading: boolean;
  cloudError: string | null;
  onLoadRecord: (record: PassportRecord) => void;
  onDeleteRecord: (record: PassportRecord) => void;
  onClearHistory: () => void;
}

export function HistoryPanel({
  records,
  activePassportNumber,
  userEmail,
  isCloudLoading,
  cloudError,
  onLoadRecord,
  onDeleteRecord,
  onClearHistory,
}: HistoryPanelProps) {
  const [query, setQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return records;
    return records.filter((rec) => {
      const fullName = `${rec.givenName} ${rec.surname}`.toLowerCase();
      const processedStr = (
        rec.processedAtText || formatProcessedDateTime(rec.processedAt)
      ).toLowerCase();
      return (
        rec.passportNumber.toLowerCase().includes(q) ||
        fullName.includes(q) ||
        rec.surname.toLowerCase().includes(q) ||
        rec.givenName.toLowerCase().includes(q) ||
        rec.yopmail.toLowerCase().includes(q) ||
        processedStr.includes(q)
      );
    });
  }, [records, query]);

  const handleQueryChange = (nextQuery: string) => {
    setQuery(nextQuery);
    const normalized = nextQuery.trim().toUpperCase();
    if (normalized.length >= 6) {
      const exactMatch = records.find(
        (rec) => rec.passportNumber.toUpperCase() === normalized,
      );
      if (exactMatch) {
        onLoadRecord(exactMatch);
      }
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && filteredRecords.length > 0) {
      e.preventDefault();
      onLoadRecord(filteredRecords[0]);
    }
  };

  return (
    <section
      aria-label="Passport History and Search"
      className="rounded-xl border border-slate-800 bg-[#111827] p-5"
    >
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 border-b border-slate-800/80 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-slate-100">
            Saved Passport History
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400 tabular-nums">
            <span>
              {records.length} {records.length === 1 ? 'record' : 'records'}
            </span>
            <span aria-hidden="true">·</span>
            {userEmail ? (
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <Cloud className="h-3.5 w-3.5" />
                <span>
                  {isCloudLoading
                    ? 'Syncing with Firestore...'
                    : `Synced to Firestore (${userEmail})`}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-slate-400">
                <HardDrive className="h-3.5 w-3.5" />
                <span>Saved locally · Sign in with Google to sync across devices</span>
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Bar */}
          <div className="relative min-w-[280px] flex-1 sm:w-80 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search Passport No., Name, or Date..."
              aria-label="Search by Passport Number, Name, or Processed Date"
              className="h-[38px] w-full rounded-lg border border-slate-700/80 bg-[#090E1A] pl-9 pr-8 text-xs text-slate-100 placeholder:text-slate-500 transition-colors focus:border-emerald-500/70 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Export CSV */}
          <button
            type="button"
            onClick={() => exportHistoryToCSV(records)}
            disabled={records.length === 0}
            className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            Export CSV
          </button>

          {/* Export JSON */}
          <button
            type="button"
            onClick={() => exportHistoryToJSON(records)}
            disabled={records.length === 0}
            className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            <FileJson className="h-3.5 w-3.5 text-slate-400" />
            Export JSON
          </button>

          {/* Clear History with inline 2-step confirmation */}
          {confirmClear ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearHistory();
                  setConfirmClear(false);
                }}
                className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-red-500/60 bg-red-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-red-500 whitespace-nowrap"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="inline-flex h-[38px] shrink-0 items-center rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={records.length === 0}
              className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-medium text-slate-300 transition-colors hover:border-red-500/50 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear History
            </button>
          )}
        </div>
      </div>

      {/* Cloud sync error banner */}
      {cloudError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{cloudError}</span>
        </div>
      )}

      {/* Records Table / Empty States */}
      {isCloudLoading && records.length === 0 ? (
        <div className="mt-4 space-y-2">
          {[1, 2, 3].map((row) => (
            <div
              key={row}
              className="h-11 w-full animate-pulse rounded-lg border border-slate-800 bg-[#090E1A]"
            />
          ))}
        </div>
      ) : records.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-sm font-medium text-slate-300">
            No processed passports saved yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Upload a Bangladeshi passport image above and click Extract Details to automatically save it here.
          </p>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-sm font-medium text-slate-300">
            No records match "{query}"
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Try searching by Passport Number (e.g. A20990572), Name, or Processed Date (e.g. 07/12/2026).
          </p>
        </div>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400">
                <th className="py-2.5 pr-3">Passport No.</th>
                <th className="px-3 py-2.5">Full Name</th>
                <th className="px-3 py-2.5">DOB / Expiry</th>
                <th className="px-3 py-2.5">Phone</th>
                <th className="px-3 py-2.5">Yopmail</th>
                <th className="px-3 py-2.5">Processed on</th>
                <th className="py-2.5 pl-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs">
              {filteredRecords.map((record) => {
                const isActive =
                  activePassportNumber &&
                  record.passportNumber.toUpperCase() ===
                    activePassportNumber.toUpperCase();
                const displayName = [record.givenName, record.surname]
                  .filter(Boolean)
                  .join(' ');
                const processedText =
                  record.processedAtText ||
                  formatProcessedDateTime(record.processedAt || record.createdAt);
                const updatedText = formatProcessedDateTime(
                  record.lastUpdatedAt || record.updatedAt,
                );
                const wasUpdatedLater =
                  Boolean(updatedText) && updatedText !== processedText;

                return (
                  <tr
                    key={record.id}
                    onClick={() => onLoadRecord(record)}
                    className={`cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-emerald-500/10 hover:bg-emerald-500/15'
                        : 'hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                      <span>{record.passportNumber || '—'}</span>
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-200">
                      {displayName || '—'}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-300 tabular-nums whitespace-nowrap">
                      {record.dateOfBirth || '—'}
                      <span className="mx-1.5 text-slate-600">/</span>
                      {record.expiryDate || '—'}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-300 tabular-nums whitespace-nowrap">
                      {record.phoneNumber || '—'}
                    </td>
                    <td className="max-w-[210px] truncate px-3 py-2.5 font-mono text-slate-300">
                      {record.yopmail || '—'}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-300 tabular-nums whitespace-nowrap">
                      <div>{processedText}</div>
                      {wasUpdatedLater && (
                        <div className="text-[10px] text-slate-500">
                          Updated {updatedText}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                      <div
                        className="inline-flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onLoadRecord(record)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-700 bg-slate-800/90 px-2.5 text-[11px] font-semibold text-slate-200 transition-colors hover:border-emerald-500/50 hover:text-emerald-300"
                        >
                          <span>Load</span>
                          <ArrowUpRight className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRecord(record)}
                          aria-label={`Delete record ${record.passportNumber}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-800 bg-slate-900 text-slate-400 transition-colors hover:border-red-500/50 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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
    </section>
  );
}
