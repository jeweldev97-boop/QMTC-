import {
  processHeatSlipRequest,
  verifyFirebaseBearerToken,
} from './_lib/geminiVision.js';

interface ServerlessReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ServerlessRes {
  status: (code: number) => ServerlessRes;
  json: (data: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

function parseBody(raw: unknown): unknown {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
}

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  try {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    const authCheck = await verifyFirebaseBearerToken(req.headers?.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const result = await processHeatSlipRequest(parseBody(req.body));
    res.status(result.status).json(result.payload);
  } catch (err) {
    console.error('Unhandled /api/parse-heat-slip error:', err);
    res.status(500).json({
      error:
        err instanceof Error
          ? `Server error: ${err.message}`
          : 'Unexpected server error while reading Acknowledgement Slip.',
    });
  }
}
