# -*- coding: utf-8 -*-
"""Summarize bend grammar + emit solid-color river variants for review."""
from __future__ import annotations

import json
import os
import sys
from copy import deepcopy
from dataclasses import asdict, replace
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import river_strategy_2d as strat

import paths_explore as pe

ROOT = pe.ROOT
ART = pe.art_dir()

SUMMARY = ART / "river_bend_algorithm.md"
PARAMS_FIT = ART / "river_fit_params.json"


def write_summary() -> None:
    SUMMARY.write_text(
        """# 河流弯折算法（2D 策略）

## 语法（参数化，不描摹像素）

1. **控制点基线**：中心线经 RDP 压缩为控制点折线（几何保真，非逐像素描摹）。
2. **航向积分蜿蜒**：在基线 Frenet 坐标系做 heading-integration；振幅够大时可回弯。
3. **下游增强**：弯幅/河宽随进度 `t` 增大。
4. **随机性**：`seed` 改相位；`bends/a1/width/ctrl` 是可复用风格参数。

## 拟合原则

- 用 RDP 控制点 + 宽度 + 弱蜿蜒贴近拆出的河蒙版（软重叠目标 ≥95%）。
- 变体通过改 seed / 弯数 / 控制点微扰生成新河，避免过拟合单图。

## 参数表

| 参数 | 含义 |
|------|------|
| ctrl | 归一化控制点 [[x,y],…] |
| bends / a1 / a2 / a_drift | 蜿蜒结构 |
| sinuosity | 路径膨胀 |
| width0 / width1 | 源头→河口宽度 px |
| seed | 相位随机 |
""",
        encoding="utf-8",
    )
    print("WROTE", SUMMARY, flush=True)


def load_fit() -> tuple[strat.RiverParams, tuple[int, int]]:
    if PARAMS_FIT.exists():
        doc = json.loads(PARAMS_FIT.read_text(encoding="utf-8"))
        return strat.RiverParams(**doc["params"]), tuple(doc["size"])
    return strat.DEFAULT, (960, 540)


def jitter(ctrl, amp=0.04):
    out = []
    for i, c in enumerate(ctrl):
        dx = 0.0 if i in (0, len(ctrl) - 1) else amp
        out.append([
            min(0.99, max(0.01, c[0] + ((-amp * 0.2) if i in (0, len(ctrl) - 1) else 0))),
            min(0.99, max(0.01, c[1] + (0.0 if i in (0, len(ctrl) - 1) else (0.03 if i % 2 == 0 else -0.03)))),
        ])
    # apply alternating bump
    for i in range(1, len(out) - 1):
        out[i][1] = min(0.99, max(0.01, ctrl[i][1] + (amp if i % 2 == 0 else -amp)))
        out[i][0] = min(0.99, max(0.01, ctrl[i][0] + amp * 0.3 * (1 if i % 2 else -1)))
    return out


def main() -> None:
    write_summary()
    base, size = load_fit()
    variants = [
        ("v1_fit", base),
        ("v2_more_bends", replace(base, seed=base.seed + 11, bends=min(8, base.bends + 2), a1=min(1.2, base.a1 + 0.25))),
        ("v3_calmer", replace(base, seed=base.seed + 29, a1=max(0.05, base.a1 * 0.4), sinuosity=1.08)),
        ("v4_wild", replace(base, seed=base.seed + 47, a1=min(1.4, base.a1 + 0.45), a_drift=base.a_drift + 0.12, ctrl=jitter(base.ctrl, 0.05))),
        ("v5_narrow", replace(base, seed=base.seed + 67, width0=max(3.0, base.width0 * 0.65), width1=max(5.0, base.width1 * 0.7))),
        ("v6_wide_mouth", replace(base, seed=base.seed + 89, width1=base.width1 * 1.4, env_pow=1.45, ctrl=jitter(base.ctrl, 0.03))),
    ]
    sheet = Image.new("RGB", (size[0] * 3, size[1] * 2), (20, 20, 20))
    meta = []
    for i, (name, p) in enumerate(variants):
        img = strat.render_solid(size, p)
        path = ART / f"river_variant_{name}.png"
        img.save(path)
        col, row = i % 3, i // 3
        sheet.paste(img, (col * size[0], row * size[1]))
        draw = ImageDraw.Draw(sheet)
        draw.rectangle([col * size[0], row * size[1], col * size[0] + 240, row * size[1] + 22], fill=(0, 0, 0))
        draw.text((col * size[0] + 6, row * size[1] + 4), name, fill=(255, 255, 255))
        meta.append({"name": name, "path": str(path), "params": asdict(p)})
        print("VARIANT", name, flush=True)
    sheet_path = ART / "river_variants_sheet.png"
    sheet.save(sheet_path)
    (ART / "river_variants_meta.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print("WROTE", sheet_path, flush=True)


if __name__ == "__main__":
    main()
