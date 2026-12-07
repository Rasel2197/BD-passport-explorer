import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AlertCircle, FileCheck2, Loader2, LogIn, LogOut, X } from 'lucide-react';
import { HistoryPanel } from './components/HistoryPanel';
import { NinePointOutput, type ActiveTimestamps } from './components/NinePointOutput';
import { UploadPanel } from './components/UploadPanel';
import { auth, googleProvider, isFirebaseConfigured } from './firebase';
import {
  clearUserPassportsFromFirestore,
  deletePassportFromFirestore,
  savePassportToFirestore,
  subscribeUserPassports,
} from './services/passportStorage';
import type {
  ExtractionResponse,
  PassportDetails,
  PassportFieldKey,
  PassportRecord,
  UploadedImageState,
} from './types/passport';
import {
  buildMailAndPassword,
  computeEffectiveUncertainFields,
  EMPTY_PASSPORT,
  formatProcessedDateTime,
  hasUnclearMarker,
  normalizeLegacyRecord,
  prepareImageForUpload,
  recomputeDerivedFields,
} from './utils/passport';

const STORAGE_KEY = 'bd_passport_extractor_history_v1';

function loadInitialHistory(): PassportRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => normalizeLegacyRecord(item as Partial<PassportRecord>));
  } catch {
    return [];
  }
}

export default function App() {
  const [image, setImage] = useState<UploadedImageState | null>(null);
  const [details, setDetails] = useState<PassportDetails>(EMPTY_PASSPORT);
  const [history, setHistory] = useState<PassportRecord[]>(loadInitialHistory);
  const [isExtracting, setIsExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);
  const [lastSavedStatus, setLastSavedStatus] = useState<string | null>(null);
  const [activeTimestamps, setActiveTimestamps] = useState<ActiveTimestamps | null>(null);
  const [reportedUncertain, setReportedUncertain] = useState<PassportFieldKey[]>([]);
  const [lowQualityWarning, setLowQualityWarning] = useState<string | null>(null);
  const [mrzCrossChecked, setMrzCrossChecked] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAuthBusy, setIsAuthBusy] = useState(false);
  const [isCloudLoading, setIsCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const outputSectionRef = useRef<HTMLDivElement>(null);
  const syncedOnLoginRef = useRef<string | null>(null);
  const historyRef = useRef<PassportRecord[]>(history);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  const effectiveUncertainFields = useMemo(
    () => computeEffectiveUncertainFields(details, reportedUncertain),
    [details, reportedUncertain],
  );

  // Persist local backup cache whenever history changes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors silently
    }
  }, [history]);

  // Listen to Firebase Auth state
  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        syncedOnLoginRef.current = null;
        setIsCloudLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  // Subscribe to Firestore passport_records when authenticated
  useEffect(() => {
    if (!authReady || !user || !isFirebaseConfigured) return;

    setIsCloudLoading(true);
    setCloudError(null);

    const unsubscribe = subscribeUserPassports(
      user.uid,
      (cloudRecords) => {
        setIsCloudLoading(false);

        // Merge any un-synced local records created before sign-in
        if (syncedOnLoginRef.current !== user.uid) {
          syncedOnLoginRef.current = user.uid;
          const cloudPassportSet = new Set(
            cloudRecords.map((r) => r.passportNumber.trim().toUpperCase()).filter(Boolean),
          );
          const localToUpload = loadInitialHistory().filter(
            (localRec) =>
              !localRec.syncedToCloud &&
              localRec.passportNumber.trim().length > 0 &&
              !cloudPassportSet.has(localRec.passportNumber.trim().toUpperCase()),
          );

          if (localToUpload.length > 0) {
            Promise.all(
              localToUpload.map((rec) => savePassportToFirestore(user, rec)),
            ).catch((err) => {
              const msg =
                err instanceof Error
                  ? err.message
                  : 'Unable to sync offline records to cloud.';
              setCloudError(msg);
            });
          }
        }

        setHistory((prevLocal) => {
          // Keep any local-only records that don't have a passportNumber yet
          const localUnsynced = prevLocal.filter(
            (item) => !item.syncedToCloud && !item.passportNumber.trim(),
          );
          return [...cloudRecords, ...localUnsynced];
        });
      },
      (err) => {
        setIsCloudLoading(false);
        setCloudError(`Cloud sync error: ${err.message}`);
      },
    );

    return unsubscribe;
  }, [authReady, user]);

  const upsertHistoryRecord = useCallback(
    (recordData: PassportDetails) => {
      const normalizedPassport = recordData.passportNumber.trim().toUpperCase();
      const nowIso = new Date().toISOString();
      const nowFormatted = formatProcessedDateTime(nowIso);

      const currentList = historyRef.current;
      const existingIndex = normalizedPassport
        ? currentList.findIndex(
            (item) =>
              item.passportNumber.trim().toUpperCase() === normalizedPassport,
          )
        : -1;

      let targetRecord: PassportRecord;
      let resolvedTimestamps: ActiveTimestamps;

      if (existingIndex >= 0) {
        const existing = currentList[existingIndex];
        const preservedProcessedAt = existing.processedAt || existing.createdAt || nowIso;
        const preservedProcessedText =
          existing.processedAtText || formatProcessedDateTime(preservedProcessedAt);

        targetRecord = {
          ...existing,
          ...recordData,
          passportNumber: normalizedPassport,
          processedAt: preservedProcessedAt,
          processedAtText: preservedProcessedText,
          createdAt: existing.createdAt || preservedProcessedAt,
          updatedAt: nowIso,
          lastUpdatedAt: nowIso,
        };

        resolvedTimestamps = {
          processedAtText: preservedProcessedText,
          lastUpdatedAtText: nowFormatted,
          isUpdated: preservedProcessedText !== nowFormatted,
        };

        const nextList = [
          targetRecord,
          ...currentList.filter((_, idx) => idx !== existingIndex),
        ];
        historyRef.current = nextList;
        setHistory(nextList);
      } else {
        targetRecord = {
          ...recordData,
          passportNumber: normalizedPassport,
          id:
            typeof crypto !== 'undefined' && crypto.randomUUID
              ? crypto.randomUUID()
              : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          processedAt: nowIso,
          processedAtText: nowFormatted,
          createdAt: nowIso,
          updatedAt: nowIso,
          lastUpdatedAt: nowIso,
          ownerId: user?.uid,
          ownerEmail: user?.email || undefined,
          syncedToCloud: false,
        };

        resolvedTimestamps = {
          processedAtText: nowFormatted,
          isUpdated: false,
        };

        const nextList = [targetRecord, ...currentList];
        historyRef.current = nextList;
        setHistory(nextList);
      }

      setActiveTimestamps(resolvedTimestamps);
      setHasUnsavedEdits(false);
      setLastSavedStatus(
        normalizedPassport
          ? `Saved ${normalizedPassport} to history`
          : 'Saved record to history',
      );

      // Persist to Firestore if authenticated and passportNumber is present
      if (user && user.emailVerified && normalizedPassport) {
        savePassportToFirestore(user, targetRecord).catch((err) => {
          const msg =
            err instanceof Error
              ? err.message
              : 'Failed to save record to Firestore.';
          setCloudError(msg);
        });
      }
    },
    [user],
  );

  const handleImageSelected = useCallback(async (file: File | Blob) => {
    setError(null);
    try {
      const prepared = await prepareImageForUpload(file);
      setImage(prepared);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Unable to load the selected image.';
      setError(msg);
    }
  }, []);

  // Global Ctrl+V clipboard image paste support
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            handleImageSelected(blob);
            return;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [handleImageSelected]);

  const handleExtract = useCallback(async () => {
    if (!image || isExtracting) return;

    setIsExtracting(true);
    setError(null);
    setLastSavedStatus(null);
    setReportedUncertain([]);
    setLowQualityWarning(null);
    setMrzCrossChecked(false);

    try {
      const response = await fetch('/api/extract-passport', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: image.dataUrl,
          mimeType: image.mimeType,
        }),
      });

      const rawText = await response.text();
      let payload: (Partial<ExtractionResponse> & { error?: string }) | null = null;
      try {
        payload = JSON.parse(rawText) as Partial<ExtractionResponse> & {
          error?: string;
        };
      } catch {
        payload = null;
      }

      if (!response.ok) {
        throw new Error(
          payload?.error ||
            (rawText && rawText.length < 180
              ? `${rawText} (HTTP ${response.status})`
              : `Extraction failed (HTTP ${response.status}).`),
        );
      }

      if (!payload) {
        throw new Error('Server returned an unexpected non-JSON response.');
      }

      const extracted = recomputeDerivedFields({
        givenName: payload.givenName ?? '',
        surname: payload.surname ?? '',
        passportNumber: payload.passportNumber ?? '',
        dateOfBirth: payload.dateOfBirth ?? '',
        expiryDate: payload.expiryDate ?? '',
        personalNumber: payload.personalNumber ?? '',
        phoneNumber: payload.phoneNumber ?? '',
        yopmail: payload.yopmail ?? '',
        mailAndPassword: payload.mailAndPassword ?? '',
      });

      const uncertainList = Array.isArray(payload.uncertainFields)
        ? payload.uncertainFields
        : [];
      const warning = (payload.lowQualityWarning || '').trim() || null;

      setDetails(extracted);
      setReportedUncertain(uncertainList);
      setLowQualityWarning(warning);
      setMrzCrossChecked(Boolean(payload.mrzCrossChecked));
      upsertHistoryRecord(extracted);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to extract passport details. Please try again.';
      setError(msg);
    } finally {
      setIsExtracting(false);
    }
  }, [image, isExtracting, upsertHistoryRecord]);

  // Ctrl+Enter shortcut to trigger extraction when image is loaded
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && image && !isExtracting) {
        e.preventDefault();
        handleExtract();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [image, isExtracting, handleExtract]);

  const handleReset = () => {
    setImage(null);
    setDetails(EMPTY_PASSPORT);
    setError(null);
    setHasUnsavedEdits(false);
    setLastSavedStatus(null);
    setActiveTimestamps(null);
    setReportedUncertain([]);
    setLowQualityWarning(null);
    setMrzCrossChecked(false);
  };

  const handleFieldChange = (field: PassportFieldKey, value: string) => {
    let nextDetailsSnapshot: PassportDetails = details;
    setDetails((prev) => {
      const next: PassportDetails = { ...prev, [field]: value };

      if (
        field === 'givenName' ||
        field === 'surname' ||
        field === 'passportNumber'
      ) {
        nextDetailsSnapshot = recomputeDerivedFields(next);
        return nextDetailsSnapshot;
      }

      if (field === 'yopmail') {
        next.mailAndPassword = buildMailAndPassword(value);
      }

      nextDetailsSnapshot = next;
      return next;
    });

    if (!hasUnclearMarker(value)) {
      setReportedUncertain((prev) => {
        const remaining = prev.filter((item) => item !== field);
        const remainingEffective = computeEffectiveUncertainFields(
          nextDetailsSnapshot,
          remaining,
        );
        if (remainingEffective.size === 0) {
          setLowQualityWarning(null);
        }
        return remaining;
      });
    }

    setHasUnsavedEdits(true);
    setLastSavedStatus(null);
  };

  const handleSaveRecord = () => {
    if (!details.passportNumber.trim() && !details.surname.trim()) return;
    upsertHistoryRecord(details);
  };

  const handleLoadRecord = (record: PassportRecord) => {
    setDetails({
      givenName: record.givenName,
      surname: record.surname,
      passportNumber: record.passportNumber,
      dateOfBirth: record.dateOfBirth,
      expiryDate: record.expiryDate,
      personalNumber: record.personalNumber,
      phoneNumber: record.phoneNumber,
      yopmail: record.yopmail,
      mailAndPassword: record.mailAndPassword,
    });
    setError(null);
    setHasUnsavedEdits(false);
    setReportedUncertain([]);
    setLowQualityWarning(null);
    setMrzCrossChecked(false);

    const processedAtText =
      record.processedAtText ||
      formatProcessedDateTime(record.processedAt || record.createdAt);
    const updatedText = formatProcessedDateTime(
      record.lastUpdatedAt || record.updatedAt,
    );
    setActiveTimestamps({
      processedAtText,
      lastUpdatedAtText: updatedText,
      isUpdated: Boolean(updatedText) && updatedText !== processedAtText,
    });

    setLastSavedStatus(
      record.passportNumber
        ? `Loaded ${record.passportNumber} from history`
        : 'Loaded record from history',
    );
    outputSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
  };

  const handleDeleteRecord = (record: PassportRecord) => {
    setHistory((prev) => prev.filter((item) => item.id !== record.id));
    if (user && user.emailVerified && record.syncedToCloud) {
      deletePassportFromFirestore(record.id).catch((err) => {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete record from cloud.';
        setCloudError(msg);
      });
    }
  };

  const handleClearHistory = () => {
    const cloudIds = history.filter((item) => item.syncedToCloud).map((item) => item.id);
    setHistory([]);
    setLastSavedStatus(null);
    setActiveTimestamps(null);
    if (user && user.emailVerified && cloudIds.length > 0) {
      clearUserPassportsFromFirestore(cloudIds).catch((err) => {
        const msg =
          err instanceof Error ? err.message : 'Failed to clear cloud history.';
        setCloudError(msg);
      });
    }
  };

  const handleSignIn = async () => {
    if (!isFirebaseConfigured || isAuthBusy) return;
    setIsAuthBusy(true);
    setCloudError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const firebaseErr = err as { code?: string; message?: string };
      const code = firebaseErr?.code || '';
      const host = typeof window !== 'undefined' ? window.location.hostname : '';

      if (code === 'auth/unauthorized-domain') {
        setCloudError(
          `Domain "${host}" is not authorized in Firebase Auth yet. Go to Firebase Console (project: brave-core-98spf) → Authentication → Settings → Authorized domains, and add "${host}".`,
        );
      } else if (code === 'auth/popup-blocked') {
        setCloudError(
          'Browser blocked the Google sign-in popup. Please allow pop-ups for this site in your browser address bar and try again.',
        );
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setCloudError('Google sign-in popup was closed before completing login. Please try again.');
      } else {
        setCloudError(
          firebaseErr?.message || 'Google sign-in failed. Please try again.',
        );
      }
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (isAuthBusy) return;
    setIsAuthBusy(true);
    setCloudError(null);
    try {
      await signOut(auth);
      setHistory(loadInitialHistory());
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign-out failed.';
      setCloudError(msg);
    } finally {
      setIsAuthBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0b1120] text-slate-100">
      {/* Compact 3-Zone Header */}
      <header className="border-b border-slate-800/80 bg-[#0d1424]">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <FileCheck2 className="h-5 w-5 text-emerald-400" />
            <h1 className="text-base font-bold tracking-tight text-slate-100 sm:text-lg">
              BD Passport Extractor
            </h1>
          </div>

          <div className="hidden items-center gap-2 text-xs text-slate-400 md:flex whitespace-nowrap">
            <span>Bangladeshi MRP &amp; e-Passport</span>
            <span aria-hidden="true">·</span>
            <span>9-Point Formatter</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <div className="flex items-center gap-3">
                <span className="hidden max-w-[190px] truncate text-xs text-slate-300 sm:inline">
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={isAuthBusy}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
                >
                  <LogOut className="h-3.5 w-3.5 text-slate-400" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                disabled={isAuthBusy || !authReady}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/90 px-3.5 text-xs font-semibold text-slate-100 transition-colors hover:border-emerald-500/60 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
              >
                {isAuthBusy ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                    Signing in...
                  </>
                ) : (
                  <>
                    <LogIn className="h-3.5 w-3.5 text-emerald-400" />
                    Sign in with Google
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6">
        {cloudError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-red-500/50 bg-red-950/45 px-4 py-3 text-xs text-red-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span className="leading-relaxed">{cloudError}</span>
            </div>
            <button
              type="button"
              onClick={() => setCloudError(null)}
              aria-label="Dismiss error"
              className="shrink-0 rounded p-1 text-red-300 hover:bg-red-900/50 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <UploadPanel
              image={image}
              isExtracting={isExtracting}
              error={error}
              onImageSelected={handleImageSelected}
              onExtract={handleExtract}
              onReset={handleReset}
            />
          </div>

          <div ref={outputSectionRef} className="lg:col-span-7">
            <NinePointOutput
              data={details}
              isExtracting={isExtracting}
              hasUnsavedEdits={hasUnsavedEdits}
              lastSavedStatus={lastSavedStatus}
              activeTimestamps={activeTimestamps}
              uncertainFields={effectiveUncertainFields}
              warningMessage={lowQualityWarning}
              mrzCrossChecked={mrzCrossChecked}
              onFieldChange={handleFieldChange}
              onSaveRecord={handleSaveRecord}
            />
          </div>
        </div>

        {/* Bottom History & Search Panel */}
        <HistoryPanel
          records={history}
          activePassportNumber={details.passportNumber}
          userEmail={user?.email || null}
          isCloudLoading={isCloudLoading}
          cloudError={cloudError}
          onLoadRecord={handleLoadRecord}
          onDeleteRecord={handleDeleteRecord}
          onClearHistory={handleClearHistory}
        />
      </main>
    </div>
  );
}
