# Nodal XR

Structural behavior you can see and handle: loads, deflections, internal forces, influence lines, indeterminacy and
steel cross-sections. Free and open source. It runs in the browser of a Meta Quest 3, and in any desktop browser.

**Open it: https://hse95.github.io/nodal-xr/**

Nothing to install, no account, and no data is collected.

![A point load slides along a beam and then a portal frame; the deflected shape, shear, moment and reactions follow](docs/media/load.gif)

Nodal XR is a companion to [Nodal](https://github.com/hse95/nodal) and uses the same solver. It is a teaching aid.
Check any result before you rely on it.

Built by Sam Smith at K-State (email me for feedback: samsmith@ksu.edu)

## The four scenes

| | |
|---|---|
| **1. Load and deflection.** A simply supported beam or a portal frame. Grab the point load and slide it along any member; change its size. The deflected shape, the shear and moment ribbons, the reactions, and the largest moment and deflection follow as you move. | ![Scene 1](docs/media/scene-frame.png) |
| **2. Influence lines.** Slide a unit load across a single-span or two-span beam. The influence line for a reaction, a shear or a moment draws itself as the load passes. Turn on the Müller-Breslau shape to see that it is the same line. | ![Scene 2](docs/media/influence.gif) |
| **3. Indeterminate beam.** Tap under the beam to add, change or remove supports (roller, pin, fixed). The degree of indeterminacy, the deflection and the moments follow, and the previous arrangement stays as a faint ghost. | ![Scene 3](docs/media/indeterminate.gif) |
| **4. Steel shapes.** A shelf of W, WT, C, L and HSS shapes. Pick one, turn it, scale it and slice it. The centroid, the axes and the shear center are marked on the cut. A, I, S, Z, r and J are computed from the dimensions. Bend a 12 ft beam of the same shape about its strong and its weak axis. | ![Scene 4](docs/media/shapes.gif) |

Units are kip, ft and in. E = 29,000 ksi.

## On the Meta Quest 3

1. Put on the headset and open the **Browser**.
2. Go to **https://hse95.github.io/nodal-xr/** (the address must start with `https`).
3. Press **Start on my table**. The first time, the browser asks for permission to start an immersive session and
   to use your room layout. Allow both.
4. The model appears at once, about 75 cm in front of you. If the headset has scanned the room and there is a table
   within reach, the model moves onto it. Nothing has to be placed by hand. The model then stays where it
   is, fixed to the room.
5. The structure stands on the table (or the floor, in life-size): the beam on its supports, the frame on its
   bases. The shear and moment diagrams are drawn above it, and the reactions in front of the supports.
6. Turn your head to the left for the **options** and to the right for a short guide, **How to use it**. Both stay
   within reach: if you walk away or turn around, they follow after a moment.

![The virtual lab: the options panel on the left, the model on the bench, the guide card on the right](docs/media/headset.png)

*The virtual lab in an emulated headset, seen from a step behind the viewer.*

**Bring model here** (on the options panel, in the hand menu, or the A or X button) puts the model where you are
looking: on a table or the floor if the headset can see one, otherwise straight in front of you.

**Find my table** (on the options panel, in passthrough) puts the model on the real table in front of you. It needs
the headset's room scan; if there is none yet, the headset is asked to start one. Without a scan you can still set
the model on a table by eye: grab the dark bar in front of it (with a controller, the thumbstick raises and lowers it).

**The panels can be moved.** Each has a dark bar under it. Grab the bar and put the panel where you like; it stays
there. A panel you have not moved keeps following you. **Bring panels here** in the hand menu lays both out beside
you again.

**If you cannot see the model**, wait three seconds: a line in front of you says where it is (for example "The
model is behind you") and how to bring it back.

To let the app find your table by itself, scan the room once: **Settings → Physical Space → Space Setup** (called
**Environment Setup** on some software versions). To use your hands, turn on
**Settings → Movement tracking → Hand and Body Tracking**. Good, even light helps both.

**Start in the virtual lab** opens the same scenes in a plain virtual room instead of passthrough. The bench is put
in front of you at a height that suits you, standing or sitting.

### The options panel

The panel has four numbered parts:

1. **Scene**: the four scenes.
2. **The scene's own controls** (loads, what to show, which beam).
3. **Model**: Tabletop or Life-size; **See-through** (the members turn to glass, so what is behind them stays
   visible); **Photo mode**; **Bring model here**; **Reset scene**; and, in passthrough, **Find my table**.
4. **Panels and help**: the guide card on or off, **Bring panels here**, About.

Point at any control and the bar at the bottom of the panel says what it does.

The **How to use it** card shows the basic moves for what you are holding (hands or controllers) and five things to
try in the current scene. Handles that can be grabbed pulse until you have grabbed them once.

### Taking the headset off

The session keeps running when the headset is taken off and put back on. Anything that was held is let go, hands at
the headset are not read as a gesture, and if the tabletop model is no longer near you it comes to you. **Bring model
here** always works: it also puts the model back to its normal size.

### Controls

| | Hands | Touch controllers | Mouse |
|---|---|---|---|
| Use a button, tab or slider | Point and pinch, or touch it with a fingertip | Point and pull the trigger | Click |
| Slide a load, or the section C | Pinch the orange ball and move | Point at the ball, hold the trigger and move | Drag the ball |
| Change the size of a load | While holding it, pinch with the other hand and pull apart | Thumbstick up or down while holding it | Mouse wheel over the ball, or the slider |
| Move the model | Pinch the dark bar in front of it | Trigger on the dark bar; thumbstick up or down raises or lowers it | Drag the dark bar |
| Move a panel | Pinch the dark bar under it | Trigger on the dark bar under it; thumbstick pushes it away or pulls it closer | Drag the dark bar under it |
| Bring the panels back | **Bring panels here** in the hand menu | same (B or Y opens the hand menu) | (not needed) |
| Bring the model to you | **Bring model here** | A or X, or **Bring model here** | **Bring model here** |
| Turn or scale the model | Pinch empty space with both hands | Thumbstick left or right, up or down | Drag empty space to look around |
| Small menu at your hand | Look at your palm | Press B or Y | (not needed) |
| Tabletop or life-size | **Life-size** on the panel | same | same |

**Photo mode** hides the guide, the hints and the frame counter and sets each scene up for a picture. On a computer
it also hides the panel; press **D** to leave. The headset's own capture (Meta button + trigger for a photo) records
what you see.

### Sharpness and speed

The headset picture is drawn at 1.5 times the browser's default size, with no foveation, so lines and text are
sharp. If a headset cannot hold its frame rate, the app softens the edges of the view step by step (never the
center). To choose the size yourself, add `?sharp=` to the address, for example `?sharp=1.2` (0.8 to 2).

### What to check on the headset

Automated tests run the app in an emulated Quest 3 (see below), but they cannot judge how it looks and feels. On a
real headset, check:

- **The model shows at once.** Start on my table: the model is in front of you within a second, and on the table
  if the room is scanned. Walk around it. It should stay put.
- **Sharpness.** At arm's length and from one meter, the numbers and the panel text should be easy to read.
- **Headset off and on.** Take the headset off for ten seconds and put it back on. The model should be where it was,
  or in front of you. Press Bring model here: it should come to you.
- **Diagrams.** The shear and moment diagrams should be easy to see against your room, light or dark.
- **Finding the model.** Turn your back to the model and wait. A line should say where it is. Press A or X (or
  Bring model here): the model should come to you.
- **Options in reach.** Walk two steps away and turn around. The two cards should follow within a few seconds.
- **Frame rate.** With Photo mode off, the small line under the options panel shows frames per second. It should
  stay at the headset's refresh rate (72 to 90) while you drag a load.
- **Hands and controllers.** Do each row of the controls table once with hands and once with controllers.
- **Life-size.** In scene 1, choose Portal frame, then Life-size, and walk under the beam.

## On a computer

Open the same address. Drag the orange ball; drag anywhere else to look around; scroll to zoom.

To try the headset version without a headset, install Meta's **Immersive Web Emulator** extension for Chrome or
Edge, reload the page, press **Start on my table** or **Start in the virtual lab**, and use the emulator's controls
(a panel on the page, or a tab in the browser's developer tools, depending on its version) to move the head, the
controllers and the hands.

## Verification

The numbers on screen come from Nodal's direct stiffness solver. `src/solver/benchmarks.js` compares them with hand
calculations, and `tests/` runs those comparisons on every change. The table below is generated by `npm run docs`.

<!-- VERIFICATION:START -->
All 43 hand-calculation checks agree to better than one part in a million (largest relative difference 1.2e-8). The solver is Nodal 0.5.1 (commit 1005a47), used as it is.

**Simply supported beam, point load (L = 20 ft, P = 10 kip at 8 ft)**

| Quantity | Hand calculation | Nodal XR | Formula |
|---|---:|---:|---|
| Left reaction | 6.000 kip | 6.000 kip | Pb/L |
| Right reaction | 4.000 kip | 4.000 kip | Pa/L |
| Moment under the load | 48.000 kip·ft | 48.000 kip·ft | Pab/L |
| Largest deflection | 0.1177 in | 0.1177 in | Pa(L²−a²)^{3/2} / (9√3 L EI) |
| Where it occurs, from the left | 9.417 ft | 9.417 ft | L − √((L²−a²)/3) |

**Simply supported beam, uniform load (L = 24 ft, w = 2 kip/ft)**

| Quantity | Hand calculation | Nodal XR | Formula |
|---|---:|---:|---|
| Reaction | 24.000 kip | 24.000 kip | wL/2 |
| Midspan moment | 144.0 kip·ft | 144.0 kip·ft | wL²/8 |
| Midspan deflection | 0.5148 in | 0.5148 in | 5wL⁴ / (384 EI) |

**Cantilever, point load at the tip (L = 10 ft, P = 5 kip)**

| Quantity | Hand calculation | Nodal XR | Formula |
|---|---:|---:|---|
| Moment at the wall | -50.000 kip·ft | -50.000 kip·ft | −PL |
| Tip deflection | 0.1986 in | 0.1986 in | PL³ / (3 EI) |

**Cantilever, uniform load (L = 12 ft, w = 1.5 kip/ft)**

| Quantity | Hand calculation | Nodal XR | Formula |
|---|---:|---:|---|
| Moment at the wall | -108.0 kip·ft | -108.0 kip·ft | −wL²/2 |
| Tip deflection | 0.3861 in | 0.3861 in | wL⁴ / (8 EI) |

**Propped cantilever, uniform load (L = 16 ft, w = 2 kip/ft)**

| Quantity | Hand calculation | Nodal XR | Formula |
|---|---:|---:|---|
| Roller reaction | 12.000 kip | 12.000 kip | 3wL/8 |
| Moment at the wall | -64.000 kip·ft | -64.000 kip·ft | −wL²/8 |
| Largest positive moment | 36.000 kip·ft | 36.000 kip·ft | 9wL²/128 |

**Propped cantilever, point load at midspan (L = 16 ft, P = 12 kip)**

| Quantity | Hand calculation | Nodal XR | Formula |
|---|---:|---:|---|
| Roller reaction | 3.750 kip | 3.750 kip | 5P/16 |
| Moment at the wall | -36.000 kip·ft | -36.000 kip·ft | −3PL/16 |
| Moment under the load | 30.000 kip·ft | 30.000 kip·ft | 5PL/32 |
| Deflection under the load | 0.0381 in | 0.0381 in | 7PL³ / (768 EI) |

**Two-span continuous beam, uniform load (2 × 15 ft, w = 3 kip/ft)**

| Quantity | Hand calculation | Nodal XR | Formula |
|---|---:|---:|---|
| End reaction | 16.875 kip | 16.875 kip | 3wL/8 |
| Middle reaction | 56.250 kip | 56.250 kip | 5wL/4 |
| Moment over the middle support | -84.375 kip·ft | -84.375 kip·ft | −wL²/8 |
| Largest positive moment | 47.461 kip·ft | 47.461 kip·ft | 9wL²/128 |

**Portal frame, fixed bases, sideways load at the top (h = 12 ft, L = 20 ft, P = 10 kip)**

| Quantity | Hand calculation | Nodal XR | Formula |
|---|---:|---:|---|
| Base moment (size) | 33.659 kip·ft | 33.659 kip·ft | (Ph/2)(3k+1)/(6k+1) |
| Moment at the top of the column (size) | 26.341 kip·ft | 26.341 kip·ft | (Ph/2)(3k)/(6k+1) |
| Sideways reaction at each base (size) | 5.000 kip | 5.000 kip | P/2 |
| Vertical reaction (size) | 2.634 kip | 2.634 kip | 2M_top/L |

**Portal frame, pinned bases, point load at midspan (h = 12 ft, L = 20 ft, P = 10 kip)**

| Quantity | Hand calculation | Nodal XR | Formula |
|---|---:|---:|---|
| Vertical reaction | 5.000 kip | 5.000 kip | P/2 |
| Thrust at each base (size) | 1.157 kip | 1.157 kip | 3PL / (8h(2k+3)) |
| Corner moment (size) | 13.889 kip·ft | 13.889 kip·ft | Hh |
| Moment under the load | 36.111 kip·ft | 36.111 kip·ft | PL/4 − Hh |

**Influence lines, simply supported beam (L = 20 ft)**

| Quantity | Hand calculation | Nodal XR | Formula |
|---|---:|---:|---|
| Left reaction: largest difference from 1 − x/L | 0 | < 1e-9 | 1 − x/L |
| Moment at 8 ft: largest difference from the triangle | 0 | 1.4e-9 | x b/L, a(L−x)/L |
| Shear at 8 ft: largest difference | 0 | < 1e-9 | −x/L, 1 − x/L |

**Influence lines, two-span continuous beam (2 × 20 ft)**

| Quantity | Hand calculation | Nodal XR | Formula |
|---|---:|---:|---|
| Middle reaction: largest difference | 0 | < 1e-9 | x(3L²−x²) / (2L³) |
| Moment over the middle support: largest difference | 0 | < 1e-9 | −x(L²−x²) / (4L²) |

**Müller-Breslau shape against the influence line (largest difference)**

| Quantity | Hand calculation | Nodal XR | Formula |
|---|---:|---:|---|
| Simply supported: reaction | 0 | < 1e-9 | unit lift |
| Simply supported: moment at 8 ft | 0 | < 1e-9 | unit kink |
| Simply supported: shear at 8 ft | 0 | < 1e-9 | unit slip |
| Two-span: middle reaction | 0 | < 1e-9 | unit lift |
| Two-span: moment at 12 ft | 0 | < 1e-9 | unit kink |
| Two-span: shear at 12 ft | 0 | < 1e-9 | unit slip |
| Two-span: moment over the middle support | 0 | < 1e-9 | unit kink |

### Steel shapes

Section properties are computed from the dimensions alone. The table shows the difference from the published values (AISC Shapes Database v15.0). Fillets are left out, which is why the areas and moments of inertia of rolled shapes are one to two percent low. *J* is a thin-walled estimate. Largest difference: 1.9 % for the geometric properties and 7.8 % for *J*.

| Shape | A | I<sub>x</sub> | I<sub>y</sub> | S<sub>x</sub> | S<sub>y</sub> | Z<sub>x</sub> | Z<sub>y</sub> | r<sub>x</sub> | r<sub>y</sub> | J |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| W8×31 | −1.5 % | −1.5 % | +0.1 % | −1.5 % | +0.1 % | −1.5 % | −0.2 % | +0.0 % | +0.6 % | −7.8 % |
| W10×49 | −1.3 % | −0.9 % | −0.0 % | −1.2 % | −0.1 % | −1.4 % | −0.2 % | +0.1 % | +0.9 % | −7.4 % |
| W14×90 | −1.4 % | −1.6 % | −0.3 % | −1.8 % | −0.3 % | −1.8 % | −0.5 % | −0.1 % | +0.4 % | −6.0 % |
| W18×50 | −1.1 % | −1.1 % | +0.1 % | −1.1 % | +0.0 % | −1.2 % | −0.2 % | −0.0 % | +0.7 % | −5.0 % |
| W24×68 | −1.3 % | −1.8 % | +0.1 % | −1.5 % | +0.1 % | −1.7 % | +0.0 % | −0.3 % | +0.8 % | −7.3 % |
| WT8×25 | −0.9 % | −0.2 % | −0.1 % | −0.0 % | −0.0 % | −0.0 % | −0.1 % | +0.2 % | +0.3 % | −4.4 % |
| C10×15.3 | −0.5 % | −0.7 % | +1.2 % | −1.0 % | +1.9 % | −0.6 % | +0.4 % | −0.2 % | +1.0 % | −2.9 % |
| L4×4×1/2 | +0.0 % | +0.8 % | +0.8 % | +0.7 % | +0.7 % | +1.7 % | +1.7 % | +0.6 % | +0.6 % | −3.0 % |
| L6×4×1/2 | +0.0 % | +0.5 % | +0.8 % | +0.6 % | +1.0 % | +0.9 % | +1.6 % | +0.2 % | +0.8 % | −2.7 % |
| HSS8×4×3/8 | −0.1 % | −0.1 % | −0.1 % | −0.3 % | −0.1 % | −0.4 % | −0.2 % | +0.1 % | −0.1 % | +0.7 % |
| HSS6×6×1/4 | −0.1 % | +0.0 % | +0.0 % | −0.1 % | −0.1 % | +0.1 % | +0.1 % | −0.1 % | −0.1 % | +0.2 % |
| HSS6.000×0.250 | −0.0 % | −0.3 % | – | −0.2 % | – | −0.1 % | – | −0.0 % | – | −0.1 % |

<!-- VERIFICATION:END -->

Beyond the numbers, browser tests (`e2e/`) drive every scene with the mouse and inside an emulated Meta Quest 3:
table placement from a scanned room, the anchor, controller ray and trigger, thumbstick, hand pinch, the menus, the
virtual lab and life-size. They also check that the labels on screen equal the hand calculations and that the app
contacts no other server.

## Limits

- Plane frames and beams only, linear elastic, no shear deformation, as in a first course on structural analysis.
- Steel shapes are drawn without fillets. Areas and moments of inertia are one to two percent below the published
  values; *J* is a thin-walled estimate and is up to 8 % low for W shapes. The bending demonstration uses the
  geometric axes, also for angles.
- Developed and tested in emulation, with feedback from one session on a real Quest 3 so far. Sharpness, frame
  rate, hand tracking and passthrough have to be checked on the device after each change (see the list above).

## Privacy

No analytics, no tracking, no cookies, no accounts, nothing stored and nothing sent. After the first visit the app
also works offline. Room and hand data stay inside the browser session and are used only to place and operate the model.

## For developers

Plain JavaScript modules and three.js; there is no build step. `index.html` runs as it is.

```
npm install
npm start            # http://localhost:8080
npm test             # unit tests: benchmarks, section properties, offline list
npm run test:ui      # browser tests, desktop and emulated Quest 3 (needs Chrome)
npm run sw           # regenerate sw.js after adding or changing files
npm run docs         # regenerate the verification tables
node scripts/record.mjs   # re-record the pictures in docs/media (needs ffmpeg)
```

- `src/app.js`: viewing modes, the stage, menus, placing the model.
- `src/xr/`: input for mouse, controllers and hands; plane detection, hit-test and anchors.
- `src/solver/frame.js`: turns a small frame description in kip, ft, in into a Nodal model and back.
- `src/solver/sections.js`: section properties from dimensions.
- `src/scenes/`: the four scenes.
- `vendor/nodal-solver.js`: Nodal's solver as one module. To update it, run `npm run solver` in the Nodal repo and
  copy `dist-solver/nodal-solver.js` here, then run the tests.

Pushing to `main` runs the tests and publishes the site with GitHub Pages
(repo **Settings → Pages → Source: GitHub Actions**).

## License

MIT. See `LICENSE` and `THIRD_PARTY_LICENSES.md`.
