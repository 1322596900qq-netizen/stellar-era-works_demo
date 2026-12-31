# -*- coding: utf-8 -*-
"""
build_standalone.py — 将「中世纪多城邦兵推」打包成单个可直接双击打开的 HTML。

把 index.html 引用的 CSS、全部跨目录 JS 依赖，以及 ../中世纪/models 下的
LOD0-LOD2 GLB 资产（Base64）内联进 index_standalone.html，
使 Chrome 在 file:// 协议下无需启动本地 HTTP 服务即可运行。

用法：
  python build_standalone.py            # 完整版（含 GLB 资产，约 12 MB）
  python build_standalone.py --no-glb   # 轻量版（仅内联 CSS/JS，不含 3D 建筑模型）
  python build_standalone.py --out path/to/file.html
"""
import os
import re
import sys
import json
import time
import base64
import argparse

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
JS_DEMO_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
MEDIEVAL_DIR = os.path.join(JS_DEMO_DIR, "场景", "中世纪")
MANIFEST_PATH = os.path.join(MEDIEVAL_DIR, "data", "manifest_medieval_era1.json")
DEFAULT_OUT = os.path.join(SCRIPT_DIR, "index_standalone.html")


def safe_inline_script(text):
    """避免内联 JS 中出现的 </script> 提前闭合标签。"""
    return re.sub(r"</script", r"<\\/script", text, flags=re.IGNORECASE)


def read_text(path):
    with open(path, "r", encoding="utf-8") as fp:
        return fp.read()


def resolve_path(base_dir, rel):
    """将 HTML 中的相对路径（可能带 ?v=1 查询串）解析为绝对路径，并校验在仓库内。"""
    clean = rel.split("?", 1)[0].split("#", 1)[0]
    abs_p = os.path.abspath(os.path.join(base_dir, clean.replace("/", os.sep)))
    if not os.path.isfile(abs_p):
        raise FileNotFoundError("依赖文件不存在: %s -> %s" % (rel, abs_p))
    return abs_p


def build_embedded_glb_data():
    """为 glb_lod3_loader.js 构造 file:// 下可用的 __SCULTA_MANIFEST_LOD02__ 与 __SCULTA_GLB_B64__。"""
    manifest = json.loads(read_text(MANIFEST_PATH))
    glb_map = {}
    raw_total = 0
    file_count = 0
    missing = []

    for asset in manifest.get("assets", []):
        aid = asset["id"]
        tiers = {}
        for tier in ("lod0", "lod1", "lod2"):
            rel = asset.get("files", {}).get(tier)
            if not rel:
                continue
            abs_p = os.path.join(MEDIEVAL_DIR, rel.replace("/", os.sep))
            if not os.path.isfile(abs_p):
                missing.append(rel)
                continue
            with open(abs_p, "rb") as fp:
                raw = fp.read()
            raw_total += len(raw)
            file_count += 1
            tiers[tier] = base64.b64encode(raw).decode("ascii")
        if tiers:
            glb_map[aid] = tiers

    data_js = (
        "window.__SCULTA_MANIFEST_LOD02__ = "
        + json.dumps(manifest, ensure_ascii=False, separators=(",", ":"))
        + ";\nwindow.__SCULTA_GLB_B64__ = "
        + json.dumps(glb_map, ensure_ascii=True, separators=(",", ":"))
        + ";\n"
    )
    return data_js, len(glb_map), file_count, raw_total, missing


def build(out_path=None, embed_glb=True):
    t0 = time.time()
    index_path = os.path.join(SCRIPT_DIR, "index.html")
    out_path = out_path or DEFAULT_OUT
    html = read_text(index_path)

    embedded_data_js = ""
    glb_count = 0
    glb_file_count = 0
    raw_total = 0
    if embed_glb:
        embedded_data_js, glb_count, glb_file_count, raw_total, missing = build_embedded_glb_data()
        if missing:
            print("WARN: 跳过 %d 个缺失的 GLB 文件，例如: %s" % (len(missing), ", ".join(missing[:3])))

    css_files = []
    js_files = []

    def inline_css(match):
        rel = match.group(1)
        abs_p = resolve_path(SCRIPT_DIR, rel)
        css_files.append(rel)
        return "<style>\n/* Inlined: %s */\n%s\n</style>" % (rel, read_text(abs_p))

    html = re.sub(
        r'<link\s+rel="stylesheet"\s+href="([^"]+)"\s*/?>',
        inline_css,
        html,
        flags=re.IGNORECASE,
    )

    injected = False

    def inline_js(match):
        nonlocal injected
        rel = match.group(1)
        abs_p = resolve_path(SCRIPT_DIR, rel)
        js_files.append(rel)
        js = safe_inline_script(read_text(abs_p))
        prefix = ""
        # 在 GLB 加载器之前注入离线资产表，保证 file:// 下优先走 Base64 数据
        if "glb_lod3_loader.js" in rel and embed_glb and not injected:
            injected = True
            prefix = (
                "<script>\n/* Inlined Offline Sculta GLB Assets */\n"
                + safe_inline_script(embedded_data_js)
                + "</script>\n  "
            )
        return "%s<script>\n/* Inlined: %s */\n%s\n</script>" % (prefix, rel, js)

    html = re.sub(
        r'<script\s+src="([^"]+)"\s*>\s*</script>',
        inline_js,
        html,
        flags=re.IGNORECASE,
    )

    # 校验没有残留外链资源
    leftover = re.findall(r'<(?:script|link)[^>]+(?:src|href)="([^"]+)"', html, flags=re.IGNORECASE)
    leftover = [u for u in leftover if not u.startswith("data:") and u != "data:,"]
    if leftover:
        print("WARN: 仍有外部引用未内联: %s" % ", ".join(leftover))

    html = html.replace(
        "<title>星纪工厂 · 中世纪多城邦国家 × 动态势力范围 × 真 1人1点 兵推 V1.1</title>",
        "<title>星纪工厂 · 中世纪多城邦国家 × 动态势力范围 × 真 1人1点 兵推 V1.1（单文件离线版）</title>",
    )

    with open(out_path, "w", encoding="utf-8") as fp:
        fp.write(html)

    size_mb = os.path.getsize(out_path) / 1048576.0
    print("SUCCESS: %s" % out_path)
    print("  Inlined CSS : %d 个" % len(css_files))
    print("  Inlined JS  : %d 个" % len(js_files))
    if embed_glb:
        print("  Embedded GLB: %d 套资产 (%d 个文件, %.2f MB raw)" % (glb_count, glb_file_count, raw_total / 1048576.0))
    print("  Final HTML  : %.2f MB (耗时 %.2fs)" % (size_mb, time.time() - t0))
    return out_path


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="将中世纪多城邦兵推打包为单文件离线 HTML")
    parser.add_argument("--out", help="输出 HTML 路径（默认 index_standalone.html）")
    parser.add_argument("--no-glb", action="store_true", help="不内联 GLB 3D 模型（仅内联 CSS/JS）")
    args = parser.parse_args()
    try:
        build(args.out, embed_glb=not args.no_glb)
    except Exception as exc:
        print("ERROR: %s" % exc, file=sys.stderr)
        sys.exit(1)
