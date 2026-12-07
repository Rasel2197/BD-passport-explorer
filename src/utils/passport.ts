import type { PassportDetails, PassportFieldKey, PassportRecord } from '../types/passport';

export const DEFAULT_PASSWORD = '12345!Wws';
export const UNCLEAR_MARKER = '[UNCLEAR]';

export const EMPTY_PASSPORT: PassportDetails = {
  givenName: '',
  surname: '',
  passportNumber: '',
  dateOfBirth: '',
  expiryDate: '',
  personalNumber: '',
  phoneNumber: '',
  yopmail: '',
  mailAndPassword: '',
};

const MONTH_MAP: Record<string, string> = {
  JAN: '01',
  JANUARY: '01',
  FEB: '02',
  FEBRUARY: '02',
  MAR: '03',
  MARCH: '03',
  APR: '04',
  APRIL: '04',
  MAY: '05',
  JUN: '06',
  JUNE: '06',
  JUL: '07',
  JULY: '07',
  AUG: '08',
  AUGUST: '08',
  SEP: '09',
  SEPT: '09',
  SEPTEMBER: '09',
  OCT: '10',
  OCTOBER: '10',
  NOV: '11',
  NOVEMBER: '11',
  DEC: '12',
  DECEMBER: '12',
};

export function formatProcessedDateTime(input: string | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return typeof input === 'string' ? input : '';
  }
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export function normalizeLegacyRecord(raw: Partial<PassportRecord>): PassportRecord {
  const now = new Date().toISOString();
  const created = raw.createdAt || raw.processedAt || raw.updatedAt || now;
  const updated = raw.lastUpdatedAt || raw.updatedAt || created;
  const processedAt = raw.processedAt || created;
  const processedAtText = raw.processedAtText || formatProcessedDateTime(processedAt);

  return {
    id:
      raw.id ||
      `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    givenName: raw.givenName ?? '',
    surname: raw.surname ?? '',
    passportNumber: (raw.passportNumber ?? '').toUpperCase(),
    dateOfBirth: raw.dateOfBirth ?? '',
    expiryDate: raw.expiryDate ?? '',
    personalNumber: raw.personalNumber ?? '',
    phoneNumber: raw.phoneNumber ?? '',
    yopmail: raw.yopmail ?? '',
    mailAndPassword: raw.mailAndPassword ?? '',
    processedAt,
    processedAtText,
    createdAt: created,
    updatedAt: updated,
    lastUpdatedAt: updated,
    ownerId: raw.ownerId,
    ownerEmail: raw.ownerEmail,
    syncedToCloud: raw.syncedToCloud,
  };
}

export function hasUnclearMarker(value: string): boolean {
  return /\[unclear\]/i.test(value || '');
}

export function normalizeUnclearMarkers(value: string): string {
  return (value || '').replace(/\[unclear\]/gi, UNCLEAR_MARKER);
}

export function normalizeDateDDMMYYYY(raw: string): string {
  const cleaned = normalizeUnclearMarkers((raw || '').trim()).toUpperCase();
  if (!cleaned) return '';
  if (hasUnclearMarker(cleaned)) return cleaned;

  const slashMatch = cleaned.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
  if (slashMatch) {
    return `${slashMatch[1].padStart(2, '0')}/${slashMatch[2].padStart(2, '0')}/${slashMatch[3]}`;
  }

  const isoMatch = cleaned.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/);
  if (isoMatch) {
    return `${isoMatch[3].padStart(2, '0')}/${isoMatch[2].padStart(2, '0')}/${isoMatch[1]}`;
  }

  const textMatch = cleaned.match(/(\d{1,2})\s+([A-Z]+)(?:\/[A-Z]+)?[\s,]+(\d{4})/);
  if (textMatch) {
    const month = MONTH_MAP[textMatch[2]];
    if (month) {
      return `${textMatch[1].padStart(2, '0')}/${month}/${textMatch[3]}`;
    }
  }

  return cleaned;
}

export function normalizePhone(raw: string): string {
  const trimmed = normalizeUnclearMarkers((raw || '').trim());
  if (!trimmed) return '';

  if (hasUnclearMarker(trimmed)) {
    return trimmed
      .replace(/[\s\-()]/g, '')
      .replace(/^\+?880/, '')
      .replace(/^0+/, '');
  }

  let cleaned = trimmed.replace(/[\s\-()]/g, '');

  if (cleaned.startsWith('+880')) {
    cleaned = cleaned.slice(4);
  } else if (cleaned.startsWith('880') && cleaned.length > 10) {
    cleaned = cleaned.slice(3);
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }

  cleaned = cleaned.replace(/^0+/, '').replace(/\D/g, '');
  return cleaned;
}

export function buildYopmail(givenName: string, surname: string, passportNumber: string): string {
  const safeGiven = givenName.replace(/\[unclear\]/gi, '');
  const safeSurname = surname.replace(/\[unclear\]/gi, '');
  const safePassport = passportNumber.replace(/\[unclear\]/gi, '');

  const letters = `${safeGiven}${safeSurname}`.toLowerCase().replace(/[^a-z]/g, '');
  const cleanPassport = safePassport.replace(/[^a-zA-Z0-9]/g, '');
  const digitsOnly = cleanPassport.replace(/\D/g, '');
  const last4 = (digitsOnly.length >= 4 ? digitsOnly : cleanPassport).slice(-4);

  if (!letters && !last4) return '';
  return `${letters}${last4}@yopmail.com`;
}

export function buildMailAndPassword(yopmail: string): string {
  if (!yopmail.trim()) return '';
  return `${yopmail.trim()}\n${DEFAULT_PASSWORD}`;
}

export function recomputeDerivedFields(details: PassportDetails): PassportDetails {
  const yopmail = buildYopmail(details.givenName, details.surname, details.passportNumber);
  return {
    ...details,
    yopmail,
    mailAndPassword: buildMailAndPassword(yopmail),
  };
}

export function computeEffectiveUncertainFields(
  details: PassportDetails,
  reportedUncertain: PassportFieldKey[],
): Set<PassportFieldKey> {
  const set = new Set<PassportFieldKey>(reportedUncertain);
  (Object.keys(details) as PassportFieldKey[]).forEach((key) => {
    if (hasUnclearMarker(details[key])) {
      set.add(key);
    }
  });

  if (set.has('givenName') || set.has('surname') || set.has('passportNumber')) {
    set.add('yopmail');
    set.add('mailAndPassword');
  }

  return set;
}

export function formatAllFieldsForCopy(data: PassportDetails): string {
  return [
    `1. Prothom nam (Given name): ${data.givenName}`,
    `2. Bongsogoto nam (Surname): ${data.surname}`,
    `3. Passport number: ${data.passportNumber}`,
    `4. Jonmo tarikh (Date of birth): ${data.dateOfBirth}`,
    `5. Passport meyad uttirner tarikh (Expiry date): ${data.expiryDate}`,
    `6. Bektigoto number (Personal number): ${data.personalNumber}`,
    `7. Phone number: ${data.phoneNumber}`,
    `8. Yopmail: ${data.yopmail}`,
    `9. Mail & Password:\n${data.mailAndPassword}`,
  ].join('\n');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function prepareImageForUpload(
  file: File | Blob,
  fallbackName = 'pasted-passport.png',
): Promise<{
  dataUrl: string;
  mimeType: string;
  fileName: string;
  width: number;
  height: number;
  sizeBytes: number;
}> {
  const fileName = file instanceof File && file.name ? file.name : fallbackName;

  const originalDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
    image.src = originalDataUrl;
  });

  const maxDimension = 1800;
  const supportedMime =
    file.type === 'image/png' || file.type === 'image/jpeg' || file.type === 'image/webp'
      ? file.type
      : 'image/jpeg';

  if (
    img.width <= maxDimension &&
    img.height <= maxDimension &&
    file.size <= 2 * 1024 * 1024 &&
    (file.type === 'image/png' || file.type === 'image/jpeg' || file.type === 'image/webp')
  ) {
    return {
      dataUrl: originalDataUrl,
      mimeType: supportedMime,
      fileName,
      width: img.width,
      height: img.height,
      sizeBytes: file.size,
    };
  }

  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const targetWidth = Math.max(1, Math.round(img.width * scale));
  const targetHeight = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      dataUrl: originalDataUrl,
      mimeType: supportedMime,
      fileName,
      width: img.width,
      height: img.height,
      sizeBytes: file.size,
    };
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  const outputMime =
    supportedMime === 'image/png' && file.size <= 1.5 * 1024 * 1024 ? 'image/png' : 'image/jpeg';
  const compressedDataUrl = canvas.toDataURL(outputMime, 0.9);
  const estimatedBytes = Math.round((compressedDataUrl.length * 3) / 4);

  return {
    dataUrl: compressedDataUrl,
    mimeType: outputMime,
    fileName,
    width: targetWidth,
    height: targetHeight,
    sizeBytes: estimatedBytes,
  };
}

function escapeCsvCell(value: string): string {
  const str = value ?? '';
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportHistoryToCSV(records: PassportRecord[]): void {
  const headers = [
    'Given Name',
    'Surname',
    'Passport Number',
    'Date of Birth',
    'Expiry Date',
    'Personal Number',
    'Phone Number',
    'Yopmail',
    'Mail & Password',
    'Processed On',
    'Created At (ISO)',
    'Last Updated At (ISO)',
  ];

  const rows = records.map((r) => [
    r.givenName,
    r.surname,
    r.passportNumber,
    r.dateOfBirth,
    r.expiryDate,
    r.personalNumber,
    r.phoneNumber,
    r.yopmail,
    r.mailAndPassword.replace(/\n/g, ' | '),
    r.processedAtText || formatProcessedDateTime(r.processedAt),
    r.createdAt,
    r.lastUpdatedAt || r.updatedAt,
  ]);

  const csvContent = [headers, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `bd-passport-history-${new Date().toISOString().slice(0, 10)}.csv`);
}

export function exportHistoryToJSON(records: PassportRecord[]): void {
  const blob = new Blob([JSON.stringify(records, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  triggerDownload(blob, `bd-passport-history-${new Date().toISOString().slice(0, 10)}.json`);
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
