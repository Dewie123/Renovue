// The guided tour (Tour.tsx): what it says and points at, and whether it shows itself. Kept apart
// from the component so both can be tested without a screen.

export interface TourStep {
  title: string;
  body: string[];
  /**
   * What is lit up: CSS selectors of the controls (data-tour attributes around the app). The card
   * sits beside the first one. A control that is not on screen is simply left out.
   */
  targets: string[];
}

const at = (...names: string[]) => names.map((n) => `[data-tour="${n}"]`);

export const TOUR_STEPS: TourStep[] = [
  {
    title: 'Welcome to Renovue',
    body: [
      'This short tour shows the main parts of the app. It takes about a minute.',
      'This is the 2D plan, where you draw your home to scale. Everything drawn here appears in the 3D view straight away.',
    ],
    targets: at('plan'),
  },
  {
    title: 'Walls and rooms',
    body: [
      'Wall draws one wall at a time: click for each corner, and press Esc to finish.',
      'Room draws a whole rectangular room with two clicks. Afterwards, drag a wall or the end of a wall to reshape the plan.',
    ],
    targets: at('tool-wall', 'tool-room'),
  },
  {
    title: 'Doors, windows and openings',
    body: [
      'Choose one, then click on a wall to place it.',
      'Click it again later to select it: its size and style are in the properties on the right.',
    ],
    targets: at('tool-door', 'tool-window', 'tool-opening'),
  },
  {
    title: 'The 3D view',
    body: [
      'Drag to look around and scroll to zoom. Top looks straight down, and Walk puts you inside the home at eye height.',
      'The list at the top shows the home after the renovation, before it, or only what changes.',
    ],
    targets: at('view3d'),
  },
  {
    title: 'Carpentry and materials',
    body: [
      'Carpentry has built-ins and furniture: click an item, then click in the plan to place it.',
      'Materials has the finishes: select a wall face, floor or ceiling, then click a finish to apply it.',
    ],
    targets: at('rail-carpentry', 'rail-materials'),
  },
  {
    title: 'Lighting and power',
    body: [
      'Lighting places light fittings, and the 3D view is lit by them as the real room would be.',
      'Power places sockets, switches, data points and aircon points on the walls.',
    ],
    targets: at('rail-lighting', 'tool-electrical'),
  },
  {
    title: 'Presets: your design options',
    body: [
      'A preset is one design for the home. Make several to try different looks on the same layout.',
      'Switch between them at any time, or compare them side by side.',
    ],
    targets: at('rail-presets'),
  },
  {
    title: 'Reference board and photos',
    body: [
      'Reference opens a small board for your floor plan, reference pictures and colour scheme, kept beside your work.',
      'When the design is ready, Render makes a photo-realistic picture of the 3D view.',
      'That is the tour. Help › Show the tour plays it again.',
    ],
    targets: at('rail-reference', 'menu-render'),
  },
];

const SEEN_KEY = 'renovue.tourSeen';

/** The tour has been finished or skipped on this computer (or was never owed: see wantsTour). */
export function tourSeen(): boolean {
  try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return true; }
}
export function markTourSeen() {
  try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* private mode: it will offer itself again */ }
}

/**
 * Whether the tour should start by itself: only where it has not been seen and the app has never
 * been used (no session to restore, no recent file, not opened on a file). Someone who already
 * works in the app and gets the tour with an update is not interrupted by it.
 */
export function wantsTour(s: { seen: boolean; used: boolean }): boolean {
  return !s.seen && !s.used;
}
