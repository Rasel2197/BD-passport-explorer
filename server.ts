import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const VALID_FIELD_KEYS = new Set([
  'givenName',
  'surname',
  'passportNumber',
  'dateOfBirth',
  'expiryDate',
  'personalNumber',
  'phoneNumber',
]);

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

function hasUnclear(raw: string): boolean {
  return /\[unclear\]/i.test(raw || '');
}

function normalizeUnclear(raw: string): string {
  return (raw || '').replace(/\[unclear\]/gi, '[UNCLEAR]');
}

function normalizePassportNumber(raw: string): string {
  const normalized = normalizeUnclear((raw || '').trim());
  if (!normalized) return '';
  if (!hasUnclear(normalized)) {
    return normalized.toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
  // Preserve [UNCLEAR] tokens while cleaning surrounding characters
  return normalized
    .split(/(\[UNCLEAR\])/g)
    .map((part) => (part === '[UNCLEAR]' ? part : part.toUpperCase().replace(/[^A-Z0-9]/g, '')))
    .join('');
}

function normalizeDateDDMMYYYY(raw: string): string {
  const cleaned = normalizeUnclear((raw || '').trim()).toUpperCase();
  if (!cleaned) return '';
  if (hasUnclear(cleaned)) return cleaned;

  const slashMatch = cleaned.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
  if (slashMatch) {
    const day = slashMatch[1].padStart(2, '0');
    const month = slashMatch[2].padStart(2, '0');
    return `${day}/${month}/${slashMatch[3]}`;
  }

  const isoMatch = cleaned.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/);
  if (isoMatch) {
    const day = isoMatch[3].padStart(2, '0');
    const month = isoMatch[2].padStart(2, '0');
    return `${day}/${month}/${isoMatch[1]}`;
  }

  const textMatch = cleaned.match(/(\d{1,2})\s+([A-Z]+)(?:\/[A-Z]+)?[\s,]+(\d{4})/);
  if (textMatch) {
    const day = textMatch[1].padStart(2, '0');
    const monthKey = textMatch[2];
    const month = MONTH_MAP[monthKey];
    if (month) {
      return `${day}/${month}/${textMatch[3]}`;
    }
  }

  return cleaned;
}

function normalizePhone(raw: string): string {
  const trimmed = normalizeUnclear((raw || '').trim());
  if (!trimmed) return '';

  if (hasUnclear(trimmed)) {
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

  cleaned = cleaned.replace(/^0+/, '');
  cleaned = cleaned.replace(/\D/g, '');
  return cleaned;
}

function buildYopmail(givenName: string, surname: string, passportNumber: string): string {
  const safeGiven = givenName.replace(/\[unclear\]/gi, '');
  const safeSurname = surname.replace(/\[unclear\]/gi, '');
  const safePassport = passportNumber.replace(/\[unclear\]/gi, '');

  const letters = `${safeGiven}${safeSurname}`.toLowerCase().replace(/[^a-z]/g, '');
  const digitsOnly = safePassport.replace(/\D/g, '');
  const cleanPassport = safePassport.replace(/[^a-zA-Z0-9]/g, '');
  const last4 = (digitsOnly.length >= 4 ? digitsOnly : cleanPassport).slice(-4);
  if (!letters && !last4) return '';
  return `${letters}${last4}@yopmail.com`;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  app.post('/api/extract-passport', async (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body ?? {};

      if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
        res.status(400).json({ error: 'Missing passport image data.' });
        return;
      }

      const normalizedMime =
        typeof mimeType === 'string' && ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())
          ? mimeType.toLowerCase() === 'image/jpg'
            ? 'image/jpeg'
            : mimeType.toLowerCase()
          : 'image/jpeg';

      const base64Payload = imageBase64.includes(',')
        ? imageBase64.split(',')[1]
        : imageBase64;

      const ai = getAiClient();

      const prompt = [
        'Perform a deep, character-by-character visual inspection of this Bangladeshi passport image before extracting.',
        '',
        'MANDATORY VERIFICATION & ANTI-HALLUCINATION RULES:',
        '1. DEEP INSPECTION & MRZ CROSS-VERIFICATION:',
        '   - Carefully inspect every printed field AND cross-verify Surname, Given Name, Passport Number, Date of Birth, and Expiry Date against the bottom Machine Readable Zone (MRZ) lines (starting with `P<BGD...`) if visible.',
        '   - Pay special attention to look-alike characters (`0` vs `O`, `1` vs `I`, `5` vs `S`, `8` vs `B`, `2` vs `Z`, `6` vs `G`). Use the MRZ line and check digits when visible to confirm exact digits and letters.',
        '   - Set `mrzCrossChecked` to `true` only if the bottom MRZ lines were clearly visible and used to verify the extracted fields; otherwise `false`.',
        '',
        '2. ZERO GUESSING / STRICT ACCURACY RULE:',
        '   - NEVER guess, fabricate, extrapolate, or auto-complete blurry, glinted, cut-off, shadowed, or unreadable characters.',
        '   - If ANY digit or letter in a field is blurry, low-resolution, cut-off, or uncertain, replace ONLY the uncertain character(s) with `[UNCLEAR]` (for example `A2099[UNCLEAR]72` or `28/[UNCLEAR]/1986`), OR leave the field empty `""` if the entire field is unreadable.',
        '   - Add the exact field key (`givenName`, `surname`, `passportNumber`, `dateOfBirth`, `expiryDate`, `personalNumber`, or `phoneNumber`) to `uncertainFields` for EVERY field that has any blurry/unclear character, low resolution, or discrepancy between printed text and MRZ.',
        '   - Note: If a field is simply absent/not printed on this passport page (for example, `givenName` is legitimately blank on a single-name Bangladeshi passport, or no phone number appears on the bio-data page), return `""` for that field and do NOT mark it as uncertain.',
        '   - If `uncertainFields` is non-empty or overall image quality makes any digit doubtful, write a brief, clear `lowQualityWarning` (for example: "Warning: Image quality is low or some digits are unclear—please verify highlighted fields before copying."). Otherwise return `""`.',
        '',
        'FIELDS TO EXTRACT:',
        '- `givenName`: Exact Given Name in UPPERCASE. Return `""` if the Given Name box on the passport is blank/empty (never copy Surname into Given Name).',
        '- `surname`: Exact Surname in UPPERCASE.',
        '- `passportNumber`: Exact Passport Number in UPPERCASE (e.g., `A20990572`, `B00622682`). Cross-verify with MRZ.',
        '- `dateOfBirth`: Strictly `DD/MM/YYYY` format (e.g., `28 NOV 1986` -> `28/11/1986`). Cross-verify with MRZ `YYMMDD`.',
        '- `expiryDate`: Strictly `DD/MM/YYYY` format (e.g., `20 JUL 2032` -> `20/07/2032`). Cross-verify with MRZ `YYMMDD`.',
        '- `personalNumber`: Exact Personal No. digits printed on the passport, or `""` if not visible.',
        '- `phoneNumber`: Any telephone/mobile number visible on the passport page (e.g., Emergency Contact phone). Return `""` if not visible on the page.',
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: base64Payload,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          systemInstruction:
            'You are a forensic-grade OCR extractor specialized in Bangladeshi MRP and e-Passport documents. Accuracy is strictly more important than completeness: never guess or hallucinate unreadable digits. Use MRZ cross-verification whenever visible, mark uncertain characters with [UNCLEAR], and populate uncertainFields and lowQualityWarning whenever confidence is below 100%.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              givenName: {
                type: Type.STRING,
                description:
                  'Exact Given Name in UPPERCASE, or empty string if blank on the passport. Use [UNCLEAR] for unreadable parts.',
              },
              surname: {
                type: Type.STRING,
                description:
                  'Exact Surname in UPPERCASE. Use [UNCLEAR] for unreadable parts.',
              },
              passportNumber: {
                type: Type.STRING,
                description:
                  'Exact Passport Number in UPPERCASE cross-checked with MRZ. Use [UNCLEAR] for unreadable digits.',
              },
              dateOfBirth: {
                type: Type.STRING,
                description:
                  'Date of birth strictly in DD/MM/YYYY format cross-checked with MRZ. Use [UNCLEAR] for unreadable parts.',
              },
              expiryDate: {
                type: Type.STRING,
                description:
                  'Date of expiry strictly in DD/MM/YYYY format cross-checked with MRZ. Use [UNCLEAR] for unreadable parts.',
              },
              personalNumber: {
                type: Type.STRING,
                description:
                  'Exact Personal No. digits, or empty string if absent. Use [UNCLEAR] for unreadable digits.',
              },
              phoneNumber: {
                type: Type.STRING,
                description:
                  'Visible phone number on the page, or empty string if not visible. Use [UNCLEAR] for unreadable digits.',
              },
              uncertainFields: {
                type: Type.ARRAY,
                items: {
                  type: Type.STRING,
                },
                description:
                  'List of field keys (givenName, surname, passportNumber, dateOfBirth, expiryDate, personalNumber, phoneNumber) that contain blurry, cut-off, or low-confidence characters.',
              },
              lowQualityWarning: {
                type: Type.STRING,
                description:
                  'Clear warning message if image quality is low or any fields are uncertain, otherwise empty string.',
              },
              mrzCrossChecked: {
                type: Type.BOOLEAN,
                description:
                  'True if MRZ lines (P<BGD...) were visible and used to cross-verify extracted fields.',
              },
            },
            required: [
              'givenName',
              'surname',
              'passportNumber',
              'dateOfBirth',
              'expiryDate',
              'personalNumber',
              'phoneNumber',
              'uncertainFields',
              'lowQualityWarning',
              'mrzCrossChecked',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        givenName?: string;
        surname?: string;
        passportNumber?: string;
        dateOfBirth?: string;
        expiryDate?: string;
        personalNumber?: string;
        phoneNumber?: string;
        uncertainFields?: string[];
        lowQualityWarning?: string;
        mrzCrossChecked?: boolean;
      };

      const givenName = normalizeUnclear((parsed.givenName || '').trim()).toUpperCase();
      const surname = normalizeUnclear((parsed.surname || '').trim()).toUpperCase();
      const passportNumber = normalizePassportNumber(parsed.passportNumber || '');
      const dateOfBirth = normalizeDateDDMMYYYY(parsed.dateOfBirth || '');
      const expiryDate = normalizeDateDDMMYYYY(parsed.expiryDate || '');
      const personalNumber = normalizeUnclear((parsed.personalNumber || '').trim()).replace(
        /\s+/g,
        '',
      );
      const phoneNumber = normalizePhone(parsed.phoneNumber || '');
      const yopmail = buildYopmail(givenName, surname, passportNumber);
      const mailAndPassword = yopmail ? `${yopmail}\n12345!Wws` : '';

      const uncertainSet = new Set<string>(
        Array.isArray(parsed.uncertainFields)
          ? parsed.uncertainFields.filter((key) => VALID_FIELD_KEYS.has(key))
          : [],
      );

      // Ensure any field containing [UNCLEAR] is always flagged
      const fieldPairs: Array<[string, string]> = [
        ['givenName', givenName],
        ['surname', surname],
        ['passportNumber', passportNumber],
        ['dateOfBirth', dateOfBirth],
        ['expiryDate', expiryDate],
        ['personalNumber', personalNumber],
        ['phoneNumber', phoneNumber],
      ];
      for (const [key, val] of fieldPairs) {
        if (hasUnclear(val)) {
          uncertainSet.add(key);
        }
      }

      const uncertainFields = Array.from(uncertainSet);
      let lowQualityWarning = (parsed.lowQualityWarning || '').trim();
      if (uncertainFields.length > 0 && !lowQualityWarning) {
        lowQualityWarning =
          'Warning: Image quality is low or some digits are unclear—please verify highlighted fields before copying.';
      }

      res.json({
        givenName,
        surname,
        passportNumber,
        dateOfBirth,
        expiryDate,
        personalNumber,
        phoneNumber,
        yopmail,
        mailAndPassword,
        uncertainFields,
        lowQualityWarning,
        mrzCrossChecked: Boolean(parsed.mrzCrossChecked),
      });
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string };
      const message =
        errorObj?.message || 'Failed to extract passport details. Please check the image and try again.';
      const status =
        typeof errorObj?.status === 'number' && errorObj.status >= 400 ? errorObj.status : 500;
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
