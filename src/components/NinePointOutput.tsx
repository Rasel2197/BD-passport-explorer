import React, { useState } from 'react';
import { AlertTriangle, Check, Clock, Copy, Save } from 'lucide-react';
import type { PassportDetails, PassportFieldKey } from '../types/passport';
import { formatAllFieldsForCopy, hasUnclearMarker } from '../utils/passport';

export interface ActiveTimestamps {
  processedAtText: string;
  lastUpdatedAtText?: string;
  isUpdated?: boolean;
}

interface NinePointOutputProps {
  data: PassportDetails;
  isExtracting: boolean;
  hasUnsavedEdits: boolean;
  lastSavedStatus: string | null;
  activeTimestamps: ActiveTimestamps | null;
  uncertainFields: Set<PassportFieldKey>;
  warningMessage: string | null;
  mrzCrossChecked: boolean;
  onFieldChange: (field: PassportFieldKey, value: string) => void;
  onSaveRecord: () => void;
}

interface FieldConfig {
  key: PassportFieldKey;
  label: string;
  placeholder: string;
  uppercase?: boolean;
  multiline?: boolean;
}

const FIELDS: FieldConfig[] = [
  {
    key: 'givenName',
    label: '1. Prothom nam (Given name):',
    placeholder: 'Blank if empty on passport',
    uppercase: true,
  },
  {
    key: 'surname',
    label: '2. Bongsogoto nam (Surname):',
    placeholder: 'e.g. KALAM',
    uppercase: true,
  },
  {
    key: 'passportNumber',
    label: '3. Passport number:',
    placeholder: 'e.g. A20990572',
    uppercase: true,
  },
  {
    key: 'dateOfBirth',
    label: '4. Jonmo tarikh (Date of birth):',
    placeholder: 'DD/MM/YYYY',
  },
  {
    key: 'expiryDate',
    label: '5. Passport meyad uttirner tarikh (Expiry date):',
    placeholder: 'DD/MM/YYYY',
  },
  {
    key: 'personalNumber',
    label: '6. Bektigoto number (Personal number):',
    placeholder: 'Exact Personal No. digits',
  },
  {
    key: 'phoneNumber',
    label: '7. Phone number:',
    placeholder: 'e.g. 1946209067',
  },
  {
    key: 'yopmail',
    label: '8. Yopmail:',
    placeholder: 'Auto-generated from name + last 4 digits',
  },
  {
    key: 'mailAndPassword',
    label: '9. Mail & Password:',
    placeholder: 'yopmail@yopmail.com\n12345!Wws',
    multiline: true,
  },
];

export function NinePointOutput({
  data,
  isExtracting,
  hasUnsavedEdits,
  lastSavedStatus,
  activeTimestamps,
  uncertainFields,
  warningMessage,
  mrzCrossChecked,
  onFieldChange,
  onSaveRecord,
}: NinePointOutputProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = async (key: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1600);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1600);
    }
  };

  const hasAnyValue = Object.values(data).some((val) => val.trim().length > 0);
  const showWarning = Boolean(warningMessage) || uncertainFields.size > 0;
  const resolvedWarningText =
    warningMessage ||
    'Warning: Image quality is low or some digits are unclear—please verify highlighted fields before copying.';

  return (
    <section
      aria-label="9-Point Extracted Output"
      className="flex h-full flex-col rounded-xl border border-slate-800 bg-[#111827] p-5"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3.5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold tracking-tight text-slate-100">
            Extracted Details
          </h2>
          <p className="text-xs text-slate-400">
            {lastSavedStatus ? (
              <>
                <span>{lastSavedStatus}</span>
                {mrzCrossChecked && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="text-emerald-400">MRZ cross-verified</span>
                  </>
                )}
              </>
            ) : (
              'Click any box to edit manually · Yopmail updates automatically'
            )}
          </p>

          {activeTimestamps && (
            <p className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-slate-300 tabular-nums">
              <Clock className="h-3.5 w-3.5 text-emerald-400" />
              <span>Processed on: {activeTimestamps.processedAtText}</span>
              {activeTimestamps.isUpdated && activeTimestamps.lastUpdatedAtText && (
                <>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className="text-slate-400">
                    Updated: {activeTimestamps.lastUpdatedAtText}
                  </span>
                </>
              )}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSaveRecord}
            disabled={!data.passportNumber.trim() && !data.surname.trim()}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-emerald-500 ${
              hasUnsavedEdits
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-slate-600 hover:bg-slate-700'
            }`}
          >
            <Save className="h-3.5 w-3.5" />
            {hasUnsavedEdits ? 'Save Changes' : 'Save Record'}
          </button>

          <button
            type="button"
            onClick={() => handleCopy('__all__', formatAllFieldsForCopy(data))}
            disabled={!hasAnyValue}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-emerald-500 whitespace-nowrap"
          >
            {copiedKey === '__all__' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied All!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-slate-400" />
                <span>Copy All 9</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Low-Confidence / Unclear Warning Banner */}
      {!isExtracting && showWarning && (
        <div
          role="status"
          className="mb-4 flex items-start gap-2.5 rounded-lg border border-amber-500/50 bg-amber-950/35 px-3.5 py-2.5 text-xs text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span className="leading-relaxed">{resolvedWarningText}</span>
        </div>
      )}

      {/* 9-Point Fields List */}
      <div className="space-y-3">
        {FIELDS.map((field) => {
          const value = data[field.key];
          const isCopied = copiedKey === field.key;
          const isUncertain =
            !isExtracting &&
            (uncertainFields.has(field.key) || hasUnclearMarker(value));

          const inputBorderClass = isUncertain
            ? 'border-amber-500/85 bg-amber-950/20 text-amber-100 focus:border-amber-400'
            : 'border-slate-800 bg-[#090E1A] text-slate-100 focus:border-emerald-500/70';

          return (
            <div
              key={field.key}
              className="grid grid-cols-1 items-start gap-1.5 sm:grid-cols-12 sm:items-center sm:gap-3"
            >
              <label
                htmlFor={`field-${field.key}`}
                className="text-[13px] font-medium text-slate-300 sm:col-span-5"
              >
                <span>{field.label}</span>
                {isUncertain && (
                  <span className="ml-1.5 text-[11px] font-semibold text-amber-400">
                    · Verify
                  </span>
                )}
              </label>

              <div className="flex items-stretch gap-2 sm:col-span-7">
                <div className="relative flex-1">
                  {isExtracting ? (
                    <div
                      className={`w-full animate-pulse rounded-lg border border-slate-800 bg-[#090E1A] ${
                        field.multiline ? 'h-[62px]' : 'h-[40px]'
                      }`}
                    />
                  ) : field.multiline ? (
                    <textarea
                      id={`field-${field.key}`}
                      rows={2}
                      value={value}
                      placeholder={field.placeholder}
                      onChange={(e) => onFieldChange(field.key, e.target.value)}
                      spellCheck={false}
                      className={`block w-full resize-none rounded-lg border px-3 py-2 font-mono text-[13px] leading-snug placeholder:text-slate-600 tabular-nums transition-colors focus:outline-none ${inputBorderClass}`}
                    />
                  ) : (
                    <input
                      id={`field-${field.key}`}
                      type="text"
                      value={value}
                      placeholder={field.placeholder}
                      onChange={(e) => {
                        const next = field.uppercase
                          ? e.target.value.toUpperCase()
                          : e.target.value;
                        onFieldChange(field.key, next);
                      }}
                      spellCheck={false}
                      autoComplete="off"
                      className={`block h-[40px] w-full rounded-lg border px-3 font-mono text-[13px] placeholder:text-slate-600 tabular-nums transition-colors focus:outline-none ${inputBorderClass}`}
                    />
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleCopy(field.key, value)}
                  disabled={!value}
                  aria-label={`Copy ${field.label}`}
                  className={`inline-flex min-w-[88px] shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-emerald-500 ${
                    field.multiline ? 'h-[62px]' : 'h-[40px]'
                  } ${
                    isCopied
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-700/80 bg-slate-800/80 text-slate-200 hover:border-slate-600 hover:bg-slate-700'
                  }`}
                >
                  {isCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
