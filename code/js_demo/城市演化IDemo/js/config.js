'use strict';
// ==================== 1. CONFIG ====================
    const DemoCiv4Km = {
      WORLD_M: 4000,
      DAYS_PER_YEAR: 90,
      SPEEDS: [1, 2, 3, 4, 10, 20, 30, 100],
      ROAD_L2_W: 2.0,
      ROAD_L1_DIRT_W: 3.5,
      ROAD_L1_STONE_W: 7.0,
      UPGRADE_DEMOLISH_DIST: 8.6,
      RING_CUT_DEMOLISH_DIST: 8.2,
      BUILDING_MIN_GAP: 8.2, // Tight, shoulder-to-shoulder Byzantium / Shibuya zero-waste urban fabric!
      GRASS_WALK_SPEED: 14,
      ROAD_WALK_SPEED: 26,
      CART_SPEED: 46,
      HOUSE_CAP: { low: 4, mid: 12, high: 24 },
      MAX_MID_RATIO: 0.30,
      MAX_HIGH_RATIO: 0.20,
      NIGHT_START_HOUR: 23,
      NIGHT_END_HOUR: 7,
      MAX_VISUAL_WALKERS: 210,
    };

    let state = null;
    let viewMode = 'normal';
    let compactMode = window.innerWidth < 820;
    const cam = { x: 0, y: 0, zoom: 1.35, targetZoom: 1.35 };

    let rngSeed = 20261130;
    function rand() { rngSeed = (rngSeed * 1664525 + 1013904223) >>> 0; return rngSeed / 4294967296; }
    function randRange(a, b) { return a + (b - a) * rand(); }
    function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
