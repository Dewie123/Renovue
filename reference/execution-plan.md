# Realistic 3D view: execution plan

The working plan for making Renovue's 3D view realistic and for the four themed sample homes.
Read this before starting each stage and tick items off as they land, so the work stays on track.
The design briefs for the themes are in [themes.md](themes.md).

## Goal

A homeowner or interior designer draws their floor plan in the 2D plan and sees, in the 3D view,
what the home will really look like. The 3D view must carry the **feel** of a design: its light,
its materials and its mood. Target quality: the reference renders the owner supplied (an offline
interior render of a living room, and the four theme images).

## Decisions already made (do not reopen without the owner)

| Topic | Decision |
|---|---|
| Live view and stills | Both matter. The live view must look realistic while orbiting and walking; a final still must look better again. |
| Render photo | Only when the user deliberately asks: a button, a confirmation, a progress bar, then a viewer with download. It may take long if needed. The old always-on "Accurate" mode stays removed (it was slow, noisy and not good enough). |
| Hardware | The live view must run on ordinary laptops without a dedicated graphics card: quality scales automatically. |
| Daylight | Time-of-day control comes back with a new engine (the old shadows and window light were not realistic enough). Users set which way the home faces with a compass. |
| Furniture | Loose furniture is allowed, listed in the Carpentry panel. As much variety as possible by default. |
| Skirting | Settings exist but only under a selected room; make skirting clickable and add profiles. |
| Sample presets | Delete the seeded preset. Create four themed presets, each a different HDB size: Wabi-sabi Japandi 2-room, Warm Modern Vintage 3-room, Modern Organic 4-room, Contemporary Luxury 5-room. Layouts follow real HDB floor plans. |
| Themes | Capture the feel, vibe and theme. Furniture and layout need not copy the reference images. |
| 2D plans | Each seeded preset's 2D plan must be done properly and match its 3D view. |
| 3D bar | No new controls on the 3D pane bar (it is sized to fit one row). New controls go in the Camera popover, menus or panels. |

## How to work

- **One stage at a time, in order.** Each stage ends with: type check clean, tests passing, a
  before / after screenshot set, a commit, a push and a Test release.
- **Judge by pictures.** Every rendering change is checked with fixed camera views in the sample
  home (scripts in the session scratchpad drive Chrome with WebGPU). Keep the same views across
  stages so progress is comparable. Look at each screenshot before claiming an improvement.
- **Measure speed.** Record frames per second before and after each effect (Developer Readouts).
  Nothing ships that makes orbiting stutter on the development PC; the light quality tier must
  hold on integrated graphics.
- **Commits:** written as the owner, verbose and precise, no assistant attribution lines.
- **Versions:** plain vX.Y.Z. Small change: `pnpm release:test`. Large change (most stages here):
  `pnpm release:test -- --bump minor`. Never bump the first number.
- **Old files keep opening.** Any change to the project format gets a migration and a test.
- **Compare view** creates its own viewports: check it after every rendering change.
- **Other sessions** may be editing UI files. Tell them before touching `uiStore.ts`, `app.css`,
  `Inspector.tsx`, `Plan2D.tsx`; pull before each stage.
- **READMEs** (this repo and renovue-releases) are updated with each stage.
- **Free only.** No paid assets, services or licences. Third-party models and textures must be
  public domain (CC0) and recorded in a credits file.

## Stage 1: live view realism and visual fixes

The largest visible jump. Everything here helps every later stage.

- [x] 1.1 **Baseline.** Fixed camera views of the sample home (living room two ways, kitchen,
      bedroom, bathroom, a top view), screenshots and frame rates saved as the "before" set.
- [x] 1.2 **Post-processing pipeline.** Move the viewport to a render pipeline that can run
      screen effects (three.js ships these for WebGPU). Must also work in the compare panes and
      for thumbnails / exports.
- [x] 1.3 **Ambient occlusion**: soft darkening in corners, under carpentry, where walls meet
      floor and ceiling.
- [x] 1.4 **Bounce light**: replace the single flat ambient value with screen-space indirect
      light, so colour and brightness spread between surfaces. Keep a low flat term as a floor.
- [x] 1.5 **Reflections**: an environment for glossy materials plus screen-space reflections on
      floors, glass and stone, scaled by each material's roughness.
- [x] 1.6 **Exposure and tone**: white paint must read as white. Re-tune auto exposure (it meters
      to mid-grey today) and the default tone curve; check dark and bright schemes.
- [x] 1.7 **Light fittings that look lit**: glowing lamp surfaces, bloom on bright sources,
      visible pools and scallops on walls from downlights.
- [x] 1.8 **Shadows**: softer, steadier shadows; remove obvious light leaks; make the 10-shadow
      budget less visible (choose which lights cast by importance to the current view).
- [x] 1.9 **Smooth edges**: temporal anti-aliasing so thin lines and textures stop shimmering.
- [x] 1.10 **Quality tiers**: High (all effects), Medium, Low (no screen-space bounce or
      reflections). Chosen automatically from the graphics adapter and measured frame time, with a
      manual override in Settings.
- [x] 1.11 **Outside the windows**: a sky / backdrop instead of the app's checkerboard, in the
      live view (the transparent background stays for top-down "drawing" views if it reads better).
- [x] 1.12 **Skirting**: clickable in 3D and plan to open its settings; profiles (flat, bevelled,
      shadow gap, none); clean returns at openings and corners instead of a raw stub.
- [x] 1.13 **Small geometry fixes**: door frames with real depth and colour, softened edges on
      carpentry, anything else that the baseline screenshots show breaking the illusion.
- [x] 1.14 **Material pass**: plank and tile scale, colour saturation, roughness values of the
      default finishes so they look like their real counterparts.

*Done when:* the baseline views look clearly more real side by side, whites are white, no
checkerboard is visible from inside, orbiting is smooth on High, Low runs acceptably with effects
off, compare view and exports still work. Release as a middle-number bump.

## Stage 2: daylight

- [x] 2.1 Sun position for Singapore from date and time (code exists; re-check it).
- [x] 2.2 Sun shadows that are sharp near the window and soften with distance, sized to the home.
- [x] 2.3 Sky light entering through the glass as a real sky, replacing the per-window spotlights.
- [x] 2.4 Sunlit patches bounce light back into the room (works with 1.4).
- [x] 2.5 Sky and weather: sunny, partly cloudy, overcast; warm low sun in the morning and evening;
      night.
- [x] 2.6 Compass: set which way the home faces on the plan.
- [x] 2.7 Controls: time-of-day slider and weather in the Camera popover (not the 3D bar); each
      preset stores its own default time and weather.
- [x] 2.8 Daylight on by default, so a newly drawn plan with no fittings already looks good.
- [x] 2.9 Curtains and blinds filter light (sheers glow, heavy curtains block).

*Done when:* a sunlit room shows a believable sun patch with soft-edged shadows, an overcast room
is evenly and softly lit, evening shows warm fittings against a dark window, and the owner's
earlier complaint (unrealistic shadows and window light) no longer applies.

## Stage 3: furniture, decor and materials

- [x] 3.1 **Survey free model libraries** (public domain only): what exists for sofas, chairs,
      beds, tables, lamps, plants, decor; file sizes; record licences. Decide per item: ready-made
      model or built in code.
- [x] 3.2 **Catalogue structure**: furniture groups inside the Carpentry panel (Seating, Tables,
      Beds, Storage, Lighting pieces, Rugs and curtains, Decor, Plants), with thumbnails, placing,
      rotating, resizing where it makes sense, and material slots.
- [x] 3.3 **Build the pieces** listed under "Shared catalogue and material gaps" in themes.md,
      most-used first, then the theme-specific ones.
- [x] 3.4 **Materials**: travertine, marble, onyx (plus a backlit version), split-face stone,
      plaster, microcement, walnut, oak, ash, bouclé, velvet, leather, linen, jute, brass / bronze,
      tinted glass, paper. Fabric needs a soft sheen, not a plastic one.
- [x] 3.5 **Lamps are lights**: a table lamp, pendant or lantern placed from the catalogue also
      lights the room.
- [x] 3.5b **Plan symbols**: every furniture and decor piece has a clear symbol in the 2D plan
      (sofa with arms and back, bed with pillows, round and rectangular tables, rugs as outlines,
      plants, lamps), so the plan reads like a furnished drawing.
- [x] 3.6 **Exports**: loose furniture is left out of carpentry quantities and costs (listed
      separately if at all).
- [x] 3.7 Project format: migration and tests for any new fields.

*Done when:* each theme's "needs from the catalogue" and "needs from the material library" lists
in themes.md can be satisfied from the defaults.

## Stage 4: Render photo

- [x] 4.1 **Trial first.** Build the smallest still renderer that handles the sample living room
      with fittings and daylight; measure time and quality on the RTX 4070 Ti; show the owner the
      result against the live view. Decide the engine from that evidence.
- [x] 4.2 Engine: light sampled deliberately (small bright fittings, windows), all material types
      supported, denoising guided by surface colour and direction.
- [x] 4.3 Flow: Render photo → choose size and quality → confirm → progress bar with time
      remaining and cancel → viewer → download.
- [x] 4.4 Photos kept with the project so they can be viewed again later.
- [x] 4.5 Fallback when the machine cannot run it: explain plainly, offer a high-quality capture
      of the live view instead.

*Done when:* a still of the sample living room stands next to the owner's reference render without
embarrassment: soft bounce light, no noise, correct materials.

## Stage 5: four themed sample homes

- [x] 5.1 **Research** real HDB floor plans for 2-room Flexi, 3-room, 4-room and 5-room flats:
      room arrangement, typical dimensions, door and window positions, household shelter, service
      yard. Research each style from written sources to back up the briefs.
- [x] 5.2 Draw the four layouts to scale as presets (walls, doors, windows, rooms).
- [x] 5.3 Finish, furnish and light each one from its brief in themes.md: every room, not only
      the living room.
- [x] 5.4 Set each preset's default camera, time of day and weather; capture its thumbnail.
- [x] 5.5 Delete the old seeded preset; the sample opens on one of the four.
- [x] 5.6 **Theme check** for each: with the label hidden, does the view read as its theme and
      feel like its reference? Compare side by side with the reference image and fix what is off
      (palette, materials, light, clutter level) before calling it done.
- [x] 5.7 Compare view across the four works and looks good.
- [x] 5.8 **2D plan check** for each preset (the owner's instruction: the plan must be done
      properly and match the 3D view). Plan and 3D come from the same data, so check the things
      that can still go wrong: every room named, walls closed so areas compute, doors swing the
      right way and don't clash, windows on the right walls, furniture and carpentry symbols
      present and not overlapping walls or each other, lights and electrical points placed
      sensibly, dimensions legible. Screenshot each plan next to its 3D view.

*Done when:* the four presets each pass the theme check in the live view, and a Render photo of
each is good enough to show a client.

## Known risks and open questions

- **Screen-space bounce and reflections have limits.** They only know what is on screen, so they
  can flicker or miss light from behind the camera. If the live view cannot reach the needed
  quality this way, the fallback is to pre-compute the lighting once per design change (baked
  light). Decide after 1.4 with screenshots, not in advance.
- **Shader limits.** WebGPU allows 16 texture samplers per material stage; the current code
  already budgets shadows around this. New effects must fit or be restructured.
- **Performance on laptops** is unmeasured. Stage 1.10 needs a real integrated-graphics test, or
  at least a throttled one. The furnished sample homes make this more pressing: every finish slot
  of every piece of furniture is its own mesh (about 1,650 draw calls in the smallest home), which
  a graphics card shrugs off and integrated graphics may not. Merging furniture meshes by material
  is the first thing to try.
- **Render photo engine** decided in the trial (4.1): three-gpu-pathtracer on WebGPU. Time per
  photo on a laptop without a graphics card is still unmeasured (expect several times the
  desktop figures in the log below).
- **Free model availability** is unverified. Anything not clearly public domain is built in code.
- **Installer size** grows with models and textures; keep an eye on it and compress.
- **Fabric and plants** are the hardest things to make look real; expect iteration.

## Progress log

Add a line when a stage item lands or a decision changes.

- 2026-12-12: **Stage 5 (four themed sample homes) done.** What was built:
  - 5.1 Research. Sizes and arrangement from HDB's own flat-type pages and floor-plan write-ups
    (searches for "HDB BTO 2-room Flexi / 3-room / 4-room / 5-room floor plan layout dimensions";
    MoneyBees' 4-room room-by-room areas: living and dining 20–22 m², master 11–13, common
    bedroom 8–10, kitchen 6–8, yard 2–3, bathrooms 3–4). Confirmed: 2-room Flexi 36–47 m²,
    3-room 60–70, 4-room about 90–94, 5-room about 110; household shelter beside the main door;
    living and dining as one rectangle from the front door to the window wall; bedrooms in a row
    at one end with the master and its bathroom last; kitchen off the dining end with the service
    yard beyond; 3-room variants without a yard. No source gave room widths, so widths were set to
    reach the published room areas.
  - 5.2 The 3-, 4- and 5-room flats are one parametric layout (`samples/flat.ts`); the 2-room is
    drawn by hand. Internal floor areas (the published figures also count walls and the air-con
    ledge): 2-room 42.5 m², 3-room 60.5, 4-room 82.7, 5-room 99.1.
  - 5.3 Every room finished, furnished, lit and wired, including kitchen, yard, bathrooms,
    household shelter, bedrooms and a study. Backlit onyx is a panelled feature with an LED strip
    (no light-emitting finish was needed); the Japandi beams are solid blocks at ceiling height.
  - 5.4 Each preset has its own daylight (Organic 17:15 sunny, window wall west; Luxury 19:20;
    Vintage 18:20; Japandi 08:35 partly cloudy, window wall east: overcast read grey, not calm),
    opening camera and picture.
  - 5.5 The app and File › Open sample homes use `sampleHomes()`. The old flat stays in
    `sample.ts` only as the tests' golden scene.
  - 5.6 Theme check done in the live view room by room and as a Render photo of each
    (1280×800, 128 samples): all four read as their theme. Fixed on the way: a sunlit hairline
    under the ceiling on sun-facing walls (shadow bias; see README), mirrors and taps rendering
    black since the room probe replaced the flat bounce light, a grey Japandi under overcast sky.
  - 5.7 Compare works across the four. Options that are different homes now meter their own
    exposure (one shared exposure left the dusk flat black or the sunlit ones white).
  - 5.8 Plan check done from screenshots of each plan, and held by tests: rooms closed and named,
    areas in range, openings inside their walls, a window in every bedroom and living room,
    footprints inside the outer walls, lights inside rooms, switches wired. The tests found and
    fixed: a bathroom door as wide as its wall, shower screens and a sink run 25 mm into the
    thicker outer wall, plants and an air-con unit through the window wall, an air-con unit behind
    a bookshelf.
  - Also: switching to a preset that is a different home moves the camera to its saved view.
  - Carried forward: frame time in the fuller homes is 17–39 ms on the RTX 4070 Ti in a headless
    run (draw calls; see the risk above); sunlit photos blow out the window wall and the patch of
    sun on the floor more than a photographer would let them; doors are always shown ajar, so the
    main door shows sky; the path-traced photo has not been checked in every room of every home.

- 2026-12-12: **Stage 4 (Render photo) done.** What was built, and where it differs from the list:
  - 4.1 Trial: the sample living room traced with three-gpu-pathtracer's WebGPU path tracer and
    cleaned with Open Image Denoise took 8 s at 960×600 / 64 samples and 11 s at 1238×790 / 128
    on the RTX 4070 Ti, with real light falloff from the window, colour bleed from the floor and
    soft cove light. **Engine decided: three-gpu-pathtracer 0.0.31 + oidn-webgpu 0.7.1** (both
    MIT; denoiser weights Apache 2.0, shipped in `public/oidn`). No other engine was tried: this
    one met the bar on the first trial and is the only maintained WebGPU path tracer for three.js.
  - 4.2 Lights are sampled deliberately by the library (light tree + multiple importance
    sampling): fittings, cove strips, lamps, LED strips in carpentry, sun and sky. Denoising is
    guided by surface colour and direction. Found in the trial and fixed: the photo cannot borrow
    the live view's exposure (it came out four stops dark), so it meters itself; lamp-only rooms
    came out orange (real bounce light deepens a warm cast), so it measures its own white balance
    at 4 samples and restarts; glowing lamp shades are not calibrated light sources, so the lamps'
    real light is placed at the bulb and the shades glow at 15%; the sky's blue is paled as a
    light source. Sheer curtains are see-through cloth with a glow, not true light-scattering
    fabric.
  - 4.3 Render ▸ Render photo…: shape, size, quality, an estimate of the time on this computer,
    then **Render photo** to confirm. Progress bar with time left and Cancel; closing asks first.
    The finished photo has a Brightness slider (re-exposes instantly, no re-render) and Download
    (PNG). No control was added to the 3D pane bar.
  - 4.4 Photos are kept in the project (`project.photos`, up to 30, JPEG, stored as image files
    inside the .reno) and listed under Render ▸ Photos. They are not part of a preset and adding
    one is not an undo step. Older files open with none (test).
  - 4.5 No WebGPU, or the renderer cannot start: a plain explanation and *Keep a picture of the
    3D view instead* (the live view at screen size, kept with the project like a photo). The flat
    top view explains that a photo needs a lens view.
  - Measured on the RTX 4070 Ti: 1920×1000 Good (256 samples) 28 s; 1440×900 furnished room at
    night with five lamps, 256 samples, 25 s; the live view stays at 60 fps afterwards. A view
    from above the ceiling leaves the roof off.
  - Carried forward: a mirror image in mirrors and true glass refraction come free with the path
    tracer and should be looked at in the Stage 5 theme checks; something to see outside the
    windows (they burn out to white in a daytime photo, as in a real interior photo exposed for
    the room); render speed on built-in graphics is unmeasured.

- 2026-12-12: **Stage 2 (daylight) done.** What was built, and where it differs from the list:
  - 2.1 Sun position rewritten as real solar geometry for Singapore (`render/daylight.ts`): up
    about 7:00, highest 13:05 at 79°, down about 19:10. The app has no date, so the declination is
    fixed at +12° (late April / mid August): the sun passes a little north of overhead.
  - 2.2 One sun light, 4096 px shadow map fitted to the home (4 mm a texel; 2048 on Low). The
    shadow edge is crisp everywhere (wider under "partly cloudy"); a penumbra that grows with
    distance was not done (no cheap way in the live view; the photo render in Stage 4 will).
  - 2.3 Window spotlights removed. Sky light is the room probe seeing the sky through the glass.
    Known limit: it is one probe for the camera's room, so light does not fall off with distance
    from the window, and a windowless room seen through a door borrows that room's sky light.
  - 2.4 Sun patches bounce (the probe sees them): a warm floor patch lights the ceiling.
  - 2.5 Sunny / partly cloudy / overcast, warm low sun, dusk, night. Sky backdrop has clouds and
    a glow round the sun, and is shown at its own exposure so it is not blank white.
  - 2.6 Compass at the bottom-right of the plan (drag, arrows, double-click resets).
  - 2.7 Time slider, quick picks and weather in the Camera popover. `daylight` moved out of the
    camera settings into the design, so every preset has its own. Old files keep their facing.
  - 2.8 Default is 10 am, sunny, for new and old files alike.
  - 2.9 Heavy curtains and blinds block sun and sky; sheers glow with the light on the window.
    Sheers do not yet dim the sun patch behind them (three.js can do tinted shadows, but at one
    more sampler per shadowed light, which the 16-sampler limit cannot afford).
  - Also: a change of daylight or of a finish no longer rebuilds the lights (0.5 s a change
    before; a time-slider step is now one ~80 ms frame, a finish change ~320 ms instead of ~600).
    Bloom takes its threshold itself and the backdrop glows at a tenth. Metering clips very
    bright areas. Opening an older file no longer makes a spurious "(unsaved changes)" preset
    (the stored designs lacked fields added since; this bug was already in v1.1.0 for the
    skirting profile and is fixed here).
  - Checked: tsc clean, 107 tests, no new shader modules on any daylight change, frame times
    within noise of Stage 1 (sun shadow about 1 ms).
  - Carried forward to Stage 3/5: something to see outside the windows besides sky (a skyline or
    trees); sun-patch falloff when themes need a softer look.
- 2026-12-12: **Stage 3 done.** What was built, and where it differs from the plan as written:
  - 3.1 Decision: **every piece is built in code; no model files.** Reasons: public-domain
    libraries do not cover the list consistently (styles and quality differ from piece to piece,
    and the four themes need matching families); downloaded models have fixed sizes and fixed
    finishes, where the app's whole point is trying finishes and exact sizes; they would add tens
    of megabytes to the installer and a licence record per file. Parametric pieces resize, take
    any library finish per part, and cost nothing to ship. The cost is that organic shapes (plants,
    deep-buttoned upholstery) are simpler than a scanned model; the photo render (Stage 4) will
    show them with the same geometry.
  - 3.2 Furniture is in the Carpentry panel as eight groups after the carpentry, as about 160
    ready-made variants with pictures drawn from the real geometry. Pieces are `BuiltIn`s with
    `loose` and `free` flags, so placing, moving, resizing, templates and undo are shared.
  - 3.3 28 kinds: sofa, armchair, dining chair, bench, stool, coffee / side / dining / console
    table, bed, sideboard, bookshelf, display cabinet, rug, cushion, table / floor / pendant /
    wall lamp, ceiling fan, vase, books, sculpture, artwork, mirror, television, screen, plant.
  - 3.4 Material library 2: about 65 finishes. New surface detail: bouclé, velvet, leather, jute,
    tatami, cane, Persian, Berber, ribbed, pile, washi, plaster, travertine block, onyx; dark
    marbles get pale veins; cloth has sheen; tinted glass is tinted. Not done: a backlit onyx
    (needs a light-emitting finish: do with the Contemporary Luxury preset in Stage 5) and
    split-face stone (a wall feature, not a furniture finish: Stage 5).
  - 3.5 Lamps light the room (unshadowed, so they do not use the shadow budget) and their shades
    glow. Lights are rebuilt only when the set of lamps changes.
  - 3.5b Every piece has a plan symbol in its true shape. Skirting is still not selectable in the
    2D plan (carried from 1.12).
  - 3.6 Furniture has its own FURNITURE layer in the DXF / plan drawing and is not carpentry.
  - 3.7 `materialLibrary` field with an upgrade for older files and stored presets; tests.
  - Also fixed: a bright hairline along the top of walls in sunlight (the ceiling slab now runs
    into the walls).
  - Measured: 22 pieces in the sample living room add about 90,000 triangles; frame time is
    unchanged (16.7 ms, vsync) on High and 17.5 ms on Low. Moving a piece or changing its finish
    takes 0.35–0.5 s to show in 3D, the same as any other edit (the whole home is rebuilt).
    Adding the first lamps to a home stalls once for several seconds (a new set of lights makes
    three.js work out every material again; the more finishes, the longer).
  - Carried forward: rebuild only the piece that changed instead of the whole home; the one-off
    stall when the set of lights changes and at start-up (now with more materials) needs the
    texture work moved off the main thread and fewer distinct materials per preset; softer
    carpentry edges (1.13); plants are simple (flat leaves).
- 2026-12-12: **Stage 1 done.** What was built, and where it differs from the plan as written:
  - 1.4 Bounce light is a **room probe** (a small cube-map picture of the room, used as the
    scene's environment and re-taken on every change), not screen-space GI alone. Screen-space GI
    only sees what is on screen; the probe gives the whole room's bounce and also the reflections
    (1.5) and the light meter (1.6). SSGI stays on the High tier for contact shading and local
    colour bleed. Bounce saturation is reduced to 0.55 (white ceilings over oak were going tan).
  - 1.5 Reflections come from the probe. Screen-space reflections were not added: the probe
    already reads well on stone, glass and the cooker hood, and SSR costs a lot on laptops.
    Mirrors still do not show a true mirror image; revisit in Stage 4 (the photo render will).
  - 1.6 Exposure is metered from the probe (bright walls placed just under white) and automatic
    white balance removes part of the room's cast. White paint now reads white.
  - 1.8 Shadows: fittings use 1024 px maps with a tighter blur (the wide blur showed as grain).
    The budget is 9 (one sampler went to the probe). Sun shadows are Stage 2.
  - 1.10 Tiers: Automatic / High / Medium / Low in Settings. Measured here at 1522×792:
    High 11–19 ms a frame, Medium 5–9 ms, Low about 8 ms (it uses 4× MSAA instead of TRAA).
    No laptop without a graphics card has been measured yet; Automatic steps down by itself.
  - 1.11 Backdrop is a sky node (night values for now). The view is no longer transparent.
  - 1.12 Skirting: click it in 3D for its own panel; four profiles; Materials applies to it.
    Not yet clickable in the 2D plan (it has no drawn line there): do with 3.5b plan symbols.
  - 1.13 Doors: frame in the leaf's finish plus an architrave on both faces. Edge softening on
    carpentry was not done; fold into Stage 3 when the furniture models are built.
  - 1.14 Wood grain reworked (no corduroy lines, half the plank-to-plank swing). Other
    materials wait for Stage 3's material work.
  - Two performance traps found and fixed, both documented in the README's architecture notes:
    the probe must draw with the scene pass's outputs, and the viewport draws a primer frame.
    Start-up stall is 4.1 s (3.6 s before this stage); edits do not stall; compare panes reach
    60 fps about 5 s after opening.
  - Carried forward: a 3.6 s stall at start is procedural texture generation on the main thread
    (it was there before); move it to a worker or cache it when Stage 3 adds many materials.
- 2026-12-12: Owner said go: execute without asking permission. Stage 1 started (baseline views
  captured). Added the 2D plan check (5.8) and plan symbols (3.5b) at the owner's request.
- 2026-12-12: Plan written. Theme briefs written (themes.md). No code changed yet; waiting for the
  owner's go-ahead to start stage 1.
