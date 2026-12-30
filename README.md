<a href="https://avioweave.github.io/"><img src="https://avioweave.github.io/brand/avioweave-icon-rounded.svg" width="32" height="32" alt="AvioWeave" align="left"></a>

# AvioWeave Switch Panel

<img src="icon.svg" width="72" height="72" alt="icon" align="right">


![AvioWeave Switch Panel: From browser to cockpit](docs/social-preview-640.jpg)

AvioWeave Switch Panel. Part of the AvioWeave family of browser-based flight simulator peripherals. AvioWeave is a
collection of open-source libraries that connects physical flight simulator hardware to web browsers, enabling
cross-platform cockpit integration without manufacturer-specific desktop software.

**See the family together:** [AvioWeave Sim](https://github.com/avioweave/sim) is a browser sim where you drive and fly a real county (Warren County, Virginia). Live demo: https://avioweave.github.io/sim/ All AvioWeave libraries: https://github.com/avioweave and https://avioweave.github.io/

This library talks to a USB airplane "switch panel" straight from a web page: it reads the panel's thirteen on/off
switches (battery, alternator, radios, fuel pump, de-ice, pitot heat, cowl flaps and six kinds of lights), the
five-position magneto (ignition) knob and the landing gear lever, and it sets the panel's three landing gear lights to
green, red, yellow or off. Plain JavaScript modules (WebHID), no dependencies, no build step.

Works with the **Logitech G Flight Switch Panel** (formerly Saitek Pro Flight Switch Panel, PZ55), USB id
`06A3:0D67`. Not made, endorsed or supported by Logitech; the names are used only to say which hardware this talks
to.

**Live demo:** https://avioweave.github.io/switch-panel/ (Chrome or Edge; works without a panel too)

> Status: 0.2.0. Built from published protocol notes and tested against pretend (mock) panels. Tested on one real
> panel so far, on macOS + Chrome through a USB-C hub (see Tested hardware): the switches and the gear lever report
> (the lever's direction is correct), and the gear lights and Identify work. The picture shows “?” until you flip
> a switch ([why](#why-the-picture-shows--until-you-flip-a-switch)). Windows and Linux are not tested yet; see
> "Not confirmed yet" for what is still open.

## What the panel is

The panel is a box of switches with three lights. It reports raw bits: which of its 13 toggle switches are up, which
of the five positions the magneto knob points at, and whether the landing gear lever is up or down. Every report it
sends carries the position of every control.

It lights exactly what the computer sends: each of the three gear lights has a green and a red lamp inside, so each
can be green, red, both at once (looks yellow) or off. It knows nothing about airplanes, batteries or wheels. Flipping
MASTER BAT does not "turn anything on" by itself, and the gear lights do not follow the lever on their own. Your page
holds the airplane (or anything else) and decides what the switches mean and what the lights show.

This is what the publicly available documentation and open-source projects show (see Sources). We did not and will
not reverse engineer the manufacturer's driver or software.

**What it looks like** (from the diagram in the panel's printed user manual): a wide, flat box. At the upper left
sits the round magneto knob, with its five positions printed in an arc above it, left to right: OFF, R, L, BOTH/ALL,
START. To its right is the top row of six switches, each with ON printed above it: MASTER BAT. and ALT. side by
side inside one frame labeled MASTER, then AVIONICS MASTER, FUEL PUMP, DE-ICE and PITOT HEAT. The bottom row starts
with COWL on its own, just right of the knob, with CLOSE printed above it; then the word LIGHTS written top to
bottom, and six light switches lined up under the top row: PANEL, BEACON, NAV., STROBE, TAXI, LANDING. On the right
are the three LANDING GEAR lights (N on top, L and R below) inside a printed triangle with cut-off tips, joined by a
printed line to the words LANDING GEAR above; at the far right the gear lever, with GEAR UP printed above it (a
printed line on the right joins the words to the lever) and GEAR DOWN below. BOTH/ALL is printed underlined. The demo's picture follows this layout.

## About the name

Avio represents aviation, while Weave represents both the World Wide Web and the interconnection of individual
cockpit components into a unified experience.

## Tested hardware

Written for the Logitech G Saitek Pro Flight Switch Panel (retail name Saitek PZ55, Logitech part number
945-000012), USB vendor 0x06a3, product 0x0d67. The panel this was tested with is labeled model **JU0023**. Logitech
writes model numbers with a dash on its spec pages (the radio panel's spec page says J-U0010 while its label says
JU0022); we have not found the switch panel's spec-page model number yet. If it differs, both are in use for the
same USB id. Tested on one real panel so far; everything not listed in the table comes from public documentation and
has only run against the pretend panels.

| System | Status |
| --- | --- |
| macOS + Chrome | First test, December 2026, one panel (model JU0023): connects; the switches report; the picture first showed the magneto knob's L and R in the wrong places (the real panel prints OFF, R, L; fixed); **Gear lights confirmed** (December 2026, through a USB-C hub, version 0.2.0): green at connect with the gear down, red while the gear travels up then off, red while it travels down then green; N green + N red together = yellow. **Identify confirmed**: the nose light blinks yellow for about 3 seconds. **Sends nothing until a switch moves**
(confirmed): after open or a refresh every switch is unknown, and one flip of any switch syncs them all. **Gear lever direction confirmed**: lowering the lever reads as gear down (lights red, then green) and raising it reads as gear up (red, then off), so `reverseGear` is not needed. Asking the panel for its feature report (Read back) made every later light write stop answering until a replug, so the library never asks by itself. See "Seen on a real panel" below. |
| Windows + Chrome/Edge | Not yet tested on real hardware. |
| Linux + Chrome (udev rule) | Not yet tested on real hardware. |

## The controls, in plain words

You don't need to have flown to use this library. Here is what each control does in a real small airplane, and the
name the library uses for it. The library only reports the switch; the "in a real airplane" column is what the demo's
pretend airplane imitates.

| On the panel | Library name | In a real airplane |
| --- | --- | --- |
| MASTER BAT | `BAT` | The main battery switch. Nothing electric works until it is on (lights, radios, starter motor, gear motor). Red on real airplanes because it is important. |
| MASTER ALT | `ALT` | The alternator: a generator turned by the engine that powers everything and recharges the battery, but only while the engine runs. Usually a red switch next to BAT. |
| AVIONICS (MASTER) | `AVIONICS` | Power for the radios and navigation equipment. Pilots switch it on after the engine has started, so the big power dip of the starter motor can't hurt the radios. |
| FUEL PUMP | `FUEL` | An electric pump that pushes fuel to the engine. It gives fuel pressure for starting; once the engine runs, an engine-driven pump takes over. |
| DE-ICE | `DE_ICE` | Removes or prevents ice on the wings and propeller when flying through freezing clouds. Ice makes wings work badly. |
| PITOT HEAT | `PITOT` | Heats the pitot tube, a small forward-facing tube under the wing that measures airspeed. If ice blocks it, the airspeed indicator lies. |
| COWL | `COWL` | Cowl flaps: little doors at the back of the engine cover (the cowling). Open lets more air through to cool the engine (on the ground and while climbing); closed keeps the engine warm and the airplane faster. The panel prints CLOSE above this switch, so up = cowl flaps closed, down = open. |
| PANEL | `PANEL` | Lights that make the instrument panel readable at night. |
| BEACON | `BEACON` | A flashing red light on the top or tail. Pilots switch it on just before starting the engine to warn people nearby: "this propeller is about to spin". |
| NAV | `NAV` | Navigation (position) lights: red on the left wingtip, green on the right wingtip, white on the tail. Other pilots can tell which way you are flying from the colors they see. |
| STROBE | `STROBE` | Very bright white flashes on the wingtips, so other airplanes see you. Usually on while on the runway and in the air. |
| TAXI | `TAXI` | A light pointed down and ahead, for driving around on the ground at night (moving on the ground is called taxiing). |
| LANDING | `LANDING` | A bright light pointed forward for takeoff and landing; also makes the airplane easier to spot. |
| Magneto knob OFF / R / L / BOTH/ALL / START (printed left to right) | `magneto`: `'OFF'`, `'R'`, `'L'`, `'BOTH'`, `'START'` | The ignition. A magneto is a small generator, turned by the engine itself, that makes the sparks for the spark plugs. Airplane engines have two (left and right) so one can fail safely. R or L runs on one magneto (pilots check each before flight; the engine slows down a little), BOTH is normal, START also turns the electric starter motor. Because magnetos need no battery, turning MASTER BAT off does **not** stop the engine: only OFF does. In most real airplanes the key springs back from START to BOTH; on this panel one reviewer reports the knob does **not** spring back, so your page should treat "still on START" as "starter still running". |
| Landing gear lever UP / DOWN | `gear`: `'up'`, `'down'` | Raises or lowers the wheels. Airplanes with retractable gear fold the wheels away in flight to fly faster. The handle is usually shaped like a little wheel so pilots can find it by touch. |
| Three gear lights (N, L, R) | `nose`, `left`, `right` | One light per wheel: nose wheel, left main wheel, right main wheel. The usual meaning: **green** = that wheel is down and locked (safe to land), **red** = it is moving or not where the lever says (in transit or unsafe), **dark** = it is up and stowed. "Three green" is the phrase pilots say before landing. With no electricity the lights are dark too. |

## Try the demo

Open `index.html` through any web server (static files, relative paths):

```sh
python3 -m http.server 8000     # then open http://localhost:8000/
```

The page has a tiny pretend airplane, parked on jacks in a hangar so its gear can go up and down safely. Try it like a
pilot: MASTER BAT on (the gear lights go green: three wheels down and locked), FUEL PUMP on, magneto knob to START
(the starter cranks, the engine starts), then back to BOTH. Try L and R to see the engine slow down a little. Move the
gear lever up: the lights turn red while the wheels move, then go dark. Turn MASTER BAT off and the gear can't move
and the lights stay dark. A table explains every system in plain words.

Next to the panel picture is a **3D view** of the airplane, seen from the front left and a little above, so
everything is in one view: a simple single-engine, low-wing propeller airplane with retractable landing gear, built
from code for this demo (an original design, no copied model). It follows the same switches, so with a real panel
connected it follows the real switches:

- **Gear lever:** over the gear's three seconds of travel the gear doors open, the main wheels fold inward into the
  wings (they lie flat inside the wing, below its top skin) and the nose wheel folds back into the nose; the main
  doors close again behind them.
- **Magneto knob:** what the letters mean, in plain words: the engine has two separate ignition systems called
  magnetos, left (L) and right (R). Each one fires its own spark plug in every cylinder, so the engine keeps running
  if one fails. OFF: both off (the engine stops). R or L: only that one works; pilots use this before flight to test
  each one (the demo engine runs about 75 rpm slower on one). BOTH: normal flying. START: turns the starter motor. On
  most airplanes the key springs back to BOTH when released; this panel's knob may stay on START, so turn it back to
  BOTH yourself. The page says the same under the panel picture ("What do the knob's OFF, R, L, BOTH and START
  mean?") and in the word list. In the 3D view, START cranks the propeller slowly; once the engine runs, the propeller turns into a blurred disc
  with yellow tips. OFF stops it.
- **Lights:** NAV lights the red left wingtip, green right wingtip and white tail light, and casts a soft red glow on
  the floor under the left wingtip, green under the right and a faint white one behind the tail, so you can tell
  they are on (very faint in daylight); BEACON flashes red on top of
  the tail; STROBE flashes white on the wingtips and tail; LANDING (in the left wing) shines a narrow, bright beam
  far ahead; TAXI (on the nose gear leg) a wider, dimmer pool of light on the floor just ahead of the nose wheel,
  and it folds away with the gear; PANEL lights the cabin (seen through the clear canopy: two front seats, a rear
  bench, the instrument panel and yokes) with warm light.
- **AVIONICS MASTER:** the radio stack's displays glow red and spill a little red light onto the seats.
- **PITOT HEAT:** the pitot tube under the left wing glows orange with heat shimmer.
- **DE-ICE:** the wing and tail leading edges and the propeller roots glow blue, and the windshield turns blue-ish.
- **COWL:** two cowl flaps on the lower back edge of the engine cover swing out about 34 degrees (open) or close flush.
- **MASTER BAT, MASTER ALT, FUEL PUMP:** a small dashboard in the bottom-right corner of the view: BAT (a volts
  gauge and a BAT ON lamp), ALT (an ammeter, plus a CHARGING lamp, or NO CHARGE in amber when the alternator is on
  but the engine is stopped) and FUEL PUMP (a fuel pressure gauge and a PUMP ON lamp). It is electric, so it goes
  dark without MASTER BAT.

There are no labels over the picture; the list under the view names every part and what it is doing. Lights need
MASTER BAT, like everything electric. The view has one fixed look: the default paint (white with red and navy
stripes) in a dim hangar, where the lights show best. Other paint schemes and a daylight background are code-only
options (`view3d.setLivery()`, `view3d.setMode('day')`, and the skin contract below). A browser without WebGL shows a
one-line note and the word list instead. The 3D view uses [three.js](https://threejs.org/) (MIT license, copied unchanged into
`demo/vendor/three.module.min.js`, release r170, with its license in `demo/vendor/three-LICENSE`); there is still no
build step. The library itself (`src/`) has no dependencies.

### The 3D airplane's paint (skin contract)

The airplane is Needle (working name) from the [AvioWeave Hangar](https://github.com/avioweave/hangar)
package, which holds AvioWeave's own 3D models for anyone's three.js games (three levels of detail, doors, control
surfaces, every light; its README has the full API). This demo shows its most detailed level. The package is a
development dependency (`github:avioweave/hangar#v0.1.0`); because the demo has no build step,
`npm run sync-hangar` copies the installed package into `demo/vendor/avioweave-hangar/` (with a `VERSION.md`), and
`test/hangar-sync.test.mjs` fails if that copy differs from the installed package, so the AvioWeave demos stay in
step. To update: bump the tag in `package.json`, `npm install`, `npm run sync-hangar`, commit.
`buildRetractablePlane({ registration, pattern, colors, paint })` builds it. Its paint follows the same skin
contract as a sister project's airplane, so the two can share skins:

- `colors` = `{ base, primary, accent }` as `0xRRGGBB` numbers (or CSS colors). Six palettes: red and navy (the
  default), blue and gold, teal and ochre, brown and harvest gold, green and copper, charcoal and orange
  (`LIVERY_PALETTES`).
- `pattern` = `'stripes'` (default), `'swoosh'`, `'two-tone'`, `'ribbon'` or `'chevron'`.
- `registration`: a made-up 5-character mark, default NAVIO, a nod to the AvioWeave family. It can't be a real US
  registration: a US mark needs a digit 1-9 right after the N.
- The fuselage paint is one side-view texture, a 1024x256 canvas: u = 0 just behind the spinner to 1 at the tail
  end, v = 0 at the keel to 1 at the top of the body's cross-section at that point. Every fuselage vertex gets its uv
  from its rest position this way, so any texture drawn in that convention fits; both sides use it (the right side
  shows it mirrored). Pass your own as `paint` (a texture or a canvas), or let `drawPaint` draw the pattern.
- Wingtips, elevator and rudder take the primary color; swoosh also paints the fin; swoosh and two-tone paint the
  spinner (the others leave it polished metal). The registration marks sit on both sides of the tail section between
  the wing and the stabilizer, reading left to right from either side, in the darkest livery color that contrasts
  with the base (brightness difference over 0.45, else navy `0x1d2a58`).
A picture of each panel on the page mirrors its switches and its gear lights, laid out like the real panel (see
"What it looks like" above): BOTH/ALL underlined, the three gear lights inside a triangle with cut-off tips, a line
from the words LANDING GEAR down to it, and a line on the right joining GEAR UP to the lever.

Every picture can be clicked or dragged: click a switch, a word around the magneto knob or the top or bottom half of
the gear lever; drag the knob around or the lever up and down. On a real panel's picture this works the pretend
airplane directly (a web page can't move the real switches) and the picture shows the on-screen setting; as soon as
you move that control on the real panel, the panel wins again.

Under each panel's picture a line says what the gear lights show and why (the pretend airplane lights them only
with **MASTER BAT on**: green = wheel down and locked, red = moving, dark = wheel up or no electricity) and what was
last sent to the panel, accepted or with the browser's error text. Until a real panel has reported its switches the
picture shows “?”, a yellow line above it says "Flip any switch once and the picture will match the panel", and the
page leaves the panel's gear lights exactly as they are (it writes nothing to them); after the first flip the line
goes away and the lights follow the airplane.

**Gear light lab** (fold-out under each panel): for finding out what a real panel accepts.
- *Send these bytes*: choose feature report or output report, the report id and the number of bytes (the library's
  choice from the descriptor is preselected), type any hex values, or click a bit button (N/L/R green, N/L/R red,
  bits 6 and 7) to toggle that bit of byte 1 and send. **All off** sends zeros; **Back to airplane** hands the lights
  back to the pretend airplane. "Last write" shows the exact call and the answer for every attempt.
- **Try all ways**: tries feature report id 0 with 1 and 2 bytes, output report id 0 with 1 and 2 bytes (and the
  descriptor's own choice), one every 1.5 s, lists OK or the exact error for each, then keeps sending the first one
  that worked.
- *Step one byte*: walk one byte through a range of values (by hand or once a second).
- *What the panel accepts*: **Ask the panel** prints the report descriptor field by field (bits, count x size,
  data or padding, usages), **Read back** asks the panel for its feature report and shows the bytes in hex,
  **Library log** shows the library's recent log (every write with its result), and **Copy report** copies all of
  it to the clipboard to paste into a message.

Without a panel the page shows a **pretend panel** you can click. Add `?mock=1` to the address for two pretend panels
behind the Connect button (`&panels=3` for three; `&read=0` makes them not answer the start-up question, see below;
`&asreal=1` makes their pictures behave like a real panel's; `&fail=1` makes every gear light write fail and
`&fail=feature` only feature reports): the same code path as real panels.

## Install

The package name is **`@avioweave/switch-panel`**. It is plain ES modules with no build step, so you can
also copy the `src/` folder into your project, or install straight from GitHub (it is not on the npm registry yet):

```sh
npm install github:avioweave/switch-panel
```

```js
import { SwitchPanels } from '@avioweave/switch-panel';
```

## Connect, read the switches, light the gear

```js
import { SwitchPanels } from './src/index.js';

const panels = new SwitchPanels();
panels.addEventListener('connect', (e) => {
  const panel = e.detail.panel;
  panel.addEventListener('switch', (e) => console.log(e.detail.control, e.detail.on));   // 'BAT', true
  panel.addEventListener('magneto', (e) => console.log(e.detail.position));             // 'BOTH'
  panel.addEventListener('gear', (e) => {                                                // 'up' | 'down'
    panel.setGearLights(e.detail.position === 'down' ? 'green' : 'off');
  });
  panel.setGearLights({ nose: 'green', left: 'red', right: 'off' });
});
connectButton.onclick = () => panels.connect();    // browsers only show a chooser after a click
panels.reconnect();                                // next visit: reopens allowed panels, no clicks at all
```

## API in short

- `new SwitchPanels(options)`: finds panels. Options: `reverseGear` (swap the lever's up/down), `readOnOpen` (default
  `false`, see below), `firstWriteDelayMs` (default 300: the first light write you ask for waits until this long after opening; the
  library itself writes nothing at open, so the panel's lights stay as they are until you set them),
  `writeTimeoutMs` (default 2000), `hid` (tests).
  - `connect()` → a `SwitchPanel` (shows the chooser; call it from a click)
  - `reconnect()` reopens every panel the site is already allowed to use (also happens by itself when an allowed
    panel is plugged back in)
  - `forget(panel)` / `forgetAll()` disconnect and drop the browser's permission, so the chooser shows again
  - `panels` lists the open panels; events `connect`, `disconnect`, `error`
  - `SwitchPanels.support()` → `{ hid, secure }`
- `SwitchPanel`: one physical panel.
  - `id` (`panel 1`, `panel 2` …) and `number`
  - `state` `{ switches: { BAT, ALT, AVIONICS, FUEL, DE_ICE, PITOT, COWL, PANEL, BEACON, NAV, STROBE, TAXI, LANDING },
    magneto, gear }`, and `known` (`false` until the panel has said where its switches are)
  - `setGearLights({ nose, left, right })` (lights not listed keep their color) or `setGearLights('green')` for all
    three; `setGearLight('left', 'red')`. Colors: `'off'`, `'green'`, `'red'`, `'yellow'` (green and red together).
    An unknown color is an error at once.
  - `clear()` (all lights off), `identify(ms = 3000)` (blinks the panel's number in yellow: panel 1 = nose light,
    panel 2 = nose and left, panel 3 and up = all three), `readState()` (asks the panel; see below), `close()`,
    `forget()`
  - `stuck` (`true` after a light write got no answer; nothing more is sent) and `reconnect()` (closes and opens the
    device, then tries one light write; resolves with `lastWrite`)
  - `shown` `{ nose, left, right }` decoded from the last report the panel accepted, for on-page mirrors
  - `route` `{ how: 'feature' | 'output', reportId, bytes, from }`: how the gear lights are written, from the
    descriptor (also exported as `lightRoute(hidDevice)`)
  - for testers: `sendRaw(bytes, { how, reportId })` keeps sending exact bytes instead of the colors until
    `stopRaw()`; `tryWrite(bytes, { how, reportId })` makes one write now and resolves `{ ok, error, call, ms,
    noAnswer }`; `lastWrite` (bytes, how, report id, ok, error text, time) and `history` (the last 100 log lines with
    the time, including when each write started and ended, and the ones from before your `connect` listener existed)
  - events `switch` `{control, on, initial}`, `magneto` `{position, initial}`, `gear` `{position, initial}`,
    `input` (every raw report), `disconnect`, `error` (the same failure is reported once, not on every retry), `log`,
    `stuck` `{message}` (a light write got no answer)
  - `userData`: free space for your app
- Calling `setGearLights()` every frame is fine: one report travels at a time, the newest value wins, and a report
  identical to the last one is not sent again.

### You decide how the gear lights look

The library doesn't give the lights any meaning. Your program sets each of the three lights (N, L, R) to green, red,
yellow (green and red together) or off, whenever it likes:

```js
panel.setGearLights({ nose: 'green', left: 'green', right: 'green' });   // all three at once
panel.setGearLight('left', 'red');                                       // one light; the others keep their color
panel.setGearLights('yellow');                                           // all three the same color
panel.clear();                                                           // all off
```

- The demo copies a common real-world scheme: three green = each wheel down and locked, red = the gear is moving or
  not where the lever says, all off = gear up (or no electricity).
- Because each light is separate, you can copy other airplanes. For example, an airplane with a single gear light
  can use only the nose light and show just yellow (amber) and green on it; some airplanes use amber for "gear up" or
  "gear moving". Or make your own signals, such as a warning color or a blink pattern (call `setGearLights` from a
  timer; repeated identical calls cost nothing).
- The demo blinks yellow only for **Identify**: with more than one switch panel connected, `panel.identify()` blinks
  that panel's number (panel 1 = the nose light, panel 2 = nose and left, panel 3 and up = all three) so you can tell
  which real panel goes with which card on the page.

### When the panel stops answering

Chrome handles one request per HID device at a time. If a light write never finishes, every later write (and any
request for the feature report) waits behind it, and the library's 2-second time limit only stops *waiting*: Chrome's
request is still pending. So after a write gets no answer the library stops sending, sets `panel.stuck`, fires
`stuck` and logs it. The demo's card then says "The panel stopped answering. Unplug it and plug it back in, then click
Reconnect." and shows a **Reconnect** button (`panel.reconnect()`: close, open, wait 300 ms, one light write).

What the library does about it (with these, the gear lights work on the real panel, see "Seen on a real panel"):
- It never asks the panel for its feature report by itself (`readOnOpen` is `false`): on the real panel that request
  failed and every light write after it hung until a replug.
- It writes nothing to the gear lights at open; the first write happens when your app calls `setGearLights()` (or
  `identify()`), and not before 300 ms after opening (an early version's write sent right at open never finished).
  The demo calls it only after the panel's first report, so a refresh leaves the lights as they were.
- One write at a time, exactly the descriptor's size: 1 byte, bits 6-7 always 0.
- `createMockSwitchPanels(n, opts)`: pretend panels for tests (`flip`, `setMagneto`, `setGear`, `raw`, `isOn`,
  `shown`, `reports`, `unplug`, `plugIn`, and `pickNext` on the bus).
- Pure helpers from `protocol.js`: `decodeInput`, `looksLikeInput`, `buildReport`, `decodeReport`.

### Why the picture shows ? until you flip a switch

- The panel sends its switch report only when something changes. Each report carries all 13 switches, the magneto
  knob and the gear lever, so one flip of any switch fills in everything.
- A web page cannot ask the panel for its current positions:
  - The only report the page may read (the feature report) is the 1-byte gear-light setting, not the switches.
    Trying to read it at connect got no answer and jammed later gear-light writes, so the library never does it.
  - USB has a "send your current input report" request (HID GET_REPORT for an input report), but WebHID does not
    expose it to web pages.
  - WebUSB can't be used for this either, because Chrome blocks HID-class devices.
  - A native program might be able to send that request, but nobody has checked whether this panel answers it.
- Because of this, the demo shows “?” and the hint "Flip any switch once and the picture will match the panel" until
  the first report arrives, and it leaves the gear lights untouched at connect.

### Where the switches are when you connect

Toggle switches stay where they were left, so the page needs to know their positions before anyone touches them.
The panel sends a report only when something moves, but every report carries every switch. Two things happen:

1. `panel.known` stays `false` until the first touch: flip any switch once and everything is known (seen on the real
   panel: it sends nothing at open or on a page refresh, and one flip syncs everything). The demo says so on the
   panel's card, shows “?” until then, and doesn't touch the gear lights until it knows where the lever is.
2. Only with `readOnOpen: true` (off by default, see "When the panel stops answering"): right after the `connect`
   event the library asks the panel for its feature report (`readState()`). saitek-plugin-xplane documents that this
   returns the same three switch bytes. The answer is used only if it looks exactly like a switch report (one magneto
   position, one gear position, unused bits clear). On a real panel the request failed and the light writes after it
   hung, so it stays off; the demo's pretend panels still answer it.

Either way, the first report fires every `switch` event once, plus `magneto` and `gear`, with `initial: true`, so
the same listeners that handle flips also learn the starting positions.

### More than one panel

Every panel is its own `SwitchPanel` with its own lights and events, so several panels work at once (one `connect()`
click per panel). There is no pairing step: everything on this panel is one HID device, so one pick in the chooser is
one complete panel.

WebHID gives no serial number, and Chrome lists every switch panel under the same name. So panels are numbered in the
order they open (`panel 1`, `panel 2`, the lowest free number), and `panel.identify()` blinks that number on the
panel's own gear lights for three seconds. After a reload the browser may hand them back in another order; press
Identify again. Picking a panel that is already connected gives a plain "already connected, pick the other one"
error. (In the demo, every connected panel drives the same pretend airplane, so the last switch moved wins.)

## Browser support

| Browser | Switch panel (WebHID) |
| --- | --- |
| Chrome, Edge (desktop) | yes |
| Opera and other Chromium browsers | usually |
| Firefox, Safari | no (the demo's pretend panel still works) |

WebHID needs a **secure context**: `https://…` or `http://localhost`, and a click the first time (the browser asks
which device to allow). Chrome hides HID devices whose collections it protects (keyboards, mice, security keys);
whether it lists this panel has not been checked on real hardware. rDybing's USB listing shows Linux handling the
panel with its standard `usbhid` driver, which is a good sign.

### macOS

Nothing should need installing: the panel is a standard HID device, which WebHID reads through macOS's own HID
driver. Quit any other program that drives the panel first. (First real test: Chrome listed and connected the
panel with nothing installed.)

### Windows

The panel is a standard HID device, so WebHID should reach it alongside or without the Logitech software. If the
vendor software is running and keeps setting the gear lights, quit it. (Not yet confirmed on real hardware.)

### Linux

Your user needs permission to open the device. A udev rule, for example `/etc/udev/rules.d/70-switch-panel.rules`:

```
KERNEL=="hidraw*", ATTRS{idVendor}=="06a3", ATTRS{idProduct}=="0d67", MODE="0660", TAG+="uaccess"
```

then `sudo udevadm control --reload` and replug the panel.

## If something looks wrong

- Gear lever reads backwards: `new SwitchPanels({ reverseGear: true })`.
- The picture shows "?" until you flip a switch: the panel did not answer the start-up question (see above). Flip any
  switch once. If it never answers, that is useful to report.
- The COWL switch: the panel prints CLOSE above it, so `COWL: true` (up) means cowl flaps closed. If your app wants
  "open", use `!state.switches.COWL`.
- Listen to the `input` event to see every raw report while testing.

## How it works (protocol)

The panel is one USB HID device, vendor `0x06A3`, product `0x0D67`, report id 0 throughout. It has a single
interrupt IN endpoint and no OUT endpoint (rDybing's USB listing), which is why the gear lights are set with a
control request (a HID feature report) rather than an output report.

**Input report** (panel → computer), 3 bytes. A bit is 1 while the switch is up (on) or the knob/lever is in that
position.

| Byte | Bit (mask) | Control | Sources |
| --- | --- | --- | --- |
| 0 | 0 (`0x01`) | MASTER BAT | fpanels, xplane |
| 0 | 1 (`0x02`) | MASTER ALT | fpanels, xplane |
| 0 | 2 (`0x04`) | AVIONICS MASTER | fpanels, xplane |
| 0 | 3 (`0x08`) | FUEL PUMP | fpanels, xplane |
| 0 | 4 (`0x10`) | DE-ICE | fpanels, xplane |
| 0 | 5 (`0x20`) | PITOT HEAT | fpanels, xplane |
| 0 | 6 (`0x40`) | COWL (xplane: "COWL CLOSE") | fpanels, xplane |
| 0 | 7 (`0x80`) | PANEL lights | fpanels, xplane |
| 1 | 0 (`0x01`) | BEACON | fpanels, xplane |
| 1 | 1 (`0x02`) | NAV lights | fpanels, xplane |
| 1 | 2 (`0x04`) | STROBE | fpanels, xplane |
| 1 | 3 (`0x08`) | TAXI light | fpanels, xplane |
| 1 | 4 (`0x10`) | LANDING light | fpanels, xplane |
| 1 | 5 (`0x20`) | magneto OFF | fpanels, xplane |
| 1 | 6 (`0x40`) | magneto R | fpanels, xplane; matches the printed order OFF, R, L (seen on a real panel) |
| 1 | 7 (`0x80`) | magneto L | fpanels, xplane; matches the printed order OFF, R, L (seen on a real panel) |
| 2 | 0 (`0x01`) | magneto BOTH (xplane: "BOTH/ALL") | fpanels, xplane |
| 2 | 1 (`0x02`) | magneto START | fpanels, xplane |
| 2 | 2 (`0x04`) | gear lever UP | fpanels, xplane main table (its second table says DOWN) |
| 2 | 3 (`0x08`) | gear lever DOWN | fpanels, xplane main table (its second table says UP) |
| 2 | 4-7 | not used | fpanels, xplane |

"xplane" = saitek-plugin-xplane's `panel_info.txt`. Each switch flip or knob click sends one report (xplane), and
every report carries every control.

**Feature report** (computer → panel; HID SET_REPORT, type feature, report id 0), 1 byte:

| Bit (mask) | Light | Sources |
| --- | --- | --- |
| 0 (`0x01`) | nose, green | fpanels, xplane; seen on a real panel (`07` = all three green) |
| 1 (`0x02`) | left, green | fpanels, xplane; seen on a real panel |
| 2 (`0x04`) | right, green | fpanels, xplane; seen on a real panel |
| 3 (`0x08`) | nose, red | fpanels, xplane; seen on a real panel (lab bit button, and during gear travel) |
| 4 (`0x10`) | left, red | fpanels, xplane; seen on a real panel during gear travel |
| 5 (`0x20`) | right, red | fpanels, xplane; seen on a real panel during gear travel |
| 6-7 | not used | fpanels; the real panel's descriptor calls them padding |

Green and red together (for example `0x09` for the nose) look yellow (fpanels; seen on a real panel) or orange
(xplane). In WebHID the
write is `device.sendFeatureReport(0, oneByte)` per the sources. The library sizes the write from the panel's own HID
report descriptor (`HIDDevice.collections`, nested collections too; see `panel.route`): it uses the declared feature
report's **report id** and its size (item bits rounded up to whole bytes, padded with zeros). If the descriptor
declares no feature report but an output report, it uses `sendReport` with that report's id and size instead and
says so in its log. Only with no descriptor at all does it fall back to report id 0, 1 byte. On the real panel the
descriptor declares a 1-byte feature report with report id 0 (see "What the panel says about itself"), so the
library sends exactly that, and the pretend panels answer with the same descriptor.

### Seen on a real panel: the gear lights

Model JU0023, macOS + Chrome, plugged in through a USB-C hub, library version 0.2.0:

- The panel sends nothing when it opens or when the page is refreshed: every switch stays “?” until a switch moves.
  One flip of any switch reports everything at once (all 13 switches, the magneto knob and the gear lever), because
  every report carries all 20 bits. So the page asks for nothing and writes nothing at connect: an earlier version
  wrote "all gear lights off" about 0.4 s after open, which turned the lights off on every refresh before the page
  knew where the gear lever was. Now the lights stay as they were until the first report.
- The gear lights work with `sendFeatureReport(0, [lights])`, one byte, the descriptor's own form: green once the
  page knows the gear is down; gear up: red while it travels, then off; gear down: red, then green when done. N green and N red
  together show yellow.
- The gear lever direction is right: lowering the lever reads as gear down (the lights go red, then green) and
  raising it reads as gear up (red, then off). Bit `0x04` = UP and `0x08` = DOWN, as fpanels says; no `reverseGear`.
- Identify works: panel 1's nose light blinks yellow (green and red together) for about 3 seconds.
- The lights are very bright. There is no brightness control: the feature report holds only the six on/off bits.
- "Try all ways" on a fresh connection with byte `07`: `sendFeatureReport(0, [07])` (1 byte) was accepted in 3 ms.
  Feature reports `[07 00]` and `[00 07]` (2 bytes) and `sendReport(0, [07])` and `sendReport(0, [07 00])` were each
  refused at once with `NotAllowedError`. Those refused writes did not stall the panel; later writes kept working.
- Asking for the feature report (`receiveFeatureReport(0)`, the lab's Read back) failed with "Failed to receive the
  feature report." and made every later light write stop answering until the panel was unplugged and plugged back
  in. That is the only thing seen to stall it, and why the library never reads the feature report by itself.
- Earlier versions asked for the feature report right after connecting and wrote the first light byte right at
  open; that is what made the lights look broken in the first tests.

**Get feature** (panel → computer, on request): xplane's table says it returns the three input bytes above. The
library asks only when told to (`readOnOpen: true` or `readState()`), uses the answer only behind the check described
in "Where the switches are when you connect", and drops a leading `0x00` report id if one comes back. On a real panel
the request failed ("Failed to receive the feature report.").

### What the panel says about itself (seen on a real panel)

Chrome's view of the panel's HID report descriptor ("Ask the panel" in the gear light lab):

```
Saitek Pro Flight Switch Panel  vendor 0x06a3 product 0x0d67
collection: usage page 0x0001, usage 0x0000
  in (panel -> computer): report id 0, 3 bytes
    bits 0-19: 20x1 bits, data, usages 0x00090001-0x00090014
    bits 20-23: 4x1 bits, PADDING (constant), no usage
  feature (both ways): report id 0, 1 bytes
    bits 0-5: 6x1 bits, data, usages 0xff000001-0xff000006
    bits 6-7: 1x2 bits, PADDING (constant), no usage
```

In plain words: the panel sends 3 bytes holding 20 on/off fields (13 switches, 5 magneto positions, 2 gear lever
positions, matching the sources' bit table) and 4 padding bits; it takes 1 byte back: 6 on/off fields (in a
vendor-defined usage page, so the descriptor doesn't name them; the sources say they are the green and red lamps of
N, L and R) and 2 padding bits. So the library writes the gear lights as `sendFeatureReport(0, 1 byte)` with bits 6-7
always 0, as the sources said. The pretend panel answers with this same descriptor.

### Where the sources agree and where they don't

- The 13 switch bits, the five magneto bits, the six light bits and the one-byte light report: fpanels and
  saitek-plugin-xplane agree.
- **Gear lever bits:** fpanels and the main "Read" table of saitek-plugin-xplane say `0x04` = UP, `0x08` = DOWN. A
  second ("Get Feature") table in the same xplane file lists them the other way round. We follow the two that agree,
  and the real panel matches them (seen on a real panel: lever down reads `'down'`, lever up reads `'up'`);
  `reverseGear` swaps it if another panel ever differs.
- **COWL meaning:** xplane names the bit "COWL CLOSE" and the user manual's diagram prints CLOSE above the switch, so
  up = cowl flaps closed; fpanels only says "COWL". The library reports the bit as it is (`COWL: true` = switch up).
- **Magneto R and L:** fpanels and xplane both list `0x40` = R and `0x80` = L. The real panel prints OFF, R, L,
  BOTH/ALL, START from left to right (seen on a real panel), the same order as the bits.
- **Yellow or orange:** just a name for green + red together.
- **START springs back?** Not in any protocol source. One Amazon reviewer of the PZ55 says the knob does not spring
  back from START; the library simply reports START for as long as the knob is there.
- **What reads the input:** fpanels calls it a "bulk read on endpoint 1"; rDybing's USB listing shows it is an
  interrupt endpoint. For WebHID that makes no difference (Chrome reads it as HID input reports).

### Not confirmed yet (needs the real panel)

- Whether `receiveFeatureReport(0)` ever returns the switch positions (on the real panel it failed and stalled the
  light writes, so the library doesn't ask).
- Whether the panel sends a report by itself when it is opened (the library does not rely on it).
- Logitech's spec-page model number for this panel (the tested panel's label says JU0023).

### Sources

Reimplemented from the documented behavior below; no code was copied from any of them. Read on 2026-12-27. White
room: we read only public documentation (README files, protocol notes, product pages, the user manual). We did not
read any GPL code, and we did not decompile, sniff or otherwise reverse engineer Logitech's software or drivers.

- Björn Andersson (bjanders), **fpanels** ([GitHub](https://github.com/bjanders/fpanels), MIT): `README.adoc`, "Flight
  switch panel" section (the USB id, the switch bits, the one-byte gear light message, yellow when both are on).
- Joseph D Poirier, **saitek-plugin-xplane** ([GitHub](https://github.com/saitek-xplane/saitek-plugin-xplane),
  BSD-3-Clause): `panel_info.txt`, "SwitchPanel" section (switch bits with full names, one report per change, the Get
  Feature and Set Feature tables).
- Roy Dybing (rDybing), **switchPanel** ([GitHub](https://github.com/rDybing/switchPanel), MIT): `README.md` USB listing
  (one HID interface, one interrupt IN endpoint, no OUT endpoint, product string "Saitek Pro Flight Switch Panel").
- The Linux USB ID Repository (`usb.ids`, via [rxtx.org](https://rxtx.org/device/06a3-0d67-pro-flight-switch-panel)):
  `06a3:0d67 Pro Flight Switch Panel`.
- Logitech G's [Flight Switch Panel product page](https://logitechg.com/en-us/product/flight-sim-switch-panel) (what
  the magneto positions do) and retailer listings for the part number 945-000012.
- Saitek, **Pro Flight Switch Panel user manual** (PDF, [retailer copy](https://doi-product-assets.s3.amazonaws.com/pub/User-Manual/1036281226.pdf)),
  page 4 diagram: the layout described in "What it looks like", the printed words (CLOSE over COWL, BOTH/ALL, GEAR
  UP / GEAR DOWN) and the N / L / R light triangle. Described in our own words; no image was copied.
- An Amazon customer review of the Saitek PZ55 (the START position does not spring back). One person's report.
- Chrome for Developers, [Connecting to uncommon HID devices](https://developer.chrome.com/docs/capabilities/hid)
  (WebHID, feature reports, protected collections).

## Hardware test script

For the first time the panel meets this library (Chrome on a Mac, panel plugged straight into the computer, no other
flight software running). Each step says what you should see; if a step goes differently, write down the step number
and what you saw.

1. Serve the folder (`python3 -m http.server 8000`) and open `http://localhost:8000/`. You see the pretend panel and
   a yellow **Connect panel** button.
2. Click **Connect panel**. Chrome's chooser lists the switch panel. Pick it and click Connect. A card "Switch panel
   'panel 1'" appears and the pretend panel disappears. (If the panel is not listed, stop here and report it.)
3. Look at the card's picture before touching anything. It shows "?" with "Flip any switch once…" (the page no
   longer asks the panel where its switches are, see "When the panel stops answering").
4. Flip MASTER BAT up. The picture's MASTER BAT goes to ON and every other switch, the knob and the lever match the
   real panel. The three real gear lights turn green if the lever is down (confirmed on the real panel).
5. Flip each of the other 12 switches up and down once. Each one moves in the picture and appears in the Switch log.
   Write down any switch that moves the wrong picture switch.
6. Turn the magneto knob through OFF, R, L, BOTH, START (the order printed on the panel) and back. The picture's pointer follows. Note whether the
   real knob springs back from START by itself.
7. Move the gear lever up. In the picture the lever goes up; the real lights turn red for about 3 seconds, then go
   dark. Move it down: red, then three green (confirmed on the real panel, lever direction included). If the
   picture's lever goes the opposite way, note it (the fix is `reverseGear`).
8. Flip MASTER BAT off. The real gear lights go dark. Move the lever: the lights stay dark. Flip MASTER BAT on: the
   gear catches up (red, then green or dark).
9. Click **Identify**. The real nose light blinks yellow (green and red together; confirmed on the real panel)
   for 3 seconds, then the lights go back to what they were.
10. Reload the page. The panel reconnects without a click; check step 3's question again.
11. Click **Disconnect & forget**. The card disappears; clicking Connect panel shows the chooser again.
12. Optional: open the browser console and run `demo.panels.panels[0]` after connecting; `known` and `route`
    are interesting to report.
13. Click NAV. on the card's picture. The picture's NAV switch goes up and the pretend airplane's nav lights come on,
    but the real switch stays where it is. Now flip the real NAV switch up and down: the picture follows the real
    switch again.
14. If the card ever says the panel stopped answering: unplug it, plug it back in and click **Reconnect**. The
    **Gear light lab** has **Send once now** (one single write; it says OK, the error, or no answer) and **Try all
    ways** (the 1-byte feature report is the descriptor's form; the other forms are only for comparison and are
    refused). Avoid **Read back**: on the real panel it stopped the lights until a replug.

## Tests

```sh
npm test                                  # = node --test test/: library against the mock panels, demo dashboard state, no browser
node test/browser-demo.mjs URL [shotsdir]  # demo page with Playwright: clicks and drags the pictures, checks the
                                          # 3D view (SwiftShader WebGL: real pixels for the cabin lights, taxi
                                          # light and cowl flaps), stowed gear inside the wings, the dashboard,
                                          # paint, layout at 1440x760,
                                          # 1280x700 and phone width
```

## License

MIT, see [LICENSE](LICENSE). The demo includes three.js (r170, MIT license, Copyright 2010-2024 three.js authors),
unchanged, in `demo/vendor/` with its license file.
