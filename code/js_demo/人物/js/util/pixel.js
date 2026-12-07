/* 程序化像素贴图：草地 / 石板 / 细节噪点 / 假阴影
 * 全部用 canvas 生成，离线可用，无外部图片。
 */
window.Pixel = (function () {
  'use strict';

  var cache = {};

  function canvas(size) {
    var cv = document.createElement('canvas');
    cv.width = cv.height = size;
    return cv;
  }

  function toTexture(cv, repeating) {
    var tex = new THREE.CanvasTexture(cv);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    if (repeating) {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    }
    return tex;
  }

  function rand(seed) {
    // 简单确定性伪随机，保证每次刷新贴图一致
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function grass() {
    var size = 64, cv = canvas(size), ctx = cv.getContext('2d');
    var r = rand(20260501);
    ctx.fillStyle = '#6f9349';
    ctx.fillRect(0, 0, size, size);
    var cell = 4;
    for (var y = 0; y < size; y += cell) {
      for (var x = 0; x < size; x += cell) {
        var n = r();
        var col;
        if (n < 0.16) col = '#5d7f3c';
        else if (n < 0.30) col = '#7ba253';
        else if (n < 0.38) col = '#87ab5c';
        else if (n < 0.44) col = '#6a8c46';
        else col = '#71964b';
        ctx.fillStyle = col;
        ctx.fillRect(x, y, cell, cell);
      }
    }
    // 几撮亮色草点
    for (var i = 0; i < 90; i++) {
      ctx.fillStyle = r() < 0.5 ? '#93b768' : '#587a38';
      ctx.fillRect(Math.floor(r() * size), Math.floor(r() * size), 2, 2);
    }
    return toTexture(cv, true);
  }

  function stone() {
    var size = 64, cv = canvas(size), ctx = cv.getContext('2d');
    var r = rand(77112233);
    ctx.fillStyle = '#8d887c';
    ctx.fillRect(0, 0, size, size);
    var cell = 8;
    for (var y = 0; y < size; y += cell) {
      for (var x = 0; x < size; x += cell) {
        var v = 126 + Math.floor(r() * 34);
        ctx.fillStyle = 'rgb(' + v + ',' + (v - 4) + ',' + (v - 14) + ')';
        ctx.fillRect(x, y, cell, cell);
        // 石缝
        ctx.fillStyle = 'rgba(96,92,84,0.55)';
        ctx.fillRect(x, y, cell, 1);
        ctx.fillRect(x, y, 1, cell);
      }
    }
    for (var i = 0; i < 70; i++) {
      ctx.fillStyle = r() < 0.5 ? 'rgba(108,104,96,0.4)' : 'rgba(190,186,174,0.34)';
      ctx.fillRect(Math.floor(r() * size), Math.floor(r() * size), 2, 2);
    }
    return toTexture(cv, true);
  }

  function noiseMap() {
    var size = 32, cv = canvas(size), ctx = cv.getContext('2d');
    var r = rand(99001122);
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var v = 228 + Math.floor(r() * 28);
        ctx.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return toTexture(cv, false);
  }

  function blobShadow() {
    var size = 64, cv = canvas(size), ctx = cv.getContext('2d');
    var g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(20,26,18,0.46)');
    g.addColorStop(0.55, 'rgba(20,26,18,0.26)');
    g.addColorStop(1, 'rgba(20,26,18,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    var tex = toTexture(cv, false);
    tex.magFilter = THREE.LinearFilter;
    return tex;
  }

  function get(name) {
    if (!cache[name]) {
      var tex = name === 'grass' ? grass() : name === 'stone' ? stone() : name === 'noise' ? noiseMap() : blobShadow();
      cache[name] = tex;
    }
    return cache[name];
  }

  return {
    get: get,
    grass: function () { return get('grass').clone(); },
    stone: function () { return get('stone').clone(); },
    noise: function () { return get('noise'); },
    blob: function () { return get('blob'); }
  };
})();
