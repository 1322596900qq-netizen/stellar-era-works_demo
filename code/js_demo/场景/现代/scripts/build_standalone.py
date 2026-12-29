# -*- coding: utf-8 -*-
"""
build_standalone.py — Package the entire Era 3 Modern Metropolis, Captain-of-Industry Pipelines
& 3-Era 46-Resource Library (CSS + all JS + CBD50 Engine + 4 Manifests + 480 GLBs!)
into a single self-contained, zero-external-dependency HTML file (`index_standalone.html`)
that opens directly via double-click (`file://`) on PC or Mobile browsers.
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
    return js_text.replace("</script>", "<\\/script>").replace("</SCRIPT>", "<\\/SCRIPT>")


def build_standalone(use_gzip=True):
    t0 = time.time()
    index_path = os.path.join(ROOT_DIR, "index.html")
    out_path = os.path.join(ROOT_DIR, "index_standalone.html")

    with open(index_path, "r", encoding="utf-8") as fp:
        html = fp.read()

    m_new31 = json.load(open(os.path.join(ROOT_DIR, "data", "manifest_modern_new31.json"), "r", encoding="utf-8"))
    m_res46 = json.load(open(os.path.join(ROOT_DIR, "data", "manifest_resources_3eras.json"), "r", encoding="utf-8"))
    m_m83 = json.load(open(os.path.join(ROOT_DIR, "data", "manifest_modern83_reused.json"), "r", encoding="utf-8"))
    m_cbd50 = json.load(open(os.path.join(ROOT_DIR, "data", "manifest_cbd50_lod.json"), "r", encoding="utf-8"))

    def inline_css(match):
        rel = match.group(1)
        css_p = os.path.join(ROOT_DIR, rel.replace("/", os.sep))
        with open(css_p, "r", encoding="utf-8") as fp:
            css = fp.read()
        return f"<style>\n/* Inlined: {rel} */\n{css}\n</style>"

    html = re.sub(r'<link\s+rel="stylesheet"\s+href="([^"]+)"\s*/?>', inline_css, html)

    glb_map = {}
    raw_bytes_total = 0
    packed_bytes_total = 0

    def pack_manifest_glbs(manifest):
        nonlocal raw_bytes_total, packed_bytes_total
        for asset in manifest["assets"]:
            files = asset.get("files", {})
            for tier in ("lod0", "lod1", "lod2"):
                rel = files.get(tier)
                if not rel or rel in glb_map:
                    continue
                abs_p = os.path.join(ROOT_DIR, rel.replace("/", os.sep))
                if not os.path.exists(abs_p):
                    raise FileNotFoundError(f"Missing GLB: {abs_p}")
                with open(abs_p, "rb") as fp:
                    raw = fp.read()
                raw_bytes_total += len(raw)
                payload = gzip.compress(raw, compresslevel=9) if use_gzip else raw
                packed_bytes_total += len(payload)
                glb_map[rel] = base64.b64encode(payload).decode("ascii")

    pack_manifest_glbs(m_new31)
    pack_manifest_glbs(m_res46)
    pack_manifest_glbs(m_m83)

    var_name = "__EMBEDDED_GLB_GZIP_B64__" if use_gzip else "__EMBEDDED_GLB_B64__"
    embedded_data_js = (
        f"window.__EMBEDDED_MANIFEST_NEW31__ = {json.dumps(m_new31, ensure_ascii=False, separators=(',', ':'))};\n"
        f"window.__EMBEDDED_MANIFEST_RES46__ = {json.dumps(m_res46, ensure_ascii=False, separators=(',', ':'))};\n"
        f"window.__EMBEDDED_MANIFEST_M83__ = {json.dumps(m_m83, ensure_ascii=False, separators=(',', ':'))};\n"
        f"window.__EMBEDDED_MANIFEST_CBD50__ = {json.dumps(m_cbd50, ensure_ascii=False, separators=(',', ':'))};\n"
        f"window.{var_name} = {json.dumps(glb_map, ensure_ascii=True, separators=(',', ':'))};\n"
    )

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
                f"<script>\n/* Inlined Offline Manifests & {len(glb_map)} Modern/3-Era GLBs */\n"
                + safe_inline_script(embedded_data_js)
                + "</script>\n  "
            )
        return f"{prefix}<script>\n/* Inlined: {rel} */\n{js}\n</script>"

    html = re.sub(r'<script\s+src="([^"]+)"></script>', inline_js, html)

    html = html.replace(
        "<title>星纪工厂 · 时代三现代都会、高架高铁、陆海空兵推与全三代精模物资库 (180建筑载具 + 55物资)</title>",
        "<title>星纪工厂 · 时代三现代都会、高铁与陆海空军工 (单文件双击离线版 · 180建筑载具 + 55三代精模物资)</title>",
    )

    with open(out_path, "w", encoding="utf-8") as fp:
        fp.write(html)

    out_size = os.path.getsize(out_path)
    dt = time.time() - t0
    print(f"SUCCESS: Built {out_path}")
    print(f"  Embedded GLBs : {len(glb_map)} files ({raw_bytes_total/1048576:.2f} MB raw -> {packed_bytes_total/1048576:.2f} MB {'gzip' if use_gzip else 'raw'})")
    print(f"  Final HTML    : {out_size/1048576:.2f} MB (built in {dt:.2f}s)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Bundle Era 3 Modern 3D scene into a single standalone HTML")
    parser.add_argument("--raw", action="store_true", help="Store uncompressed Base64 GLBs instead of gzip")
    args = parser.parse_args()
    build_standalone(use_gzip=not args.raw)
