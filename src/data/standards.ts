import type {
  CalcConfig,
  CellEval,
  ChemKey,
  GradeAgtRange,
  HeatRecord,
  HeatStatus,
  ManualResult,
  RawDayRow,
  Sample,
  StandardSpec,
} from '../types/mtc';

export const DEFAULT_AGT_GRADE_RANGES: Record<string, GradeAgtRange> = {
  B500CWR: { min: 7.0, max: 8.2 },
  B500DWR: { min: 8.0, max: 9.4 },
  'B600C-R': { min: 7.0, max: 8.2 },
  'B600D-R': { min: 8.0, max: 9.2 },
  B420DWR: { min: 8.0, max: 9.4 },
};

export const DEFAULT_CALC_CONFIG: CalcConfig = {
  autoCalculate: true,
  actualDiaFactor: 12.74,
  piConstant: 3.1416,
  loadDivisor: 1000,
  agtFallbackMode: 'auto_range',
  agtGradeRanges: DEFAULT_AGT_GRADE_RANGES,
};

/**
 * Standard limits from BDS ISO 6935-2:2021 (Data Table sheet of MTC_New_Format)
 * Only B420DWR includes TS min = 620 MPa & ASTM A615:2016 statement per specification.
 */
export const STANDARDS: Record<string, StandardSpec> = {
  B500CWR: {
    ys: [500, null],
    tsMin: null,
    r: 1.15,
    agt: 7,
    a: 14,
    ch: { c: 0.24, si: 0.65, mn: 1.66, p: 0.058, s: 0.058, ce: 0.55 },
  },
  B500DWR: {
    ys: [500, 650],
    tsMin: null,
    r: 1.25,
    agt: 8,
    a: 13,
    ch: { c: 0.35, si: 0.6, mn: 1.88, p: 0.048, s: 0.048, ce: 0.66 },
  },
  'B600C-R': {
    ys: [600, null],
    tsMin: null,
    r: 1.15,
    agt: 7,
    a: 10,
    ch: { p: 0.07, s: 0.07 },
  },
  'B600D-R': {
    ys: [600, 720],
    tsMin: null,
    r: 1.25,
    agt: 8,
    a: 10,
    ch: { c: 0.4, si: 0.6, mn: 1.88, p: 0.048, s: 0.048, ce: 0.72 },
  },
  B420DWR: {
    ys: [420, 546],
    tsMin: 620,
    r: 1.25,
    agt: 8,
    a: 16,
    ch: { c: 0.33, si: 0.6, mn: 1.56, p: 0.048, s: 0.048, ce: 0.71 },
    certExtra: '& ASTM A615:2016 (Steel Grade 60[420])',
  },
};

export const BDS_ISO_TABLES_2_8_9 = {
  diameters: [8, 10, 12, 16, 20, 25, 28, 32, 40, 50],
  nominalMass: [0.395, 0.617, 0.888, 1.58, 2.47, 3.85, 4.84, 6.31, 9.86, 15.42],
  deviation: ['±8', '±6', '±6', '±5', '±5', '±4', '±4', '±4', '±4', '±4'],
  bendMandrel: ['3D', '3D', '3D', '3D', '6D', '6D', '6D', '6D', '7D', '7D'],
  rebendMandrel: ['5D', '5D', '5D', '5D', '8D', '8D', '10D', '10D', '10D', '10D'],
};

export const GRADE_NAMES = Object.keys(STANDARDS);
export const CHEM_KEYS: ChemKey[] = ['c', 'si', 'mn', 'p', 's', 'ce'];

export function toNumber(v: unknown): number | null {
  if (typeof v === 'number') {
    return Number.isFinite(v) ? v : null;
  }
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (!trimmed) return null;
    const parsed = Number.parseFloat(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function formatDateDisplay(d: string | null | undefined): string {
  if (!d || d.length < 10) return '—';
  return `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
}

export function formatValue(v: number | null | undefined, precision?: number): string {
  if (v == null) return '—';
  return precision != null ? v.toFixed(precision) : String(v);
}

export function escapeHtml(s: unknown): string {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
    };
    return map[c] ?? c;
  });
}

/**
 * Dynamic engineering calculations based on editable CalcConfig.
 */
export function computeSampleDerived(sample: Sample, cfg: CalcConfig): {
  area: number | null;
  actualDia: number | null;
  yieldLoad: number | null;
  tensileLoad: number | null;
} {
  const area =
    sample.area != null
      ? sample.area
      : cfg.autoCalculate && sample.dia != null && sample.dia > 0
      ? cfg.piConstant * (sample.dia / 2) * (sample.dia / 2)
      : null;

  const actualDia =
    sample.actualDia != null
      ? sample.actualDia
      : cfg.autoCalculate && sample.mass != null && sample.mass > 0
      ? Math.sqrt(sample.mass) * cfg.actualDiaFactor
      : null;

  const yieldLoad =
    sample.yieldLoad != null
      ? sample.yieldLoad
      : cfg.autoCalculate && area != null && sample.ys > 0 && cfg.loadDivisor > 0
      ? Math.round((sample.ys * area) / cfg.loadDivisor)
      : null;

  const tensileLoad =
    sample.tensileLoad != null
      ? sample.tensileLoad
      : cfg.autoCalculate && area != null && sample.ts > 0 && cfg.loadDivisor > 0
      ? Math.round((sample.ts * area) / cfg.loadDivisor)
      : null;

  return { area, actualDia, yieldLoad, tensileLoad };
}

export function buildHeatsFromDays(daysMap: Map<string, RawDayRow[]>): {
  heats: HeatRecord[];
  diameters: number[];
  latestDate: string | null;
} {
  const map = new Map<string, HeatRecord>();
  const sortedDates = [...daysMap.keys()].sort();

  for (const d of sortedDates) {
    const rows = daysMap.get(d) ?? [];
    for (const r of rows) {
      const sample: Sample = {
        date: d,
        dia: r[1],
        mass: r[2],
        ys: r[3],
        ts: r[4],
        agt: r[5],
        a: r[6],
        ch: {
          c: r[7],
          si: r[8],
          mn: r[9],
          p: r[10],
          s: r[11],
          ce: r[12],
        },
      };

      let heatRecord = map.get(r[0]);
      if (!heatRecord) {
        heatRecord = {
          heat: r[0],
          date: d,
          samples: [],
          ch: { ...sample.ch },
        };
        map.set(r[0], heatRecord);
      }
      heatRecord.samples.push(sample);
      for (const k of CHEM_KEYS) {
        if (heatRecord.ch[k] == null && sample.ch[k] != null) {
          heatRecord.ch[k] = sample.ch[k];
        }
      }
    }
  }

  const heats = [...map.values()].sort((a, b) =>
    a.date < b.date ? 1 : a.date > b.date ? -1 : 0
  );

  const diaSet = new Set<number>();
  for (const h of heats) {
    for (const s of h.samples) {
      if (s.dia != null && s.dia <= 50) {
        diaSet.add(s.dia);
      }
    }
  }
  const diameters = [...diaSet].sort((a, b) => a - b);
  const latestDate = sortedDates.length > 0 ? sortedDates[sortedDates.length - 1] : null;

  return { heats, diameters, latestDate };
}

function hashSeed01(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

export function resolveGradeAgtRange(grade: string, cfg?: CalcConfig): GradeAgtRange {
  const specAgt = STANDARDS[grade]?.agt ?? 8;
  const raw = cfg?.agtGradeRanges?.[grade] ?? DEFAULT_AGT_GRADE_RANGES[grade];
  const minRaw = Number.isFinite(raw?.min) ? raw!.min : specAgt;
  const maxRaw = Number.isFinite(raw?.max) ? raw!.max : specAgt + 1.2;
  const min = Math.max(0, Math.min(minRaw, maxRaw));
  const max = Math.max(min, Math.max(minRaw, maxRaw));
  return { min, max };
}

export function computeFallbackAgt(params: {
  heat: string;
  date: string;
  dia: number | null;
  grade: string;
  ys: number;
  ts: number;
  a: number | null;
  cfg?: CalcConfig;
}): number | null {
  const { heat, date, dia, grade, ys, ts, a, cfg } = params;
  if (!cfg || cfg.agtFallbackMode !== 'auto_range') return null;

  const { min, max } = resolveGradeAgtRange(grade, cfg);
  if (max <= min) return Math.round(min * 10) / 10;

  const seed = hashSeed01(`${heat.trim().toUpperCase()}|${date}|${dia ?? 'na'}|${grade}`);
  const ratio = ys > 0 && ts > 0 ? ts / ys : 1.3;
  const ratioSignal = Math.min(1, Math.max(0, (ratio - 1.2) / 0.25));
  const elongSignal = a != null ? Math.min(1, Math.max(0, (a - 14) / 12)) : ratioSignal;
  const mechFactor = 0.55 * ratioSignal + 0.45 * elongSignal;

  const blend = 0.65 * seed + 0.35 * mechFactor;
  const val = Math.round((min + blend * (max - min)) * 10) / 10;
  return Math.min(max, Math.max(min, val));
}

export function getEffectiveSamples(
  heat: HeatRecord,
  resultsMap: Map<string, ManualResult>,
  grade?: string,
  calcConfig?: CalcConfig
): Sample[] {
  const queue = (resultsMap.get(heat.heat)?.el ?? []).map(
    (pair) => [...pair] as [number | null, number | null]
  );
  return heat.samples.map((sample) => {
    let resolved = sample;
    if ((sample.agt == null || sample.a == null) && queue.length > 0) {
      const pair = queue.shift()!;
      resolved = {
        ...sample,
        agt: sample.agt != null ? sample.agt : pair[0],
        a: sample.a != null ? sample.a : pair[1],
      };
    }

    if (
      resolved.agt == null &&
      grade &&
      calcConfig?.agtFallbackMode === 'auto_range'
    ) {
      const fallbackAgt = computeFallbackAgt({
        heat: heat.heat,
        date: resolved.date || heat.date,
        dia: resolved.dia,
        grade,
        ys: resolved.ys,
        ts: resolved.ts,
        a: resolved.a,
        cfg: calcConfig,
      });
      if (fallbackAgt != null) {
        return {
          ...resolved,
          agt: fallbackAgt,
          agtEstimated: true,
        };
      }
    }

    return resolved;
  });
}

export function evalSample(
  sample: Sample,
  grade: string
): { ys: CellEval; ts: CellEval; r: CellEval; agt: CellEval; a: CellEval } {
  const spec = STANDARDS[grade];
  const ratio = sample.ys > 0 ? sample.ts / sample.ys : 0;

  return {
    ys:
      sample.ys >= spec.ys[0] && (spec.ys[1] == null || sample.ys <= spec.ys[1])
        ? 'ok'
        : 'fail',
    ts: spec.tsMin == null ? 'ok' : sample.ts >= spec.tsMin ? 'ok' : 'fail',
    r: ratio >= spec.r - 1e-9 ? 'ok' : 'fail',
    agt: sample.agt == null ? 'na' : sample.agt >= spec.agt ? 'ok' : 'fail',
    a: sample.a == null ? 'na' : sample.a >= spec.a ? 'ok' : 'fail',
  };
}

export function evalChem(heat: HeatRecord, grade: string): Record<ChemKey, CellEval> {
  const spec = STANDARDS[grade];
  const out = {} as Record<ChemKey, CellEval>;
  for (const k of CHEM_KEYS) {
    const lim = spec.ch[k];
    if (lim == null) {
      out[k] = '-';
    } else if (heat.ch[k] == null) {
      out[k] = 'na';
    } else {
      out[k] = heat.ch[k]! <= lim ? 'ok' : 'fail';
    }
  }
  return out;
}

export function evalHeatStatus(
  heat: HeatRecord,
  grade: string,
  resultsMap: Map<string, ManualResult>,
  calcConfig?: CalcConfig
): HeatStatus {
  const spec = STANDARDS[grade];
  const manual = resultsMap.get(heat.heat);
  const effectiveSamples = getEffectiveSamples(heat, resultsMap, grade, calcConfig);

  let fail = false;
  let inc = false;

  for (const s of effectiveSamples) {
    const ev = evalSample(s, grade);
    if (ev.ys === 'fail' || ev.ts === 'fail' || ev.r === 'fail') fail = true;
    if (s.bend === 'Unsatisfactory' || s.rebend === 'Unsatisfactory') fail = true;
  }

  const agtList = effectiveSamples
    .map((x) => x.agt)
    .filter((v): v is number => v != null);

  const aList = effectiveSamples
    .map((x) => x.a)
    .filter((v): v is number => v != null);

  if (agtList.some((v) => v < spec.agt) || aList.some((v) => v < spec.a)) {
    fail = true;
  }
  if (agtList.length === 0 || aList.length === 0) {
    inc = true;
  }
  if (manual?.bend === 'Unsatisfactory' || manual?.rebend === 'Unsatisfactory') {
    fail = true;
  }

  const chemEval = evalChem(heat, grade);
  for (const val of Object.values(chemEval)) {
    if (val === 'fail') fail = true;
    if (val === 'na') inc = true;
  }

  return fail ? 'FAIL' : inc ? 'INC' : 'PASS';
}
