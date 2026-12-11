// How much work the live 3D view does, and who decides. 'auto' measures the machine once the first
// home is on screen and steps down until the view is smooth; the user can also fix a level in
// Settings. Remembered between sessions (localStorage, outside the project).
import type { QualityTier } from './pipeline';

export type QualitySetting = 'auto' | QualityTier;

const KEY = 'renovue.quality';
const KEY_AUTO = 'renovue.qualityAuto';
const TIERS: QualityTier[] = ['high', 'medium', 'low'];

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, v: string) {
  try { localStorage.setItem(key, v); } catch { /* private mode: not remembered */ }
}

let setting: QualitySetting = (() => {
  const v = read(KEY);
  return v === 'high' || v === 'medium' || v === 'low' ? v : 'auto';
})();
/** What 'auto' last settled on for this machine; starts from the previous session's answer. */
let autoTier: QualityTier = (() => {
  const v = read(KEY_AUTO);
  return v === 'medium' || v === 'low' ? v : 'high';
})();
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };

export const qualitySetting = () => setting;
export const autoQualityTier = () => autoTier;
/** The tier viewports should run at right now. */
export const effectiveTier = (): QualityTier => (setting === 'auto' ? autoTier : setting);

export function setQualitySetting(s: QualitySetting) {
  if (s === setting) return;
  setting = s;
  write(KEY, s);
  emit();
}

export function setAutoTier(t: QualityTier) {
  if (t === autoTier) return;
  autoTier = t;
  write(KEY_AUTO, t);
  emit();
}

export function subscribeQuality(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Slower than this per frame (about 33 frames a second) and 'auto' steps down a tier. */
export const FRAME_BUDGET_MS = 30;

/** The next tier down, or null at the bottom. */
export function lowerTier(t: QualityTier): QualityTier | null {
  const i = TIERS.indexOf(t);
  return i >= 0 && i + 1 < TIERS.length ? TIERS[i + 1] : null;
}

/** For the Settings menu. */
export const TIER_LABEL: Record<QualityTier, string> = { high: 'High', medium: 'Medium', low: 'Low' };
