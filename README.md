# Renovue

**See your renovation before it's built.** Renovue is a Windows desktop app for planning the interior renovation of a home (designed around Singapore HDB / condo flats): you draw the floor plan to scale, choose real finishes from photos, add lighting, built-in carpentry, kitchens and bathrooms, and walk through an accurate 3D render of the result.

> This repository holds the **source code** and is private. Installers are published to the public
> releases repo **[Dewie123/renovue-releases](https://github.com/Dewie123/renovue-releases)**, which is
> where installed apps download their updates from.

---

## Contents

1. [What it does](#what-it-does)
2. [Tech stack](#tech-stack)
3. [Getting started (development)](#getting-started-development)
4. [Scripts](#scripts)
5. [Environments: Dev, Test, Production](#environments-dev-test-production)
6. [Releasing](#releasing)
7. [Automatic updates](#automatic-updates)
8. [Project files (`.reno`)](#project-files-reno)
9. [Where the app keeps its data](#where-the-app-keeps-its-data)
10. [Repository layout](#repository-layout)
11. [Architecture notes](#architecture-notes)
12. [Testing](#testing)
13. [Conventions](#conventions)
14. [Troubleshooting](#troubleshooting)

---

## What it does

| Area | Features |
|---|---|
| **2D plan** | Draw walls (RC, lightweight, drywall, brick, glass) and rooms to the millimetre; snap to the visible grid (hold **Alt** for free placement); live rulers and dimensions; doors, windows, openings; edit face lengths exactly; existing / new / demolished walls. **Walls always join up properly:** a wall drawn onto or across another is split there, and where it runs along a wall that is already there the existing wall is kept (with its doors, windows and finishes) and that stretch of the new one is not added, so a room drawn inside another room (a storeroom in a corner of the living room) leaves the outer room whole, with its name moved out of the new room if that is where it sat. A wall drawn over one marked *to be hacked* is its replacement and becomes a *new* wall. **Moving a wall that stands on another** (the stem of a T) moves only that wall: its end slides along the wall it stands on, which stays exactly where it is; ordinary corners still stretch to follow, and dragging a corner point still moves everything that meets there. While a room is *not enclosed*, the wall ends that meet nothing are ringed, which is where the gap is. A plan saved before this, with walls on top of each other, is repaired when it is opened (one undoable step, with a notice). |
| **Guided tour** | The first time the app is opened on a computer, a short tour introduces it: the app dims, one part is lit up, and a card beside it explains what it is for. Its ten steps follow a design from start to finish: the 2D plan; the reference board (opened and lit up, for pinning the floor plan before drawing); drawing walls, rooms, doors, windows and openings; the 3D view; carpentry and materials; lighting and power; presets (with the Presets panel opened); **Compare side by side**; rendered photos, saving and exports; and the community on Reddit, with a button that opens it. The reference board and the side panel are put back as they were when the tour ends. **Next** and **Back** step through it (or the arrow keys and Enter), **Skip tour** or Esc closes it. It only shows and tells: nothing in the app can be clicked by accident while it is up. It shows itself once, and only where the app has never been used; someone who already has work in the app and receives the tour with an update is not interrupted. **Help › Show the tour** plays it again at any time. |
| **Community** | The **Community** menu, after Help, has **Reddit - r/Renovue**: it opens the app's community on Reddit (https://www.reddit.com/r/Renovue/) in your own browser, for questions, sharing designs and suggesting features. The last step of the guided tour points to it as well. |
| **Reference board** | A small window that floats over the plan and the 3D view (the **Reference** button at the bottom of the left bar switches it on and off; it is also under **View › Reference board**), for what you want in front of you while you draw: the **floor plan** from the agent or HDB, mood pictures, a photo of a finish, and your **colour scheme**. It is made to **stay out of the way**: it starts small in the bottom right corner of the plan, and at rest it is only the picture and a thin strip of your colours. Its bar, buttons and thumbnails appear when the pointer is over it. Drag it by that bar (it catches on the edges of the plan and 3D panes, so it tucks into a corner), resize it by its corner, roll it up to a small chip (the minimise button, or double-click the bar; click the chip to bring it back) or close it; where it is and how big is remembered on this computer. **While you are drawing** a wall, room or measurement, or dragging something across the plan, the board fades and lets the pointer through, so you can draw straight under it. The **enlarge** button in its bar shows it large in the middle of the screen; Esc, the button again or a click outside puts it back. An empty board says what it is for: *Use this reference board to pin up your floorplan, reference images, and plan out your color scheme.* **Pictures:** click to choose files, drop them on the window, or paste a copied picture (Ctrl+V); up to 24, JPG / PNG / WebP (larger than 2400 px on the long side are scaled down). Scroll to zoom, drag to pan, double-click to fit; each picture can be renamed or removed. **Colours:** a list of colours, each with its code and a note of what it is for; open the list with the palette button in the bar; add one from the colour chooser or by typing its hex code, click a code to copy it, click a chip to change it. The strip of dots under the picture is the same scheme at a glance: click a dot to copy its code. The **eyedropper** on a picture picks a colour straight out of it (it shows the colour under the cursor; Esc puts it away). Everything on the board is **saved in the project file** and is the same in every preset; like rendered photos it is not an undo step. |
| **3D view** | WebGPU real-time render (three.js), orbit and walk-through at eye height (walls can be walked through), top view, ceilings on/off, *Before / After / Changes* views. The live view is lit like a real room: light bounces between surfaces and picks up a little of their colour, corners and the undersides of carpentry are softly shaded, polished stone, glass and metal reflect the room, lit fittings glow, and edges are smooth. Exposure and white balance are set automatically from the room itself, so white paint reads as white under warm lamps. **Daylight:** the sun moves across the sky as it does in Singapore (up in the east about 7 am, nearly overhead at 1 pm, down in the west about 7:10 pm), throws a sharp patch of sunlight through each window with the shadows of the frames, warms towards sunset, and the patch bounces light back onto the ceiling and walls. Sky light comes in through the glass and stops at heavy curtains; sheer curtains glow. Three kinds of weather (sunny, partly cloudy, overcast), dusk and night. Outside the windows there is a sky with clouds, shown at its own exposure so that it stays blue rather than burning out to white. A newly drawn plan with no light fittings is lit by daylight straight away. Clicking a **skirting board** opens its own settings: height, thickness, profile (square, bevelled, rounded, classic) and finish. Doors have a frame and architrave in the leaf's finish. (The always-on path-traced *Accurate* mode was removed on 2026-12-12; a path-traced picture is now made on request with **Render photo**, below.) |
| **Finishes** | Paint (manufacturer colour + LRV), tiles, vinyl (SPC/LVT), cement, timber, stone, laminate, wallpaper… Create a material from a **photo** of the real sample: perspective-correct it, set its true size, white-balance it, choose joint pattern and grout. Drag a finish onto the plan or 3D view, or select a surface and click. |
| **Presets** | A project file is a **workspace** of presets (Option A, Option B…). Each preset is a complete, independent design: its own plan (walls, doors, windows, rooms), finishes, carpentry and light fittings. You are always working in one preset, like a tab: your edits go straight into it, switching (click a preset, or **Alt+1…9**) keeps them, and **File › Save / Save as** saves the whole workspace with every preset. The open preset's name sits next to the file name in the title bar. *New option from this one* starts a new preset as a copy. Fixing the layout in one preset doesn't change the others; a bar offers **Also apply to other options…** (copies the changed walls, doors / windows and rooms into the presets you tick, never finishes or fittings) or **Keep in … only**. Camera settings (brightness, colour style, white balance) are not part of a preset, so every option is seen under the same exposure; the time of day and weather are part of it. Switching keeps the 3D camera where it is (so options are judged from the same spot) unless *Switch the 3D camera with the preset* is ticked, or the preset is a **different home** (other walls): then the camera goes to that preset's saved view and ceilings are shown if that view is indoors. Older files: each scheme becomes a preset, a project with no presets becomes *Option A*, and an unsaved working copy is kept as *… (unsaved changes)*. |
| **Sample homes** | The app opens on (and **File › Open sample homes** reopens) one project holding **four furnished HDB flats, one per preset**, each a real flat type in one interior style: **Modern Organic** in a 4-room flat (travertine, oak, bouclé, olive trees, low afternoon sun), **Contemporary Luxury** in a 5-room flat (backlit onyx, marble, walnut, brass, cove lighting, just after sunset), **Warm Modern Vintage** in a 3-room flat (walnut wainscot, olive paint, emerald velvet, a Persian rug, a ceiling fan, early evening) and **Wabi-sabi Japandi** in a 2-room Flexi flat (limewash, microcement, ash, washi paper, timber beams, a shoji screen, soft morning light). Every room is drawn, finished, furnished, lit and wired: household shelter beside the main door, kitchen with hob, hood, sink and fridge, service yard, bathrooms with shower, WC and vanity, bedrooms with wardrobes, switches and sockets, curtains. The 2D plan and the 3D view come from the same data, so each plan matches its home. Each preset carries its own time of day, weather, opening camera and picture. Switching to one of them moves the 3D camera into that home. |
| **Compare** | *Compare side by side* in Presets shows 2–4 options at once from one camera, each a live 3D view: side by side, or two options in one picture split by a draggable **slider**. Moving the camera in any pane moves them all; every pane uses the same fixed exposure so brightness differences are real. When the options are **different homes** (their walls differ, as with the four sample homes) each pane is exposed for its own light instead, because a flat at dusk beside a flat in afternoon sun cannot share one exposure; the bar then reads *Same camera*. *Use this* switches the design to that option; **Esc** or *Done* closes it. |
| **Lighting** | The Lighting panel is for light fittings only (a design decision): downlights, spots, pendants, strips, tracks… with lumens, colour temperature, CRI, beam angle; cove lighting. Fittings are grouped by room with the light output per m² as a brightness guide. Opening the panel arms placing straight away: choose the fitting type and click in the plan (no Place button); clicking an existing fitting selects or drags it, and leaving the panel returns to Select. Each fitting in the list can be switched on/off, renamed (pencil or double-click) and deleted (bin, undoable). |
| **Daylight** | In the 3D bar's **Camera** menu: a **time of day** slider (5 am to 11 pm) with quick picks (Morning, Noon, Afternoon, Sunset, Night) and the **weather** (Sunny, Partly cloudy, Overcast). The menu says where the sun is ("Sun in the east, well up"). Time and weather are part of a design: **each preset keeps its own**, so a morning scheme and an evening scheme can sit side by side in Compare. Which way the home faces is set with the **compass** at the bottom-right of the plan: drag the needle to where north is (it snaps to every 5° and firmly to the four sides; Shift for any angle; arrow keys nudge; double-click puts north back at the top). The small sun on the compass ring shows where the sun is at the chosen time. |
| **Camera** | How the 3D picture is exposed lives on the 3D bar's **Camera** button: brightness (auto, metered from the room like a camera's light meter, or fixed for fair comparisons), colour style (true colours / bright windows / cinematic) and white balance (auto removes part of the room's colour cast, as the eye does; fixed keeps warm lamps warm). A room with no window and no lamp yet (freshly drawn walls) is shown under a plain, even work light instead of black; it fades out by itself as the room gets a window or a lamp. Saved with the project, not with presets. |
| **Workflow rail** | The left rail follows the order a renovation is designed in: **Plan** (drawing tools) → **Carpentry** → **Lighting** → **Materials** → **Presets**. The Presets button shows how many presets the project has. **Plan** is open when the app starts and for every new project; each tool has a short label under its icon (Select, Wall, Room, Door, Window, Opening, Power, Name, Measure). Carpentry and lights are placed from their own rail panels, so they are not repeated in the Plan tools (shortcuts B and L still open them). |
| **Getting started** | An empty plan says where to start, as plain text on the grid: *Draw your walls or a room to start*, *or open the sample homes to look around first* (the sample homes are a link); the empty 3D view says, the same way, that the home appears there as you draw. The properties panel on the right appears only when something is selected, so the plan and 3D view use the full width otherwise. Drawing tools with settings (wall type and thickness, door, window, electrical point) show them in a small bar at the top-left of the plan while the tool is active; the status bar gives a one-line how-to for every tool. |
| **Settings** | The **Settings** menu in the top bar. **Developer Readouts** shows the renderer, frame rate, exposure (EV) and average light level (lux) in the corner of the 3D view; off by default. **3D view quality**: *Automatic* times the 3D view on this computer once a home is on screen and picks the best level that still moves smoothly (the menu shows which); or fix it at *High* (bounce light, contact shadows, reflections, glow, smooth edges), *Medium* (the same without bounce colour; lighter on the graphics card) or *Low* (no screen effects, for older laptops without a dedicated graphics card). Both are remembered between sessions. |
| **Built-ins** | Kitchen runs, wardrobes, vanities, shoe cabinets, WC, shower, bathtub… placed against walls, with finish slots (carcass, fronts, tops, handles…). |
| **Others** | The Carpentry panel has an **Others** section for parts of the building that are not carpentry but belong on the plan. It holds the **Refuse chute**: drawn as on an HDB floor plan (the shaft crossed corner to corner, the words REFUSE CHUTE, the hopper as a small box on the face it opens from) and built in 3D as a floor-to-ceiling shaft with a stainless steel hopper. The hopper can be on the front, left or right, or left out; its height above the floor and size can be set, and so can the shaft's wall finish. It is left out of the carpentry quantities. |
| **Furniture, lamps, decor and plants** | The Carpentry panel also holds **loose furniture**, in eight groups after the carpentry: *Seating* (sofas: straight, curved, low platform, L-shaped with chaise, buttoned Chesterfield; armchairs: tub, club, sling, slipper, wing; dining chairs, benches, stools and poufs), *Tables* (coffee, side, dining, console, nightstands), *Beds*, *Storage & display* (sideboards with plain, fluted, cane or slatted doors; bookshelves with books on them; lit display cabinets), *Rugs & cushions* (plain wool, jute, tatami, ribbed, Berber and Persian carpets; round, organic and runner shapes), *Lamps & fans* (table, floor, pendant and wall lamps, ceiling fans), *Decor* (vases with branches, pampas or flowers; books; sculptures; framed artwork painted by the app in ten styles; mirrors; a television; folding screens) and *Plants* (olive tree, fiddle-leaf fig, palm, monstera, snake plant, fern, bonsai, rubber plant, bamboo, grass, trailing pothos). About 160 ready-made pieces, each shown as a small picture of the real model. Click one, then click in the plan. Furniture stays where it is put (it does not jump to walls; sofas, beds, sideboards and wall pieces still do), turns in 15° steps, and every size, option and finish can be changed afterwards; *Save to My carpentry* keeps your version. **Lamps give light:** a lamp placed from the catalogue lights the room at its own brightness and warmth, its shade glows, and it can be switched off or dimmed in its properties. In the plan each piece is drawn from above in its true shape (a round table is a circle, a curved sofa a crescent, rugs lie under the furniture, pendants and fans are dashed). Everything is modelled in code inside the app: there are no downloaded 3D model files, so nothing to license, and every piece resizes and takes any finish. |
| **Render photo** | **Render ▸ Render photo…** makes a photo-realistic picture of the 3D view as it is at that moment (same camera, time of day, weather and lights). Nothing is rendered until you press *Render photo* in the dialog: first you choose the **shape** (as the 3D view, wide 16:9, classic 4:3, square, tall 4:5), the **size** (long edge 1280, 1920, 2560 or 3840 pixels) and the **quality** (Draft, Good, Best), and the dialog says roughly how long it will take on this computer (learned from the previous photo). While it renders you watch the picture form, with a **progress bar, the time left and Cancel**; closing the dialog asks before throwing the work away. The photo follows every ray of light as it bounces round the rooms (path tracing), so daylight really falls off away from the window, lamps and LED strips light what is near them, shadows are soft, colours bleed from floor to wall, and glass and polished stone reflect the room. Exposure and white balance are metered from the picture itself, like a camera. Afterwards a **Brightness** slider re-exposes the finished photo instantly (no re-render), and **Download** saves a PNG. Every photo is **kept with the project** (in the `.reno` file, up to 30, newest first) under **Render ▸ Photos**, where it can be opened, downloaded as a JPEG or deleted. From above the ceiling the roof is left off, as in the live view. If the computer's graphics cannot run it (no WebGPU), the dialog says so plainly and offers to keep a picture of the live 3D view instead. Typical times on a desktop graphics card: about 30 s for a 1920-pixel *Good* photo; laptops with built-in graphics take several times longer. |
| **Customisations** | Wall features, false ceilings and coves, curtains / blinds, window panes. |
| **Electrical** | Sockets, switches, isolators, data / TV points with heights; switch-to-light links. |
| **Exports** | Quantities and cost take-off (CSV), electrical and lighting schedule (CSV), DXF plan, PDF report. Loose furniture is drawn on its own `FURNITURE` layer in the DXF and plan drawing (outlines only; small things standing on tables are left out) so a contractor can switch it off, and it is not counted as carpentry. |
| **App** | Dark and light themes; single merged title bar; `.reno` project files with crash recovery; recent files; automatic updates. |

---

## Tech stack

| Layer | Choice |
|---|---|
| Desktop shell | **Electron 45** (`electron/main.cjs`, `electron/preload.cjs`), custom title bar (`titleBarOverlay`) |
| UI | **React 19** + **TypeScript** (strict), **Vite 8**, **zustand** (+ immer patches for undo), **lucide-react** icons |
| 3D | **three.js r187** (`three/webgpu`, WebGPURenderer), **camera-controls** |
| Photo render | **three-gpu-pathtracer 0.0.31** (WebGPU path tracer, MIT) with **oidn-webgpu 0.7.1** (Open Image Denoise in the browser, MIT); denoiser weights `public/oidn/rt_hdr_alb_nrm.tza` (Intel, Apache 2.0) are shipped with the app, so it works offline |
| Data | **zod 4** schemas (`src/model/types.ts`); units are **millimetres**; plan (x, y) maps to three.js (X, Z) |
| Files | **fflate** (ZIP container for `.reno`) |
| Packaging | **electron-builder** (NSIS installer), **electron-updater** (updates) |
| Tests | **vitest** (unit), **Playwright** (screenshots, Electron end-to-end) |
| Package manager | **pnpm** |

---

## Getting started (development)

**Requirements:** Windows 10/11 x64, Node.js 22+ (developed on Node 26), pnpm 10, a GPU with WebGPU support (any recent NVIDIA / AMD / Intel driver; Chrome or Edge for the browser preview).

```powershell
git clone https://github.com/Dewie123/Renovue.git
cd Renovue
pnpm install
pnpm dev            # http://localhost:5173 in Chrome / Edge
# or
pnpm dev:electron   # the same UI inside the Electron window
```

`pnpm dev` is the fastest loop: the page reloads on save. Add `?fresh` to the URL to start with the sample homes and no restored session.

---

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Vite dev server on port 5173 (browser preview). |
| `pnpm dev:electron` | Dev server plus Electron pointed at it. |
| `pnpm typecheck` | `tsc --noEmit` (strict, no unused locals). |
| `pnpm test` | vitest unit tests (`src/**/*.test.ts`). |
| `pnpm build` | Typecheck + production web build into `dist/`. |
| `pnpm dist` | Build the **Production** installer locally: `release/Renovue_Installer.exe`. Publishes nothing. |
| `pnpm dist:test` | Build the **Test** installer locally: `release/test/Renovue_Test_Installer.exe`. Publishes nothing. |
| `pnpm dist:dir` | Unpacked Production build in `release/win-unpacked/` (quick smoke tests). |
| `pnpm dist:store` | Build the Microsoft Store package `release/Renovue_Store.appx` locally, publish nothing (see [Microsoft Store](#microsoft-store)). |
| `pnpm release:test` | Build and **publish** a Test release (see [Releasing](#releasing)). |
| `pnpm release` | Bump, tag, build and **publish** a Production release. |
| `node scripts/snap.mjs out.png --chrome` | Screenshot the running dev server in Chrome (visual checks; see the file for options). |
| `node scripts/smoke-electron.mjs out.png` | Launch the unpacked packaged app, wait for 3D, screenshot, report console errors. |
| `powershell -File scripts/make-installer-art.ps1` | Regenerate installer artwork and the Test icon from `brand/renovue_logo.jpeg`. |

---

## Environments: Dev, Test, Production

|  | **Dev** | **Test** | **Production** |
|---|---|---|---|
| What you run | `pnpm dev` / `pnpm dev:electron` | the installed app **Renovue Test** | the installed app **Renovue** |
| Updated | on every file save | by `pnpm release:test` (each batch of changes) | by `pnpm release` (deliberate releases only) |
| Looks like | grey **DEV** badge in the title bar | orange **TEST** badge, icon with a TEST band | no badge |
| App ID | — | `com.dewie123.renovue.test` | `com.dewie123.renovue` |
| Data folder | `%APPDATA%\renovue` (Electron dev) / browser storage | `%APPDATA%\Renovue Test` | `%APPDATA%\Renovue` |
| `.reno` file association | — | no | yes |
| Update feed | none | `releases/download/test-latest/test.yml` | `releases/latest/download/latest.yml` |

Test and Production are **separate apps**: both can be installed at the same time, each has its own Start-menu entry, its own recent files, its own crash-recovery snapshot and its own updater cache. A broken test build can never touch the Production app's data.

The channel is baked in at build time (`electron-builder.config.cjs` writes `renovueChannel` into the packaged `package.json`; `electron/main.cjs` reads it). **Help → About** shows the version, channel and update status.

The usual flow:

```
edit → pnpm dev (instant) → commit / push → pnpm release:test → Renovue Test updates itself
     → try it for real → happy? → pnpm release → Renovue updates itself
```

---

## Releasing

Releases are built **on this PC** and uploaded to the public releases repo by `scripts/release.mjs`. It authenticates with the GitHub credential git already uses (`git credential fill`, from Git Credential Manager), so there are no tokens to create or store. The credential is never printed or written to disk.

### Version numbers

Every build, Test and production alike, has a plain version **`vX.Y.Z`**: no `-test.<date>` suffix (the owner's rule since 2026-12-12). Numbering restarted at **1.0.0**.

| Change | Bump | Example | Command |
|---|---|---|---|
| Small (fixes, tweaks) | last number | 1.0.0 → 1.0.1 | default |
| Large (new features, big reworks) | middle number | 1.0.1 → 1.1.0 | `-- --bump minor` |
| Major (2.0.0…) | first number | 1.4.2 → 2.0.0 | **only when the owner decides**: `-- --bump major --owner-approved` |

Test and production share one sequence. A Test build gets the next number; a production release promotes the newest tested version as it is (so the version you tested is the version you ship).

### Test release

```powershell
pnpm release:test                  # small change: 1.0.0 → 1.0.1
pnpm release:test -- --bump minor  # large change: 1.0.1 → 1.1.0
```

1. Checks: on `main`, clean working tree, not behind `origin/main` (pushes if ahead).
2. Typecheck + all unit tests.
3. Version: the `package.json` version if it was never released (no `vX.Y.Z` tag yet), otherwise bumped. Commits `Release vX.Y.Z`, tags `vX.Y.Z` and pushes both.
4. Builds `Renovue_Test_Installer.exe` + `test.yml` (the feed channel is set in `electron-builder.config.cjs`, so Test apps keep reading `test.yml` even though the version has no `-test` in it).
5. Replaces the single pre-release **`test-latest`** in `renovue-releases` (old assets and tag removed, new ones uploaded) with notes listing the source commit and the changes since the previous version tag.
6. Verifies that `https://github.com/Dewie123/renovue-releases/releases/download/test-latest/test.yml` now serves the new version.

### Production release

```powershell
pnpm release                  # ships the newest tested version, e.g. v1.0.1
```

1. Same checks and tests.
2. Version: the current `package.json` version (the newest Test build) if it has no production release yet; otherwise bumped and tagged like a Test build (`--bump minor` for a large change).
3. Builds `Renovue_Installer.exe` + `latest.yml`.
4. Creates the release **`vX.Y.Z`** in `renovue-releases`, marked *Latest*, with notes generated from commit subjects since the previous tag.
5. Verifies `.../releases/latest/download/latest.yml`.

Production releases are never replaced; each version stays downloadable (useful for rolling back by hand).

Options: `--build-only` (build locally, publish nothing), `--skip-checks` (skip typecheck/tests; avoid).

### Code signing

The GitHub installers are **not code-signed** yet (a certificate is a paid licence). Windows SmartScreen may show *"Windows protected your PC"* on first install: **More info → Run anyway**. The Microsoft Store package below needs no certificate: the Store signs it, and a Store install never shows that warning.

### Microsoft Store

Production is also packaged for the Microsoft Store (decided 2026-12-12; published under the owner's individual Partner Center account). The GitHub installer stays as it is, for direct downloads and for the Test channel, which is never in the Store.

| | GitHub installer (`Renovue_Installer.exe`) | Store package (`Renovue_Store.appx`) |
|---|---|---|
| Channels | Test and Production | Production only |
| Signed by | nobody yet | Microsoft, on submission |
| Updates | the app's own updater (electron-updater) | the Store |
| Data folder | `%APPDATA%\Renovue` | the same path as the app sees it, kept by Windows inside the package's own folder and **removed when the app is uninstalled** (saved `.reno` files are not touched) |

The two are separate installs: someone with both has two Renovues, each with its own recent-files list.

**One-time setup**

1. Open a developer account at partner.microsoft.com (individual) and reserve the name **Renovue**.
2. Copy the three values from **Product identity** into `build/store-identity.json`: `identityName` (Package/Identity/Name), `publisher` (Package/Identity/Publisher, starts with `CN=`) and `publisherDisplayName`. They are public (every installed package shows them), so the file is committed. The Store rejects a package whose identity differs from the account's.

**Each release**

Once that file is filled in, `pnpm release` builds `release/Renovue_Store.appx` next to the installer. It is **not uploaded by the script**: create a new submission in Partner Center, upload the file, and wait for certification (usually one to three days). The package is deliberately unsigned; it cannot be installed by double-clicking, only through the Store.

`pnpm dist:store` builds the package on its own. While the identity file is empty it uses placeholders, which proves the build works but cannot be uploaded.

**What is different inside the Store package**

- `process.windowsStore` is true, so `electron/main.cjs` leaves electron-updater off; **Help → About** says *Updates are installed by the Microsoft Store* and *Check for updates* is unavailable.
- The one-off move of the old `3Drenoview` profile folder is skipped.
- The version is written as `X.Y.Z.0` (the Store's four-part form).
- Tile and logo images come from `build/appx/`, generated from `build/icon.png` by `scripts/make-installer-art.ps1`.

---

## Automatic updates

Implemented with **electron-updater** using a *generic* feed (the URLs above), configured in `electron-builder.config.cjs` → `publish`, which writes `resources/app-update.yml` into the packaged app.

- The installed app checks **8 s after start** and **every 4 hours**.
- A newer version downloads in the background. When ready, a notice says *"Renovue X.Y.Z is ready to install · Restart now"*, and **Help** shows *Restart to install X.Y.Z*.
- *Restart now* first offers to save unsaved work, then installs silently and reopens the app. If you don't restart, the update installs when the app is next closed.
- A channel with no release yet (404) is treated as *up to date*; other errors show in **Help → About**.
- Full downloads only (`disableDifferentialDownload`): installer file names are the same in every release, which block-level differential updates cannot handle.
- Log: `%APPDATA%\Renovue\updates.log` (or `Renovue Test`).
- Off in the Microsoft Store package (the Store updates it; see [Microsoft Store](#microsoft-store)).
- Disabled in dev and when the environment variable `RENOVUE_NO_UPDATE` is set (automated tests).

---

## Project files (`.reno`)

A `.reno` file is a **ZIP container** (like `.docx`), defined in `src/model/renoFile.ts`:

| Entry | Contents |
|---|---|
| `manifest.json` | `format: "renovue"`, `fileVersion` (container), `schema` (project data), app version, save time, project name |
| `project.json` | the project (deflated). Every embedded image is replaced by a `reno-asset:textures/<hash>.<ext>` reference |
| `textures/<hash>.<ext>` | each distinct image once, as real JPEG/PNG/WebP bytes (material photos, preset thumbnails, rendered photos) |
| `thumbnail.svg` | paper-style plan of the first level |

- **Daylight** (`project.daylight`: hour, weather, northAngle) was added without a schema bump: it has defaults (10 am, sunny, north at the top), so older files open with those, and each stored preset design is read the same way (no spurious *… (unsaved changes)* preset). The home's facing is carried over from the old `environment.daylight`, which is still written so that a file saved now opens in an older Renovue.
- **Material library version** (`project.materialLibrary`): the built-in library grows with the app (library 2 added about 65 furniture finishes: bouclé, linen, velvet, leather, jute, rugs, cane, solid timbers, marbles, onyx, travertine block, limewash and Venetian plaster, bronze, tinted glass, opal glass, washi paper, ceramics, foliage). A project or stored preset made with an older library is given the materials added since when it is opened (`upgradeLibrary` in `model/legacy.ts`), once: it then records the library it has, so a material the user deletes afterwards stays deleted. No schema bump; covered by a test.
- **Rendered photos** (`project.photos`: id, name, date, size, the JPEG, and the name of the preset it was taken in) were added without a schema bump: older files open with none. They belong to the file, not to a preset (`NOT_DESIGN` in `workspace.ts`), so switching presets keeps them and presets never copy them. Adding or deleting a photo marks the file as changed but is **not an undo step**: undoing a wall must never take a finished picture with it, and the pictures would bloat the saved history.
- **Reference board** (`project.references`: `images` with id, name, the picture, its size and date, and `swatches` with id, name, `#rrggbb` colour and the picture it was picked from) was added without a schema bump: older files open with an empty board. Like rendered photos it belongs to the file, not to a preset (`NOT_DESIGN`), and changing it is not an undo step. The pictures are stored as image files under `textures/` like every other image. An older Renovue opens a file that has a board but drops the board when it saves.
- **Compatibility rule:** every change to the project schema comes with a migration step in `migrate()` and a test, so newer apps always open older files. Files from a newer app are refused with a clear "update the app" message.
- Legacy `.reno.json` text files (and files tagged `3drenoview` from before the rename) still open; saving one goes through *Save As* to a new `.reno`.
- **Saving** is atomic (`<file>.tmp` → rename) and keeps the previous version as `<file>.bak`.
- **Recovery:** a snapshot goes to IndexedDB every 30 s and when the window is hidden. On start, unsaved work offers *Restore*.

---

## Where the app keeps its data

| What | Production | Test |
|---|---|---|
| Program files | `%LOCALAPPDATA%\Programs\Renovue` (default; per-user install) | `%LOCALAPPDATA%\Programs\Renovue Test` |
| Settings, recent files, recovery snapshot, update log | `%APPDATA%\Renovue` | `%APPDATA%\Renovue Test` |
| Downloaded updates (temporary) | `%LOCALAPPDATA%\renovue-updater` | `%LOCALAPPDATA%\renovue-test-updater` |
| Your projects | wherever you save `.reno` files | same |

Uninstalling keeps the data folder (`deleteAppDataOnUninstall: false`); delete it by hand for a clean slate. On its first run, Production moves an old `%APPDATA%\3Drenoview` profile to `%APPDATA%\Renovue`.

---

## Repository layout

```
brand/                      logo sources
build/                      packaging resources: app icons (icon.png, icon-test.png), installer artwork (*.bmp)
electron/
  main.cjs                  window, title bar overlay, project file I/O, recent files, single instance,
                            close guard, channel detection, auto-updates
  preload.cjs               the window.renoview bridge (contextIsolation on, no node in the page)
electron-builder.config.cjs packaging for both channels (production / test)
public/                     favicon
scripts/
  release.mjs               build + publish Test / Production releases
  make-installer-art.ps1    installer bitmaps and the Test icon
  snap.mjs, smoke-electron.mjs   visual / packaged-app checks
src/
  main.tsx                  entry; dev hook window.__renoview = { useProject, useUI, getViewport, commands, viewports }
  model/                    data: types.ts (zod schema), store.ts (zustand + undo), commands.ts,
                            renoFile.ts (.reno), workspace.ts + designPresets.ts (presets as tabs), materialOps.ts, builtins*.ts,
                            furniture.ts (loose furniture catalogue, ready-made variants, lamp light),
                            wallGraph.ts (keeps walls a proper graph: splits, overlaps, joins, the T-junction rail),
                            photos.ts (rendered photos kept with the project),
                            references.ts (the reference board: pictures and colour scheme kept with the project),
                            samples/ (the four sample homes: kit.ts is the builder that places things by plan
                            points, flat.ts the 3-, 4- and 5-room HDB layout with its kitchen, yard and
                            bathrooms, rooms.ts the bedrooms and study, one file per home, thumbs.ts their
                            pictures, index.ts the project of four presets), sample.ts (a small flat kept
                            only as the tests' golden scene)
  geometry/                 plan solving, 3D building (build3d.ts, builtins3d.ts); furniture shapes
                            (furniture3d.ts, decor3d.ts, on the small modelling kit furnitureKit.ts)
  render/                   viewport.ts (WebGPU real-time), pipeline.ts (screen effects per quality tier),
                            probe.ts (room probe: bounce light, reflections), metering.ts (auto exposure
                            and white balance), daylight.ts (sun position, sky and weather maths), sky.ts (sky backdrop with clouds), quality.ts (tier setting), lighting,
                            procedural textures, artwork.ts (pictures painted in code), photo correction,
                            photoRender.ts (Render photo: the path-traced still)
  export/                   takeoff, electrical schedule, DXF, plan SVG, PDF report
  ui/                       React components, app.css (design tokens for dark + light themes); Tour.tsx + tourSteps.ts
                            (the first-launch guided tour: controls it points at carry a data-tour attribute); links.ts (the
                            Reddit community link; electron/main.cjs opens it in the system browser and allows no other site)
```

---

## Architecture notes

- **Single source of truth:** the project (`useProject`) is plain data validated by zod. Every edit goes through `store.update(label, recipe)`, which records immer patches for undo/redo. Recipes must not return a value.
- **Surfaces** are keyed `wall:<id>:L|R`, `room:<id>:floor|ceiling|skirting`, `feature:<id>`, `treatment:<id>`, `ceiling:<id>`, `builtin:<id>:<slot>`, and resolve to a material through `project.surfaces` (`surfaceMaterialId`). Schema 3 removed schemes; `model/legacy.ts` upgrades older projects, stored preset designs and version-history steps.
- **The wall graph is kept clean** (`model/wallGraph.ts`). The plan solver and the room finder assume walls meet only at their end points and never lie on top of each other. `tidyWalls(level, { fresh })` ends every wall edit (`addWall`, `addRectRoom`, `setWallLength`, and `settleWalls` when a dragged wall or corner is let go; never during a drag, when a wall passing over another must not swallow it): it splits walls where an end touches them or two cross, keeps one of two walls between the same corners (the one already there over a `fresh` one; in old damaged plans the one with an opening, then existing over new or to-be-hacked, then the thicker), moves what hung on the dropped wall to the kept one, and joins a wall that was only split for the comparison back together. A *new* and a *to be hacked* wall may share a line. `splitWall` / `healAt` carry everything keyed by wall id through a split or join: openings, electrical points, wall features, carpentry, finishes, L-box ceilings. `findFaces` also ignores a second wall between the same corners, so rooms are found in a damaged plan and mid-drag. **Repair on open** is not done in the file reader: `store.load` and `openPreset` call `repairWalls()`, an ordinary undo step ("Repair overlapping walls"), so the saved version history still applies to the plan it was recorded against; the repaired plan becomes the open preset's baseline so it is not offered to the other presets as a layout change.
- **Moving the stem of a T** (`moveWall`, `railAt`). When a wall drag starts, `wallRails` notes for each end whether it stands on a straight wall that carries on past it (two other walls at that corner in line with each other, or the end resting on the middle of an unsplit wall). Such an end stays on that line for the whole drag: only the stem moves, the wall under it is healed where the stem left and split where it now stands, and past the end of that wall the stem runs on as a free end instead of capturing the corner. The rails are taken once, at the start, because a stateless test would mistake the corner the stem reaches for an ordinary corner.
- **No sun from above into a room without a ceiling** (`openSpans` in `geometry/plan.ts`, the roofs in `render/viewport.ts`). Only a named, enclosed room gets a ceiling. Every other walled space (an enclosed face nobody has named, and the convex hull of each connected group of walls that close nothing) gets an unseen, shadow-only roof 80 mm above its tallest wall, so daylight still only comes in through windows, doors and the gap in the walls. For the room probe's shot the roofs are shown as plain ceilings, so the sky does not pour in either.
- **WebGPU limits:** 16 sampled textures / samplers per fragment stage. Shadow-casting lights are budgeted (`SHADOW_BUDGET = 9`; one sampler goes to the room probe).
- **The sample homes are code, not a saved file** (`src/model/samples`). `sampleHomes()` builds four projects and stores each as a preset (`captureDesign`), with a fixed creation date so two builds are identical. Homes are written against the `Home` builder in `kit.ts`, which takes plan points instead of ids: walls are given as straight runs and split at every junction by `wallsDone()`; a door names the room it swings `into` and the side its `hinge` is on; carpentry goes `against` a wall at a point, facing a point in the room, and loose pieces are `put` by their centre or `inCorner`. `flat.ts` draws the HDB arrangement shared by the 3-, 4- and 5-room flats from one set of dimensions (`FlatSpec`) and fits what every home needs; a `Style` carries the finishes that change with the theme. The 2-room flat is drawn by hand. The preset pictures in `thumbs.ts` are rendered in the app; remake them when a home changes. Tests in `samples.test.ts` hold every home to: all rooms closed and named, floor area in its flat type's range, a window in every bedroom and living room, openings inside their walls, only finishes that exist, lights inside rooms, switches wired to real lights, and every footprint inside the outer walls.
- **Sun shadow hairline under the ceiling.** A wall meets the ceiling slab at a right angle, so the top few millimetres of a sun-facing wall are within the shadow map's depth bias of the slab that shades them and showed as a bright line. Two things keep it away: the sun's shadow camera uses the tightest depth range the home allows (the bias is a fraction of the range), and an unseen copy of every ceiling slab 80 mm higher casts the shadow from well outside the bias (`lid` in `viewport.ts`).
- **Metal parts of built-ins** (mirrors, taps, handles) carry a stand-in environment map for renderers without a room probe, scaled by the flat bounce light. With the probe working that light is zero, so the stand-in is removed and the metal reflects the probe (`trackBounce` in `builtins3d.ts`); leaving it on made every mirror black.
- **How the live view is lit** (`src/render`):
  - **Room probe** (`probe.ts`): a 96 px cube-map picture of the room the camera is in, taken from the room's seed point whenever the scene changes or the camera enters another room. It is the scene's environment, so it supplies bounce light and reflections, and it is read back and measured to set exposure and white balance (`metering.ts`). Each round sees the previous one, which adds a bounce; four rounds after a change. Glowing fitting faces and editing overlays are on `LAYER_VIEW_ONLY` and are left out of the probe (the light of a fitting is already in the scene as a real light). With ceilings hidden or walls cut, the probe is taken with the full-height copy of the home shown, so the sky does not pour in.
  - **Work light** (`metering.ts`, `WORK_LIGHT_LUMINANCE = 12` cd/m², a white wall under about 50 lux): a room that reads darker than this on its bright surfaces is topped up to it with the scene's flat `AmbientLight` (`workLightLux`), and the exposure is set from the reading with the top-up included (`withWorkLight`). The top-up is the shortfall, so it shrinks continuously to zero as the room gains light and no room of the sample homes gets any (their dimmest reads 22). The ambient light is switched off while the probe is taken, so the probe still measures only the room's own light. **Why it exists:** a sealed, unlit room really is black, and the exposure was one over the reading. Each probe sees the previous probe as its surroundings, so in such a room the reading was only left-over light that fell by about 0.4 on every re-take (every plan edit), the exposure rose by 2.4 each time without limit, and once it was high enough the home, lit by the sun wherever the ceilings are hidden, was drawn as a flat white shape. With the work light the exposure of an unlit room stops at 0.62 / 12.
  - **No `window.prompt`:** Electron does not implement it (it returns nothing and logs an error), so anything that needs typed text gets its own input. The plan's **Name** tool (`roomLabel` in `Plan2D.tsx`) opens a box in the plan at the click: a click inside a space that already has a room record renames that room (drawing with the Room tool already creates one called "Room"), a click in an unnamed space adds a name there. Enter or clicking away commits, Esc cancels. The box is opened one tick after the pointer press, because the press's own focus change would blur and close a box opened during it. `confirm` and `alert` do work in Electron.
  - **Walk and Top:** `standardView()` leaves walk mode inside the viewport, so whoever calls it also sets the UI's `navMode` to `'orbit'`; otherwise the Walk button stays lit over a top view and the next click on it does nothing.
  - **Pipeline** (`pipeline.ts`, three.js `RenderPipeline`): *High* = scene pass with extra outputs (surface colour, normals, motion) → SSGI (contact shading + local colour bleed) → TRAA → bloom → white-balance gains. *Medium* swaps SSGI for half-resolution GTAO. *Low* is the scene pass and the gains only. The parallel (orthographic) camera has its own pipeline without the perspective-only effects. Rendering is on demand, so after a change the view keeps drawing for a few dozen frames while the temporal effects settle.
  - **Two things that must stay as they are, both measured:** (1) the probe draws the scene into a small target with the *same outputs* as the scene pass and copies each face into the cube map; drawn plainly, every material's shader was compiled a second time (a 4–5 s freeze whenever a 3D view opened). (2) `Viewport.prime()` draws one throwaway frame of a stand-in scene before the home is first drawn; without it three.js ordered the shared uniforms differently on the first build than on later ones, so the first edit recompiled every shader (28 of them, another 4–6 s freeze; none with the primer).
  - **Daylight** (`daylight.ts`, `sky.ts`): `daylightState()` is pure maths in real units: the sun's position for latitude 1.35° N (declination fixed at +12°, solar noon 13:05), direct sun through the air mass, sky illuminance per weather, and the colours of sun, sky, cloud and ground. The viewport turns that into (a) one `DirectionalLight` with a 4096 px shadow map fitted round the home (2048 on Low) and (b) the sky backdrop. There are **no window lights**: the room probe sees the sky through the glass, and that is the sky light in the room, so it is soft, has no shadow-map budget and stops at curtains. Three rules, all measured: the sun light **stays in the scene at night with zero intensity** (taking it out changes the set of lights, and three.js then rebuilds every material); a change of daylight or camera settings **keeps the home and its lights** and only re-tints them (`retintLights`): replacing the lights cost about 0.5 s a change, re-tinting costs one frame; and finishes cast shadows from **both faces** (`shadowSide = DoubleSide`), because with back faces only the sun crept in as a bright line where an outside wall meets the floor. The probe meters with very bright areas clipped (window, sun patch), as a photographer exposes for the room; the backdrop is drawn turned down (`skyGain`) so the sky is visible, while the probe always reads it at full strength; the backdrop gives only a tenth of its brightness to the bloom.
  - **Diagnostics:** `localStorage['renovue.fx']` takes JSON switches (`{"ao":"none"}`, `{"traa":false}`, `{"bloom":false}`, `{"noProbe":true}`, `{"noEnv":true}`, `{"noPipeline":true}`, `{"noPrime":true}`) to turn one part off; `window.__renoview.viewports` lists every live viewport; `viewport.measureFrameMs()` times the current view.
- **Furniture is carpentry with two flags.** A sofa is a `BuiltIn` like a wardrobe (same placing, moving, resizing, material slots, templates, undo and file format); its catalogue entry has `loose` (not carpentry: no plan label, own export layer, tiles show a picture) and `free` (does not snap to walls). The catalogue and the ~160 ready-made **variants** (`v:<name>`, each a `BuiltInTemplate`) are data in `model/furniture.ts`; shapes are in `geometry/furniture3d.ts` and `decor3d.ts`, written against `furnitureKit.ts` (soft boxes, legs, cushions, lathe profiles, a leaf collector). Plan symbols are in `ui/planFurniture.tsx`; panel pictures (`ui/FurnitureThumb.tsx`) are drawn on a 2D canvas from the same geometry, one at a time when idle, and cached. All of it is generated in code: no model files are shipped (decision 3.1 in `reference/execution-plan.md`).
- **Lamps as lights:** `lampLight(b)` (model) says where a lamp's bulb is, its lumens, warmth and where the light goes; `lampSources()` (render/lighting.ts) turns the lamps on a level into unshadowed point lights (or a broad cone for domes and uplighters), counted in the room's total light. The viewport rebuilds its lights only when the *set* of lamps changes (`lampLayout`); a lamp that moves or is dimmed is adjusted in place (`adjustLamps`), and moving other furniture never touches the lights. A lit shade is a glowing copy of its finish (`glowing()` in builtins3d.ts).
- **Surface detail by name:** `surfaceKind()` in `render/procedural.ts` chooses the texture drawn for a library material from its category and name (bouclé, velvet, leather, jute, tatami, cane, Persian, Berber, ribbed, pile, washi, plaster, travertine, onyx, as well as wood, marble, terrazzo, stone, weave). Cloth gets `sheen` (the pale edge fibres show at glancing angles) so it does not look like plastic. A Persian rug's pattern is fitted once to the rug whatever its size.
- **Render photo** (`render/photoRender.ts`, `ui/RenderPhotoDialog.tsx`): `renderPhoto()` builds its **own copy of the home** (`photoScene()`: closed, full height, the phase on show) and traces it with three-gpu-pathtracer in its **own canvas and WebGPU device**, so the live view is untouched and keeps its frame rate. What differs from the live scene, and why: window glass becomes thin transmissive glass that does not block sampled light (the sun is dimmed by its transmittance instead); ceiling fittings keep their real spot or point light with the fitting's size as the light's radius (soft shadow edges) and their lit face glows at a tenth; lamps among the furniture get their calibrated light at the bulb while the shade glows at 15% and does not shade its own bulb; LED strips inside carpentry are real emitters; cove strips are the same rectangular lights as in the live view; the sun is a directional light and the sky a 512×256 float picture wrapped round the scene, with its blue paled 45% (as a light source the live view's sky blue tints every shadow). Materials are **shared with the live view**, so any material the photo changes is cloned first, and only geometry is disposed. **Exposure** is metered from the forming picture (the mean of what is on screen, leaving out blown windows, steered to 0.43) at samples 1 to 32; **white balance** is measured once at 4 samples (mid tones, pale surfaces weighted most, 68% of the cast removed), every light source is tinted to match (light adds up per channel, so this equals correcting the finished frame) and the picture restarts. Exposure is applied when the accumulated picture is drawn to the canvas, so the Brightness slider costs nothing. The canvas is only readable in the task that drew it: `toBlob` / `toJpeg` draw once more first. The job is disposed when the dialog leaves the finished photo. Speed (pixels × samples a second) is remembered in `localStorage['renovue.photoRate']` for the time estimate.
- **UI state** that isn't part of the design (tool, selection, layout, theme) lives in `useUI` and is never saved in the project.
- **Theme:** all colours and sizes are CSS custom properties in `src/ui/app.css` (`:root[data-theme='dark'|'light']`); components never hard-code colours. The 2D plan has its own `--plan-*` tokens (dark drafting style vs paper).
- **Dialogs** use `src/ui/Dialog.tsx` (`<Dialog>` and the awaitable `askChoice()`); short notices use `toast()` / `toastUndo()`.

---

## Testing

```powershell
pnpm typecheck
pnpm test
```

Unit tests cover the four sample homes (see the architecture note), rendered photos (older files open with none, newest first with a limit of 30, not part of a design, `.reno` round trip), wall geometry, built-ins, furniture (every catalogue item and ready-made variant builds valid geometry and uses library finishes; lamps as light sources; the material-library upgrade of older files), material deletion, presets, the wall graph (a room drawn inside a room, crossings, replacement walls, the T-junction moves, repair on open), the unseen roofs over open rooms, the reference board, the guided tour (its ten steps, their order, and when it shows itself), `.reno` round trips, exports and the store. Visual and end-to-end checks are run with Playwright scripts (Chrome for real WebGPU; `_electron` for the packaged app, with `RENOVIEW_USER_DATA` pointing at a throwaway profile so tests never touch real data).

---

## Conventions

- **Commits:** detailed, multi-line bodies grouped by module: what changed, why, and how it was verified.
- `main` is always releasable; Test builds come from pushed `main` commits.
- Never break old project files (see the compatibility rule above).

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Blank page, *504 Outdated Optimize Dep* in dev | Stop the dev server, delete `node_modules/.vite`, run `pnpm dev` again. |
| 3D view shows *0 fps* right after start | Normal for the first ~5 s while WebGPU initialises. |
| *Render photo* says the graphics cannot run it | The photo renderer needs WebGPU. Update the graphics driver; on very old graphics chips use *Keep a picture of the 3D view instead*. |
| *Render photo* stops with "running out of memory" | Choose a smaller size (Extra large needs the most graphics memory) and close other 3D programs. |
| A rendered photo is too dark or too bright | Use the **Brightness** slider under the finished photo (it does not re-render), then *Download*. |
| *"Windows protected your PC"* | Unsigned installer: **More info → Run anyway**. |
| Update never arrives | **Help → About** shows the update status; see `updates.log` in the data folder. |
| `pnpm release*` says the tree is dirty / behind | Commit or stash; `git pull` if behind. |
