#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');

const dir = __dirname;
let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');

// Inline local CSS
html = html.replace(/<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/g, (_, href) => {
  if (/^https?:\/\//.test(href)) return `<link rel="stylesheet" href="${href}">`;
  const css = fs.readFileSync(path.join(dir, href), 'utf8');
  return `<style>\n${css}\n</style>`;
});

// Inline local JS scripts
html = html.replace(/<script\s+src="([^"]+)"><\/script>/g, (_, src) => {
  if (/^https?:\/\//.test(src)) return `<script src="${src}"></script>`;
  const js = fs.readFileSync(path.join(dir, src), 'utf8');
  return `<script>\n${js}\n</script>`;
});

const outPath = path.join(dir, 'index_standalone.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Built ${outPath} (${(html.length / 1024).toFixed(1)} KB)`);
