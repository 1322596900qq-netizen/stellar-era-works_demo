#!/usr/bin/env node
/**
 * build_standalone.js — 一键打包零外部引用单文件手机直开版 index_standalone.html
 */
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

html = html.replace(/<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/g, (_, href) => {
  const css = fs.readFileSync(path.join(ROOT, href), 'utf8');
  return `<style>\n${css}\n</style>`;
});

html = html.replace(/<script\s+src="([^"]+)"><\/script>/g, (_, src) => {
  const js = fs.readFileSync(path.join(ROOT, src), 'utf8').replace(/<\/script>/gi, '<\\/script>');
  return `<script>\n${js}\n</script>`;
});

const outPath = path.join(ROOT, 'index_standalone.html');
fs.writeFileSync(outPath, html, 'utf8');
const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
console.log(`已生成手机离线单文件版: ${outPath} (${kb} KB)`);
