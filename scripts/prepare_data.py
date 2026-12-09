"""
Istanbul Urban Greening - web data preparation.

Converts the completed GIS outputs in ../source-data into web-ready copies in
../public/data. No spatial analysis is repeated and no attribute value is
changed: the script only re-projects visualisation copies, writes GeoJSON and
builds visualisation images.

Usage (from the repository root):
    pip install geopandas pyogrio rasterio pillow numpy
    python scripts/prepare_data.py
"""
from __future__ import annotations

import hashlib
import json
import shutil
from pathlib import Path

import geopandas as gpd
import numpy as np
import rasterio
from PIL import Image
from rasterio.transform import Affine
from rasterio.warp import Resampling, calculate_default_transform, reproject, transform_bounds

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "source-data"
OUT = ROOT / "public" / "data"
GPKG = SRC / "veri.gpkg"

# --------------------------------------------------------------------------
# LST PNG georeferencing (EPSG:32635, WGS 84 / UTM 35N).
# No world file was supplied and the QGIS project has no print layout, so the
# affine transform was derived by scripts/register_lst.py: the PNG footprint
# was fitted to the georeferenced rendered LST raster (lst2.tif, EPSG:3857)
# from the same QGIS project. The fit in UTM 35N gives equal x/y pixel sizes
# (ratio 1.0005) and an intersection-over-union of 0.995 between the PNG and
# raster footprints; EPSG:3857, 4326 and 32636 fit clearly worse.
# 67.72 m/pixel at 300 dpi corresponds to a 1:800 000 map scale.
# --------------------------------------------------------------------------
LST_CRS = "EPSG:32635"
LST_ULX = 554130.1376615327  # upper-left corner of the upper-left pixel
LST_ULY = 4653340.734980527
LST_PIXEL = 67.72427453950279

REQUIRED = [
    "district_id", "district_name", "pop_tuik_2025", "green_per_capita",
    "park_def_pop_tuik", "park_def_pct", "hot_pop_tuik", "hot_pct_temp",
    "vulnerable_pop", "vulnerable_pop_pct",
    "norm_heat", "norm_park", "norm_vuln", "norm_green",
]


def sha256(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def write_geojson(gdf: gpd.GeoDataFrame, name: str, simplify_m: float | None = None) -> dict:
    g = gdf.copy()
    if g.crs is None or g.crs.to_epsg() != 4326:
        # EPSG:4979 (3D WGS84) and 4326 share the same horizontal datum.
        g = g.set_crs("EPSG:4326", allow_override=True) if g.crs and g.crs.to_epsg() == 4979 else g.to_crs(4326)
    if simplify_m:
        # visual-only, topology-preserving simplification of a display copy
        g = g.to_crs(32635)
        g["geometry"] = g.geometry.simplify(simplify_m, preserve_topology=True)
        g = g.to_crs(4326)
    g["geometry"] = g.geometry.force_2d()
    path = OUT / f"{name}.geojson"
    g.to_file(path, driver="GeoJSON", COORDINATE_PRECISION=6, WRITE_BBOX="NO")
    return {"file": path.name, "features": len(g), "bytes": path.stat().st_size, "simplify_m": simplify_m}


def districts(report: dict) -> None:
    d = gpd.read_file(GPKG, layer="ilcesinirlariveveritabani")
    issues = []
    missing = [c for c in REQUIRED if c not in d.columns]
    if missing:
        issues.append(f"missing fields: {missing}")
    if len(d) != 39:
        issues.append(f"expected 39 districts, found {len(d)}")
    if not d["district_id"].is_unique:
        issues.append("district_id is not unique")
    for c in REQUIRED:
        if c in d.columns and d[c].isna().any():
            issues.append(f"{c} has {int(d[c].isna().sum())} missing values")
    for c in ["norm_heat", "norm_park", "norm_vuln", "norm_green"]:
        lo, hi = float(d[c].min()), float(d[c].max())
        if lo < 0 or hi > 1:
            issues.append(f"{c} outside [0,1]: {lo}..{hi}")
    for c in ["park_def_pct", "hot_pct_temp", "vulnerable_pop_pct"]:
        if d[c].max() <= 1.0:
            issues.append(f"{c} looks like a 0-1 ratio, expected 0-100 %")
    report["districts"] = {
        "layer": "ilcesinirlariveveritabani",
        "crs": str(d.crs), "geometry": sorted(set(d.geom_type)),
        "count": len(d), "fields": [c for c in d.columns if c != "geometry"],
        "percent_format": "0-100",
        "issues": issues,
    }
    if issues:
        raise SystemExit("District validation failed: " + "; ".join(issues))
    report["districts"].update(write_geojson(d, "districts"))


def vectors(report: dict) -> None:
    h = gpd.read_file(GPKG, layer="anlamlısıcaknoktalar")
    keep = ["id", "lst_mean", "gi_z", "gi_p", "gi_sinif", "district_name", "district_id", "geometry"]
    report["hotspots"] = write_geojson(h[[c for c in keep if c in h.columns]], "hotspots")

    inv = gpd.read_file(GPKG, layer="yesil alanenvanter")
    report["green_inventory"] = write_geojson(inv, "green_inventory", simplify_m=1.0)

    cov = gpd.read_file(GPKG, layer="yesilalancovarage")
    report["green_coverage"] = write_geojson(cov, "green_coverage", simplify_m=1.0)

    buf = gpd.read_file(GPKG, layer="buffer")
    report["buffers"] = write_geojson(buf, "buffers", simplify_m=1.0)

    # Note: parks >= 2 ha are not identifiable from the inventory attributes
    # (no area field; buffer attributes are not unique keys), so no separate
    # eligible-park layer is produced. The 300 m buffers show their extent.


def lst(report: dict) -> None:
    src = SRC / "lstson.png"
    d = OUT / "lst"
    d.mkdir(parents=True, exist_ok=True)
    orig = d / "lstson_original.png"
    shutil.copyfile(src, orig)  # byte-identical copy
    im = Image.open(src)
    W, H = im.size
    a = np.array(im.convert("RGBA"))
    alpha_in = a[..., 3]

    # world file (+ .prj) for the original PNG
    pgw = f"{LST_PIXEL:.10f}\n0.0\n0.0\n{-LST_PIXEL:.10f}\n{LST_ULX + LST_PIXEL / 2:.6f}\n{LST_ULY - LST_PIXEL / 2:.6f}\n"
    (d / "lstson_original.pgw").write_text(pgw)
    (d / "lstson_original.prj").write_text(rasterio.crs.CRS.from_string(LST_CRS).to_wkt())

    # Transparency: the export is fully opaque (alpha = 255 everywhere) with a
    # white page background. The scientific palette (blue-green -> yellow ->
    # orange/red) never reaches white: its lightest tone is pale yellow with a
    # blue channel near 190. Only near-white pixels (all channels >= 248)
    # become transparent; every coloured pixel keeps its exact RGB value.
    rgb = a[..., :3]
    bg = rgb.min(axis=-1) >= 248
    out = a.copy()
    out[..., 3] = np.where(bg, 0, alpha_in)
    out[bg, :3] = 255
    transparent = d / "lstson_transparent_utm35n.png"
    Image.fromarray(out, "RGBA").save(transparent, optimize=True, dpi=im.info.get("dpi", (300, 300)))
    shutil.copyfile(d / "lstson_original.pgw", d / "lstson_transparent_utm35n.pgw")
    shutil.copyfile(d / "lstson_original.prj", d / "lstson_transparent_utm35n.prj")

    # Web overlay: one reprojection UTM35N -> EPSG:3857 with nearest
    # neighbour (no new colours, no smoothing) on a grid 1.5x finer than the
    # native pixel so no source pixel is dropped.
    src_t = Affine(LST_PIXEL, 0, LST_ULX, 0, -LST_PIXEL, LST_ULY)
    left, bottom = LST_ULX, LST_ULY - H * LST_PIXEL
    right, top = LST_ULX + W * LST_PIXEL, LST_ULY
    dst_t, dw, dh = calculate_default_transform(LST_CRS, "EPSG:3857", W, H, left, bottom, right, top)
    f = 1.5
    dst_t = Affine(dst_t.a / f, 0, dst_t.c, 0, dst_t.e / f, dst_t.f)
    dw, dh = int(np.ceil(dw * f)), int(np.ceil(dh * f))
    dst = np.zeros((4, dh, dw), np.uint8)
    for b in range(4):
        reproject(out[..., b], dst[b], src_transform=src_t, src_crs=LST_CRS,
                  dst_transform=dst_t, dst_crs="EPSG:3857", resampling=Resampling.nearest,
                  src_nodata=None, dst_nodata=0)
    web = d / "lst_overlay_3857.png"
    Image.fromarray(np.moveaxis(dst, 0, -1), "RGBA").save(web, optimize=True)
    b3857 = (dst_t.c, dst_t.f + dh * dst_t.e, dst_t.c + dw * dst_t.a, dst_t.f)
    w, s, e, n = transform_bounds("EPSG:3857", "EPSG:4326", *b3857)
    meta = {"image": "data/lst/lst_overlay_3857.png", "bounds": [[s, w], [n, e]],
            "original": "data/lst/lstson_original.png", "width": dw, "height": dh,
            "source_size": [W, H]}
    (d / "lst_overlay.json").write_text(json.dumps(meta, indent=1))

    # verify the original copy is untouched
    assert sha256(orig) == sha256(src)
    report["lst"] = {
        "original_sha256": sha256(src), "size": [W, H], "mode": im.mode,
        "dpi": im.info.get("dpi"), "alpha_values_in_original": [int(v) for v in np.unique(alpha_in)],
        "transparent_fraction": float(bg.mean()),
        "georeference": {"crs": LST_CRS, "ulx": LST_ULX, "uly": LST_ULY, "pixel_m": LST_PIXEL,
                          "method": "footprint fit to lst2.tif (see scripts/register_lst.py)"},
        "web_overlay": meta,
    }


def ghspop(report: dict) -> None:
    with rasterio.open(SRC / "ghspop.tif") as r:
        v = r.read(1)
        nod = r.nodata
        b = r.bounds
        crs = r.crs
        res = r.res
    valid = np.isfinite(v) & (v != nod) & (v > 0)
    breaks = [0, 10, 50, 100, 250, 500, 1000, float(np.nanmax(v[valid]))]
    colors = ["#fff5eb", "#fdd5ad", "#fdae6b", "#f98a3c", "#e6550d", "#b63c06", "#7f2704"]
    rgba = np.zeros(v.shape + (4,), np.uint8)
    for i in range(len(colors)):
        lo, hi = breaks[i], breaks[i + 1]
        m = valid & (v > lo) & ((v <= hi) if i < len(colors) - 1 else True)
        c = tuple(int(colors[i][k:k + 2], 16) for k in (1, 3, 5))
        rgba[m] = (*c, 255)
    Image.fromarray(rgba, "RGBA").save(OUT / "ghspop_3857.png", optimize=True)
    w, s, e, n = transform_bounds(crs, "EPSG:4326", *b)
    meta = {"image": "data/ghspop_3857.png", "bounds": [[s, w], [n, e]],
            "breaks": breaks, "colors": colors,
            "unit": "persons per cell", "cell_size_m": list(res),
            "note": "GHS-POP 2025 counts per raster cell as supplied (nominal 100 m, stored in EPSG:3857)."}
    (OUT / "ghspop.json").write_text(json.dumps(meta, indent=1))
    report["ghspop"] = {"crs": str(crs), "shape": list(v.shape), "res": list(res), "nodata": nod,
                        "max": float(np.nanmax(v[valid])), "sum": float(v[valid].sum()), **meta}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    report: dict = {"source_files": {p.name: sha256(p) for p in sorted(SRC.iterdir()) if p.is_file()}}
    districts(report)
    vectors(report)
    lst(report)
    ghspop(report)
    (OUT / "validation_report.json").write_text(json.dumps(report, indent=1, ensure_ascii=False, default=str))
    print(json.dumps({k: (v if k != "source_files" else "...") for k, v in report.items()}, indent=1, ensure_ascii=False, default=str)[:6000])


if __name__ == "__main__":
    main()
