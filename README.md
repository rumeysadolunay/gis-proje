# Istanbul Urban Greening

**Assessing Urban Heat Patterns and Identifying Priorities for Urban Greening**
*Kentsel Isı Örüntülerinin İncelenmesi ve Yeşillendirme Önceliklerinin Belirlenmesi*

Interactive Web GIS and MCDA-based Spatial Decision Support System for Istanbul's 39 districts.
It visualises completed QGIS / Google Earth Engine analyses and computes urban greening priority
scores in the browser. It does **not** repeat any spatial analysis.

## Features

- Map-centred dashboard (Leaflet). It opens straight into the map and has three sections: Interactive Map, Priority Analysis and Scenario Comparison.
- Layers: the original LST visualisation, Gi* heat hotspots, green space inventory, non-overlapping green space coverage, GHS-POP raster, district choropleths (population, vulnerable %, hotspot exposure %, park deficit %, green space per capita), 300 m park buffers and the dynamic priority map. Each layer has a toggle, an opacity slider and a legend.
- District panel showing the values of the completed database exactly as supplied.
- MCDA weighting: AHP (existing weights with an optional reference, or Saaty pairwise with eigenvector, λmax, CI and CR, where CR > 0.10 is rejected), CRITIC, Entropy and Equal weights. The detailed calculations open in expandable sections.
- WLC scores, five fixed classes ([0,0.2) … [0.8,1.0]), the Top 10 and all 39 ranked. Ties are broken by district name.
- Scenario comparison: two synchronised maps, weight bars, rank changes, score differences, common Top 10 entries and Spearman ρ (average ranks for ties).
- CSV and PDF export (the PDF includes the priority map and legend). The interface is in Turkish and English.

## Data (verified)

| Source | Notes |
|---|---|
| `source-data/veri.gpkg` | `ilcesinirlariveveritabani` (39 polygons, EPSG:4326, unique `district_id` 1–39, all required fields present, `norm_*` in 0–1, percentages 0–100), `anlamlısıcaknoktalar` (2,473), `yesil alanenvanter` (8,664), `buffer` (642), `yesilalancovarage` (1). The green layers are EPSG:4979 (WGS84 3D) and were treated as 4326. |
| `source-data/lstson.png` | 3507 × 2480 px, RGBA, 299.95 dpi, exported from QGIS 3.40. Fully opaque with a white background. |
| `source-data/ghspop.tif` | EPSG:3857, 1541 × 867 cells (160 × 133 m), float64, nodata −9999, persons per cell. |

### LST georeferencing

No world file was supplied and the QGIS project has no print layout. `scripts/register_lst.py` fits the PNG
footprint to the georeferenced rendered LST raster `lst2.tif` from the same project. The fit is best in **EPSG:32635**:
the x/y pixel-size ratio is 1.0005 and the footprint IoU is 0.995. EPSG:3857 (0.96) and EPSG:4326 (0.76) fit worse.
The pixel size is 67.72 m, which matches a 1:800 000 layout at 300 dpi. The result is written as a world file
(`public/data/lst/lstson_original.pgw` + `.prj`).

Files in `public/data/lst/`:
- `lstson_original.png` is a byte-identical copy of the original (SHA-256 is checked).
- `lstson_transparent_utm35n.png` has the original size and pixels. Only near-white page background (all channels ≥ 248) becomes transparent. The palette never reaches white because its lightest tone is pale yellow with blue ≈ 190.
- `lst_overlay_3857.png` is reprojected once to Web Mercator with nearest neighbour on a 1.5× finer grid, so no colours change and no smoothing is applied. Lossless PNG.

No numerical temperature legend is shown because the PNG carries no values.

### Parks ≥ 2 ha
The inventory has no area attribute, and buffer attributes are not unique keys, so eligible parks cannot be identified
from the attributes alone. They are therefore not shown as a separate layer. Their reach is shown by the 300 m buffer layer.

## Access control

`middleware.ts` (Vercel Routing Middleware) protects the whole deployment, including the data files, with a sign-in page and an HttpOnly session cookie that lasts 7 days. Sign out with the button in the header or at `/__auth/logout`.
Set `AUTH_USERNAME` and `AUTH_PASSWORD` under Vercel → Settings → Environment Variables to change the account, then redeploy. If these are not set, the built-in account is used. Only a hash of its password is stored in the code.
The middleware does not run under `npm run dev`, so local development stays open.

## Local development

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # MCDA tests (cross-checked against numpy)
npm run build      # static site in dist/
```

Re-create the web data (optional, Python 3.10+):

```bash
pip install geopandas pyogrio rasterio pillow numpy
python scripts/prepare_data.py
```

## Deployment (Vercel)

`vercel.json` already sets the Vite build (`npm run build`, output `dist`). In Vercel: *Import Project* → this repository → Deploy.
If the project was created earlier with the "Other" preset, `vercel.json` overrides it. You can also set Framework Preset = **Vite**,
Build Command = `npm run build` and Output Directory = `dist` under *Settings → Build & Deployment*.

Any static host works (GitHub Pages, Netlify). Upload the contents of `dist/`.

## Structure

```
scripts/        prepare_data.py, register_lst.py
source-data/    original inputs (unchanged)
public/data/    web copies (GeoJSON, LST/GHS-POP images, validation_report.json)
public/fonts/   Liberation Sans (SIL OFL) for Turkish characters in the PDF
src/mcda/       ahp, critic, entropy, equal, wlc, spearman
src/map/        MapView (Leaflet), layer definitions
src/components/ panels, ranking, comparison, legend
src/report/     CSV / PDF export
tests/          vitest tests
```

Basemaps: © OpenStreetMap contributors, © CARTO, Esri World Imagery.
