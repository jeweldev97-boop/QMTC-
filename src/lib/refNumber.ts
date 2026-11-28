/**
 * Calculates the MTC fiscal/period string per company rule:
 * Throughout calendar year 2026 (until Dec 31, 2026) -> "2025-26".
 * Once December passes (Jan 1, 2027 onward) -> "2026-27", then "2027-28", etc.
 */
export function getMtcPeriod(dateStr?: string): string {
  let year = new Date().getFullYear();
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const parsedYear = Number.parseInt(dateStr.slice(0, 4), 10);
    if (Number.isFinite(parsedYear) && parsedYear >= 2000) {
      year = parsedYear;
    }
  }
  const prevYear = year - 1;
  const currTwoDigit = String(year % 100).padStart(2, '0');
  return `${prevYear}-${currTwoDigit}`;
}

export function deriveShortCode(name: string): string {
  const cleaned = name
    .replace(/\b(Mr|Mrs|Ms|Dr|Engr|Md|Mohd|Sk|Syed)\.?\b/gi, ' ')
    .replace(/[^A-Za-z\s]/g, ' ')
    .trim();
  if (!cleaned) return 'QC';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return parts
    .slice(0, 3)
    .map((p) => p[0].toUpperCase())
    .join('');
}

export function formatMtcRefNo(
  period: string,
  shortCode: string,
  seqNumber: number,
  plantRefTag?: string
): string {
  const code = (shortCode || 'QC').trim().toUpperCase();
  const num = String(Math.max(1, seqNumber)).padStart(4, '0');
  const tag = plantRefTag?.trim();
  if (tag) {
    return `GPH-Ispat/QC/${tag}/${period}/${code}-${num}`;
  }
  return `GPH-Ispat/QC/${period}/${code}-${num}`;
}
