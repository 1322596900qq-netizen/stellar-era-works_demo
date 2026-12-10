#!/usr/bin/env node
/**
 * build_standalone.js
 * 将拆分后的 index.html + css/style.css + vendor/three.min.js + js/*.js
 * 打包生成手机端 content:// 可直接点开运行的 index_standalone.html。
 */
const fs = require('fs');
const path = require('path');

const root = __dirname;
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

// 内联 CSS
const cssPath = path.join(root, 'css/style.css');
if (fs.existsSync(cssPath)) {
  const css = fs.readFileSync(cssPath, 'utf8');
  html = html.replace(
    '<link rel="stylesheet" href="css/style.css" />',
    `<style>\n${css}\n</style>`
  );
}

// 内联所有本地脚本
const scripts = [
  'vendor/three.min.js',
  'js/palette_and_materials.js',
  'js/terrain_and_water.js',
  'js/asset_library_v2.js',
  'js/city_builder_v2.js',
  'js/camera_and_gallery_v2.js',
];

for (const rel of scripts) {
  const code = fs.readFileSync(path.join(root, rel), 'utf8').replace(/<\/script>/g, '<\\/script>');
  const tag = `<script src="${rel}"></script>`;
  if (!html.includes(tag)) {
    throw new Error(`未找到脚本标签: ${tag}`);
  }
  html = html.replace(tag, `<script>\n// === ${rel} ===\n${code}\n</script>`);
}

const outPath = path.join(root, 'index_standalone.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log(`已生成手机直开版: ${outPath} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
