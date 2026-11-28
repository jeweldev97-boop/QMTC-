import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VALID_GRADES = ['B500CWR', 'B500DWR', 'B600C-R', 'B600D-R', 'B420DWR'];

function getGeminiClient(): GoogleGenAI | null {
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

function validateImagePayload(body: unknown): {
  ok: true;
  imageBase64: string;
  mimeType: string;
} | {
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
  // Limit base64 payload to ~10MB
  if (imageBase64.length > 14_000_000) {
    return { ok: false, status: 413, error: 'Image file is too large (max 10MB).' };
  }
  if (!/^[A-Za-z0-9+/=]+$/.test(imageBase64)) {
    return { ok: false, status: 400, error: 'Malformed base64 image payload.' };
  }
  return { ok: true, imageBase64, mimeType };
}

function stripLeadingSapCode(name: string): string {
  // Strips leading numeric SAP customer code such as "1110000784 Ziska Pharmaceuticals Ltd."
  return name.replace(/^\s*\d{6,12}\s+/, '').trim();
}

function normalizeGrade(raw: string): string {
  const upper = raw.toUpperCase();
  for (const g of VALID_GRADES) {
    if (upper.includes(g)) return g;
  }
  return '';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.post('/api/parse-ld-card', async (req: Request, res: Response) => {
    const validated = validateImagePayload(req.body);
    if (!validated.ok) {
      res.status(validated.status).json({ error: validated.error });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI photo reading.',
      });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: validated.mimeType,
                data: validated.imageBase64,
              },
            },
            {
              text:
                'Extract delivery details from this GPH Ispat Loading and Despatch (LD) Card image. ' +
                'For partyName, extract ONLY the customer company name without any leading numeric SAP code (for example, "1110000784 Ziska Pharmaceuticals Ltd." must become "Ziska Pharmaceuticals Ltd."). ' +
                'For deliveryDate, convert dates like "24.11.2026" or "24/11/26" to "YYYY-MM-DD" format. ' +
                'For grade, match one of: B500CWR, B500DWR, B600C-R, B600D-R, B420DWR from Product Name if present. ' +
                'For diameters, extract numeric millimeter sizes from Product Name (e.g., 10 for "10 MM").',
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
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
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        partyName?: string;
        deliveryAddress?: string;
        deliveryNo?: string;
        transportNo?: string;
        deliveryDate?: string;
        grade?: string;
        diameters?: number[];
        ldCardNo?: string;
      };

      res.json({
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
      });
    } catch (err) {
      console.error('LD Card extraction failed:', err);
      res.status(500).json({
        error: 'Could not read the LD Card image. Please verify the photo clarity or enter details manually.',
      });
    }
  });

  app.post('/api/parse-heat-slip', async (req: Request, res: Response) => {
    const validated = validateImagePayload(req.body);
    if (!validated.ok) {
      res.status(validated.status).json({ error: validated.error });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI photo reading.',
      });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: validated.mimeType,
                data: validated.imageBase64,
              },
            },
            {
              text:
                'Read this Quality Assurance Acknowledgement Slip image carefully, paying close attention to handwritten entries in the table (SL. No., Size/Dia, Grade, Quantity, Production Date, Heat No., Bundle No.). ' +
                'Return only rows that actually contain a Heat No. or handwritten test row data (ignore completely blank rows). ' +
                'For productionDate, normalize dates like "20-11-26" or "20.11.2026" to "YYYY-MM-DD" (assume 20xx for two-digit years). ' +
                'For grade, normalize values like "B500DWR-CR-DR" to "B500DWR" if matching one of B500CWR, B500DWR, B600C-R, B600D-R, B420DWR. ' +
                'For dia, extract numeric mm value (e.g., "10m" or "10mm" -> 10). ' +
                'Set confidence to "high", "medium", or "low" depending on handwriting legibility.',
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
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
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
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
      };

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
        .filter((item) => item.heatNo.length > 0 || item.dia != null || item.productionDate.length > 0);

      res.json({
        items,
        deliveryDate: (parsed.deliveryDate ?? '').trim(),
        doNo: (parsed.doNo ?? '').trim(),
        trailerNo: (parsed.trailerNo ?? '').trim(),
        customerName: stripLeadingSapCode(parsed.customerName ?? ''),
        deliveryAddress: (parsed.deliveryAddress ?? '').trim(),
      });
    } catch (err) {
      console.error('Heat slip extraction failed:', err);
      res.status(500).json({
        error: 'Could not read the Acknowledgement Slip image. Please enter Heat No. manually.',
      });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        ws: hmrDisabled ? false : undefined,
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    if (hmrDisabled) {
      app.get('/@vite/client', async (_req: Request, res: Response, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed) {
            next();
            return;
          }
          const patched = transformed.code
            .replace(
              /transport\.connect\(createHMRHandler\(handleMessage\)\);?/g,
              '/* HMR WebSocket disabled via DISABLE_HMR=true */'
            )
            .replace(
              /throw new SendBeforeConnectError\("send was called before connect"\);?/g,
              'return; /* HMR send suppressed via DISABLE_HMR=true */'
            );
          res.status(200).type('application/javascript').send(patched);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`MTC System server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
