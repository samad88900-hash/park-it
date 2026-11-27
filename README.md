# Park It — Free Parking Simulator

A free, offline-friendly 2D car parking simulator built with plain HTML, CSS and JavaScript. No paid API, no external assets, no account.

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
- `R` — restart level

Touch buttons are shown below the canvas on mobile.

## Features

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
- `game.js` — physics, levels, rendering, audio, storage
- `sw.js` — offline cache (`park-it-v1`)
- `manifest.webmanifest` + `icon.svg` — PWA shell

Free stack only: browser APIs, localStorage, WebAudio, Netlify/any static host.
