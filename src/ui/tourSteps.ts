// The guided tour (Tour.tsx): what it says and points at, and whether it shows itself. Kept apart
// from the component so both can be tested without a screen.
import { REDDIT_NAME, REDDIT_URL } from './links';

export interface TourStep {
  title: string;
  body: string[];
  /**
   * What is lit up: CSS selectors of the controls (mostly data-tour attributes around the app).
   * The card sits beside the first one. A control that is not on screen is simply left out.
   */
  targets: string[];
  /** What the step opens so it can be shown: the reference board, or a panel of the left bar. */
  show?: { board?: boolean; panel?: 'presets' };
  /** A button on the card that opens a page outside the app. */
  link?: { label: string; url: string };
}

const at = (...names: string[]) => names.map((n) => `[data-tour="${n}"]`);

/**
 * The steps follow a design from start to finish: pin up the floor plan, draw it, look at it in
 * 3D, fit it out, light it, try other options and compare them, then make pictures and save, and
 * last where to find other people using the app.
 */
export const TOUR_STEPS: TourStep[] = [
  {
    title: 'Welcome to Renovue',
    body: [
      'This short tour follows a design from start to finish. It takes about two minutes.',
      'This is the 2D plan, where you draw your home to scale. A sample home is open so there is something to look at; File › New empty project starts your own.',
    ],
    targets: at('plan'),
  },
  {
    title: 'First, pin up your floor plan',
    body: [
      'The Reference button opens this small board. Put your floor plan on it, with reference pictures and your colour scheme, so they are in front of you while you draw.',
      'It stays out of the way while you work, and the same button hides it.',
    ],
    targets: [...at('rail-reference'), '.refboard, .refchip'],
    show: { board: true },
  },
  {
    title: 'Draw the plan',
    body: [
      'Wall draws one wall at a time: click for each corner, and press Esc to finish. Room draws a whole rectangular room with two clicks.',
      'Then choose Door, Window or Opening and click on a wall to place it. Anything in the plan can be dragged later, and its details are in the properties on the right.',
    ],
    targets: at('tool-wall', 'tool-room', 'tool-door', 'tool-window', 'tool-opening'),
  },
  {
    title: 'See it in 3D',
    body: [
      'Everything drawn in the plan appears here straight away. Drag to look around and scroll to zoom. Top looks straight down, and Walk puts you inside the home at eye height.',
      'The list at the top shows the home after the renovation, before it, or only what changes.',
    ],
    targets: at('view3d'),
  },
  {
    title: 'Fit it out: carpentry and materials',
    body: [
      'Carpentry has built-ins and furniture: click an item, then click in the plan to place it.',
      'Materials has the finishes: select a wall face, floor or ceiling, then click a finish to apply it.',
    ],
    targets: at('rail-carpentry', 'rail-materials'),
  },
  {
    title: 'Light it: lighting and power',
    body: [
      'Lighting places light fittings, and the 3D view is lit by them as the real room would be.',
      'Power places sockets, switches, data points and aircon points on the walls.',
    ],
    targets: at('rail-lighting', 'tool-electrical'),
  },
  {
    title: 'Try other ideas with presets',
    body: [
      'A preset is one complete design of the home. This panel lists them: the sample has four.',
      'Make a new one from the design you have open, change it freely, and switch between them at any time. Nothing you try is lost.',
    ],
    targets: ['.sidepanel', ...at('rail-presets')],
    show: { panel: 'presets' },
  },
  {
    title: 'Compare your options',
    body: [
      'Compare side by side shows two to four presets next to each other, from the same camera, as plans, in 3D or both.',
      'It is the quickest way to choose between two looks, or to show them to someone else.',
    ],
    targets: at('compare'),
    show: { panel: 'presets' },
  },
  {
    title: 'Make pictures, and save your work',
    body: [
      'When a design is ready, Render makes a photo-realistic picture of the 3D view.',
      'File saves the project, and exports quantities, costs, an electrical schedule, a DXF plan and a PDF report.',
    ],
    targets: at('menu-render', 'menu-file'),
  },
  {
    title: 'Join the community',
    body: [
      `${REDDIT_NAME} on Reddit is where people using Renovue ask questions, share their designs and suggest features. It is always under Community at the top.`,
      'That is the tour. Help › Show the tour plays it again.',
    ],
    targets: at('menu-community'),
    link: { label: `Open ${REDDIT_NAME}`, url: REDDIT_URL },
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
