# -*- coding: utf-8 -*-
"""Step 1: split concept image into solid river (blue) vs land (green)."""
from __future__ import annotations

import json
import os
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
if str(HERE) not in __import__("sys").path:
    __import__("sys").path.insert(0, str(HERE))
import paths_explore as pe

ROOT = pe.ROOT
ART = pe.art_dir()

SRC = pe.find_concept("concept_city_river.jpg")
OUT_MASK = ART / "river_ref_mask.png"
OUT_OVERLAY = ART / "river_ref_split.png"
OUT_META = ART / "river_ref_meta.json"


def extract(src: Path = SRC) -> dict:
    img = Image.open(src).convert("RGB")
    arr = np.asarray(img, dtype=np.float32)
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = np.where(mx > 1e-3, (mx - mn) / mx, 0.0)
    rc = (mx - r) / (mx - mn + 1e-6)
    gc = (mx - g) / (mx - mn + 1e-6)
    bc = (mx - b) / (mx - mn + 1e-6)
    h = np.zeros_like(mx)
    h = np.where(mx == r, (bc - gc), h)
    h = np.where(mx == g, (2.0 + rc - bc), h)
    h = np.where(mx == b, (4.0 + gc - rc), h)
    hue = ((h / 6.0) % 1.0) * 360.0
    river = (hue > 165.0) & (hue < 255.0) & (sat > 0.18) & (b > 70) & (mx > 75)
    river &= ~((g > b + 12) & (g > r + 12))

    # Close bridges / anti-alias gaps, then stitch main stem (left+right)
    river = _morph_close(river, 5)
    river = _morph_open(river, 1)
    river = _stitch_main_stem(river)
    # Canonicalize: medial stroke → clean single-stem solid (drop harbor blobs)
    river = _canonicalize_stem(river)

    h, w = river.shape
    split = np.zeros((h, w, 3), dtype=np.uint8)
    split[:] = (40, 170, 70)
    split[river] = (30, 110, 230)

    mask_img = np.zeros((h, w), dtype=np.uint8)
    mask_img[river] = 255

    Image.fromarray(mask_img, mode="L").save(OUT_MASK)
    Image.fromarray(split, mode="RGB").save(OUT_OVERLAY)

    ys, xs = np.where(river)
    meta = {
        "source": str(src),
        "size": [int(w), int(h)],
        "river_pixels": int(river.sum()),
        "river_frac": float(river.mean()),
        "bbox": [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if len(xs) else None,
        "out_mask": str(OUT_MASK),
        "out_split": str(OUT_OVERLAY),
        "canonical": True,
    }
    OUT_META.write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print("EXTRACT_OK", meta["river_pixels"], "frac", round(meta["river_frac"], 4),
          "bbox", meta["bbox"], flush=True)
    print("WROTE", OUT_MASK, flush=True)
    print("WROTE", OUT_OVERLAY, flush=True)
    return meta


def _stitch_main_stem(m: np.ndarray) -> np.ndarray:
    """Keep SW→NE river blobs (incl. vertical mid connectors); bridge gaps; drop ponds."""
    H, W = m.shape
    comps = _label_comps(m, connectivity=8)
    if not comps:
        return m
    labels = comps[0]["_labels"]
    by_id = {c["id"]: c for c in comps}

    cand = []
    for c in comps:
        if c["px"] < 500:
            continue
        # drop top-edge vertical canal
        if c["ymin"] < 8 and (c["ymax"] - c["ymin"]) > (c["xmax"] - c["xmin"]) * 1.2:
            continue
        # small compact ponds (not the mid stem connector)
        if c["px"] < 700 and c["aspect"] < 0.75 and (c["ymax"] - c["ymin"]) < 80:
            continue
        prog = c["cx"] + (H - c["cy"])
        cand.append((prog, c))
    if not cand:
        return _keep_largest(m, n=1)

    cand.sort(key=lambda t: t[0])
    # anchors: leftmost sizable + rightmost sizable
    left = min(cand, key=lambda t: t[1]["cx"])[1]
    right = max(cand, key=lambda t: t[1]["cx"])[1]
    p0 = left["cx"] + (H - left["cy"])
    p1 = right["cx"] + (H - right["cy"])
    lo, hi = min(p0, p1), max(p0, p1)
    # keep anything on the corridor between anchors (includes vertical mid link)
    keep_ids = []
    for prog, c in cand:
        if c["id"] in (left["id"], right["id"]):
            keep_ids.append(c["id"])
        elif lo - 30 <= prog <= hi + 30 and c["px"] >= 500:
            keep_ids.append(c["id"])
    keep_ids = list(dict.fromkeys(keep_ids))

    out = np.zeros_like(m)
    for kid in keep_ids:
        out[labels == kid] = True

    kept = [by_id[i] for i in keep_ids]
    kept.sort(key=lambda c: c["cx"] + (H - c["cy"]))
    for a, b in zip(kept[:-1], kept[1:]):
        gap = _min_gap(labels == a["id"], labels == b["id"])
        if gap is None:
            continue
        (y0, x0), (y1, x1), dist = gap
        if dist <= 140:
            _draw_disk_line(out, y0, x0, y1, x1, radius=7)

    out = _morph_close(out, 4)
    out = _keep_largest(out, n=1)
    return out


def _label_comps(m: np.ndarray, connectivity: int = 8) -> list:
    H, W = m.shape
    labels = np.zeros((H, W), dtype=np.int32)
    lab = 0
    comps = []
    neigh = ((0, 1), (0, -1), (1, 0), (-1, 0))
    if connectivity == 8:
        neigh = neigh + ((1, 1), (1, -1), (-1, 1), (-1, -1))
    for y in range(H):
        for x in range(W):
            if not m[y, x] or labels[y, x]:
                continue
            lab += 1
            stack = [(y, x)]
            labels[y, x] = lab
            xs, ys = [x], [y]
            cnt = 0
            while stack:
                cy, cx = stack.pop()
                cnt += 1
                for dy, dx in neigh:
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < H and 0 <= nx < W and m[ny, nx] and labels[ny, nx] == 0:
                        labels[ny, nx] = lab
                        stack.append((ny, nx))
                        xs.append(nx)
                        ys.append(ny)
            xmin, xmax = min(xs), max(xs)
            ymin, ymax = min(ys), max(ys)
            comps.append({
                "id": lab,
                "px": cnt,
                "xmin": xmin, "xmax": xmax, "ymin": ymin, "ymax": ymax,
                "cx": float(np.mean(xs)), "cy": float(np.mean(ys)),
                "aspect": (xmax - xmin + 1) / max(1, (ymax - ymin + 1)),
                "_labels": labels,
            })
    return comps


def _min_gap(a: np.ndarray, b: np.ndarray):
    ys_a, xs_a = np.where(a)
    ys_b, xs_b = np.where(b)
    if len(xs_a) == 0 or len(xs_b) == 0:
        return None
    # subsample for speed
    step_a = max(1, len(xs_a) // 800)
    step_b = max(1, len(xs_b) // 800)
    xa, ya = xs_a[::step_a], ys_a[::step_a]
    xb, yb = xs_b[::step_b], ys_b[::step_b]
    best = None
    for i in range(len(xa)):
        d2 = (xb - xa[i]) ** 2 + (yb - ya[i]) ** 2
        j = int(np.argmin(d2))
        dist = float(np.sqrt(d2[j]))
        if best is None or dist < best[2]:
            best = ((int(ya[i]), int(xa[i])), (int(yb[j]), int(xb[j])), dist)
    return best


def _draw_disk_line(m: np.ndarray, y0, x0, y1, x1, radius: int = 5) -> None:
    H, W = m.shape
    n = max(2, int(np.hypot(x1 - x0, y1 - y0)) + 1)
    yy = np.linspace(y0, y1, n)
    xx = np.linspace(x0, x1, n)
    rr = radius
    for y, x in zip(yy, xx):
        y0i, x0i = int(round(y)) - rr, int(round(x)) - rr
        y1i, x1i = int(round(y)) + rr, int(round(x)) + rr
        for yi in range(max(0, y0i), min(H, y1i + 1)):
            for xi in range(max(0, x0i), min(W, x1i + 1)):
                if (yi - y) ** 2 + (xi - x) ** 2 <= rr * rr:
                    m[yi, xi] = True


def _canonicalize_stem(m: np.ndarray) -> np.ndarray:
    """Rebuild solid river from full medial pixel path + local width."""
    import sys
    from pathlib import Path as _P
    here = _P(__file__).resolve().parent
    if str(here) not in sys.path:
        sys.path.insert(0, str(here))
    import river_strategy_2d as strat
    from PIL import Image, ImageDraw
    try:
        from scipy.ndimage import distance_transform_edt
    except Exception:
        return m

    h, w = m.shape
    path = strat.medial_path_yx(m)
    if len(path) < 8:
        return m
    dt = distance_transform_edt(m)
    img = Image.new("L", (w, h), 0)
    draw = ImageDraw.Draw(img)
    # subsample path for draw speed, keep ~1px steps
    for i in range(0, len(path) - 1):
        y0, x0 = path[i]
        y1, x1 = path[i + 1]
        ww = max(4.0, float(dt[y0, x0]) * 2.0 + 1.0)
        draw.line([(x0, y0), (x1, y1)], fill=255, width=int(round(ww)))
        r = max(1, int(round(ww * 0.45)))
        draw.ellipse([x0 - r, y0 - r, x0 + r, y0 + r], fill=255)
    out = np.asarray(img) > 127
    # clip to concept corridor; keep single stem
    out &= _dilate(m, 3)
    out = _keep_largest(out, n=1)
    if out.sum() < max(500, int(m.sum() * 0.35)):
        return m
    return out


def _morph_close(m: np.ndarray, r: int) -> np.ndarray:
    return _erode(_dilate(m, r), r)


def _morph_open(m: np.ndarray, r: int) -> np.ndarray:
    return _dilate(_erode(m, r), r)


def _dilate(m: np.ndarray, r: int) -> np.ndarray:
    if r <= 0:
        return m
    from numpy.lib.stride_tricks import sliding_window_view
    pad = np.pad(m.astype(np.uint8), r, mode="constant")
    win = sliding_window_view(pad, (2 * r + 1, 2 * r + 1))
    return win.max(axis=(-1, -2)).astype(bool)


def _erode(m: np.ndarray, r: int) -> np.ndarray:
    if r <= 0:
        return m
    from numpy.lib.stride_tricks import sliding_window_view
    pad = np.pad(m.astype(np.uint8), r, mode="edge")
    win = sliding_window_view(pad, (2 * r + 1, 2 * r + 1))
    return win.min(axis=(-1, -2)).astype(bool)


def _keep_largest(m: np.ndarray, n: int = 1) -> np.ndarray:
    comps = _label_comps(m, connectivity=8)
    if not comps:
        return m
    keep = set(c["id"] for c in sorted(comps, key=lambda c: c["px"], reverse=True)[:n])
    labels = comps[0]["_labels"]
    out = np.zeros_like(m)
    for k in keep:
        out[labels == k] = True
    return out


if __name__ == "__main__":
    extract()
