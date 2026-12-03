# Third-party software and fonts

Nodal XR itself is MIT licensed (see `LICENSE`). It includes the following, all under licenses that allow this use.

## Shipped with the app (in `vendor/`)

| What | Version | License | Where from |
|---|---|---|---|
| three.js (`three.module.js`, `OrbitControls.js`, `RoomEnvironment.js`) | 0.170.0 | MIT | https://github.com/mrdoob/three.js |
| Nodal solver (`nodal-solver.js`) | 0.5.1 | MIT | https://github.com/hse95/nodal (built with `npm run solver` there) |
| Inter (Regular, Medium, SemiBold; subset) | 4.x | SIL Open Font License 1.1 | https://github.com/rsms/inter |
| KaTeX fonts (`KaTeX_Math-Italic`, `KaTeX_Main-Regular`) | 0.16 | SIL Open Font License 1.1 | https://github.com/KaTeX/KaTeX |

## Used only for development and tests (not shipped)

| What | License | Use |
|---|---|---|
| Vitest | MIT | unit tests |
| Playwright | Apache-2.0 | browser tests |
| IWER and @iwer/sem (Meta) | MIT | emulated Meta Quest 3 and room for the browser tests |
| AISC Shapes Database v15.0 values for twelve shapes, as distributed with steelpy | Apache-2.0 (steelpy) | `tests/reference/aisc-v15.json`: published values that the computed section properties are compared with |

The app stores only the dimensions of the steel shapes (depth, width, thicknesses) and computes every property from
them. No code, icons, names or branding were taken from commercial software.
