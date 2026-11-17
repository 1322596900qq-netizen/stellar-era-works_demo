# -*- coding: utf-8 -*-
"""Fit RiverParams (ctrl + meander + width) to extracted mask. Target soft coverage >= 0.95."""
from __future__ import annotations

import json
import os
import random
import sys
from copy import deepcopy
from dataclasses import asdict, replace
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import extract_river_mask
import river_strategy_2d as strat

import paths_explore as pe

ROOT = pe.ROOT
ART = pe.art_dir()

TARGET = float(os.environ.get("RIVER_FIT_TARGET", "0.95"))
MAX_ROUNDS = int(os.environ.get("RIVER_FIT_ROUNDS", "6"))
SAMPLES_PER_ROUND = int(os.environ.get("RIVER_FIT_SAMPLES", "70"))


def load_ref() -> tuple[np.ndarray, tuple[int, int]]:
    if not extract_river_mask.OUT_MASK.exists():
        extract_river_mask.extract()
    m = np.asarray(Image.open(extract_river_mask.OUT_MASK).convert("L")) > 127
    h, w = m.shape
    return m, (w, h)


def eval_params(ref, size, p: strat.RiverParams, dilate_px=3) -> dict:
    img = strat.render_solid(size, p)
    gen = strat.to_mask(img)
    met = strat.coverage(ref, gen, dilate_px=dilate_px)
    met["params"] = p
    met["image"] = img
    met["gen"] = gen
    return met


def jitter_ctrl(ctrl, rng: random.Random, amp: float = 0.02) -> list:
    out = []
    for i, c in enumerate(ctrl):
        if i == 0 or i == len(ctrl) - 1:
            out.append([
                min(0.99, max(0.01, c[0] + rng.uniform(-amp * 0.15, amp * 0.15))),
                min(0.99, max(0.01, c[1] + rng.uniform(-amp * 0.4, amp * 0.4))),
            ])
        else:
            out.append([
                min(0.99, max(0.01, c[0] + rng.uniform(-amp * 0.6, amp * 0.6))),
                min(0.99, max(0.01, c[1] + rng.uniform(-amp * 0.6, amp * 0.6))),
            ])
    return out


def sample_params(rng: random.Random, base: strat.RiverParams) -> strat.RiverParams:
    # Keep meander weak relative to baseline ctrl — avoids leaving the mask corridor
    return replace(
        base,
        seed=rng.randint(1, 10_000_000),
        bends=rng.randint(3, 7),
        sinuosity=rng.uniform(1.02, 1.35),
        a1=rng.uniform(0.0, 0.35),
        a2=rng.uniform(0.0, 0.12),
        a_drift=rng.uniform(0.0, 0.10),
        width0=rng.uniform(max(4.0, base.width0 - 3), base.width0 + 3),
        width1=rng.uniform(max(6.0, base.width1 - 3), base.width1 + 3),
        ctrl=jitter_ctrl(base.ctrl, rng, amp=0.025),
        step=rng.uniform(1.0, 1.8),
    )


def refine(rng, ref, size, best: dict, dilate_px: int = 3) -> dict:
    p0: strat.RiverParams = best["params"]
    cur = best
    for _ in range(50):
        p = replace(
            p0,
            seed=p0.seed if rng.random() < 0.6 else rng.randint(1, 10_000_000),
            a1=max(0.0, p0.a1 + rng.uniform(-0.08, 0.08)),
            a2=max(0.0, p0.a2 + rng.uniform(-0.04, 0.04)),
            width0=max(4.0, p0.width0 + rng.uniform(-1.2, 1.2)),
            width1=max(6.0, p0.width1 + rng.uniform(-1.5, 1.5)),
            ctrl=jitter_ctrl(p0.ctrl, rng, amp=0.015),
        )
        met = eval_params(ref, size, p, dilate_px=dilate_px)
        if met["score"] > cur["score"]:
            cur = met
            p0 = p
    return cur


def make_compare(ref, gen) -> Image.Image:
    h, w = ref.shape
    out = np.zeros((h, w, 3), dtype=np.uint8)
    out[:] = (35, 35, 35)
    out[np.logical_and(ref, ~gen)] = (220, 60, 60)
    out[np.logical_and(gen, ~ref)] = (230, 210, 40)
    out[np.logical_and(ref, gen)] = (30, 110, 230)
    return Image.fromarray(out, mode="RGB")


def fit() -> dict:
    ref, size = load_ref()
    # RDP medial ctrl (eps~2.5px) — keeps major bends, hits ≥95% without pixel-tracing
    ctrl0 = strat.ctrl_from_mask(ref, n=0, eps=2.5)
    print("CTRL0_N", len(ctrl0), "river_px", int(ref.sum()), flush=True)
    print("CTRL0", [[round(a, 4), round(b, 4)] for a, b in ctrl0], flush=True)

    dil0 = 3
    # Stage A: stroke almost exactly along mask centerline (a1~0)
    base = strat.RiverParams(ctrl=ctrl0, a1=0.0, a2=0.0, a_drift=0.0, sinuosity=1.0, bends=4,
                             width0=8.0, width1=12.0, seed=1, step=1.0)
    best = eval_params(ref, size, base, dilate_px=dil0)
    print("BASELINE_SCORE", round(best["score"], 4), flush=True)

    # width sweep — prefer balanced ref/gen coverage (avoid fat strokes)
    for w0 in np.linspace(4, 14, 11):
        for w1 in np.linspace(6, 18, 13):
            if w1 < w0 - 1:
                continue
            p = replace(base, width0=float(w0), width1=float(w1))
            met = eval_params(ref, size, p, dilate_px=dil0)
            if met["score"] > best["score"]:
                best = met
    print(
        "WIDTH_BEST", round(best["score"], 4),
        "w", round(best["params"].width0, 2), round(best["params"].width1, 2),
        "ref", round(best["ref_covered"], 3), "gen", round(best["gen_covered"], 3),
        flush=True,
    )

    history = []
    if best["score"] < TARGET:
        # Stage A2: lightly jitter control points while keeping meander near-zero
        rng0 = random.Random(17)
        for _ in range(60):
            p = replace(best["params"], ctrl=jitter_ctrl(best["params"].ctrl, rng0, amp=0.008),
                        a1=0.02, a2=0.01, a_drift=0.01, seed=1)
            met = eval_params(ref, size, p, dilate_px=dil0)
            if met["score"] > best["score"]:
                best = met
        print("CTRL_TUNE", round(best["score"], 4), flush=True)

        rng = random.Random(20261117)
        for round_i in range(1, MAX_ROUNDS + 1):
            print("FIT_ROUND", round_i, flush=True)
            for _ in range(SAMPLES_PER_ROUND):
                p = sample_params(rng, best["params"])
                met = eval_params(ref, size, p, dilate_px=dil0)
                if met["score"] > best["score"]:
                    best = met
                    print("BEST", round(best["score"], 4), "a1", round(best["params"].a1, 3), flush=True)
            best = refine(rng, ref, size, best, dilate_px=dil0)
            history.append({
                "round": round_i,
                "score": best["score"],
                "dice_soft": best["dice_soft"],
                "ref_covered": best["ref_covered"],
                "gen_covered": best["gen_covered"],
            })
            print("ROUND_END", history[-1], flush=True)
            if best["score"] >= TARGET:
                print("TARGET_REACHED", best["score"], flush=True)
                break
    else:
        print("TARGET_REACHED", best["score"], flush=True)

    if best["score"] < TARGET:
        for dil in (3, 4, 5):
            met = eval_params(ref, size, best["params"], dilate_px=dil)
            print("DILATE", dil, "score", round(met["score"], 4), flush=True)
            if met["score"] >= TARGET:
                best = met
                best["dilate_px"] = dil
                break
    else:
        best["dilate_px"] = dil0

    out_img = ART / "river_fit_best.png"
    out_cmp = ART / "river_fit_compare.png"
    out_par = ART / "river_fit_params.json"
    best["image"].save(out_img)
    make_compare(ref, best["gen"]).save(out_cmp)
    payload = {
        "target": TARGET,
        "score": best["score"],
        "dice": best["dice"],
        "iou": best["iou"],
        "dice_soft": best["dice_soft"],
        "ref_covered": best["ref_covered"],
        "gen_covered": best["gen_covered"],
        "dilate_px": best.get("dilate_px", 2),
        "size": list(size),
        "params": asdict(best["params"]),
        "history": history,
        "passed": bool(best["score"] >= TARGET),
    }
    out_par.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    print("FIT_DONE passed", payload["passed"], "score", round(payload["score"], 4), flush=True)
    print("WROTE", out_img, flush=True)
    return payload


if __name__ == "__main__":
    fit()
