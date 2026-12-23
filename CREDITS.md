# Credits, Licenses & Attribution (`CREDITS.md`)

## Open-Source Dependencies

| Package | License | Purpose |
|---|---|---|
| [React](https://react.dev/) (`react`, `react-dom`) | MIT | Component UI runtime |
| [Vite](https://vite.dev/) (`vite`, `@vitejs/plugin-react`) | MIT | Bundler & local preview server |
| [TypeScript](https://www.typescriptlang.org/) | Apache-2.0 | Strict static typing |
| [Vitest](https://vitest.dev/) | MIT | Unit testing framework |
| [lucide-react](https://lucide.dev/) | ISC | Locally bundled SVG icon library |
| [Leaflet](https://leafletjs.com/) (`leaflet`, `@types/leaflet`) | BSD-2-Clause | Locally bundled interactive map library |
| [FastAPI](https://fastapi.tiangolo.com/) *(optional runtime)* | MIT | Hardened REST API backend (`backend/main.py`) |
| [Pydantic v2](https://docs.pydantic.dev/) *(optional runtime)* | MIT | Strict schema validation (`backend/schemas.py`) |
| [Uvicorn](https://www.uvicorn.org/) *(optional runtime)* | BSD-3-Clause | ASGI server |
| [pytest](https://docs.pytest.org/) & [httpx](https://www.python-httpx.org/) *(optional)* | MIT / BSD-3-Clause | Backend integration tests |

## Map Data Attribution

- Street map tiles in the **Fleet Safety Dashboard** (`/?view=dashboard`) are loaded when online from **OpenStreetMap** (`https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`) with attribution: **`© OpenStreetMap contributors`** (ODbL 1.0).
- When offline, Leaflet retains locally bundled assets and renders the cached vector k-anonymous grid cells and dashed Madhapur pilot boundary without breaking the page.

## Zero External CDN & Offline Guarantees

- **Zero Google Fonts:** Uses the OS native system font stack (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`) with `font-variant-numeric: tabular-nums`.
- **Zero CDN scripts or stylesheets:** React, icons (`lucide-react`), Leaflet JS/CSS, SVG charts, and app icons (`icon-192.svg`, `icon-192.png`, `icon-512.png`) are bundled directly into `dist/`.
- **Service Worker (`public/sw.js`):** Caches the full app shell and `/simulated-hotspots.json` for offline startup and offline Web Speech API hotspot cues.
- **Zero external analytics, trackers, or ad SDKs.**

## Pilot Zone Reference

- **Hyderabad, Madhapur** (`17.4483, 78.3915`) corridor anchor names in `backend/seed_simulated.py` (`Ayyappa Society Junction`, `Durgam Cheruvu Approach`, `HITEC City Cyber Towers`, `Inorbit Mall Rd Curve`) are used strictly to place **synthetic `SIMULATED` demo data** — they do not represent real traffic incident statistics.
