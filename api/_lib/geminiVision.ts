import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VALID_GRADES = ['B500CWR', 'B500DWR', 'B600C-R', 'B600D-R', 'B420DWR'];
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedProjectId: string | null = null;
let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

function getFirebaseProjectId(): string {
  const fromEnv =
    process.env.FIREBASE_PROJECT_ID?.trim() || process.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (fromEnv) return fromEnv;
  if (cachedProjectId) return cachedProjectId;

  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { projectId?: unknown };
        if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
          cachedProjectId = parsed.projectId.trim();
          return cachedProjectId;
        }
      }
    } catch {
      // try next candidate
    }
  }
  return 'qmtc-82581';
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cachedCerts.expiresAt) {
    return cachedCerts.certs;
  }

  const response = await fetch(GOOGLE_CERTS_URL);
  if (!response.ok) {
    throw new Error('Failed to retrieve Firebase public signing keys.');
  }
  const certs = (await response.json()) as Record<string, string>;
  const cacheControl = response.headers.get('cache-control') ?? '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Number.parseInt(maxAgeMatch[1], 10) : 3600;
  cachedCerts = {
    certs,
    expiresAt: now + Math.max(60, maxAgeSec) * 1000,
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
    const json = Buffer.from(padded, 'base64').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export async function verifyFirebaseBearerToken(
  authHeader: string | string[] | undefined
): Promise<{ ok: true; uid: string; email: string } | { ok: false; status: number; error: string }> {
  const raw = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!raw || !raw.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Authentication required. Please sign in again.' };
  }
  const token = raw.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 401, error: 'Invalid authentication token.' };
  }

  const [headerSeg, payloadSeg, sigSeg] = parts;
  const header = decodeBase64UrlJson<{ alg?: unknown; kid?: unknown }>(headerSeg);
  const payload = decodeBase64UrlJson<{
    aud?: unknown;
    iss?: unknown;
    sub?: unknown;
    exp?: unknown;
    iat?: unknown;
    email?: unknown;
    email_verified?: unknown;
  }>(payloadSeg);

  if (!header || !payload || header.alg !== 'RS256' || typeof header.kid !== 'string') {
    return { ok: false, status: 401, error: 'Invalid authentication token format.' };
  }

  const projectId = getFirebaseProjectId();
  if (!projectId) {
    return { ok: false, status: 500, error: 'Firebase project configuration not found on server.' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload.aud !== projectId ||
    payload.iss !== `https://securetoken.google.com/${projectId}` ||
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    payload.sub.length > 128 ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300 ||
    payload.email_verified !== true ||
    typeof payload.email !== 'string'
  ) {
    return { ok: false, status: 401, error: 'Session expired or email not verified. Please sign in again.' };
  }

  try {
    let certs = await fetchGooglePublicCerts(false);
    let certPem = certs[header.kid];
    if (!certPem) {
      certs = await fetchGooglePublicCerts(true);
      certPem = certs[header.kid];
    }
    if (!certPem) {
      return { ok: false, status: 401, error: 'Unable to verify signing certificate.' };
    }

    const sigBuf = Buffer.from(sigSeg.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerSeg}.${payloadSeg}`);
    verifier.end();
    if (!verifier.verify(certPem, sigBuf)) {
      return { ok: false, status: 401, error: 'Invalid token signature.' };
    }

    return { ok: true, uid: payload.sub, email: payload.email.toLowerCase() };
  } catch (err) {
    console.error('Firebase token verification error:', err);
    return { ok: false, status: 503, error: 'Could not verify authentication session.' };
  }
}

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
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

export function validateImagePayload(body: unknown):
  | {
      ok: true;
      imageBase64: string;
      mimeType: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
    } {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, error: 'Invalid request payload.' };
  }
  const { imageBase64, mimeType } = body as Record<string, unknown>;
  if (typeof mimeType !== 'string' || !ALLOWED_MIME_TYPES.has(mimeType)) {
    return { ok: false, status: 400, error: 'Unsupported image format. Use JPEG, PNG, or WEBP.' };
  }
  if (typeof imageBase64 !== 'string' || imageBase64.length < 32) {
    return { ok: false, status: 400, error: 'Image data is missing or empty.' };
  }
  if (imageBase64.length > 14_000_000) {
    return { ok: false, status: 413, error: 'Image file is too large (max 10MB).' };
  }
  if (!/^[A-Za-z0-9+/=]+$/.test(imageBase64)) {
    return { ok: false, status: 400, error: 'Malformed base64 image payload.' };
  }
  return { ok: true, imageBase64, mimeType };
}

function stripLeadingSapCode(name: string): string {
  return name.replace(/^\s*\d{6,12}\s+/, '').trim();
}

function normalizeGrade(raw: string): string {
  const upper = raw.toUpperCase();
  for (const g of VALID_GRADES) {
    if (upper.includes(g)) return g;
  }
  return '';
}

function stripMarkdownCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

function parseVisionJson<T>(rawText: string): T {
  const cleaned = stripMarkdownCodeFences(rawText);
  return JSON.parse(cleaned) as T;
}

function isRetryableVisionError(err: unknown): boolean {
  const raw = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  const status = typeof (err as { status?: unknown })?.status === 'number'
    ? (err as { status: number }).status
    : undefined;
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    raw.includes('503') ||
    raw.includes('502') ||
    raw.includes('504') ||
    raw.includes('unavailable') ||
    raw.includes('high demand') ||
    raw.includes('overloaded') ||
    raw.includes('timeout') ||
    raw.includes('aborted') ||
    raw.includes('fetch failed')
  );
}

function shouldFallbackModel(err: unknown): boolean {
  if (isRetryableVisionError(err)) return true;
  const raw = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  const status = typeof (err as { status?: unknown })?.status === 'number'
    ? (err as { status: number }).status
    : undefined;
  return (
    status === 400 ||
    status === 404 ||
    raw.includes('404') ||
    raw.includes('400') ||
    raw.includes('not found') ||
    raw.includes('not_found') ||
    raw.includes('unsupported')
  );
}

async function generateVisionJson(
  ai: GoogleGenAI,
  imageBase64: string,
  mimeType: string,
  prompt: string,
  responseSchema: Record<string, unknown>
): Promise<string> {
  const envModel = process.env.GEMINI_MODEL?.trim();
  const candidateModels = Array.from(
    new Set(
      [
        envModel && envModel !== 'gemini-2.5-flash' ? envModel : null,
        'gemini-3.5-flash-lite',
        'gemini-4-hydrogen',
      ].filter((m): m is string => Boolean(m))
    )
  );

  const invokeWithTimeout = async (model: string, timeoutMs: number): Promise<string> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Gemini request timed out')), timeoutMs);
    try {
      const config: Record<string, unknown> = {
        responseMimeType: 'application/json',
        responseSchema,
        abortSignal: controller.signal,
      };
      if (model === 'gemini-4-hydrogen') {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }

      const response = await ai.models.generateContent({
        model,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
            { text: prompt },
          ],
        },
        config,
      });

      const text = (response.text ?? '').trim();
      if (!text) {
        const finishReason = response.candidates?.[0]?.finishReason;
        throw new Error(
          finishReason
            ? `Empty AI Vision response (finishReason: ${finishReason}).`
            : 'Empty AI Vision response.'
        );
      }
      return text;
    } finally {
      clearTimeout(timer);
    }
  };

  let lastErr: unknown;
  for (let i = 0; i < candidateModels.length; i++) {
    const model = candidateModels[i];
    const maxAttempts = i === 0 ? 2 : 1;
    const timeoutMs = i === 0 ? 11000 : 12000;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await invokeWithTimeout(model, timeoutMs);
      } catch (err) {
        lastErr = err;
        if (attempt < maxAttempts && isRetryableVisionError(err)) {
          await new Promise((resolve) => setTimeout(resolve, 600));
          continue;
        }
        break;
      }
    }

    if (!shouldFallbackModel(lastErr)) {
      throw lastErr;
    }
  }

  throw lastErr;
}

function sanitizeErrorDetail(raw: string): string {
  return raw
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatVisionError(err: unknown, fallback: string): string {
  const raw = sanitizeErrorDetail(err instanceof Error ? err.message : String(err ?? ''));
  const lower = raw.toLowerCase();
  if (
    lower.includes('api key') ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('401') ||
    lower.includes('403')
  ) {
    return 'Invalid GEMINI_API_KEY configured on server. Check Vercel Environment Variables.';
  }
  if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return 'Gemini API quota exceeded. Please wait a moment and try again.';
  }
  if (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('aborted')
  ) {
    return 'AI Vision service is temporarily busy. Please wait a few seconds and try again.';
  }
  if (lower.includes('404') || lower.includes('not_found') || lower.includes('not found')) {
    return 'Configured AI Vision model is currently unavailable. Please try again later.';
  }
  if (lower.includes('json') || lower.includes('unexpected token') || lower.includes('empty ai vision')) {
    return fallback;
  }
  return raw ? `${fallback} (${raw.slice(0, 140)})` : fallback;
}

export async function processLdCardRequest(body: unknown): Promise<{
  status: number;
  payload: Record<string, unknown>;
}> {
  const validated = validateImagePayload(body);
  if (!validated.ok) {
    return { status: validated.status, payload: { error: validated.error } };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      status: 503,
      payload: {
        error:
          'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in Vercel Environment Variables or Settings > Secrets.',
      },
    };
  }

  try {
    const rawText = await generateVisionJson(
      ai,
      validated.imageBase64,
      validated.mimeType,
      'Extract delivery details from this GPH Ispat Loading and Despatch (LD) Card image. ' +
        'For partyName, extract ONLY the customer company name without any leading numeric SAP code (for example, "1110000784 Ziska Pharmaceuticals Ltd." must become "Ziska Pharmaceuticals Ltd."). ' +
        'For deliveryDate, convert dates like "24.11.2026" or "24/11/26" to "YYYY-MM-DD" format. ' +
        'For grade, match one of: B500CWR, B500DWR, B600C-R, B600D-R, B420DWR from Product Name if present. ' +
        'For diameters, extract numeric millimeter sizes from Product Name (e.g., 10 for "10 MM").',
      {
        type: Type.OBJECT,
        properties: {
          partyName: { type: Type.STRING },
          deliveryAddress: { type: Type.STRING },
          deliveryNo: { type: Type.STRING },
          transportNo: { type: Type.STRING },
          deliveryDate: { type: Type.STRING },
          grade: { type: Type.STRING },
          diameters: {
            type: Type.ARRAY,
            items: { type: Type.NUMBER },
          },
          ldCardNo: { type: Type.STRING },
        },
      }
    );

    const parsed = parseVisionJson<{
      partyName?: string;
      deliveryAddress?: string;
      deliveryNo?: string;
      transportNo?: string;
      deliveryDate?: string;
      grade?: string;
      diameters?: number[];
      ldCardNo?: string;
    }>(rawText);

    return {
      status: 200,
      payload: {
        partyName: stripLeadingSapCode(parsed.partyName ?? ''),
        deliveryAddress: (parsed.deliveryAddress ?? '').trim(),
        deliveryNo: (parsed.deliveryNo ?? '').trim(),
        transportNo: (parsed.transportNo ?? '').trim(),
        deliveryDate: (parsed.deliveryDate ?? '').trim(),
        grade: normalizeGrade(parsed.grade ?? ''),
        diameters: Array.isArray(parsed.diameters)
          ? parsed.diameters.filter((n) => typeof n === 'number' && Number.isFinite(n))
          : [],
        ldCardNo: (parsed.ldCardNo ?? '').trim(),
      },
    };
  } catch (err) {
    console.error('LD Card extraction failed:', err);
    return {
      status: 500,
      payload: {
        error: formatVisionError(
          err,
          'Could not read the LD Card image. Please verify the photo clarity or enter details manually.'
        ),
      },
    };
  }
}

export async function processHeatSlipRequest(body: unknown): Promise<{
  status: number;
  payload: Record<string, unknown>;
}> {
  const validated = validateImagePayload(body);
  if (!validated.ok) {
    return { status: validated.status, payload: { error: validated.error } };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      status: 503,
      payload: {
        error:
          'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in Vercel Environment Variables or Settings > Secrets.',
      },
    };
  }

  try {
    const rawText = await generateVisionJson(
      ai,
      validated.imageBase64,
      validated.mimeType,
      'Read this Quality Assurance Acknowledgement Slip image carefully, paying close attention to handwritten entries in the table (SL. No., Size/Dia, Grade, Quantity, Production Date, Heat No., Bundle No.). ' +
        'Return only rows that actually contain a Heat No. or handwritten test row data (ignore completely blank rows). ' +
        'For productionDate, normalize dates like "20-11-26" or "20.11.2026" to "YYYY-MM-DD" (assume 20xx for two-digit years). ' +
        'For grade, normalize values like "B500DWR-CR-DR" to "B500DWR" if matching one of B500CWR, B500DWR, B600C-R, B600D-R, B420DWR. ' +
        'For dia, extract numeric mm value (e.g., "10m" or "10mm" -> 10). ' +
        'Set confidence to "high", "medium", or "low" depending on handwriting legibility.',
      {
        type: Type.OBJECT,
        properties: {
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sl: { type: Type.INTEGER },
                heatNo: { type: Type.STRING },
                dia: { type: Type.NUMBER },
                grade: { type: Type.STRING },
                productionDate: { type: Type.STRING },
                quantity: { type: Type.STRING },
                confidence: { type: Type.STRING },
                notes: { type: Type.STRING },
              },
            },
          },
          deliveryDate: { type: Type.STRING },
          doNo: { type: Type.STRING },
          trailerNo: { type: Type.STRING },
          customerName: { type: Type.STRING },
          deliveryAddress: { type: Type.STRING },
        },
      }
    );

    const parsed = parseVisionJson<{
      items?: Array<{
        sl?: number;
        heatNo?: string;
        dia?: number;
        grade?: string;
        productionDate?: string;
        quantity?: string;
        confidence?: string;
        notes?: string;
      }>;
      deliveryDate?: string;
      doNo?: string;
      trailerNo?: string;
      customerName?: string;
      deliveryAddress?: string;
    }>(rawText);

    const items = (Array.isArray(parsed.items) ? parsed.items : [])
      .map((item, idx) => ({
        sl: typeof item.sl === 'number' ? item.sl : idx + 1,
        heatNo: String(item.heatNo ?? '').trim(),
        dia: typeof item.dia === 'number' && Number.isFinite(item.dia) ? item.dia : null,
        grade: normalizeGrade(String(item.grade ?? '')),
        productionDate: String(item.productionDate ?? '').trim(),
        quantity: String(item.quantity ?? '').trim(),
        confidence:
          item.confidence === 'high' || item.confidence === 'low'
            ? item.confidence
            : 'medium',
        notes: String(item.notes ?? '').trim(),
      }))
      .filter(
        (item) =>
          item.heatNo.length > 0 || item.dia != null || item.productionDate.length > 0
      );

    return {
      status: 200,
      payload: {
        items,
        deliveryDate: (parsed.deliveryDate ?? '').trim(),
        doNo: (parsed.doNo ?? '').trim(),
        trailerNo: (parsed.trailerNo ?? '').trim(),
        customerName: stripLeadingSapCode(parsed.customerName ?? ''),
        deliveryAddress: (parsed.deliveryAddress ?? '').trim(),
      },
    };
  } catch (err) {
    console.error('Heat slip extraction failed:', err);
    return {
      status: 500,
      payload: {
        error: formatVisionError(
          err,
          'Could not read the Acknowledgement Slip image. Please enter Heat No. manually.'
        ),
      },
    };
  }
}
