#!/usr/bin/env node
/**
 * 将 Gemini03 模块化源码（含本地 vendor/three.min.js、styles.css 与全部 JS 模块）
 * 打包为零外链离线单文件 index_standalone.html（适配 Android / PC 离线直开）。
 */
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const htmlIn = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

let out = htmlIn.replace(
  /<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/g,
  (m, href) => {
    const filePath = path.join(ROOT, href);
    const css = fs.readFileSync(filePath, 'utf8');
    return `<style>\n/* === INLINED: ${href} === */\n${css}\n</style>`;
  }
);

out = out.replace(
  /<script\s+src="([^"]+)"><\/script>/g,
  (m, src) => {
    const filePath = path.join(ROOT, src);
    const js = fs.readFileSync(filePath, 'utf8');
    // 防止源码中偶发出现 </script> 提前闭合脚本块
    const safeJs = js.replace(/<\/script>/gi, '<\\/script>');
    return `<script>\n/* === INLINED: ${src} === */\n${safeJs}\n</script>`;
  }
);

const outPath = path.join(ROOT, 'index_standalone.html');
fs.writeFileSync(outPath, out, 'utf8');

const sizeMB = (Buffer.byteLength(out, 'utf8') / (1024 * 1024)).toFixed(2);
const extLinks = (out.match(/https?:\/\/[^"'\s<>]+/g) || []).filter((u) => !u.includes('w3.org'));
console.log(`Built ${outPath} (${sizeMB} MB), external http links in markup: ${extLinks.length}`);
