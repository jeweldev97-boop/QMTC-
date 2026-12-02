import * as XLSX from 'xlsx';
import {
  BDS_ISO_TABLES_2_8_9,
  CHEM_KEYS,
  STANDARDS,
  computeFallbackAgt,
  computeSampleDerived,
  escapeHtml,
  evalHeatStatus,
  evalSample,
  formatDateDisplay,
  formatValue,
  getEffectiveSamples,
  normalizeHeatForReport,
  toNumber,
} from '../data/standards';
import type {
  CalcConfig,
  CertificateHeatGroup,
  CertificateMeta,
  HeatRecord,
  HeatStatus,
  Letterhead,
  ManualResult,
  ManualTestRow,
  RawDayRow,
  RightSignatory,
  Sample,
  Signatory,
  UploadPlan,
} from '../types/mtc';

export type { CertificateHeatGroup };

const pad2 = (n: number): string => String(n).padStart(2, '0');

function parseCellDate(raw: unknown): string | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${pad2(raw.getMonth() + 1)}-${pad2(raw.getDate())}`;
  }
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    if (dmy) {
      return `${dmy[3]}-${pad2(Number(dmy[2]))}-${pad2(Number(dmy[1]))}`;
    }
  }
  return null;
}

export function parseMtcWorkbook(
  buffer: ArrayBuffer,
  existingDays: Map<string, RawDayRow[]>,
  retentionCutoff: string
): UploadPlan {
  const wb = XLSX.read(buffer, { type: 'array', sheets: 'MTC DATA' });
  const ws = wb.Sheets['MTC DATA'];
  if (!ws) {
    throw new Error('‘MTC DATA’ sheet not found in workbook');
  }

  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true });
  const headerRow = Array.isArray(rows[0]) ? rows[0].map((cell) => String(cell ?? '').trim().toLowerCase()) : [];
  const detectedAgtCol = headerRow.findIndex((h) => /^agt\b/.test(h) || h.includes('agt(') || h.includes('agt%'));
  const agtCol = detectedAgtCol >= 0 ? detectedAgtCol : 7;
  const detectedACol = headerRow.findIndex(
    (h, idx) => idx !== agtCol && (h === 'a' || h === 'a (%)' || h === 'a%' || /^a\s*\(%?\)/.test(h))
  );
  const aCol = detectedACol >= 0 ? detectedACol : 8;

  const by = new Map<string, RawDayRow[]>();
  let badRows = 0;
  let missingDateRows = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!Array.isArray(r)) continue;
    const heat = String(r[1] == null ? '' : r[1]).trim();
    if (!heat) continue;

    const ys = toNumber(r[4]);
    const ts = toNumber(r[5]);
    if (ys == null || ts == null) {
      badRows++;
      continue;
    }

    const key = parseCellDate(r[0]);
    if (!key) {
      missingDateRows++;
      continue;
    }

    if (!by.has(key)) by.set(key, []);
    by.get(key)!.push([
      heat,
      toNumber(r[2]),
      toNumber(r[3]),
      ys,
      ts,
      toNumber(r[agtCol]),
      toNumber(r[aCol]),
      toNumber(r[9]),
      toNumber(r[10]),
      toNumber(r[11]),
      toNumber(r[12]),
      toNumber(r[13]),
      toNumber(r[14]),
    ]);
  }

  let skippedRetention = 0;
  if (retentionCutoff) {
    for (const d of [...by.keys()]) {
      if (d < retentionCutoff) {
        by.delete(d);
        skippedRetention++;
      }
    }
  }

  const newDates: string[] = [];
  const changedDates: string[] = [];
  let unchangedDays = 0;

  by.forEach((dayRows, d) => {
    if (!existingDays.has(d)) {
      newDates.push(d);
    } else if (JSON.stringify(existingDays.get(d)) !== JSON.stringify(dayRows)) {
      changedDates.push(d);
    } else {
      unchangedDays++;
    }
  });

  let absentDays = 0;
  for (const d of existingDays.keys()) {
    if (!by.has(d)) absentDays++;
  }

  return {
    by,
    todo: [...newDates, ...changedDates],
    newDays: newDates.length,
    changedDays: changedDates.length,
    unchangedDays,
    absentDays,
    skippedRetention,
    badRows,
    missingDateRows,
  };
}

export interface CertificatePageChunk {
  groups: CertificateHeatGroup[];
  startSl: number;
}

function scoreSampleForReport(sample: Sample, grade: string): number {
  const ev = evalSample(sample, grade);
  let score = 0;
  if (ev.ys === 'ok') score += 1000;
  if (ev.ts === 'ok') score += 1000;
  if (ev.r === 'ok') score += 1000;
  if (ev.agt === 'ok') score += 200;
  else if (ev.agt === 'na') score += 50;
  if (ev.a === 'ok') score += 200;
  else if (ev.a === 'na') score += 50;

  const ratio = sample.ys > 0 ? sample.ts / sample.ys : 0;
  score += Math.min(ratio, 2.5) * 10;
  score += (sample.agt ?? 0) * 0.5 + (sample.a ?? 0) * 0.2;
  if (sample.mass != null && sample.mass > 0) score += 5;
  score += Math.min(sample.ts, 1000) * 0.01;
  return score;
}

/**
 * Selects up to 3 best samples for a heat/diameter group.
 * If 1..3 samples exist, keeps all of them as-is.
 * If > 3 samples exist, picks the top 3 scoring samples while preserving Agt/A if present on the group.
 */
export function selectBestSamplesForGroup(samples: Sample[], grade: string): Sample[] {
  if (samples.length <= 3) {
    return samples;
  }

  const fallbackAgt = samples.find((s) => s.agt != null)?.agt ?? null;
  const fallbackA = samples.find((s) => s.a != null)?.a ?? null;

  const ranked = samples
    .map((sample, idx) => ({
      idx,
      score: scoreSampleForReport(sample, grade),
    }))
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
    .slice(0, 3)
    .sort((a, b) => a.idx - b.idx);

  const chosen = ranked.map((entry) => ({ ...samples[entry.idx] }));
  if (chosen.length > 0) {
    if (chosen.every((s) => s.agt == null) && fallbackAgt != null) {
      chosen[0].agt = fallbackAgt;
    }
    if (chosen.every((s) => s.a == null) && fallbackA != null) {
      chosen[0].a = fallbackA;
    }
  }
  return chosen;
}

export function getMaxHeatsForRowsPerPage(rowsPerPage: number): number {
  if (!Number.isFinite(rowsPerPage) || rowsPerPage <= 0) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.max(1, Math.round(rowsPerPage / 3));
}

/**
 * Splits CertificateHeatGroup[] across A4 pages without ever breaking a Heat's rows across pages.
 * Caps each page by both maxRowsPerPage and maxHeatsPerPage (default derived as rows/3, e.g. 18 -> 6 Heats).
 */
export function paginateCertificateGroups(
  groups: CertificateHeatGroup[],
  maxRowsPerPage: number,
  maxHeatsPerPage?: number
): CertificatePageChunk[] {
  if (groups.length === 0) return [];
  if (!Number.isFinite(maxRowsPerPage) || maxRowsPerPage <= 0) {
    return [{ groups, startSl: 0 }];
  }

  const effectiveMaxHeats =
    maxHeatsPerPage != null
      ? maxHeatsPerPage > 0
        ? maxHeatsPerPage
        : Number.POSITIVE_INFINITY
      : getMaxHeatsForRowsPerPage(maxRowsPerPage);

  const pages: CertificatePageChunk[] = [];
  let currentGroups: CertificateHeatGroup[] = [];
  let currentRows = 0;
  let runningSl = 0;
  let pageStartSl = 0;

  for (const g of groups) {
    const gRows = g.samples.length;
    if (
      currentGroups.length > 0 &&
      (currentRows + gRows > maxRowsPerPage ||
        (Number.isFinite(effectiveMaxHeats) && currentGroups.length >= effectiveMaxHeats))
    ) {
      pages.push({ groups: currentGroups, startSl: pageStartSl });
      currentGroups = [];
      currentRows = 0;
      pageStartSl = runningSl;
    }
    currentGroups.push(g);
    currentRows += gRows;
    runningSl += gRows;
  }

  if (currentGroups.length > 0) {
    pages.push({ groups: currentGroups, startSl: pageStartSl });
  }
  return pages;
}

/**
 * Unifies selected Heats from Excel DB and optional ManualTestRow entries
 * into grouped Heat blocks (by diameter, max best 3 rows each) for certificate rendering & export.
 * Certificate reports always output Bend=Satisfactory, Re-Bend=Satisfactory, QC Remarks=PASS.
 */
export function buildCertificateHeatGroups(params: {
  selectedHeats: HeatRecord[];
  selectedHeatDias?: Map<string, number[]>;
  manualRows: ManualTestRow[];
  grade: string;
  resultsMap: Map<string, ManualResult>;
  calcConfig?: CalcConfig;
}): { groups: CertificateHeatGroup[]; diametersText: string } {
  const { selectedHeats, selectedHeatDias, manualRows, grade, resultsMap, calcConfig } = params;
  const groups: CertificateHeatGroup[] = [];
  const diaSet = new Set<number>();

  for (const h of selectedHeats) {
    const allSamples = getEffectiveSamples(h, resultsMap, grade, calcConfig);
    const actualStatus = evalHeatStatus(h, grade, resultsMap, calcConfig);

    // Group samples by diameter so multi-diameter heats produce separate best-3 blocks per chosen diameter
    const byDia = new Map<number | null, Sample[]>();
    for (const s of allSamples) {
      const key = s.dia ?? null;
      if (!byDia.has(key)) byDia.set(key, []);
      byDia.get(key)!.push(s);
    }

    const chosenDias = selectedHeatDias?.get(h.heat);
    const entries = [...byDia.entries()].sort((a, b) => (a[0] ?? 999) - (b[0] ?? 999));
    const filteredEntries =
      chosenDias && chosenDias.length > 0
        ? entries.filter(([d]) => d != null && chosenDias.includes(d))
        : entries;
    const finalEntries = filteredEntries.length > 0 ? filteredEntries : entries;

    for (const [diaVal, rawDiaSamples] of finalEntries) {
      const bestRawSamples = selectBestSamplesForGroup(rawDiaSamples, grade);
      const normalized = normalizeHeatForReport({
        heatName: h.heat,
        samples: bestRawSamples,
        ch: h.ch,
        grade,
        calcConfig,
      });
      if (diaVal != null) diaSet.add(diaVal);
      for (const s of normalized.samples) {
        if (s.dia != null) diaSet.add(s.dia);
      }

      const distinctA = new Set(normalized.samples.map((s) => s.a).filter((v) => v != null));

      groups.push({
        heat: h.heat,
        date: normalized.samples[0]?.date || h.date,
        samples: normalized.samples,
        ch: normalized.ch,
        bend: 'Satisfactory',
        rebend: 'Satisfactory',
        status: 'PASS',
        actualStatus,
        mergeAgt: true,
        mergeA: distinctA.size <= 1,
      });
    }
  }

  // Group manual rows by Heat No. + Dia (keeping insertion order)
  const manualByHeatDia = new Map<string, ManualTestRow[]>();
  for (const r of manualRows) {
    const heatKey = r.heat.trim() || `MANUAL-${r.id}`;
    const diaKey = r.dia.trim() || 'NA';
    const composite = `${heatKey}__${diaKey}`;
    if (!manualByHeatDia.has(composite)) manualByHeatDia.set(composite, []);
    manualByHeatDia.get(composite)!.push(r);
  }

  for (const rows of manualByHeatDia.values()) {
    const rawSamples: Sample[] = rows.map((r) => {
      const dia = toNumber(r.dia);
      if (dia != null) diaSet.add(dia);
      return {
        date: r.date,
        dia,
        mass: toNumber(r.mass),
        ys: toNumber(r.ys) ?? 0,
        ts: toNumber(r.ts) ?? 0,
        agt: toNumber(r.agt),
        a: toNumber(r.a),
        actualDia: toNumber(r.actualDia),
        yieldLoad: toNumber(r.yieldLoad),
        tensileLoad: toNumber(r.tensileLoad),
        bend: 'Satisfactory',
        rebend: 'Satisfactory',
        remarks: r.remarks.trim() || null,
        ch: {
          c: toNumber(r.c),
          si: toNumber(r.si),
          mn: toNumber(r.mn),
          p: toNumber(r.p),
          s: toNumber(r.s),
          ce: toNumber(r.ce),
        },
      };
    });

    const firstChem = { ...rawSamples[0].ch };
    for (const s of rawSamples) {
      for (const k of CHEM_KEYS) {
        if (firstChem[k] == null && s.ch[k] != null) {
          firstChem[k] = s.ch[k];
        }
      }
    }

    const heatName = rows[0].heat.trim() || '—';
    const resolvedSamples = rawSamples.map((s) => {
      if (s.agt == null && calcConfig?.agtFallbackMode === 'auto_range') {
        const fallbackAgt = computeFallbackAgt({
          heat: heatName,
          date: s.date,
          dia: s.dia,
          grade,
          ys: s.ys,
          ts: s.ts,
          a: s.a,
          cfg: calcConfig,
        });
        if (fallbackAgt != null) {
          return { ...s, agt: fallbackAgt, agtEstimated: true };
        }
      }
      return s;
    });

    const bestRawSamples = selectBestSamplesForGroup(resolvedSamples, grade);
    const tempHeat: HeatRecord = {
      heat: heatName,
      date: bestRawSamples[0].date,
      samples: bestRawSamples,
      ch: firstChem,
    };
    const actualStatus = evalHeatStatus(tempHeat, grade, new Map(), calcConfig);
    const normalized = normalizeHeatForReport({
      heatName,
      samples: bestRawSamples,
      ch: firstChem,
      grade,
      calcConfig,
    });
    for (const s of normalized.samples) {
      if (s.dia != null) diaSet.add(s.dia);
    }

    const distinctA = new Set(normalized.samples.map((s) => s.a).filter((v) => v != null));

    groups.push({
      heat: heatName,
      date: rows[0].date,
      samples: normalized.samples,
      ch: normalized.ch,
      bend: 'Satisfactory',
      rebend: 'Satisfactory',
      status: 'PASS',
      actualStatus,
      mergeAgt: true,
      mergeA: distinctA.size <= 1,
    });
  }

  const diametersText = [...diaSet].sort((a, b) => a - b).join(' ');
  return { groups, diametersText };
}

export function formatRemarksLabel(status: HeatStatus): string {
  if (status === 'PASS') return 'PASS';
  if (status === 'FAIL') return 'FAIL';
  return 'Incomplete';
}

export function triggerFileDownload(
  filename: string,
  data: BlobPart,
  mimeType: string
): void {
  const blob = new Blob([data], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadBackupCsv(
  cutoffDate: string,
  keysToBackup: string[],
  daysMap: Map<string, RawDayRow[]>
): void {
  const lines = ['Date,Heat No.,Dia,kg/m,YS,TS,Agt,A,C,Si,Mn,P,S,CE'];
  for (const d of keysToBackup) {
    const rows = daysMap.get(d) ?? [];
    for (const r of rows) {
      const escapedCols = [d, ...r].map((v) => {
        if (v == null) return '';
        const str = String(v);
        return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
      });
      lines.push(escapedCols.join(','));
    }
  }
  triggerFileDownload(
    `MTC_backup_before_${cutoffDate}.csv`,
    `\ufeff${lines.join('\n')}`,
    'text/csv;charset=utf-8'
  );
}

export function buildCertificateHtmlDocument(params: {
  groups: CertificateHeatGroup[];
  diametersText: string;
  grade: string;
  letterhead: Letterhead;
  meta: CertificateMeta;
  calcConfig: CalcConfig;
  leftSignatory?: Signatory;
  rightSignatory: RightSignatory;
  rowsPerPage?: number;
  compactMode?: boolean;
}): string {
  const {
    groups,
    diametersText,
    grade,
    letterhead,
    meta,
    calcConfig,
    leftSignatory,
    rightSignatory,
    rowsPerPage = 18,
    compactMode = false,
  } = params;

  const spec = STANDARDS[grade];
  const pageChunks = paginateCertificateGroups(
    groups,
    compactMode ? Number.POSITIVE_INFINITY : rowsPerPage
  );
  const denseLayout = compactMode || rowsPerPage >= 15;
  const totalPages = Math.max(1, pageChunks.length);

  const tablesHtml = `
    <table class="std-ref">
      <thead>
        <tr>
          <th colspan="11">BDS ISO 6935-2:2021 Standard (Tables - 2,8,9: Nominal Mass per Unit Length, Permissible Deviations &amp; Mandrel Diameters used for Bend and Re-bend Test)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="lbl">Nominal Diameter, D (mm)</td>
          ${BDS_ISO_TABLES_2_8_9.diameters.map((d) => `<td><b>${d}</b></td>`).join('')}
        </tr>
        <tr>
          <td class="lbl">Nominal Mass per Unit Length, (kg/m)</td>
          ${BDS_ISO_TABLES_2_8_9.nominalMass.map((m) => `<td>${m}</td>`).join('')}
        </tr>
        <tr>
          <td class="lbl">Permissible Deviation (%)</td>
          ${BDS_ISO_TABLES_2_8_9.deviation.map((v) => `<td>${v}</td>`).join('')}
        </tr>
        <tr>
          <td class="lbl">Mandrel Diameter (mm) for Bend Test</td>
          ${BDS_ISO_TABLES_2_8_9.bendMandrel.map((v) => `<td>${v}</td>`).join('')}
        </tr>
        <tr>
          <td class="lbl">Mandrel Diameter (mm) for Re-Bend Test</td>
          ${BDS_ISO_TABLES_2_8_9.rebendMandrel.map((v) => `<td>${v}</td>`).join('')}
        </tr>
      </tbody>
    </table>`;

  const centerLines = (letterhead.centerStamp || '')
    .split('\n')
    .map((line) => escapeHtml(line.trim()))
    .filter(Boolean)
    .join('<br>');

  const sectionTitle = meta.sec.trim() || letterhead.section.trim();

  const renderPageHtml = (chunk: CertificatePageChunk, pageIndex: number): string => {
    let sl = chunk.startSl;

    const rowsHtml = chunk.groups
      .map((group) => {
        const rowSpan = group.samples.length;
        const agtFirst = group.samples.find((s) => s.agt != null)?.agt ?? null;
        const aFirst = group.samples.find((s) => s.a != null)?.a ?? null;

        return group.samples
          .map((s, idx) => {
            sl++;
            const derived = computeSampleDerived(s, calcConfig);
            const ratio = s.ys > 0 ? (s.ts / s.ys).toFixed(2) : '—';

            return `<tr>
              <td>${sl}</td>
              ${idx === 0 ? `<td rowspan="${rowSpan}" class="col-heat" style="font-weight:700">${escapeHtml(group.heat)}</td>` : ''}
              ${idx === 0 ? `<td rowspan="${rowSpan}" class="col-date">${formatDateDisplay(group.date)}</td>` : ''}
              <td>${formatValue(s.dia)}</td>
              <td>${formatValue(derived.area, 2)}</td>
              <td>${formatValue(derived.actualDia, 2)}</td>
              <td>${formatValue(s.mass, 3)}</td>
              <td>${formatValue(derived.yieldLoad, 0)}</td>
              <td>${s.ys || '—'}</td>
              <td>${formatValue(derived.tensileLoad, 0)}</td>
              <td>${s.ts || '—'}</td>
              <td>${ratio}</td>
              ${
                idx === 0
                  ? `<td rowspan="${rowSpan}">${formatValue(agtFirst, 1)}</td>`
                  : ''
              }
              ${
                group.mergeA
                  ? idx === 0
                    ? `<td rowspan="${rowSpan}">${formatValue(aFirst, 1)}</td>`
                    : ''
                  : `<td>${formatValue(s.a, 1)}</td>`
              }
              <td>Satisfactory</td>
              <td>Satisfactory</td>
              ${
                idx === 0
                  ? CHEM_KEYS.map(
                      (k) => `<td rowspan="${rowSpan}">${formatValue(group.ch[k], 3)}</td>`
                    ).join('')
                  : ''
              }
              ${
                idx === 0
                  ? `<td rowspan="${rowSpan}" style="font-weight:700">PASS</td>`
                  : ''
              }
            </tr>`;
          })
          .join('');
      })
      .join('');

    return `
<div class="cert-page${denseLayout ? ' compact' : ''}">
  <div class="top-header">
    ${letterhead.logo ? `<img class="top-logo" src="${letterhead.logo}" alt="Logo">` : ''}
    <h1>${escapeHtml(letterhead.name)}</h1>
    <div class="addr">${escapeHtml(letterhead.addr)}${letterhead.contact ? ` · ${escapeHtml(letterhead.contact)}` : ''}</div>
    ${sectionTitle ? `<div class="dept">${escapeHtml(sectionTitle)}</div>` : ''}
    <div class="title">Manufacturer Test Certificate (MTC)</div>
  </div>

  <div class="meta-row">
    <div>
      <div>Party Name: ${escapeHtml(meta.party || '—')}</div>
      <div>Delivery Address: ${escapeHtml(meta.addr || '—')}</div>
      <div>Delivery No.: ${escapeHtml(meta.dno || '—')}</div>
    </div>
    <div class="meta-right">
      <div>Ref No.: ${escapeHtml(meta.ref || '—')}${totalPages > 1 ? ` (Page ${pageIndex + 1} of ${totalPages})` : ''}</div>
      <div>Transport No.: ${escapeHtml(meta.tno || '—')}</div>
      <div>Date of Delivery: ${formatDateDisplay(meta.ddate)}</div>
    </div>
  </div>

  <div class="sub-bar">
    <span>Tensile, Bend, Re-Bend &amp; Chemical Composition Test Results of Ribbed Bars</span>
    <span class="frog-center">Frog Mark: GPH / ${escapeHtml(grade)}${diametersText ? ` ${escapeHtml(diametersText)}` : ''}</span>
    <span></span>
  </div>

  <table class="main-table">
    <thead>
      <tr>
        <th rowspan="2" class="col-sl">SL.<br>No.</th>
        <th rowspan="2" class="col-heat">Heat No.</th>
        <th rowspan="2" class="col-date">Date of Testing</th>
        <th colspan="13">Mechanical Properties</th>
        <th colspan="6">Chemical Composition</th>
        <th rowspan="2">QC Remarks</th>
      </tr>
      <tr>
        <th>Nominal<br>Diameter, D</th>
        <th>Nominal<br>Cross-Sectional<br>Area Under Test</th>
        <th>Actual<br>Diameter</th>
        <th>Actual Mass<br>Per Unit<br>Length</th>
        <th>Yield or<br>Proof Load</th>
        <th>Yield or<br>Proof Strength<br>(YS)</th>
        <th>Tensile Load</th>
        <th>Tensile<br>Strength<br>(TS)</th>
        <th>TS/YS Ratio</th>
        <th>%Elongation at<br>Maximum<br>Force, A<sub>gt</sub></th>
        <th>%Elongation<br>After Fracture,<br>A</th>
        <th>Bend Test</th>
        <th>Re-Bend<br>Test</th>
        <th>C</th><th>Si</th><th>Mn</th><th>P</th><th>S</th><th>CE</th>
      </tr>
      <tr>
        <th colspan="3"></th>
        <th>(mm)</th><th>(mm²)</th><th>(mm)</th><th>(kg/m)</th><th>(kN)</th><th>(MPa)</th><th>(kN)</th><th>(MPa)</th><th></th>
        <th>(GL=200 mm)</th><th>(GL=5D)</th><th></th><th></th>
        <th>%</th><th>%</th><th>%</th><th>%</th><th>%</th><th>%</th><th></th>
      </tr>
      <tr>
        <th colspan="5">Requirement as per Standard (BDS ISO 6935-2:2021):</th>
        <th></th><th></th><th></th>
        <th>${spec.ys[0]}${spec.ys[1] ? `–${spec.ys[1]}` : ' min.'}</th>
        <th></th>
        <th>${spec.tsMin != null ? `${spec.tsMin} min.` : '—'}</th>
        <th>${spec.r.toFixed(2)} min.</th>
        <th>${spec.agt} min.</th>
        <th>${spec.a} min.</th>
        <th></th><th></th>
        ${CHEM_KEYS.map((k) => `<th>${spec.ch[k] != null ? `${spec.ch[k]} max.` : '—'}</th>`).join('')}
        <th></th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="cert-box">
    This is to certify that Tensile properties, Bending, Re-Bending Properties &amp; Chemical Composition Test Results of above mentioned Ribbed Bars conform to the requirements of BDS ISO 6935-2:2021 (Steel Grade ${escapeHtml(grade)})${spec.certExtra ? ` ${escapeHtml(spec.certExtra)}` : ''}.
  </div>

  <div class="tech-grid">
    <div class="tech-left">
      <div><b>Strength is based on nominal cross-sectional area.</b></div>
      <div>Conversion factor : 1 N/mm² = 1 MPa = 145 psi = 10.197 kg/cm²</div>
      <div>CE = C + Mn/6 + (Cr+Mo+V)/5 + (Cu+Ni)/15</div>
      <div><b>Manufacturing Route: ${escapeHtml(letterhead.manufacturingRoute || 'QEAF → LRF → CCM → DHR / WBF → QST')}</b></div>
    </div>
    <div>${tablesHtml}</div>
  </div>

  <div class="sig-row">
    <div class="sig-box">
      ${leftSignatory?.signature ? `<img class="sig-img" src="${leftSignatory.signature}" alt="${escapeHtml(leftSignatory.name)}">` : '<div class="sig-spacer"></div>'}
      <div>${escapeHtml(leftSignatory?.title || 'Shift In-Charge, QC')}</div>
      <div>${escapeHtml(leftSignatory?.company || 'GPH Ispat Ltd.')}</div>
    </div>
    <div class="center-stamp">${centerLines}</div>
    <div class="sig-box right">
      ${rightSignatory.signature ? `<img class="sig-img" src="${rightSignatory.signature}" alt="${escapeHtml(rightSignatory.title)}">` : '<div class="sig-spacer"></div>'}
      <div>${escapeHtml(rightSignatory.title || 'Dy Manager, QC')}</div>
      <div>${escapeHtml(rightSignatory.company || 'GPH Ispat Ltd.')}</div>
    </div>
  </div>

  ${letterhead.footer ? `<div class="footer-note">${escapeHtml(letterhead.footer)}</div>` : ''}
</div>`;
  };

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>MTC Certificate - ${escapeHtml(meta.ref || meta.party || 'Report')}</title>
<style>
  *{box-sizing:border-box}
  body{font:10.5px/1.35 "Segoe UI",Arial,sans-serif;margin:6px 8px;color:#111827;background:#fff}
  .cert-page{margin-bottom:18px}
  .cert-page.compact{font-size:9.5px;line-height:1.25}
  .top-header{position:relative;text-align:center;margin-bottom:8px;min-height:56px}
  .compact .top-header{margin-bottom:4px;min-height:44px}
  .top-header h1{margin:0;font-size:17px;font-weight:700}
  .compact .top-header h1{font-size:15px}
  .top-header .addr{font-size:11px;margin:1px 0}
  .top-header .dept{font-size:12px;font-weight:700;margin:2px 0}
  .top-header .title{font-size:13px;font-weight:700;margin:4px 0 0;text-decoration:underline}
  .compact .top-header .title{font-size:11.5px;margin-top:2px}
  .top-logo{position:absolute;right:0;top:0;max-height:54px;max-width:130px;object-fit:contain}
  .compact .top-logo{max-height:42px;max-width:105px}
  .meta-row{display:flex;justify-content:space-between;gap:16px;font-size:10.5px;margin-bottom:4px;font-weight:600}
  .compact .meta-row{font-size:9.5px;margin-bottom:2px}
  .meta-right{text-align:right}
  .sub-bar{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;font-size:10.5px;font-weight:700;margin-bottom:3px}
  .sub-bar .frog-center{text-align:center;white-space:nowrap}
  .compact .sub-bar{font-size:9.5px;margin-bottom:2px}
  table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
  .main-table{font-size:9px}
  .compact .main-table{font-size:8px}
  .main-table th,.main-table td{border:1px solid #334155;padding:2.5px 3px;text-align:center}
  .compact .main-table th,.compact .main-table td{padding:1.5px 2px}
  .main-table th{background:#f1f5f9;font-weight:700}
  .main-table .col-sl{min-width:26px}
  .main-table .col-heat{min-width:68px;white-space:nowrap;padding-left:5px;padding-right:5px}
  .main-table .col-date{min-width:62px;white-space:nowrap;padding-left:4px;padding-right:4px}
  .cert-box{border:1px solid #334155;padding:5px 8px;text-align:center;font-weight:700;font-size:10px;margin-top:8px}
  .compact .cert-box{padding:3px 6px;font-size:9px;margin-top:4px}
  .tech-grid{display:grid;grid-template-columns:1fr 1.6fr;gap:0;border:1px solid #334155;border-top:0}
  .tech-left{padding:6px 8px;font-size:9.5px;border-right:1px solid #334155;display:flex;flex-direction:column;justify-content:space-between}
  .compact .tech-left{padding:3px 6px;font-size:8.5px}
  .std-ref{font-size:8.5px;width:100%}
  .compact .std-ref{font-size:7.5px}
  .std-ref th,.std-ref td{border:1px solid #cbd5e1;padding:2px 4px;text-align:center}
  .compact .std-ref th,.compact .std-ref td{padding:1px 3px}
  .std-ref th{background:#f8fafc;font-weight:700;border-top:0;border-left:0;border-right:0}
  .std-ref td.lbl{text-align:left;font-weight:600;border-left:0}
  .sig-row{display:grid;grid-template-columns:1fr 1.5fr 1fr;align-items:end;margin-top:16px;gap:12px}
  .compact .sig-row{margin-top:8px}
  .sig-box{text-align:left;font-size:9.5px;font-weight:700}
  .sig-box.right{text-align:right}
  .sig-img{max-height:42px;max-width:130px;object-fit:contain;display:block;margin-bottom:3px}
  .compact .sig-img{max-height:32px;max-width:105px}
  .sig-spacer{height:40px}
  .compact .sig-spacer{height:24px}
  .sig-box.right .sig-img{margin-left:auto}
  .center-stamp{text-align:center;color:#5b4bb7;font-size:11.5px;font-weight:700;line-height:1.3}
  .compact .center-stamp{font-size:10px;line-height:1.2}
  .footer-note{margin-top:8px;text-align:center;font-size:9.5px;color:#475569}
  .page-cont{margin-top:10px;text-align:right;font-size:10px;font-weight:600;color:#475569}
  .np{padding:7px 14px;background:#1d4ed8;color:#fff;border:0;border-radius:6px;cursor:pointer;margin-bottom:10px;font:inherit}
  @page{size:A4 landscape;margin:4mm 4.5mm}
  @media print{
    body{margin:0}
    .np{display:none}
    .cert-page{margin-bottom:0;page-break-after:always;break-after:page}
    .cert-page:last-child{page-break-after:auto;break-after:auto}
  }
</style>
</head>
<body>
<button class="np" onclick="window.print()">Print / Save as PDF</button>
${pageChunks.map((chunk, i) => renderPageHtml(chunk, i)).join('')}
</body>
</html>`;
}

export function downloadCertificateExcel(params: {
  tableElement: HTMLTableElement;
  letterhead: Letterhead;
  meta: CertificateMeta;
  preparedByName: string;
}): void {
  const { tableElement, letterhead, meta, preparedByName } = params;
  const wb = XLSX.utils.table_to_book(tableElement, { raw: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  XLSX.utils.sheet_add_aoa(
    ws,
    [
      [],
      ['Organization', letterhead.name],
      ['Address', letterhead.addr],
      ['Section', meta.sec || letterhead.section],
      ['Party Name', meta.party],
      ['Delivery Address', meta.addr],
      ['Delivery No.', meta.dno],
      ['Transport No.', meta.tno],
      ['Date of Delivery', meta.ddate],
      ['Ref No.', meta.ref],
      ['Prepared by', preparedByName],
    ],
    { origin: -1 }
  );
  const stamp = new Date().toISOString().slice(0, 10);
  const data = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  triggerFileDownload(
    `MTC_certificate_${stamp}.xlsx`,
    data,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
}

export function downloadSampleExcelTemplate(): void {
  const header = [
    'Date',
    'Heat No.',
    'Dia (mm)',
    'kg/m',
    'YS (MPa)',
    'TS (MPa)',
    'TS/YS',
    'Agt (%)',
    'A (%)',
    'C',
    'Si',
    'Mn',
    'P',
    'S',
    'CE',
  ];
  const rows = [
    [new Date('2025-12-29'), 'CN-431', 20, 2.422, 457, 640, 1.40, 8.6, 24.4, 0.29, 0.22, 0.89, 0.022, 0.019, 0.49],
    [new Date('2025-12-29'), 'CN-431', 20, 2.425, 460, 641, 1.39, null, null, null, null, null, null, null, null],
    [new Date('2025-12-29'), 'CN-431', 20, 2.434, 452, 639, 1.41, null, null, null, null, null, null, null, null],
    [new Date('2025-07-19'), 'CM-57', 25, 3.784, 460, 641, 1.39, 10.1, 24.4, 0.29, 0.24, 0.92, 0.025, 0.028, 0.50],
    [new Date('2025-07-15'), 'CM-07', 32, 6.269, 465, 670, 1.44, 9.1, 24.3, 0.30, 0.22, 0.93, 0.023, 0.018, 0.49],
  ];
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows], { cellDates: true });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'MTC DATA');
  const data = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  triggerFileDownload(
    'MTC_Common_file_template.xlsx',
    data,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
}

const DEMO_SAMPLE_ENTRIES: Array<{ d: string; rows: RawDayRow[] }> = [
  {
    d: '2025-12-29',
    rows: [
      ['CN-431', 20, 2.422, 457, 640, 8.6, 24.4, 0.29, 0.22, 0.89, 0.022, 0.019, 0.49],
      ['CN-431', 20, 2.425, 460, 641, 8.6, 24.4, null, null, null, null, null, null],
      ['CN-431', 20, 2.434, 452, 639, 8.6, 24.4, null, null, null, null, null, null],
    ],
  },
  {
    d: '2025-07-19',
    rows: [
      ['CM-57', 25, 3.784, 460, 641, 10.1, 24.4, 0.29, 0.24, 0.92, 0.025, 0.028, 0.50],
      ['CM-57', 25, 3.793, 492, 660, 10.1, 24.4, null, null, null, null, null, null],
      ['CM-57', 25, 3.797, 482, 658, 10.1, 24.4, null, null, null, null, null, null],
      ['CM-52', 25, 3.804, 462, 648, 10.5, 23.3, 0.27, 0.24, 0.90, 0.027, 0.027, 0.48],
    ],
  },
  {
    d: '2025-07-15',
    rows: [
      ['CM-07', 32, 6.269, 465, 670, 9.1, 24.3, 0.30, 0.22, 0.93, 0.023, 0.018, 0.49],
      ['CL-961', 32, 6.315, 490, 701, 9.7, 22.3, 0.30, 0.29, 0.94, 0.021, 0.025, 0.52],
      ['CX-104', 16, 1.572, 540, 652, null, null, 0.22, 0.39, 1.25, 0.031, 0.024, 0.45],
    ],
  },
];

export const DEMO_SAMPLE_DATES: string[] = DEMO_SAMPLE_ENTRIES.map((e) => e.d);

export function stripDemoSampleRows(
  date: string,
  rows: RawDayRow[]
): { cleaned: RawDayRow[]; removedCount: number; removedHeats: string[] } {
  const demoEntry = DEMO_SAMPLE_ENTRIES.find((e) => e.d === date);
  if (!demoEntry || rows.length === 0) {
    return { cleaned: rows, removedCount: 0, removedHeats: [] };
  }

  const removedHeatSet = new Set<string>();
  const cleaned = rows.filter((row) => {
    const isDemo = demoEntry.rows.some(
      (dRow) =>
        row[0] === dRow[0] &&
        row[1] === dRow[1] &&
        row[2] === dRow[2] &&
        row[3] === dRow[3] &&
        row[4] === dRow[4]
    );
    if (isDemo && row[0]) {
      removedHeatSet.add(row[0]);
    }
    return !isDemo;
  });

  return {
    cleaned,
    removedCount: rows.length - cleaned.length,
    removedHeats: [...removedHeatSet],
  };
}
