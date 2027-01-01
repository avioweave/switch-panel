# Audit (2027-01-01)

Scope: verify the live Pages demo works with zero console errors using a mocked WebHID device
(no real panel attached this session), verify real test coverage, fix real bugs with tests,
verify live.

## Bug found and fixed: vendored hangar drift silently went unverified
`test/hangar-sync.test.mjs`'s byte-for-byte check and `scripts/sync-hangar.mjs` both still
pointed at the PRE-rename install path `node_modules/@lewismoten/avioweave-hangar`. The repo's
own history (`848cd24`-equivalent rename landed on the sibling `automobiles` repo; here the scope
was already `@avioweave/hangar` in `package.json`) moved the real install to
`node_modules/@avioweave/hangar`, but nobody updated these two files. Effect: the drift-detection
test has been **silently skipped on every run** ("hangar not installed") instead of actually
comparing the vendored `demo/vendor/avioweave-hangar/` copy against the installed package, and
`npm run sync-hangar` hard-failed ("not installed: run npm install first") even right after a
real `npm install`.

Once the path was corrected, the test immediately failed for real: the vendored copy had
drifted from the installed `@avioweave/hangar@0.8.1` package (`README.md`, `VERSION.md`,
`package.json`, `src/index.js`, `src/common/livery-catalog.js` all differed) — meaning the
live demo had been serving a stale copy of the 3D airplane model/livery code with nobody able
to notice, because the safety net that exists for exactly this was broken.

Fix:
- `test/hangar-sync.test.mjs`: `installed` path corrected to
  `node_modules/@avioweave/hangar`.
- `scripts/sync-hangar.mjs`: `from` path corrected the same way.
- Ran `npm run sync-hangar` to re-copy the current installed hangar into `demo/vendor/`.
- `npm test`: **34/34 pass** (was 33/34 pass + 1 silently skipped before the fix).

## Live demo (real browser, mocked WebHID)
`test/browser-demo.mjs` run against the live site
(`https://avioweave.github.io/switch-panel/`) under `flock .render.lock nice -n 19` (per this
repo's own documented three.js/SwiftShader host-load workaround): **102/102 checks pass, 0
page errors**. Covers cold load, mock-panel connect, every switch/magneto/gear position via
real mouse clicks and drags, gear-light writes (including the "stuck write"/reconnect/wedge
paths with a simulated failing panel), the 3D view's real pixel checks (taxi/landing/nav light
pools, cowl flaps, propeller), two simultaneous panels, layout fit at 1440x760/1280x700/phone,
and the no-WebGL fallback. No real hardware is attached this session, so everything above is
the mocked-panel path exactly as the skill requires — no hardware claims made.

One run without the `flock`/`nice` wrapper crashed late (`Target page... has been closed`)
under host load; rerunning with the documented wrapper passed clean at 102/102, confirming this
is the known SwiftShader/host-load flakiness already noted in this repo's own skill notes, not
a new regression.

## Needs Lewis's decision
Nothing new. This audit found and fixed one real verification-gap bug (the stale hangar path);
no design/scope questions came up.

## Commit
Pushed directly to `main`: fix the stale `@lewismoten/avioweave-hangar` path in
`test/hangar-sync.test.mjs` and `scripts/sync-hangar.mjs`, and re-sync `demo/vendor/` to the
real installed hangar package.
