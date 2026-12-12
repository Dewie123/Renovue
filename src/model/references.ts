// The reference board: pictures (the floor plan from the agent, mood images, a photo of a tile)
// and a colour scheme, kept with the project to look at while drawing. They belong to the file,
// not to any one option, and like rendered photos they are not undo steps: undoing a wall must
// never take a picture off the board. A change just marks the file as changed so it is saved.
import { nanoid } from 'nanoid';
import type { Project, ReferenceImage, ReferenceSwatch } from './types';
import { useProject } from './store';

/** The most pictures one project keeps on its board. */
export const MAX_REFERENCE_IMAGES = 24;
export const MAX_REFERENCE_SWATCHES = 60;

type Board = Project['references'];

/** '#rrggbb', lower case; null if the text is not a colour. Accepts '#abc', 'abc', 'AABBCC'. */
export function normalHex(text: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!m) return null;
  const h = m[1].toLowerCase();
  return `#${h.length === 3 ? [...h].map((c) => c + c).join('') : h}`;
}

export const hexFromRgb = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

/** The board with a picture added at the end (pure). Null when the board is full. */
export function withImage(b: Board, image: ReferenceImage): Board | null {
  if (b.images.length >= MAX_REFERENCE_IMAGES) return null;
  return { ...b, images: [...b.images, image] };
}

/** The board with a colour added (pure). The same colour is not added twice; null when full. */
export function withSwatch(b: Board, swatch: ReferenceSwatch): Board | null {
  if (b.swatches.some((s) => s.color === swatch.color)) return b;
  if (b.swatches.length >= MAX_REFERENCE_SWATCHES) return null;
  return { ...b, swatches: [...b.swatches, swatch] };
}

function setBoard(next: Board | null): boolean {
  const { project } = useProject.getState();
  if (!next) return false;
  // The revision moves on so the recovery copy (fileio.ts) is taken again with the board as it is now.
  if (next !== project.references) useProject.setState({ project: { ...project, references: next }, dirty: true, revision: useProject.getState().revision + 1 });
  return true;
}
const board = () => useProject.getState().project.references;

/** Add a picture. Returns it, or null when the board is full. */
export function addReferenceImage(name: string, src: string, width: number, height: number): ReferenceImage | null {
  const image: ReferenceImage = { id: `ref-${nanoid(8)}`, name, src, width, height, addedAt: Date.now() };
  return setBoard(withImage(board(), image)) ? image : null;
}

export function renameReferenceImage(id: string, name: string) {
  const b = board();
  setBoard({ ...b, images: b.images.map((x) => (x.id === id ? { ...x, name } : x)) });
}

export function removeReferenceImage(id: string) {
  const b = board();
  setBoard({ ...b, images: b.images.filter((x) => x.id !== id) });
}

/** Add a colour to the scheme. Returns false when it is not a colour or the scheme is full. */
export function addReferenceSwatch(color: string, name = '', source?: string): boolean {
  const hex = normalHex(color);
  if (!hex) return false;
  return setBoard(withSwatch(board(), { id: `sw-${nanoid(8)}`, name, color: hex, source }));
}

export function updateReferenceSwatch(id: string, patch: Partial<Pick<ReferenceSwatch, 'name' | 'color'>>) {
  const b = board();
  const color = patch.color === undefined ? undefined : normalHex(patch.color);
  if (color === null) return;
  setBoard({ ...b, swatches: b.swatches.map((x) => (x.id === id ? { ...x, ...patch, ...(color ? { color } : {}) } : x)) });
}

export function removeReferenceSwatch(id: string) {
  const b = board();
  setBoard({ ...b, swatches: b.swatches.filter((x) => x.id !== id) });
}
