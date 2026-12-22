/**
 * @file src/vendor_g02/shims.js
 * @description 轻量兼容垫片，使迁移自 Gemini02 的 tensor_field.js 与 streamlines.js
 * 无需修改原源码即可在独立实验环境中零报错运行。
 */
(function (global) {
  'use strict';

  if (!global.PerfStats) {
    global.PerfStats = { lutBakes: 0, streamSteps: 0 };
  }

  if (!global.HighwayNetwork) {
    class HighwayNetwork {
      constructor() {
        this.edges = [];
        this.edgesVersion = 0;
      }
      clear() {
        this.edges = [];
        this.edgesVersion++;
      }
    }
    global.HighwayNetwork = HighwayNetwork;
  }
})(window);
