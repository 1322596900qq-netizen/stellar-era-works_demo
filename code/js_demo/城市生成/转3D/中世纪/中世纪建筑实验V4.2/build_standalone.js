// build_standalone.js (V1.1) - Zero-CDN offline single-HTML bundler
const fs = require('fs');
const path = require('path');

const root = __dirname;
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const scripts = [
  'vendor/three.min.js',
  'js/palette_and_textures.js',
  'js/terrain_and_roads.js',
  'js/mega_grassland_20km.js',
  'js/road_network_builder.js',
  'js/tree_js_core.js',
  'js/tree_js_textures.js',
  'js/tree_js_engine.js',
  'js/watchtower_builder.js',
  'js/house_builder.js',
  'js/castle_and_palisade.js',
  'js/environment_builder.js',
  'js/classic_town_builder.js',
  'js/walled_town_builder.js',
  'js/perimeter_block_builder.js',
  'js/barcelona_medieval_builder.js',
  'js/corner_building_builder.js',
  'js/asset_catalog.js',
  'js/camera_controller.js',
  'js/main.js',
];

for (const s of scripts) {
  const code = fs.readFileSync(path.join(root, s), 'utf8');
  const tag = `<script src="${s}"></script>`;
  if (!html.includes(tag)) {
    throw new Error(`Tag not found in index.html: ${tag}`);
  }
  html = html.replace(tag, () => `<script>\n// === ${s} ===\n${code}\n</script>`);
}

const outPath = path.join(root, 'index_standalone.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Built ${outPath} (${(fs.statSync(outPath).size / 1024).toFixed(1)} KB)`);
