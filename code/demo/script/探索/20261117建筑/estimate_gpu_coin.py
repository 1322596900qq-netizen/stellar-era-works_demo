#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""估算模型的 GPU 币。

基准：10000 个三角形被 GPU 做一次着色 = 1 GPU币。
光影折算与 docs/可行性方案/光影/光影性能与GPU币.md 保持一致。

用法：
  python estimate_gpu_coin.py mesh_stats.json
  python estimate_gpu_coin.py mesh_stats.json --write-readme README.md
  python estimate_gpu_coin.py mesh_stats.json --planet-tris 32000
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

TRIS_PER_COIN = 10000.0
SHADOWMAP_COIN = 0.5  # 一张 2048² 阴影图的填充约定
CASCADES = 4
DAY_CAST_MULT = 1.5  # 白天作为阴影投射物进入 1～2 级级联
EMISSION_MULT = 0.05
MOON_FULL_CAST_MULT = 1.5  # 「满配月光」对照，与白天同级阴影


def t_of(tris: float) -> float:
    return tris / TRIS_PER_COIN


def coins_day(tris: float) -> float:
    t = t_of(tris)
    return t + DAY_CAST_MULT * t  # 2.5 t


def coins_night(tris: float) -> float:
    t = t_of(tris)
    return (1.0 + EMISSION_MULT) * t  # 1.05 t，推荐方案


def coins_night_full_moon(tris: float) -> float:
    t = t_of(tris)
    return t + MOON_FULL_CAST_MULT * t + EMISSION_MULT * t  # 2.55 t


def coins_sun_whole_planet(planet_tris: float) -> float:
    t = t_of(planet_tris)
    return (1.0 + CASCADES) * t + CASCADES * SHADOWMAP_COIN


def coins_sun_one_city(planet_tris: float) -> float:
    t = t_of(planet_tris)
    # 星球网格只进 1 级阴影 + 正向；近处 2 张阴影图（盖城市）
    return (1.0 + 1.0) * t + 2 * SHADOWMAP_COIN


def fmt(x: float) -> str:
    if abs(x) >= 100:
        return f"{x:.1f}"
    if abs(x) >= 1:
        return f"{x:.2f}"
    if abs(x) >= 0.01:
        return f"{x:.3f}"
    return f"{x:.4f}"


def load_stats(path: Path) -> dict:
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, list):
        return {"models": data}
    return data


def analyze(data: dict, planet_tris_override: int | None = None) -> dict:
    models = []
    for m in data.get("models", []):
        tris = int(m["triangles"])
        rec = {
            "name": m.get("name", ""),
            "label": m.get("label", m.get("name", "")),
            "triangles": tris,
            "day": coins_day(tris),
            "night": coins_night(tris),
            "night_full_moon": coins_night_full_moon(tris),
        }
        models.append(rec)

    planet = data.get("planet") or {}
    planet_tris = planet_tris_override
    if planet_tris is None:
        planet_tris = planet.get("triangles")
    planet_out = None
    if planet_tris:
        planet_out = {
            "name": planet.get("name", "planet"),
            "radius_m": planet.get("radius_m", 1000),
            "triangles": int(planet_tris),
            "sun_whole": coins_sun_whole_planet(planet_tris),
            "sun_one_city": coins_sun_one_city(planet_tris),
        }
    return {"models": models, "planet": planet_out}


def render_text(result: dict) -> str:
    lines = []
    lines.append("GPU 币估算（10000 三角一次着色 = 1 GPU币）")
    lines.append("公式见 docs/可行性方案/光影/光影性能与GPU币.md")
    lines.append("")
    p = result.get("planet")
    if p:
        r = p.get("radius_m", 1000)
        lines.append(
            f"太阳光照到直径 {2*r/1000:g}km 星球（{p['name']}，{p['triangles']} 三角）："
        )
        lines.append(f"  - 整星入画上界：{fmt(p['sun_whole'])} GPU币")
        lines.append(f"  - 只看一城（星球网格仅进最远级联）：{fmt(p['sun_one_city'])} GPU币")
        lines.append("  （以上只算星球本身，不含地面建筑）")
        lines.append("")
    if result["models"]:
        lines.append("模型                     三角    白天     晚上(推荐自发光)  晚上满配月光")
        for m in result["models"]:
            label = (m["label"] or m["name"])[:16]
            lines.append(
                f"{label:<16} {m['triangles']:>6d}  {fmt(m['day']):>8}  {fmt(m['night']):>12}  {fmt(m['night_full_moon']):>10}"
            )
        lines.append("")
        lines.append("结论：推荐方案下白天比晚上贵（贵在太阳阴影通道）。晚上窗户用自发光几乎不加钱。")
        lines.append("若晚上仍用和白天同级的月亮级联阴影，则两边接近，晚上略贵一丁点。")
    return "\n".join(lines) + "\n"


def render_readme_section(result: dict) -> str:
    lines = [
        "## GPU 币（草稿）",
        "",
        "单位：10000 个三角形一次着色 = 1 GPU币。折算规则见 `docs/可行性方案/光影/光影性能与GPU币.md`，由 `code/demo/script/estimate_gpu_coin.py` 按建模后的三角数算出来。",
        "",
    ]
    p = result.get("planet")
    if p:
        r = p.get("radius_m", 1000)
        lines += [
            f"太阳打在直径 {2*r/1000:g}km 的星球上（`{p['name']}`，{p['triangles']} 三角，只算星球、不含建筑）：",
            "",
            f"- 整星入画上界：约 **{fmt(p['sun_whole'])} GPU币**",
            f"- 镜头只看一座城：约 **{fmt(p['sun_one_city'])} GPU币**",
            "",
        ]
    if result["models"]:
        lines += [
            "| 模型 | 三角数 | 白天光影 | 晚上自发光（推荐） | 晚上满配月光（对照） |",
            "|------|--------|----------|--------------------|----------------------|",
        ]
        for m in result["models"]:
            lines.append(
                f"| {m['label'] or m['name']} | {m['triangles']} | {fmt(m['day'])} | {fmt(m['night'])} | {fmt(m['night_full_moon'])} |"
            )
        lines += [
            "",
            "推荐方案下**白天更贵**，贵在太阳阴影；晚上窗户只做自发光的话更便宜。不要把每扇窗做成带阴影的真灯。",
            "",
        ]
    return "\n".join(lines)


def write_readme(readme: Path, result: dict) -> None:
    section = render_readme_section(result)
    marker_start = "<!-- GPU_COIN_START -->"
    marker_end = "<!-- GPU_COIN_END -->"
    block = f"{marker_start}\n{section}{marker_end}\n"
    if readme.exists():
        text = readme.read_text(encoding="utf-8")
        if marker_start in text and marker_end in text:
            pre = text.split(marker_start, 1)[0]
            post = text.split(marker_end, 1)[1]
            text = pre + block + post.lstrip("\n")
        else:
            text = text.rstrip() + "\n\n" + block
    else:
        text = block
    readme.write_text(text, encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser(description="估算模型 GPU 币")
    ap.add_argument("stats", type=Path, help="mesh_stats.json")
    ap.add_argument("--planet-tris", type=int, default=None)
    ap.add_argument("--write-readme", type=Path, default=None)
    ap.add_argument("--json-out", type=Path, default=None)
    args = ap.parse_args()

    data = load_stats(args.stats)
    result = analyze(data, args.planet_tris)
    print(render_text(result), end="")
    if args.write_readme:
        write_readme(args.write_readme, result)
        print(f"已写入 {args.write_readme}")
    if args.json_out:
        args.json_out.write_text(
            json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
