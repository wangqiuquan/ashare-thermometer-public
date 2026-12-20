import type { Tone } from './types';

export function fmtPct(v: number | null | undefined, digits = 2, signed = false): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const val = v * 100;
  const sign = signed && val > 0 ? '+' : '';
  return `${sign}${val.toFixed(digits)}%`;
}

export function fmtPctPoint(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return `${v.toFixed(digits)}%`;
}

export function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(digits);
}

export function fmtYi(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  if (Math.abs(v) >= 10000) {
    return `${(v / 10000).toFixed(2)}万亿`;
  }
  return `${v.toFixed(digits)}亿`;
}

export function fmtYiSigned(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const sign = v > 0 ? '+' : '';
  if (Math.abs(v) >= 10000) {
    return `${sign}${(v / 10000).toFixed(2)}万亿`;
  }
  return `${sign}${v.toFixed(1)}亿`;
}

/** In China A-shares: red = rise, green = fall */
export function chgClass(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v) || Math.abs(v) < 1e-6) {
    return 'flat';
  }
  return v > 0 ? 'up' : 'down';
}

export function toneColor(tone: Tone): string {
  switch (tone) {
    case 'cold':
      return '#0284c7';
    case 'cool':
      return '#0891b2';
    case 'neutral':
      return '#16a34a';
    case 'warm':
      return '#ea580c';
    case 'hot':
      return '#dc2626';
  }
}

export function tempColor(pct0to100: number | null | undefined): string {
  if (pct0to100 === null || pct0to100 === undefined || !Number.isFinite(pct0to100)) {
    return '#94a3b8';
  }
  if (pct0to100 < 20) return '#0284c7';
  if (pct0to100 < 40) return '#0891b2';
  if (pct0to100 < 60) return '#16a34a';
  if (pct0to100 < 80) return '#ea580c';
  return '#dc2626';
}

export function evaLabel(evaType: string | undefined, pct: number | null | undefined): {
  text: string;
  cls: string;
} {
  if (evaType === 'low' || (pct !== null && pct !== undefined && pct <= 0.3)) {
    return { text: '低估', cls: 'eva-low' };
  }
  if (evaType === 'high' || (pct !== null && pct !== undefined && pct >= 0.7)) {
    return { text: '偏高', cls: 'eva-high' };
  }
  return { text: '适中', cls: 'eva-mid' };
}

export function formatTimestamp(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace('T', ' ');
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

const FAV_KEY = 'ashare_thermo_fav_stocks_v1';

export function loadFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) return new Set(arr.filter((x) => typeof x === 'string'));
  } catch {
    // ignore storage errors
  }
  return new Set();
}

export function saveFavorites(favs: Set<string>): void {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(Array.from(favs)));
  } catch {
    // ignore storage errors
  }
}
