# -*- coding: utf-8 -*-
"""Dated output roots for 探索 deliverables.

  art/探索/<YYYY-MM-DD>/
  resource/探索/<YYYY-MM-DD>/

Override with SEW_ART_DATE=YYYY-MM-DD (same stamp for art + resource).
"""
from __future__ import annotations

import os
from datetime import date
from pathlib import Path

ROOT = Path(os.environ.get("SEW_ROOT", r"C:\gitcode\stellar-era-works"))
ART_DATE = os.environ.get("SEW_ART_DATE", date.today().isoformat())


def art_dir(mkdir: bool = True) -> Path:
    p = ROOT / "art" / "探索" / ART_DATE
    if mkdir:
        p.mkdir(parents=True, exist_ok=True)
    return p


def resource_dir(mkdir: bool = True) -> Path:
    p = ROOT / "resource" / "探索" / ART_DATE
    if mkdir:
        p.mkdir(parents=True, exist_ok=True)
    return p


def find_concept(name: str = "concept_city_river.jpg") -> Path:
    """Prefer today's art/探索/<date>/, then other dated folders, then legacy flat."""
    art_root = ROOT / "art"
    candidates = [
        art_dir(mkdir=False) / name,
        art_root / "探索" / name,
        art_root / "2026-11-16" / name,
    ]
    # newest dated 探索 folders first
    explore = art_root / "探索"
    if explore.is_dir():
        dated = sorted(
            [d for d in explore.iterdir() if d.is_dir() and d.name[:4].isdigit()],
            key=lambda d: d.name,
            reverse=True,
        )
        candidates[1:1] = [d / name for d in dated]
    for c in candidates:
        if c.is_file():
            return c
    return art_dir() / name
