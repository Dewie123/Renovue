// Schema for built-ins: carpentry, kitchen units, sanitary ware, appliances and services that are
// fixed to the home, and the loose furniture, lamps, decor and plants that dress it (same data,
// same placing and editing; see model/furniture.ts). Kept in its own module (no imports from types.ts) so types.ts only needs a
// one-line hook. All lengths are millimetres, plan coordinates (x right, y down).
import { z } from 'zod';

export const BuiltInKind = z.enum([
  // Kitchen
  'kitchen-base', 'kitchen-wall', 'kitchen-tall', 'fridge', 'cooker-hood',
  // Wardrobe & storage
  'wardrobe', 'walk-in', 'tv-console', 'shelving', 'shoe-cabinet', 'desk', 'platform-bed', 'bay-seat', 'drawer-unit',
  // Bathroom
  'vanity', 'mirror-cabinet', 'mirror', 'wc', 'basin', 'shower', 'bathtub', 'towel-rail', 'floor-trap',
  // Services
  'aircon', 'water-heater', 'washer',
  // Others: parts of the building that are not carpentry but have to be on the plan
  'refuse-chute',
  // Made to the user's own design
  'custom',
  // Loose furniture and decor (not carpentry: left out of carpentry quantities)
  'sofa', 'armchair', 'dining-chair', 'bench', 'stool',
  'coffee-table', 'side-table', 'dining-table', 'console-table',
  'bed', 'sideboard', 'bookshelf', 'display-cabinet',
  'rug', 'cushion',
  'table-lamp', 'floor-lamp', 'pendant-lamp', 'wall-light', 'ceiling-fan',
  'vase', 'books', 'sculpture', 'artwork', 'standing-mirror', 'tv', 'screen',
  'plant',
]);
export type BuiltInKind = z.infer<typeof BuiltInKind>;

/**
 * A built-in item.
 *
 * Anchor and frame: `position` is the BACK-LEFT corner of the footprint, i.e. the corner on the
 * wall side, on the left when you stand in front of the unit facing it. `rotation` (degrees)
 * turns the width axis u = (cos r, sin r) in plan; the front of the unit faces f = perp(u) =
 * (−sin r, cos r). So rotation 0 = backed against a wall above it in the plan, facing down.
 * The footprint is position + [0..width]·u + [0..depth]·f.
 * `elevation` is the underside above the finished floor of the room it stands in (AFFL).
 */
export const BuiltIn = z.object({
  id: z.string(),
  levelId: z.string(),
  kind: BuiltInKind,
  name: z.string().default(''),
  position: z.object({ x: z.number(), y: z.number() }),
  rotation: z.number().default(0),
  width: z.number().positive(),
  depth: z.number().positive(),
  height: z.number().positive(),
  elevation: z.number().default(0),
  /** Wall the back is set against (finished face on `side`), if snapped. */
  wallId: z.string().optional(),
  side: z.enum(['L', 'R']).optional(),
  /** Material per slot (carcass, front, top, handle, ...). Scheme overrides use `builtin:<id>:<slot>`. */
  materials: z.record(z.string(), z.string()).default({}),
  /** Kind-specific parameters (see CATALOGUE in builtins.ts for each kind's keys and defaults). */
  params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).default({}),
  phase: z.enum(['existing', 'new', 'demolish']).default('new'),
});
export type BuiltIn = z.infer<typeof BuiltIn>;

/**
 * A "My carpentry" item: the user's own built-in (any kind, own name, dimensions, options and
 * finishes), saved in the project so it travels with the .reno file. Placing one creates a
 * normal BuiltIn from these values.
 */
export const BuiltInTemplate = z.object({
  id: z.string(),
  kind: BuiltInKind,
  name: z.string(),
  width: z.number().positive(),
  depth: z.number().positive(),
  height: z.number().positive(),
  elevation: z.number().default(0),
  params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).default({}),
  materials: z.record(z.string(), z.string()).default({}),
});
export type BuiltInTemplate = z.infer<typeof BuiltInTemplate>;
