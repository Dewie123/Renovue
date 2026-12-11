// The .reno project file: a ZIP container (like .docx) holding
//
//   manifest.json   { format: 'renovue' (files from before the rename say '3drenoview'), fileVersion, schema, app, savedAt, name }
//   project.json    the project, with every embedded image replaced by a reno-asset: reference
//   textures/<hash>.<ext>   each distinct image once, as the real JPEG/PNG/WebP bytes
//   thumbnail.svg   the plan of the first level (paper style), for previews
//
// Images are stored, not base64 text inside the JSON: a third smaller, faster to parse, and an
// image used by several materials is stored once (named by its content hash). The JSON is
// deflated; images are stored as-is (already compressed).
//
// Older saves (plain .reno.json text) still load: loadProjectBytes() sniffs the ZIP signature.
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { Project } from './types';
import { planSvg } from '../export/planSvg';
import { syncActive } from './workspace';
import { compact, type HistoryFile, type TimelineEntry } from './history';
import { activeSchemeIndex, hasSchemes, upgradeHistoryPatches } from './legacy';

export const RENO_FORMAT = 'renovue';
/** The format tag written before the app was renamed from 3Drenoview; still accepted on open. */
const LEGACY_FORMATS = ['3drenoview'];
/** Bump when the container layout changes; readers refuse files newer than they understand. */
export const RENO_FILE_VERSION = 1;
const ASSET = 'reno-asset:';
const DATA_URL = /^data:(image\/[\w.+-]+);base64,(.*)$/s;
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif' };
const MIME: Record<string, string> = Object.fromEntries(Object.entries(EXT).map(([m, e]) => [e, m]));

export interface RenoManifest {
  format: string;
  fileVersion: number;
  schema: number;
  app: string;
  savedAt: string;
  name: string;
}

export class RenoFileError extends Error {}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes: Uint8Array): string {
  let s = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(s);
}

/** FNV-1a 64-bit over the bytes, as 16 hex chars: a stable content name for deduplication. */
function hash64(bytes: Uint8Array): string {
  let h = 0xcbf29ce484222325n;
  const P = 0x100000001b3n;
  const M = 0xffffffffffffffffn;
  for (let i = 0; i < bytes.length; i++) h = ((h ^ BigInt(bytes[i])) * P) & M;
  return h.toString(16).padStart(16, '0');
}

/** Deep-copy `v`, replacing strings with `fn(s)`. */
function mapStrings(v: unknown, fn: (s: string) => string): unknown {
  if (typeof v === 'string') return fn(v);
  if (Array.isArray(v)) return v.map((x) => mapStrings(x, fn));
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) o[k] = mapStrings(x, fn);
    return o;
  }
  return v;
}

/** Version history to store with a project (see history.ts). */
export interface PackHistory { entries: TimelineEntry[]; names: Record<string, string> }

/**
 * Pack a project into .reno bytes, with its version history when given. Images (data URLs) in the
 * project and in the history become files under textures/, named by content so each is stored once.
 */
export function packReno(live: Project, appVersion = '0', history?: PackHistory): Uint8Array {
  // The open preset is saved with the design as it is now (workspace.ts).
  const project = syncActive(live);
  const files: Zippable = {};
  const toAsset = (s: string) => {
    const m = DATA_URL.exec(s);
    if (!m) return s;
    const bytes = b64ToBytes(m[2]);
    const name = `textures/${hash64(bytes)}.${EXT[m[1]] ?? 'bin'}`;
    files[name] = [bytes, { level: 0 }];
    return ASSET + name;
  };
  const json = mapStrings(project, toAsset);
  const projectJson = JSON.stringify(json);
  if (history && history.entries.length) {
    const entries = compact(history.entries, history.names);
    const ids = new Set(entries.map((e) => e.id));
    const names = Object.fromEntries(Object.entries(history.names).filter(([id]) => ids.has(id)));
    const h: HistoryFile = { version: 1, entries: mapStrings(entries, toAsset) as TimelineEntry[], names, stateHash: hash64(strToU8(projectJson)) };
    files['history.json'] = [strToU8(JSON.stringify(h)), { level: 6 }];
  }
  const manifest: RenoManifest = {
    format: RENO_FORMAT, fileVersion: RENO_FILE_VERSION, schema: project.schema, app: appVersion,
    savedAt: new Date().toISOString(), name: project.name,
  };
  files['manifest.json'] = [strToU8(JSON.stringify(manifest, null, 1)), { level: 6 }];
  files['project.json'] = [strToU8(projectJson), { level: 6 }];
  try {
    if (project.levels[0]) files['thumbnail.svg'] = [strToU8(planSvg(project, project.levels[0].id)), { level: 6 }];
  } catch {
    /* the thumbnail is a nicety; never fail a save over it */
  }
  return zipSync(files);
}

const isZip = (b: Uint8Array) => b.length > 3 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;

/** Read a project from file bytes: a .reno container, or a legacy .reno.json text file. */
export function loadProjectBytes(bytes: Uint8Array): { project: Project; manifest: RenoManifest | null; history: PackHistory | null } {
  if (!isZip(bytes)) {
    let raw: unknown;
    try {
      raw = JSON.parse(strFromU8(bytes));
    } catch {
      throw new RenoFileError('This is not a Renovue project file.');
    }
    return { project: Project.parse(migrate(raw)), manifest: null, history: null };
  }
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new RenoFileError('The project file is damaged and cannot be read.');
  }
  const manifest = files['manifest.json'] ? (JSON.parse(strFromU8(files['manifest.json'])) as RenoManifest) : null;
  if (!manifest || (manifest.format !== RENO_FORMAT && !LEGACY_FORMATS.includes(manifest.format)) || !files['project.json']) {
    throw new RenoFileError('This is not a Renovue project file.');
  }
  if (manifest.fileVersion > RENO_FILE_VERSION) {
    throw new RenoFileError('This project was saved by a newer version of Renovue. Update the app to open it.');
  }
  const fromAsset = (s: string) => {
    if (!s.startsWith(ASSET)) return s;
    const name = s.slice(ASSET.length);
    const data = files[name];
    if (!data) return ''; // a missing image leaves the material untextured rather than failing
    const mime = MIME[name.split('.').pop() ?? ''] ?? 'application/octet-stream';
    return `data:${mime};base64,${bytesToB64(data)}`;
  };
  const raw = mapStrings(JSON.parse(strFromU8(files['project.json'])), fromAsset);
  return { project: Project.parse(migrate(raw)), manifest, history: readHistory(files, fromAsset, hasSchemes(raw) ? activeSchemeIndex(raw) : null) };
}

/**
 * Bring an older project schema up to date, one step per version, so every file ever saved keeps
 * opening. Schema 3 is current. A file saved with a newer schema is refused with a clear message
 * (rather than a parse error), which is what an older app shows for a file made by a newer one.
 *   1 → 2: built-in templates and new built-in kinds were added; nothing to convert (the Project
 *   schema reads 1 and writes 2).
 *   2 → 3: schemes removed. Done by the Project schema itself (model/legacy.ts upgradeSchemes), so
 *   recovery copies and stored presets are upgraded too; version history is rewritten in readHistory.
 */
export const PROJECT_SCHEMA = 3;
export function migrate(raw: unknown): unknown {
  const v = (raw as { schema?: number })?.schema ?? 1;
  if (v > PROJECT_SCHEMA) throw new RenoFileError('This project was saved by a newer version of Renovue. Update the app to open it.');
  return raw;
}

/**
 * The version history in a .reno file, if it belongs to the project saved with it (same content
 * hash). History that does not match, or cannot be read, is dropped: the project always opens.
 * `schemeIndex`: the file is from before schemes were removed (schema 2 or older); its steps are
 * rewritten to the upgraded project (see upgradeHistoryPatches).
 */
function readHistory(files: Record<string, Uint8Array>, fromAsset: (s: string) => string, schemeIndex: number | null): PackHistory | null {
  if (!files['history.json']) return null;
  try {
    const h = JSON.parse(strFromU8(files['history.json'])) as HistoryFile;
    if (h.version !== 1 || !Array.isArray(h.entries) || h.stateHash !== hash64(files['project.json'])) return null;
    let entries = mapStrings(h.entries, fromAsset) as TimelineEntry[];
    if (schemeIndex !== null) {
      entries = entries.map((e) => ({ ...e, redo: upgradeHistoryPatches(e.redo, schemeIndex), undo: upgradeHistoryPatches(e.undo, schemeIndex) }));
    }
    return { entries, names: h.names ?? {} };
  } catch {
    return null;
  }
}

/** The plan thumbnail stored in a .reno file, if any. */
export function renoThumbnail(bytes: Uint8Array): string | null {
  if (!isZip(bytes)) return null;
  try {
    const f = unzipSync(bytes, { filter: (x) => x.name === 'thumbnail.svg' })['thumbnail.svg'];
    return f ? strFromU8(f) : null;
  } catch {
    return null;
  }
}
