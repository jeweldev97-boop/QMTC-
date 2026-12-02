import { jsPDF } from 'jspdf';
import autoTable, { type CellInput, type RowInput } from 'jspdf-autotable';
import {
  BDS_ISO_TABLES_2_8_9,
  CHEM_KEYS,
  STANDARDS,
  computeSampleDerived,
  formatDateDisplay,
  formatValue,
} from '../data/standards';
import { paginateCertificateGroups, type CertificateHeatGroup } from './excel';
import type {
  CalcConfig,
  CertificateMeta,
  Letterhead,
  RightSignatory,
  Signatory,
} from '../types/mtc';

interface LoadedPdfImage {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  width: number;
  height: number;
}

function pdfSafeText(text: string): string {
  return text
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/–/g, '-')
    .replace(/—/g, '-')
    .replace(/…/g, '...');
}

async function loadImageForPdf(src: string): Promise<LoadedPdfImage | null> {
  if (!src || !/^data:image\//.test(src)) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width || 100;
      const h = img.naturalHeight || img.height || 50;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const isJpeg = /^data:image\/jpe?g/i.test(src);
      resolve({
        dataUrl: canvas.toDataURL(isJpeg ? 'image/jpeg' : 'image/png', 0.92),
        format: isJpeg ? 'JPEG' : 'PNG',
        width: w,
        height: h,
      });
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function fitDimensions(
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number
): { w: number; h: number } {
  const ratio = Math.min(maxW / Math.max(1, srcW), maxH / Math.max(1, srcH));
  return { w: srcW * ratio, h: srcH * ratio };
}

export interface CertificatePdfParams {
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
}

async function buildCertificatePdfDocument(params: CertificatePdfParams): Promise<{
  doc: jsPDF;
  fileName: string;
}> {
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
  const effectiveRowsPerPage = compactMode
    ? Number.POSITIVE_INFINITY
    : Math.max(6, rowsPerPage);
  const pageChunks = paginateCertificateGroups(groups, effectiveRowsPerPage);
  const totalPages = Math.max(1, pageChunks.length);
  const maxRowsOnPage = pageChunks.reduce(
    (max, chunk) =>
      Math.max(
        max,
        chunk.groups.reduce((sum, g) => sum + g.samples.length, 0)
      ),
    0
  );
  const balanced18Mode = !compactMode && (effectiveRowsPerPage >= 15 || maxRowsOnPage > 12);

  const [logoImg, leftSigImg, rightSigImg] = await Promise.all([
    loadImageForPdf(letterhead.logo),
    loadImageForPdf(leftSignatory?.signature || ''),
    loadImageForPdf(rightSignatory.signature || ''),
  ]);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = 297;
  const pageHeight = 210;
  const marginX = 4;
  const usableWidth = pageWidth - marginX * 2; // 289mm
  const centerX = pageWidth / 2;
  const sectionTitle = (meta.sec.trim() || letterhead.section.trim());

  const colWidths = [
    7.5, // 0 SL. No.
    21.0, // 1 Heat No.
    17.0, // 2 Date of Testing
    10.0, // 3 Nominal Dia
    12.5, // 4 Nominal Area
    11.0, // 5 Actual Dia
    12.5, // 6 Actual Mass
    11.5, // 7 Yield Load
    12.5, // 8 YS
    11.5, // 9 Tensile Load
    12.5, // 10 TS
    11.0, // 11 TS/YS Ratio
    16.5, // 12 Agt
    14.0, // 13 A
    15.5, // 14 Bend
    15.5, // 15 Re-Bend
    10.5, // 16 C
    10.5, // 17 Si
    10.5, // 18 Mn
    10.5, // 19 P
    10.5, // 20 S
    10.5, // 21 CE
    14.0, // 22 QC Remarks
  ];

  const columnStyles: Record<number, { cellWidth: number }> = {};
  colWidths.forEach((w, idx) => {
    columnStyles[idx] = { cellWidth: w };
  });

  const drawPageHeader = (pageIndex: number): number => {
    let y = compactMode ? 7.0 : balanced18Mode ? 7.6 : 8.5;

    if (logoImg) {
      const dim = fitDimensions(
        logoImg.width,
        logoImg.height,
        30,
        compactMode ? 10.8 : balanced18Mode ? 12.2 : 13.5
      );
      doc.addImage(
        logoImg.dataUrl,
        logoImg.format,
        pageWidth - marginX - dim.w,
        5.0,
        dim.w,
        dim.h
      );
    }

    doc.setTextColor(17, 24, 39);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compactMode ? 11.8 : balanced18Mode ? 12.6 : 13.5);
    doc.text(pdfSafeText(letterhead.name || 'GPH ispat Ltd.'), centerX, y, {
      align: 'center',
    });
    y += compactMode ? 3.6 : balanced18Mode ? 4.0 : 4.3;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compactMode ? 7.3 : balanced18Mode ? 7.7 : 8);
    const addrLine = `${letterhead.addr}${letterhead.contact ? ` · ${letterhead.contact}` : ''}`;
    doc.text(pdfSafeText(addrLine), centerX, y, { align: 'center' });
    y += compactMode ? 3.3 : balanced18Mode ? 3.7 : 4;

    if (sectionTitle) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(compactMode ? 7.8 : balanced18Mode ? 8.3 : 8.8);
      doc.text(pdfSafeText(sectionTitle), centerX, y, { align: 'center' });
      y += compactMode ? 3.4 : balanced18Mode ? 3.8 : 4.1;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compactMode ? 8.8 : balanced18Mode ? 9.3 : 9.8);
    const certTitle = 'Manufacturer Test Certificate (MTC)';
    doc.text(certTitle, centerX, y, { align: 'center' });
    const titleW = doc.getTextWidth(certTitle);
    doc.setLineWidth(0.25);
    doc.line(centerX - titleW / 2, y + 0.7, centerX + titleW / 2, y + 0.7);
    y += compactMode ? 4.2 : balanced18Mode ? 4.9 : 5.5;

    // Meta row (3 lines left / 3 lines right)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compactMode ? 7.1 : balanced18Mode ? 7.5 : 7.8);
    const lineStep = compactMode ? 3.1 : balanced18Mode ? 3.4 : 3.7;
    const leftMeta = [
      `Party Name: ${meta.party || '-'}`,
      `Delivery Address: ${meta.addr || '-'}`,
      `Delivery No.: ${meta.dno || '-'}`,
    ];
    const rightMeta = [
      `Ref No.: ${meta.ref || '-'}${totalPages > 1 ? ` (Page ${pageIndex + 1} of ${totalPages})` : ''}`,
      `Transport No.: ${meta.tno || '-'}`,
      `Date of Delivery: ${formatDateDisplay(meta.ddate)}`,
    ];

    leftMeta.forEach((txt, i) => {
      doc.text(pdfSafeText(txt), marginX, y + i * lineStep, { maxWidth: 165 });
    });
    rightMeta.forEach((txt, i) => {
      doc.text(pdfSafeText(txt), pageWidth - marginX, y + i * lineStep, { align: 'right' });
    });
    y += lineStep * 3 + (compactMode ? 0.8 : 1.1);

    // Sub-bar (left test label, center Frog Mark)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compactMode ? 7.0 : balanced18Mode ? 7.5 : 7.8);
    doc.text(
      'Tensile, Bend, Re-Bend & Chemical Composition Test Results of Ribbed Bars',
      marginX,
      y
    );
    doc.text(
      pdfSafeText(`Frog Mark: GPH / ${grade}${diametersText ? ` ${diametersText}` : ''}`),
      centerX,
      y,
      { align: 'center' }
    );
    return y + (compactMode ? 1.4 : balanced18Mode ? 1.8 : 1.9);
  };

  const headRows: RowInput[] = [
    [
      { content: 'SL.\nNo.', rowSpan: 2 },
      { content: 'Heat No.', rowSpan: 2 },
      { content: 'Date of\nTesting', rowSpan: 2 },
      { content: 'Mechanical Properties', colSpan: 13 },
      { content: 'Chemical Composition', colSpan: 6 },
      { content: 'QC Remarks', rowSpan: 2 },
    ],
    [
      'Nominal\nDia, D',
      'Nominal\nArea',
      'Actual\nDia',
      'Actual\nMass',
      'Yield\nLoad',
      'YS',
      'Tensile\nLoad',
      'TS',
      'TS/YS\nRatio',
      '%Elong.\nMax Force\nAgt',
      '%Elong.\nFracture\nA',
      'Bend\nTest',
      'Re-Bend\nTest',
      'C',
      'Si',
      'Mn',
      'P',
      'S',
      'CE',
    ],
    [
      { content: '', colSpan: 3 },
      '(mm)',
      '(mm²)',
      '(mm)',
      '(kg/m)',
      '(kN)',
      '(MPa)',
      '(kN)',
      '(MPa)',
      '',
      '(GL=200mm)',
      '(GL=5D)',
      '',
      '',
      '%',
      '%',
      '%',
      '%',
      '%',
      '%',
      '',
    ],
    [
      { content: 'Requirement as per Standard (BDS ISO 6935-2:2021):', colSpan: 5 },
      '',
      '',
      '',
      `${spec.ys[0]}${spec.ys[1] ? `-${spec.ys[1]}` : ' min.'}`,
      '',
      spec.tsMin != null ? `${spec.tsMin} min.` : '-',
      `${spec.r.toFixed(2)} min.`,
      `${spec.agt} min.`,
      `${spec.a} min.`,
      '',
      '',
      ...CHEM_KEYS.map((k) => (spec.ch[k] != null ? `${spec.ch[k]} max.` : '-')),
      '',
    ],
  ];

  const drawPageFooter = (startY: number, rowsOnPage: number) => {
    let y = startY + (compactMode ? 2 : 2.5);

    // Prepare certification box text with safe wrapping so it never overflows left/right edges
    doc.setFont('helvetica', 'bold');
    const certFontSize = compactMode ? 6.2 : balanced18Mode ? 6.5 : 6.7;
    doc.setFontSize(certFontSize);
    const certText = pdfSafeText(
      `This is to certify that Tensile properties, Bending, Re-Bending Properties & Chemical Composition Test Results of above mentioned Ribbed Bars conform to the requirements of BDS ISO 6935-2:2021 (Steel Grade ${grade})${spec.certExtra ? ` ${spec.certExtra}` : ''}.`
    );
    const certLines = doc.splitTextToSize(certText, usableWidth - 6) as string[];
    const certLineH = compactMode ? 2.8 : 3.1;
    const certBoxH = Math.max(compactMode ? 5.2 : 6.0, certLines.length * certLineH + 2.2);

    const tableRowH = compactMode ? 3.2 : 3.6;
    const headerBarH = compactMode ? 4.2 : 4.7;
    const gridH = headerBarH + tableRowH * 5;
    const sigImgMaxH = compactMode ? 9.2 : balanced18Mode ? 11.0 : 12;
    const sigImgMaxW = compactMode ? 28 : 34;
    const sigFooterReserve = sigImgMaxH + 3.2 + 3.5 + (letterhead.footer ? 5.0 : 1.5);
    const preSigGap = compactMode ? 3.2 : balanced18Mode ? 4.0 : 5.5;

    const neededHeight = certBoxH + gridH + preSigGap + sigFooterReserve;
    if (y + neededHeight > pageHeight - 3.5) {
      doc.addPage('a4', 'landscape');
      y = 10;
    }

    // Certification box
    doc.setDrawColor(51, 65, 85);
    doc.setLineWidth(0.25);
    doc.rect(marginX, y, usableWidth, certBoxH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(certFontSize);
    doc.setTextColor(17, 24, 39);
    const firstLineY =
      y + (certBoxH - (certLines.length - 1) * certLineH) / 2 + (compactMode ? 0.9 : 1.0);
    certLines.forEach((line, idx) => {
      doc.text(line, centerX, firstLineY + idx * certLineH, { align: 'center' });
    });
    y += certBoxH;

    // Tech Grid: Left Box (110mm) + Right Tables 2,8,9 (179mm)
    const leftW = 110;
    const rightW = usableWidth - leftW;

    doc.rect(marginX, y, leftW, gridH);
    doc.rect(marginX + leftW, y, rightW, gridH);

    // Left tech notes
    let ty = y + (compactMode ? 3.4 : 4.1);
    const tStep = compactMode ? 3.5 : 4.1;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compactMode ? 6.4 : 6.9);
    doc.text('Strength is based on nominal cross-sectional area.', marginX + 2.5, ty);
    ty += tStep;
    doc.setFont('helvetica', 'normal');
    doc.text(
      'Conversion factor : 1 N/mm² = 1 MPa = 145 psi = 10.197 kg/cm²',
      marginX + 2.5,
      ty
    );
    ty += tStep;
    doc.text('CE = C + Mn/6 + (Cr+Mo+V)/5 + (Cu+Ni)/15', marginX + 2.5, ty);
    ty += tStep;
    doc.setFont('helvetica', 'bold');
    doc.text(
      pdfSafeText(
        `Manufacturing Route: ${letterhead.manufacturingRoute || 'QEAF -> LRF -> CCM -> DHR / WBF -> QST'}`
      ),
      marginX + 2.5,
      ty,
      { maxWidth: leftW - 5 }
    );

    // Right BDS ISO Tables 2, 8, 9
    const rx = marginX + leftW;
    doc.setFillColor(248, 250, 252);
    doc.rect(rx, y, rightW, headerBarH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compactMode ? 5.9 : 6.3);
    doc.text(
      'BDS ISO 6935-2:2021 Standard (Tables - 2,8,9: Nominal Mass per Unit Length, Permissible Deviations & Mandrel Diameters used for Bend and Re-bend Test)',
      rx + rightW / 2,
      y + (compactMode ? 2.9 : 3.2),
      { align: 'center', maxWidth: rightW - 2 }
    );

    const lblColW = 56;
    const diaColW = (rightW - lblColW) / 10;
    const tableRowsData: Array<{ label: string; vals: Array<string | number>; bold?: boolean }> = [
      { label: 'Nominal Diameter, D (mm)', vals: BDS_ISO_TABLES_2_8_9.diameters, bold: true },
      { label: 'Nominal Mass per Unit Length, (kg/m)', vals: BDS_ISO_TABLES_2_8_9.nominalMass },
      { label: 'Permissible Deviation (%)', vals: BDS_ISO_TABLES_2_8_9.deviation },
      { label: 'Mandrel Diameter (mm) for Bend Test', vals: BDS_ISO_TABLES_2_8_9.bendMandrel },
      {
        label: 'Mandrel Diameter (mm) for Re-Bend Test',
        vals: BDS_ISO_TABLES_2_8_9.rebendMandrel,
      },
    ];

    doc.setDrawColor(203, 213, 225);
    tableRowsData.forEach((r, rIdx) => {
      const ry = y + headerBarH + rIdx * tableRowH;
      doc.rect(rx, ry, lblColW, tableRowH);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(compactMode ? 5.6 : 6.0);
      doc.text(r.label, rx + 1.5, ry + tableRowH - 1);

      doc.setFont('helvetica', r.bold ? 'bold' : 'normal');
      r.vals.forEach((v, cIdx) => {
        const cx = rx + lblColW + cIdx * diaColW;
        doc.rect(cx, ry, diaColW, tableRowH);
        doc.text(String(v), cx + diaColW / 2, ry + tableRowH - 1, { align: 'center' });
      });
    });

    y += gridH + preSigGap;

    // For 4-6 Heat pages (10+ rows), gently seat signatures near the bottom of the A4 page so there is no dead gap
    if (!compactMode && rowsOnPage >= 10) {
      const desiredSigY = pageHeight - 4.5 - sigFooterReserve;
      if (desiredSigY > y) {
        y = Math.min(y + 14, desiredSigY);
      }
    }

    // 3-Column Signatures & Center Stamp
    if (y + sigFooterReserve > pageHeight - 3) {
      doc.addPage('a4', 'landscape');
      y = 14;
    }

    if (leftSigImg) {
      const dim = fitDimensions(leftSigImg.width, leftSigImg.height, sigImgMaxW, sigImgMaxH);
      doc.addImage(
        leftSigImg.dataUrl,
        leftSigImg.format,
        marginX,
        y + (sigImgMaxH - dim.h),
        dim.w,
        dim.h
      );
    }

    if (rightSigImg) {
      const dim = fitDimensions(rightSigImg.width, rightSigImg.height, sigImgMaxW, sigImgMaxH);
      doc.addImage(
        rightSigImg.dataUrl,
        rightSigImg.format,
        pageWidth - marginX - dim.w,
        y + (sigImgMaxH - dim.h),
        dim.w,
        dim.h
      );
    }

    const sigTextY = y + sigImgMaxH + 3.2;
    doc.setTextColor(17, 24, 39);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compactMode ? 7.0 : 7.5);
    doc.text(
      pdfSafeText(leftSignatory?.title || 'Shift In-Charge, QC'),
      marginX,
      sigTextY
    );
    doc.text(
      pdfSafeText(leftSignatory?.company || 'GPH Ispat Ltd.'),
      marginX,
      sigTextY + 3.4
    );

    doc.text(
      pdfSafeText(rightSignatory.title || 'Dy Manager, QC'),
      pageWidth - marginX,
      sigTextY,
      { align: 'right' }
    );
    doc.text(
      pdfSafeText(rightSignatory.company || 'GPH Ispat Ltd.'),
      pageWidth - marginX,
      sigTextY + 3.4,
      { align: 'right' }
    );

    // Center stamp
    const stampLines = (letterhead.centerStamp || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (stampLines.length > 0) {
      doc.setTextColor(91, 75, 183);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(compactMode ? 7.6 : 8.4);
      const stampStartY = y + sigImgMaxH + 4 - (stampLines.length - 1) * 1.6;
      stampLines.forEach((line, idx) => {
        doc.text(pdfSafeText(line), centerX, stampStartY + idx * 3.4, { align: 'center' });
      });
    }

    if (letterhead.footer) {
      doc.setTextColor(71, 85, 105);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.text(pdfSafeText(letterhead.footer), centerX, sigTextY + 7.2, { align: 'center' });
    }
  };

  pageChunks.forEach((chunk, pageIndex) => {
    if (pageIndex > 0) {
      doc.addPage('a4', 'landscape');
    }

    const tableStartY = drawPageHeader(pageIndex);
    let sl = chunk.startSl;

    const bodyRows: RowInput[] = [];
    for (const group of chunk.groups) {
      const rowSpan = group.samples.length;
      const agtFirst = group.samples.find((s) => s.agt != null)?.agt ?? null;
      const aFirst = group.samples.find((s) => s.a != null)?.a ?? null;

      group.samples.forEach((s, idx) => {
        sl++;
        const derived = computeSampleDerived(s, calcConfig);
        const ratio = s.ys > 0 ? (s.ts / s.ys).toFixed(2) : '-';
        const row: CellInput[] = [];

        row.push(String(sl));
        if (idx === 0) {
          row.push({
            content: pdfSafeText(group.heat),
            rowSpan,
            styles: { fontStyle: 'bold' },
          });
          row.push({
            content: formatDateDisplay(group.date),
            rowSpan,
          });
        }

        row.push(formatValue(s.dia));
        row.push(formatValue(derived.area, 2));
        row.push(formatValue(derived.actualDia, 2));
        row.push(formatValue(s.mass, 3));
        row.push(formatValue(derived.yieldLoad, 0));
        row.push(s.ys ? String(s.ys) : '-');
        row.push(formatValue(derived.tensileLoad, 0));
        row.push(s.ts ? String(s.ts) : '-');
        row.push(ratio);

        if (idx === 0) {
          row.push({ content: formatValue(agtFirst, 1), rowSpan });
        }

        if (group.mergeA) {
          if (idx === 0) {
            row.push({ content: formatValue(aFirst, 1), rowSpan });
          }
        } else {
          row.push(formatValue(s.a, 1));
        }

        row.push('Satisfactory');
        row.push('Satisfactory');

        if (idx === 0) {
          CHEM_KEYS.forEach((k) => {
            row.push({ content: formatValue(group.ch[k], 3), rowSpan });
          });
          row.push({
            content: 'PASS',
            rowSpan,
            styles: { fontStyle: 'bold' },
          });
        }

        bodyRows.push(row);
      });
    }

    autoTable(doc, {
      startY: tableStartY,
      margin: { left: marginX, right: marginX, top: 5, bottom: 4 },
      tableWidth: usableWidth,
      theme: 'grid',
      head: headRows,
      body: bodyRows,
      styles: {
        font: 'helvetica',
        fontSize: compactMode ? 5.9 : balanced18Mode ? 6.35 : 6.7,
        cellPadding: compactMode
          ? { top: 0.65, right: 0.65, bottom: 0.65, left: 0.65 }
          : balanced18Mode
          ? { top: 1.0, right: 0.75, bottom: 1.0, left: 0.75 }
          : { top: 1.15, right: 0.9, bottom: 1.15, left: 0.9 },
        halign: 'center',
        valign: 'middle',
        lineColor: [51, 65, 85],
        lineWidth: 0.18,
        textColor: [17, 24, 39],
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [17, 24, 39],
        fontStyle: 'bold',
        fontSize: compactMode ? 5.5 : balanced18Mode ? 5.85 : 6.2,
        cellPadding: compactMode
          ? { top: 0.6, right: 0.55, bottom: 0.6, left: 0.55 }
          : balanced18Mode
          ? { top: 0.85, right: 0.65, bottom: 0.85, left: 0.65 }
          : { top: 0.9, right: 0.7, bottom: 0.9, left: 0.7 },
      },
      columnStyles,
      didParseCell: (data) => {
        if (data.section === 'head' && data.row.index === 2) {
          data.cell.styles.fontSize = compactMode ? 5.0 : 5.4;
        }
      },
    });

    const finalY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ??
      tableStartY + 40;

    const rowsOnPage = chunk.groups.reduce((sum, g) => sum + g.samples.length, 0);
    drawPageFooter(finalY, rowsOnPage);
  });

  const safeRef = (meta.ref || meta.party || 'Report')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `MTC_${safeRef || 'Certificate'}_${stamp}.pdf`;
  return { doc, fileName };
}

export async function downloadCertificatePdf(params: CertificatePdfParams): Promise<void> {
  const { doc, fileName } = await buildCertificatePdfDocument(params);
  doc.save(fileName);
}

export async function createCertificatePdfFile(params: CertificatePdfParams): Promise<{
  file: File;
  fileName: string;
  triggerDownload: () => void;
}> {
  const { doc, fileName } = await buildCertificatePdfDocument(params);
  const blob = doc.output('blob');
  const file = new File([blob], fileName, { type: 'application/pdf' });
  return {
    file,
    fileName,
    triggerDownload: () => doc.save(fileName),
  };
}
