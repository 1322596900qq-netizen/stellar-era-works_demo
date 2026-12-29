# -*- coding: utf-8 -*-
"""
build_standalone.py — Package the entire Era 1 Medieval 3D Scene (CSS + all JS + manifest + 144 GLBs)
into a single self-contained, zero-external-dependency HTML file (`index_standalone.html`)
that opens directly via double-click (`file://`) on PC or Mobile browsers without any HTTP server.

Usage:
  python scripts/build_standalone.py          # Default: gzip-compressed Base64 GLBs (~2.9 MB)
  python scripts/build_standalone.py --raw    # Uncompressed Base64 GLBs (~9.5 MB, ultra-legacy fallback)
"""
import os
import re
import json
import gzip
import time
import base64
import argparse

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(SCRIPT_DIR)


def safe_inline_script(js_text):
    """Prevent accidental </script> termination inside inlined JS bundles."""
    return js_text.replace("</script>", "<\\/script>").replace("</SCRIPT>", "<\\/SCRIPT>")


def build_standalone(use_gzip=True):
    t0 = time.time()
    index_path = os.path.join(ROOT_DIR, "index.html")
    out_path = os.path.join(ROOT_DIR, "index_standalone.html")
    manifest_path = os.path.join(ROOT_DIR, "data", "manifest_medieval_era1.json")

    with open(index_path, "r", encoding="utf-8") as fp:
        html = fp.read()
    with open(manifest_path, "r", encoding="utf-8") as fp:
        manifest = json.load(fp)

    # 1. Inline <link rel="stylesheet" href="...">
    def inline_css(match):
        rel = match.group(1)
        css_p = os.path.join(ROOT_DIR, rel.replace("/", os.sep))
        with open(css_p, "r", encoding="utf-8") as fp:
            css = fp.read()
        return f"<style>\n/* Inlined: {rel} */\n{css}\n</style>"

    html = re.sub(r'<link\s+rel="stylesheet"\s+href="([^"]+)"\s*/?>', inline_css, html)

    # 2. Pack manifest + all 144 GLBs (LOD0 + LOD1 + LOD2) into an inline data script
    glb_map = {}
    raw_bytes_total = 0
    packed_bytes_total = 0
    for asset in manifest["assets"]:
        for tier in ("lod0", "lod1", "lod2"):
            rel = asset["files"][tier]
            abs_p = os.path.join(ROOT_DIR, rel.replace("/", os.sep))
            with open(abs_p, "rb") as fp:
                raw = fp.read()
            raw_bytes_total += len(raw)
            payload = gzip.compress(raw, compresslevel=9) if use_gzip else raw
            packed_bytes_total += len(payload)
            glb_map[rel] = base64.b64encode(payload).decode("ascii")

    var_name = "__EMBEDDED_GLB_GZIP_B64__" if use_gzip else "__EMBEDDED_GLB_B64__"
    embedded_data_js = (
        f"window.__EMBEDDED_MANIFEST__ = {json.dumps(manifest, ensure_ascii=False, separators=(',', ':'))};\n"
        f"window.{var_name} = {json.dumps(glb_map, ensure_ascii=True, separators=(',', ':'))};\n"
    )

    # 3. Inline all <script src="..."></script> tags, injecting embedded assets right before glb_loader.js
    injected_data = False

    def inline_js(match):
        nonlocal injected_data
        rel = match.group(1)
        js_p = os.path.join(ROOT_DIR, rel.replace("/", os.sep))
        with open(js_p, "r", encoding="utf-8") as fp:
            js = safe_inline_script(fp.read())
        prefix = ""
        if rel == "js/glb_loader.js" and not injected_data:
            injected_data = True
            prefix = (
                "<script>\n/* Inlined Offline Manifest & 144 Sculta GLBs */\n"
                + safe_inline_script(embedded_data_js)
                + "</script>\n  "
            )
        return f"{prefix}<script>\n/* Inlined: {rel} */\n{js}\n</script>"

    html = re.sub(r'<script\s+src="([^"]+)"></script>', inline_js, html)

    # Mark title clearly as Offline Standalone edition
    html = html.replace(
        "<title>星纪工厂 · 时代一中世纪拓荒 3D 场景与 53 套 Sculta 建筑奇观库</title>",
        "<title>星纪工厂 · 时代一中世纪拓荒 3D 场景 (单文件双击离线版 · 53套Sculta含5奇观)</title>",
    )

    with open(out_path, "w", encoding="utf-8") as fp:
        fp.write(html)

    out_size = os.path.getsize(out_path)
    dt = time.time() - t0
    print(f"SUCCESS: Built {out_path}")
    print(f"  Embedded GLBs : {len(glb_map)} files ({raw_bytes_total/1048576:.2f} MB raw -> {packed_bytes_total/1048576:.2f} MB {'gzip' if use_gzip else 'raw'})")
    print(f"  Final HTML    : {out_size/1048576:.2f} MB (built in {dt:.2f}s)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Bundle Medieval Era 1 3D scene into a single standalone HTML")
    parser.add_argument("--raw", action="store_true", help="Store uncompressed Base64 GLBs instead of gzip")
    args = parser.parse_args()
    build_standalone(use_gzip=not args.raw)
