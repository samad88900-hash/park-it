# Park It — Free 3D City Driving Simulator

A free, offline-friendly 3D city driving and parking game built with plain HTML, CSS, JavaScript and a locally vendored copy of Three.js (MIT). No paid API, no CDN at runtime, no account, no ads. Inspired by arcade driving games such as DR Driving, with original procedural art and code.

## Play

Open `index.html` in a browser, or serve the folder:

```bash
npx serve .
```

Then open the shown local URL. Press **Drive** or just tap `W` / `↑` or `▲` to start.

## Controls

- `W` / `↑` — gas
- `S` / `↓` — brake, then reverse
- `A` / `←` — steer left
- `D` / `→` — steer right
- `Space` — handbrake
- `C` — toggle chase / top camera
- `R` — restart mission

Touch buttons are shown below the canvas on mobile.

## Missions

1. **Bay Park** — reach the green bay and stop cleanly.
2. **City Delivery** — collect at gold, drop at green.
3. **Taxi Run** — pick up the fare and drop it at the hotel in traffic.
4. **City Sprint** — clear four checkpoints fast.

## Features

- Procedural city: roads, lanes, intersections, traffic lights, buildings, windows and sidewalks
- Live traffic with lane discipline, red-light stops and collision avoidance
- Four missions with pickup / drop-off and checkpoint routing
- Sculpted car bodies, turning wheels, brake lights, body roll and engine hum
- Collision damage, parking sensors, timer, stars and local best score
- Chase camera with speed FOV plus top-down camera
- Light-first UI with optional dark mode
- PWA manifest and service worker for offline use
- English-first, ready for more languages later
- Worldwide-friendly: no region-specific branding, no paid services

## Tech

- `index.html` — markup
- `style.css` — light/dark UI
- `game.js` — city, traffic AI, missions, physics, 3D rendering, audio, storage
- `three.min.js` — local Three.js r128 (MIT), no runtime CDN
- `sw.js` — offline cache (`park-it-v6`)
- `manifest.webmanifest` + `icon.svg` — PWA shell

Free stack only: browser APIs, localStorage, WebAudio, Netlify/any static host.
