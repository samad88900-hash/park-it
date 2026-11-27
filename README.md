# Park It — Free 3D Parking Simulator

A free, offline-friendly 3D car parking simulator built with plain HTML, CSS, JavaScript and a locally vendored copy of Three.js (MIT). No paid API, no CDN at runtime, no account.

## Play

Open `index.html` in a browser, or serve the folder:

```bash
npx serve .
```

Then open the shown local URL.

## Controls

- `W` / `↑` — gas
- `S` / `↓` — brake, then reverse
- `A` / `←` — steer left
- `D` / `→` — steer right
- `Space` — handbrake
- `C` — toggle chase / top camera
- `R` — restart level

Touch buttons are shown below the canvas on mobile.

## Features

- Real 3D scene: sculpted car bodies, turning wheels, brake lights, body roll, cones, walls, shadows and chase/top cameras
- Free WebAudio engine hum that rises with speed
- Three levels: straight bay, parallel park, tight garage
- Simple car physics with steering, reverse and handbrake
- Parking sensors with free WebAudio beeps
- Collision damage, timer, stars and local best score
- Light-first UI with optional dark mode
- PWA manifest and service worker for offline use
- English-first, ready for more languages later

## Tech

- `index.html` — markup
- `style.css` — light/dark UI
- `game.js` — physics, levels, 3D rendering, audio, storage
- `three.min.js` — local Three.js r128 (MIT), no runtime CDN
- `sw.js` — offline cache (`park-it-v4`)
- `manifest.webmanifest` + `icon.svg` — PWA shell

Free stack only: browser APIs, localStorage, WebAudio, Netlify/any static host.
