// The sample project a new installation opens on: four homes, one per preset, each a real HDB
// flat type furnished in one style (see reference/themes.md). A preset holds a whole design, so
// switching preset switches home.
import type { DesignPreset, Project } from '../types';
import { captureDesign } from '../workspace';
import { modernOrganic, ORGANIC_CAMERA } from './organic';
import { contemporaryLuxury, LUXURY_CAMERA } from './luxury';
import { warmModernVintage, VINTAGE_CAMERA } from './vintage';
import { wabiSabiJapandi, JAPANDI_CAMERA } from './japandi';
import { SAMPLE_THUMBS } from './thumbs';

export interface SampleHome { id: string; name: string; build: () => Project; camera: NonNullable<DesignPreset['camera']> }

export const SAMPLE_HOMES: SampleHome[] = [
  { id: 'preset-modern-organic', name: 'Modern Organic · 4-room', build: () => modernOrganic().p, camera: ORGANIC_CAMERA },
  { id: 'preset-contemporary-luxury', name: 'Contemporary Luxury · 5-room', build: () => contemporaryLuxury().p, camera: LUXURY_CAMERA },
  { id: 'preset-warm-modern-vintage', name: 'Warm Modern Vintage · 3-room', build: () => warmModernVintage().p, camera: VINTAGE_CAMERA },
  { id: 'preset-wabi-sabi-japandi', name: 'Wabi-sabi Japandi · 2-room', build: () => wabiSabiJapandi().p, camera: JAPANDI_CAMERA },
];

/** A fixed date, so that building the sample twice gives the same project. */
const SEEDED = Date.UTC(2026, 11, 12);

/** The four sample homes as one project, opened on the first. */
export function sampleHomes(): Project {
  const homes = SAMPLE_HOMES.map((s) => ({ s, p: s.build() }));
  const presets: DesignPreset[] = homes.map(({ s, p }) => ({ id: s.id, name: s.name, createdAt: SEEDED, updatedAt: SEEDED, design: captureDesign(p), camera: s.camera, thumbnail: SAMPLE_THUMBS[s.id] }));
  return { ...homes[0].p, name: 'Sample homes', presets, activePresetId: presets[0].id };
}
