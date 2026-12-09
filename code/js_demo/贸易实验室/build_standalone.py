#!/usr/bin/env python3
"""将 code/js_demo/贸易实验室/ 模块化源码打包为手机端免服务器单文件 index_standalone.html"""
import os, re

BASE = os.path.dirname(os.path.abspath(__file__))

def read_text(rel):
    with open(os.path.join(BASE, rel), 'r', encoding='utf-8') as f:
        return f.read()

html = read_text('index.html')
css = read_text('css/style.css')

# 内联 CSS
html = html.replace('<link rel="stylesheet" href="css/style.css" />', f'<style>\n{css}\n</style>')

# 内联全部 JS 脚本
js_files = [
    'js/era_recipes.js', 'js/icons_and_goods.js',
    'js/terrain_four_islands.js',
    'js/world_layout.js',
    'js/economy_and_trade.js',
    'js/renderer.js',
    'js/ui_panels.js',
    'js/main.js'
]
for jf in js_files:
    code = read_text(jf)
    tag = f'<script src="{jf}"></script>'
    assert tag in html, f'Missing tag: {tag}'
    html = html.replace(tag, f'<script>\n/* === {jf} === */\n{code}\n</script>')

# 单文件版把外部独立页链接自动改为触发内置弹窗价格表，防止手机离线点击 404
html = html.replace(
    '<a class="btn gold" id="linkPricePage" href="prices.html" target="_blank">📊 基础价格表(独立页)</a>',
    ''
)

out_path = os.path.join(BASE, 'index_standalone.html')
with open(out_path, 'w', encoding='utf-8') as f:
    f.write(html)

print(f'Built {out_path} ({os.path.getsize(out_path):,} bytes)')
