/**
 * @file planning/street_typology_lab.js
 * @description v9.12.2 街道分类与一二三级道路疏密实验室（StreetTypologyLabController · 12类街道 + 三地形张量场保留版）。
 * 100% 复用 v9.12 底座的 TensorField、TerrainManager、BayTerrainField 与 StreamlineRoadGenerator 引擎（严守 @AI_RULE_1 / @AI_RULE_6）：
 * - 支持 3 种真实地形切换并完整保留第一自然地形张量场：无限平原（flat）、湖泊山川平原（inland_hills）、海港半岛（bay）；
 * - 内置 12 大功能区街道原型：主城 8 类（CBD、商业区、大型步行街 Superblock、现代居住区、工业物流园、远郊小镇、历史老城、科技园/大学城）+ 远郊 4 类（农田机耕道、村镇线性/十字街道、避邻设施隔离通道、山水别墅与庄园等高线街道）；
 * - 支持主城 6 分区同屏对比（allCompare）与远郊 4 分区同屏对比（exurbanCompare），并实时计算深标路网密度与 Boeing (2019) 节点拓扑指标。
 * @version 9.12.2
 */
(function () {
  const TYPOLOGY_PRESETS = {
    cbd: {
      id: 'cbd',
      name: '🏢 CBD 中央商务区',
      shortName: 'CBD 核心区',
      bgTint: 'rgba(59, 130, 246, 0.08)',
      accent: '#2563eb',
      majorSep: 170,
      arterialSep: 86,
      minorSep: 46,
      noise: 0.03,
      enableArterial: true,
      enableMinor: true,
      enablePedestrian: false,
      pedestrianSep: 0,
      culDeSacRatio: 0.0,
      blockTarget: '55–95m 细密高连通格网',
      densityTarget: '18–24 km/km²（超高密）',
      note: '低方向熵正交高密网格、高四向路口占比、零断头路，遇海岸/山麓自动顺应地形张量场过渡。',
      setupField(field, bounds) {
        field.addHub(0, 0, Math.min(bounds.halfW, bounds.halfH) * 1.15, 1.0, { role: 'main', label: 'CBD 金融核心' });
        field.addGrid(0, 0, 2200, 1.2, 6);
        field.addGrid(480, -320, 1100, 1.8, 6);
      },
    },
    commercial: {
      id: 'commercial',
      name: '🛍 现代商业区 / 商圈',
      shortName: '现代商业区',
      bgTint: 'rgba(245, 158, 11, 0.08)',
      accent: '#d97706',
      majorSep: 215,
      arterialSep: 102,
      minorSep: 54,
      noise: 0.07,
      enableArterial: true,
      enableMinor: true,
      enablePedestrian: true,
      pedestrianSep: 62,
      culDeSacRatio: 0.05,
      blockTarget: '85–130m 商圈展示面街区',
      densityTarget: '14–18 km/km²（高密可达）',
      note: '主干道形成商业展示界面，次干与支路提供高可达微循环，核心嵌合局部步行商业连廊。',
      setupField(field, bounds) {
        field.addHub(0, 0, Math.min(bounds.halfW, bounds.halfH) * 1.1, 1.0, { role: 'main', label: '综合商业中心' });
        field.addGrid(-300, -160, 1500, 1.5, 12);
        field.addGrid(380, 180, 1400, 1.5, -10);
      },
    },
    pedestrian: {
      id: 'pedestrian',
      name: '🚶 大型步行街 / 超级街区',
      shortName: '大型步行街',
      bgTint: 'rgba(234, 88, 12, 0.09)',
      accent: '#ea580c',
      majorSep: 360,
      arterialSep: 180,
      minorSep: 48,
      noise: 0.04,
      enableArterial: false,
      enableMinor: false,
      enablePedestrian: true,
      pedestrianSep: 48,
      culDeSacRatio: 0.0,
      superblock: true,
      blockTarget: '外围 360–400m 机动框 + 内部 45–75m 步行细街',
      densityTarget: '机动 4–6 + 步行 14–18 km/km²',
      note: '巴塞罗那 Superblock + 商业步行街范式：外围一级主干承接过境车流，内部禁车行穿行、100% 转为高密步行街与中心广场。',
      setupField(field, bounds) {
        field.addHub(0, 0, Math.min(bounds.halfW, bounds.halfH) * 1.15, 1.0, { role: 'main', label: '超级步行广场' });
        field.addGrid(0, 0, 2200, 1.3, 0);
      },
    },
    residential: {
      id: 'residential',
      name: '🏘 现代居住区',
      shortName: '现代居住区',
      bgTint: 'rgba(34, 197, 94, 0.08)',
      accent: '#16a34a',
      majorSep: 310,
      arterialSep: 145,
      minorSep: 68,
      noise: 0.14,
      enableArterial: true,
      enableMinor: true,
      enablePedestrian: false,
      pedestrianSep: 0,
      culDeSacRatio: 0.34,
      blockTarget: '110–170m 社区静谧街区',
      densityTarget: '10–14 km/km²（对标深标）',
      note: '300m+ 主干框定居住片区，次干集散，内部支路以错位 T 字口和适度尽端路抑制过境穿行车流（Traffic Calming）。',
      setupField(field, bounds) {
        field.addHub(0, 0, Math.min(bounds.halfW, bounds.halfH) * 1.1, 1.0, { role: 'main', label: '居住社区中心' });
        field.addGrid(-360, -200, 1450, 1.6, 18);
        field.addGrid(380, 220, 1450, 1.6, -24);
      },
    },
    industrial: {
      id: 'industrial',
      name: '🏭 工业区 / 物流园',
      shortName: '工业物流园',
      bgTint: 'rgba(100, 116, 139, 0.11)',
      accent: '#475569',
      majorSep: 280,
      arterialSep: 155,
      minorSep: 0,
      noise: 0.02,
      enableArterial: true,
      enableMinor: false,
      enablePedestrian: false,
      pedestrianSep: 0,
      culDeSacRatio: 0.0,
      blockTarget: '155–380m 超大厂房/重卡街区',
      densityTarget: '5–10 km/km²（大尺度低密）',
      note: '极低曲率直线网格、关闭三级细支路，满足大型厂房落位与 18m 重卡转弯半径（NACTO 规范）。',
      setupField(field, bounds) {
        field.addHub(0, 0, Math.min(bounds.halfW, bounds.halfH) * 1.15, 1.0, { role: 'main', label: '工业物流枢纽' });
        field.addGrid(0, 0, 2400, 1.1, 0);
      },
    },
    town: {
      id: 'town',
      name: '🏡 远郊小镇 / 卫星镇',
      shortName: '远郊小镇',
      bgTint: 'rgba(132, 204, 22, 0.09)',
      accent: '#65a30d',
      majorSep: 250,
      arterialSep: 132,
      minorSep: 76,
      noise: 0.20,
      enableArterial: true,
      enableMinor: true,
      enablePedestrian: false,
      pedestrianSep: 0,
      culDeSacRatio: 0.28,
      taperedTown: true,
      blockTarget: '核心 85–140m → 外缘开放触手渐隐',
      densityTarget: '5–9 km/km²（核心聚落+外缘稀疏）',
      note: '双主干脊梁交汇成镇心，外围次干稀疏且向旷野自然张口渐隐，绝不摊成均质圆饼。',
      setupField(field, bounds) {
        field.addHub(0, 0, Math.min(bounds.halfW, bounds.halfH) * 0.65, 0.92, { role: 'main', label: '远郊卫星镇心' });
        field.addGrid(0, 0, 1300, 1.6, 22);
        field.addGrid(-300, 240, 950, 1.8, -16);
      },
    },
    oldtown: {
      id: 'oldtown',
      name: '🏰 历史老城 / 中世纪古镇',
      shortName: '历史老城',
      bgTint: 'rgba(180, 83, 9, 0.09)',
      accent: '#b45309',
      majorSep: 140,
      arterialSep: 76,
      minorSep: 42,
      noise: 0.42,
      enableArterial: true,
      enableMinor: true,
      enablePedestrian: false,
      pedestrianSep: 0,
      culDeSacRatio: 0.18,
      hasWall: true,
      blockTarget: '40–85m 高方向熵有机弯曲街巷',
      densityTarget: '15–22 km/km²（城墙内高密）',
      note: '中心放射环 + 高曲率有机弯曲细巷（高方向熵、高迂曲度），石墙外陡降为稀疏乡道。',
      setupField(field, bounds) {
        field.isMedieval = true;
        field.addHub(0, 0, Math.min(bounds.halfW, bounds.halfH) * 0.72, 1.0, { role: 'main', label: '古城广场' });
        field.addRadial(48, 38, 620, 1.45);
        field.addGrid(-260, -180, 780, 1.5, 28);
        field.addGrid(280, 200, 780, 1.5, -31);
      },
    },
    campus: {
      id: 'campus',
      name: '🎓 科技园区 / 大学城',
      shortName: '科技园/大学城',
      bgTint: 'rgba(14, 165, 233, 0.08)',
      accent: '#0284c7',
      majorSep: 330,
      arterialSep: 185,
      minorSep: 0,
      noise: 0.09,
      enableArterial: true,
      enableMinor: false,
      enablePedestrian: true,
      pedestrianSep: 68,
      culDeSacRatio: 0.12,
      blockTarget: '180–320m 组团环路 + 内部慢行绿道',
      densityTarget: '机动 6–9 + 慢行 8–12 km/km²',
      note: '大尺度礼仪轴与环路分隔机动车，内部以慢行步行绿道串联研发楼/学院组团。',
      setupField(field, bounds) {
        field.addHub(0, 0, Math.min(bounds.halfW, bounds.halfH) * 1.05, 1.0, { role: 'main', label: '科创/大学主轴' });
        field.addRadial(52, 42, 560, 1.7);
        field.addGrid(0, 0, 1900, 1.4, 8);
      },
    },
    // === 新增远郊 4 大特色街道原型 ===
    farmland: {
      id: 'farmland',
      name: '🌾 远郊农田街道 / 机耕道网',
      shortName: '远郊农田机耕道',
      bgTint: 'rgba(163, 230, 53, 0.10)',
      accent: '#65a30d',
      majorSep: 420,
      arterialSep: 195,
      minorSep: 0,
      noise: 0.10,
      enableArterial: true,
      enableMinor: false,
      enablePedestrian: false,
      pedestrianSep: 0,
      culDeSacRatio: 0.12,
      isFarmlandRoad: true,
      terrainAffinity: 1.4,
      blockTarget: '200–450m 完整大块耕地与平行机耕道',
      densityTarget: '3–7 km/km²（超疏朗农垦）',
      note: '依据 WSU 乡村地理规范：400m+ 稀疏乡道为骨，平行大尺度田间机耕道顺应水系/地形张量场展开，关闭细支路绝不切碎耕地。',
      setupField(field, bounds) {
        field.addHub(0, 0, Math.min(bounds.halfW, bounds.halfH) * 1.15, 0.9, { role: 'main', label: '农垦主干道' });
        field.addGrid(-360, -240, 1800, 1.3, 14);
        field.addGrid(420, 260, 1700, 1.3, -18);
      },
    },
    village: {
      id: 'village',
      name: '🛖 村镇街道（线性/十字脊梁）',
      shortName: '村镇街道',
      bgTint: 'rgba(217, 119, 6, 0.08)',
      accent: '#b45309',
      majorSep: 280,
      arterialSep: 135,
      minorSep: 68,
      noise: 0.28,
      enableArterial: true,
      enableMinor: true,
      enablePedestrian: false,
      pedestrianSep: 0,
      culDeSacRatio: 0.56,
      linearVillage: true,
      blockTarget: '线性/十字乡道脊梁 + 高尽端率宅基地短巷',
      densityTarget: '5–10 km/km²（聚落核心集中）',
      note: '沿一条乡道或十字交叉口线性展开，两侧派生高 T 字口/短尽端宅基地巷道（尽端率 ~56%），向外迅速收束进入田野。',
      setupField(field, bounds) {
        field.addHub(0, 0, Math.min(bounds.halfW, bounds.halfH) * 0.58, 0.95, { role: 'main', label: '村镇十字街' });
        field.addGrid(0, 0, 1200, 1.5, 16);
      },
    },
    nimby: {
      id: 'nimby',
      name: '☢ 远郊避邻设施（垃圾填埋/回收）',
      shortName: '避邻隔离通道',
      bgTint: 'rgba(120, 113, 108, 0.12)',
      accent: '#dc2626',
      majorSep: 380,
      arterialSep: 220,
      minorSep: 0,
      noise: 0.02,
      enableArterial: false,
      enableMinor: false,
      enablePedestrian: false,
      pedestrianSep: 0,
      culDeSacRatio: 0.0,
      isNimby: true,
      bufferRadius: 290,
      blockTarget: '专用重卡引道 + 场内环路 + 300m 缓冲禁建圈',
      densityTarget: '2–5 km/km²（严格交通隔离）',
      note: '依据 US EPA / NT EPA 2025 固废选址规范：单/双通道专用全天候重卡引道 + 场内回车环路，外围强制 300m 绿带缓冲隔离，严禁居住/商业支路接入。',
      setupField(field, bounds) {
        field.addHub(0, 0, Math.min(bounds.halfW, bounds.halfH) * 0.9, 0.85, { role: 'main', label: '固废/回收处理场' });
        field.addGrid(0, 0, 1800, 1.2, 0);
      },
    },
    villa: {
      id: 'villa',
      name: '🏔 远郊山水别墅区与庄园街道',
      shortName: '山水别墅与庄园',
      bgTint: 'rgba(16, 185, 129, 0.09)',
      accent: '#059669',
      majorSep: 290,
      arterialSep: 155,
      minorSep: 92,
      noise: 0.28,
      enableArterial: true,
      enableMinor: true,
      enablePedestrian: true,
      pedestrianSep: 115,
      culDeSacRatio: 0.68,
      isVilla: true,
      terrainAffinity: 1.85,
      blockTarget: '140–280m 等高线弯道环线 + 私家尽端车道',
      densityTarget: '6–11 km/km²（低密私密慢行）',
      note: '依据 MIT Southworth & Ben-Joseph 与 Glendora 山地规范：强贴合地形张量场（沿海岸/湖岸/山麓等高线蜿蜒），高尽端率（68%）私家车道 + 景观绿道，零过境穿行。',
      setupField(field, bounds) {
        field.addHub(0, 0, Math.min(bounds.halfW, bounds.halfH) * 1.0, 0.92, { role: 'main', label: '山水庄园环线' });
        field.addRadial(120, -90, 950, 1.4);
        field.addGrid(-340, 260, 1300, 1.5, -26);
      },
    },
  };

  class StreetTypologyLabController {
    constructor(mainField) {
      this.mainField = mainField;
      this.active = false;
      this.seed = 2026;
      this.presetKey = 'allCompare'; // single key | 'allCompare' | 'exurbanCompare'
      this.terrainMode = 'flat'; // 'flat' | 'inland_hills' | 'bay'
      this.stage = 3;
      this.showPedestrian = true;
      this.showCrossField = false;

      this.bounds = { halfW: 960, halfH: 680 };
      this.params = { majorSep: 170, arterialSep: 86, minorSep: 46, noise: 0.03 };

      this._terrainCache = new Map();
      this.panels = [];
      this.metrics = {
        majorLenKm: 0, arterialLenKm: 0, minorLenKm: 0, pedLenKm: 0,
        totalDensity: 0, motorDensity: 0, avgBlockM: 0, fourWayPct: 0, tOrDeadPct: 0, segCount: 0,
      };
    }

    getPresetMeta(key) {
      return TYPOLOGY_PRESETS[key] || TYPOLOGY_PRESETS.cbd;
    }

    /**
     * 获取或构建真实的 v9.12 地形管理器与 128² 拉普拉斯平滑地形张量场（带缓存，切换街道分类零重烘）。
     * @param {'flat'|'inland_hills'|'bay'} mode
     * @param {number} seed
     * @returns {TerrainManager|null}
     */
    _getOrBuildTerrain(mode, seed) {
      if (mode === 'flat' || !window.TerrainManager) return null;
      const cacheKey = `${mode}_${seed}`;
      if (this._terrainCache.has(cacheKey)) return this._terrainCache.get(cacheKey);

      const tm = new window.TerrainManager();
      tm.clear();
      if (tm.bayField) {
        const isBay = mode === 'bay';
        tm.bayField.generate(isBay ? 'csl_peninsula' : 'inland_hills', seed, isBay ? 30 : 24, { centerOnMain: true });
        if (tm.generateUrbanGreenFeatures) {
          tm.generateUrbanGreenFeatures({ x: 0, y: 0 }, seed, tm.bayField, false, []);
        }
      }
      this._terrainCache.set(cacheKey, tm);
      return tm;
    }

    setTerrainMode(mode) {
      this.terrainMode = mode || 'flat';
      this.rebuild();
    }

    selectPreset(key, overrideParams = null) {
      this.presetKey = key;
      if (key !== 'allCompare' && key !== 'exurbanCompare' && key !== 'industrialCompare') {
        const p = this.getPresetMeta(key);
        this.params.majorSep = overrideParams && overrideParams.majorSep != null ? overrideParams.majorSep : p.majorSep;
        this.params.arterialSep = overrideParams && overrideParams.arterialSep != null ? overrideParams.arterialSep : p.arterialSep;
        this.params.minorSep = overrideParams && overrideParams.minorSep != null ? overrideParams.minorSep : (p.enablePedestrian && !p.enableMinor ? p.pedestrianSep : p.minorSep);
        this.params.noise = overrideParams && overrideParams.noise != null ? overrideParams.noise : p.noise;
      }
      this.rebuild();
    }

    _generateSingleZone(preset, bounds, paramOverride, seedOffset = 0) {
      const f = new window.TensorField(this.seed + seedOffset);
      f.clear();
      f.isMedieval = false;
      preset.setupField(f, bounds);

      // 关键：在 setupField 之后挂载真实 v9.12 TerrainManager + BayTerrainField，完整保留地形张量场与避水避山！
      const tm = this._getOrBuildTerrain(this.terrainMode, this.seed);
      if (tm) {
        f.terrain = tm;
        // 地形张量场保留：若当前功能区强调贴合等高线/岸线（山水别墅、农田），适当强化地形张量引导！
        if (preset.terrainAffinity && preset.terrainAffinity > 1.0 && tm.bayField && tm.bayField.active) {
          const origSample = f.sample.bind(f);
          const aff = preset.terrainAffinity;
          f.sample = (x, y) => {
            const baseT = origSample(x, y);
            const tt = tm.bayField.sampleTerrainTensor(x, y);
            if (tt && tt.r > 0.05) {
              baseT.add(tt, (aff - 1.0) * 1.45);
            }
            return baseT;
          };
        }
        f.invalidateFieldCache();
      }

      // 确保主城/起点位于干陆可建点（避开海面与陡山）
      let centerSpot = { x: 0, y: 0 };
      if (tm && tm.isRoadBlocked(0, 0, 35)) {
        outer: for (let r = 80; r <= 1200; r += 80) {
          for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
            const tx = Math.cos(a) * r, ty = Math.sin(a) * r;
            if (!tm.isRoadBlocked(tx, ty, 35)) { centerSpot = { x: tx, y: ty }; break outer; }
          }
        }
        if (f.hubs.length) { f.hubs[0].x = centerSpot.x; f.hubs[0].y = centerSpot.y; }
      }

      const majorSep = Math.max(100, paramOverride ? paramOverride.majorSep : preset.majorSep);
      const arterialSep = Math.max(55, paramOverride ? paramOverride.arterialSep : preset.arterialSep);
      const minorSepVal = paramOverride ? paramOverride.minorSep : (preset.enableMinor ? preset.minorSep : preset.pedestrianSep);
      const noiseVal = paramOverride ? paramOverride.noise : preset.noise;
      f.noiseAmount = noiseVal;

      const maxR = Math.min(bounds.halfW, bounds.halfH);
      f.urbanDensity = (px, py) => {
        if (tm && tm.isRoadBlocked(px, py, 16)) return 0;
        const dx = px - centerSpot.x, dy = py - centerSpot.y;
        const d = Math.hypot(dx, dy);
        if (preset.linearVillage) {
          // 线性/十字村镇包络：沿主干脊梁狭长展开，垂向快速衰减进农田
          const rot = 0.28;
          const u = dx * Math.cos(rot) + dy * Math.sin(rot);
          const v = -dx * Math.sin(rot) + dy * Math.cos(rot);
          const spine1 = Math.max(0, 1.05 - Math.abs(v) / (maxR * 0.34) - Math.abs(u) / (maxR * 1.05));
          const spine2 = Math.max(0, 0.92 - Math.abs(u) / (maxR * 0.30) - Math.abs(v) / (maxR * 0.72));
          return Math.max(0, Math.min(1, Math.max(spine1, spine2)));
        }
        if (preset.taperedTown) {
          const ang = Math.atan2(dy, dx);
          const lobe = 1.0 + 0.22 * Math.sin(ang * 3 + 0.7) + 0.14 * Math.cos(ang * 5 - 0.4);
          const n = (window.TensorNoise.fbm2D((px + 4000) * 0.0022, (py + 4000) * 0.0022, f.seed + 19, 2) - 0.5) * 0.24;
          return Math.max(0, Math.min(1, 1.08 - (d / (maxR * 0.92 * lobe)) + n));
        }
        if (preset.hasWall) {
          const n = (window.TensorNoise.fbm2D((px + 4000) * 0.0025, (py + 4000) * 0.0025, f.seed + 31, 2) - 0.5) * 0.22;
          return Math.max(0, Math.min(1, 1.10 - (d / (maxR * 0.98)) + n));
        }
        const edgeX = Math.abs(px) / Math.max(1, bounds.halfW);
        const edgeY = Math.abs(py) / Math.max(1, bounds.halfH);
        return Math.max(0, Math.min(1, 1.02 - Math.pow(Math.max(edgeX, edgeY), 4) * 0.75));
      };

      let majorRoads = [], arterialRoads = [], minorRoads = [], pedestrianRoads = [], plazas = [], bufferZone = null;

      if (preset.isNimby) {
        // 避邻设施专属拓扑：外围隔离缓冲圈 + 单/双专用重卡引道 + 场内环行回车道（严禁普通支路接入）
        const bufR = preset.bufferRadius || 290;
        const coreR = bufR * 0.42;
        bufferZone = { x: centerSpot.x, y: centerSpot.y, outerR: bufR, innerR: coreR, label: '300m 避邻隔离缓冲带（禁居住/支路）' };

        // 场内封闭装卸回车环路
        const loopPts = [];
        for (let i = 0; i <= 20; i++) {
          const a = (i / 20) * Math.PI * 2;
          loopPts.push({ x: centerSpot.x + Math.cos(a) * coreR, y: centerSpot.y + Math.sin(a) * coreR * 0.76 });
        }
        arterialRoads.push({ id: 9001, tier: 'arterial', pts: loopPts });
        // 内部装卸横通道
        arterialRoads.push({
          id: 9002, tier: 'arterial',
          pts: [{ x: centerSpot.x - coreR, y: centerSpot.y }, { x: centerSpot.x + coreR, y: centerSpot.y }],
        });

        // 沿张量场或干陆引出 1 条主货运引道 + 1 条外部切线货运干道（在缓冲带之外！）
        const spurPts = [];
        for (let s = 0; s <= 18; s++) {
          const t = s / 18;
          const x = centerSpot.x - coreR - t * (bounds.halfW * 0.85 - coreR);
          const y = centerSpot.y + Math.sin(t * Math.PI * 0.6) * 65;
          if (tm && tm.isRoadBlocked(x, y, 16)) break;
          spurPts.push({ x, y });
        }
        if (spurPts.length >= 2) majorRoads.push({ id: 9003, tier: 'major', pts: spurPts });

        // 缓冲带外侧的过境货运主干道（保持 300m+ 安全退距）
        const bypassY = centerSpot.y + bufR + 75;
        const bypassPts = [];
        for (let s = 0; s <= 24; s++) {
          const x = -bounds.halfW * 0.92 + (s / 24) * (bounds.halfW * 1.84);
          const y = bypassY + Math.sin(s * 0.35) * 18;
          if (tm && tm.isRoadBlocked(x, y, 16)) continue;
          bypassPts.push({ x, y });
        }
        if (bypassPts.length >= 2) majorRoads.push({ id: 9004, tier: 'major', pts: bypassPts });
        // 南向连接引道（带磅房入口）
        const connPts = [
          { x: centerSpot.x, y: centerSpot.y + coreR * 0.76 },
          { x: centerSpot.x, y: bypassY },
        ];
        majorRoads.push({ id: 9005, tier: 'major', pts: connPts });
      } else {
        const gen = new window.StreamlineRoadGenerator(f, bounds);
        const effectiveMinor = (preset.enableMinor && minorSepVal > 20) ? minorSepVal : 9999;
        gen.generateAll({
          majorSep,
          arterialSep: preset.enableArterial ? arterialSep : 9999,
          minorSep: effectiveMinor,
        });
        majorRoads = gen.majorRoads || [];
        arterialRoads = preset.enableArterial ? (gen.arterialRoads || []) : [];
        minorRoads = (preset.enableMinor && minorSepVal > 20) ? (gen.minorRoads || []) : [];

        // 居住区/村镇/山水别墅：按 culDeSacRatio 截断部分支路形成防穿行 T 字与尽端私家车道
        if (preset.culDeSacRatio > 0.01 && minorRoads.length) {
          minorRoads = minorRoads.map((r, idx) => {
            const h = ((idx * 2654435761) >>> 0) / 4294967296;
            if (h < preset.culDeSacRatio && r.pts.length >= 4) {
              const cut = Math.max(2, Math.floor(r.pts.length * (0.36 + ((h * 3.1) % 0.30))));
              return { ...r, pts: r.pts.slice(0, cut), isCulDeSac: true };
            }
            return r;
          });
        }

        // 大型步行街 / 商业区 / 科技园 / 山水别墅步道
        if (preset.enablePedestrian) {
          const pedSep = Math.max(34, preset.superblock ? (minorSepVal > 20 ? minorSepVal : preset.pedestrianSep) : preset.pedestrianSep);
          const pedBounds = preset.superblock
            ? { halfW: bounds.halfW * 0.86, halfH: bounds.halfH * 0.86 }
            : { halfW: bounds.halfW * 0.68, halfH: bounds.halfH * 0.68 };
          const pedGen = new window.StreamlineRoadGenerator(f, pedBounds);
          pedGen.generateAll({ majorSep: pedSep * 2.1, arterialSep: pedSep, minorSep: 9999 });
          pedestrianRoads = (pedGen.majorRoads || []).concat(pedGen.arterialRoads || []).map((r) => ({ ...r, tier: 'pedestrian' }));
          if (!preset.isVilla) {
            plazas.push({ x: centerSpot.x, y: centerSpot.y, rx: preset.superblock ? 72 : 52, ry: preset.superblock ? 56 : 42 });
            if (preset.superblock) {
              plazas.push({ x: centerSpot.x - 240, y: centerSpot.y - 150, rx: 42, ry: 34 });
              plazas.push({ x: centerSpot.x + 240, y: centerSpot.y + 150, rx: 42, ry: 34 });
            }
          }
        }
      }

      let wallPts = null;
      if (preset.hasWall) {
        wallPts = [];
        const wallR = maxR * 0.56;
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const r = wallR * (1 + 0.11 * Math.sin(a * 3 + 0.5) + 0.06 * Math.cos(a * 5 - 0.3));
          wallPts.push({ x: centerSpot.x + Math.cos(a) * r, y: centerSpot.y + Math.sin(a) * r });
        }
      }

      const metrics = this._computeMetrics(majorRoads, arterialRoads, minorRoads, pedestrianRoads, bounds, majorSep, arterialSep, minorSepVal, preset);
      return {
        preset, bounds, field: f, terrain: tm, centerSpot,
        majorRoads, arterialRoads, minorRoads, pedestrianRoads,
        plazas, wallPts, bufferZone, metrics,
      };
    }

    _computeMetrics(majorRoads, arterialRoads, minorRoads, pedRoads, bounds, majorSep, arterialSep, minorSep, preset) {
      const polyLen = (roads) => {
        let sum = 0;
        for (let i = 0; i < roads.length; i++) {
          const pts = roads[i].pts;
          for (let k = 1; k < pts.length; k++) sum += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
        }
        return sum / 1000;
      };
      const majorLenKm = polyLen(majorRoads);
      const arterialLenKm = polyLen(arterialRoads);
      const minorLenKm = polyLen(minorRoads);
      const pedLenKm = polyLen(pedRoads);
      const areaKm2 = Math.max(0.1, ((bounds.halfW * 2) * (bounds.halfH * 2)) / 1e6);
      const totalMotorKm = majorLenKm + arterialLenKm + minorLenKm;
      const totalDensity = (totalMotorKm + (preset.enablePedestrian ? pedLenKm : 0)) / areaKm2;

      const activeFinest = preset.isNimby
        ? (preset.bufferRadius || 290)
        : (preset.enableMinor && minorSep > 20)
          ? minorSep
          : (preset.enablePedestrian && preset.pedestrianSep > 0)
            ? (preset.superblock ? (minorSep > 20 ? minorSep : preset.pedestrianSep) : preset.pedestrianSep)
            : (preset.enableArterial ? arterialSep : majorSep);

      const nodeMap = new Map();
      const addNode = (x, y, inc) => {
        const k = `${Math.round(x / 18)},${Math.round(y / 18)}`;
        nodeMap.set(k, (nodeMap.get(k) || 0) + inc);
      };
      const all = majorRoads.concat(arterialRoads, minorRoads, pedRoads);
      let segCount = 0;
      for (const r of all) {
        if (!r.pts || r.pts.length < 2) continue;
        segCount += r.pts.length - 1;
        addNode(r.pts[0].x, r.pts[0].y, 1);
        addNode(r.pts[r.pts.length - 1].x, r.pts[r.pts.length - 1].y, 1);
        for (let i = 2; i < r.pts.length - 2; i += 3) addNode(r.pts[i].x, r.pts[i].y, 2);
      }
      let nFour = 0, nThreeOrDead = 0;
      for (const deg of nodeMap.values()) {
        if (deg >= 4) nFour++;
        else if (deg === 1 || deg === 3) nThreeOrDead++;
      }
      const totJct = Math.max(1, nFour + nThreeOrDead);

      return {
        majorLenKm: +majorLenKm.toFixed(2),
        arterialLenKm: +arterialLenKm.toFixed(2),
        minorLenKm: +minorLenKm.toFixed(2),
        pedLenKm: +pedLenKm.toFixed(2),
        totalDensity: +totalDensity.toFixed(1),
        motorDensity: +(totalMotorKm / areaKm2).toFixed(1),
        avgBlockM: Math.round(activeFinest),
        fourWayPct: Math.round((nFour / totJct) * 100),
        tOrDeadPct: Math.round((nThreeOrDead / totJct) * 100),
        segCount,
      };
    }

    rebuild() {
      this.panels = [];
      const isTerrain = this.terrainMode !== 'flat';
      const singleB = isTerrain ? { halfW: 1650, halfH: 1150 } : { halfW: 960, halfH: 680 };

      if (this.presetKey === 'allCompare') {
        const keys = ['cbd', 'commercial', 'pedestrian', 'residential', 'industrial', 'town'];
        const subB = isTerrain ? { halfW: 1100, halfH: 780 } : { halfW: 540, halfH: 380 };
        for (let i = 0; i < keys.length; i++) {
          this.panels.push(this._generateSingleZone(this.getPresetMeta(keys[i]), subB, null, i * 131));
        }
        this.metrics = this.panels[0].metrics;
      } else if (this.presetKey === 'industrialCompare' && window.IndustrialZonePlanner) {
        const kinds = ['mining', 'forestry', 'oil', 'heavy'];
        const tm = this._getOrBuildTerrain(this.terrainMode, this.seed);
        const planner = new window.IndustrialZonePlanner(this.mainField, null);
        for (let i = 0; i < kinds.length; i++) {
          const z = planner.buildLabPreviewZone(kinds[i], 1.0, this.seed + i * 73, tm);
          const arch = window.INDUSTRIAL_ARCHETYPES[kinds[i]];
          const bnd = z.bounds;
          const majR = z.roads.filter((r) => r.tier === 'major');
          const artR = z.roads.filter((r) => r.tier === 'arterial');
          const minR = z.roads.filter((r) => r.tier === 'minor');
          const metrics = this._computeMetrics(majR, artR, minR, [], bnd, Math.round(175 * arch.sepMul), Math.round(92 * arch.sepMul), arch.pcbDualScale ? 48 : 0, { enableMinor: Boolean(arch.pcbDualScale), enableArterial: true, enablePedestrian: false });
          this.panels.push({
            preset: { id: kinds[i], name: arch.label, shortName: arch.shortLabel, bgTint: 'rgba(100, 116, 139, 0.05)', accent: arch.accent, note: arch.note },
            bounds: bnd, field: this.mainField, terrain: tm, centerSpot: { x: 0, y: 0 },
            majorRoads: majR, arterialRoads: artR, minorRoads: minR, pedestrianRoads: [],
            plazas: [], wallPts: null, bufferZone: null, metrics,
          });
        }
        this.metrics = this.panels[0].metrics;
      } else if (this.presetKey === 'exurbanCompare') {
        const keys = ['farmland', 'village', 'nimby', 'villa'];
        const subB = isTerrain ? { halfW: 1250, halfH: 880 } : { halfW: 720, halfH: 500 };
        for (let i = 0; i < keys.length; i++) {
          this.panels.push(this._generateSingleZone(this.getPresetMeta(keys[i]), subB, null, i * 197));
        }
        this.metrics = this.panels[0].metrics;
      } else {
        const p = this.getPresetMeta(this.presetKey);
        const z = this._generateSingleZone(p, singleB, this.params, 0);
        this.panels.push(z);
        this.metrics = z.metrics;
      }
    }

    /**
     * 在实验室面板内绘制真实 v9.12 第一自然地形（海湾海面 / 湖泊 / 山脉等高线 / 绿地公园）。
     * @private
     */
    _drawTerrainBackdrop(ctx, zone, toScreen, scale, rx, ry, rw, rh) {
      const tm = zone.terrain;
      if (!tm) return;

      // 1) 若在浏览器环境中直接调用 v9.12 原生 TerrainManager.render，若在无 DOM Node 渲染器中则采样 BayTerrainField 栅格
      if (typeof document !== 'undefined' && tm.render) {
        const adapter = {
          ctx,
          canvas: { width: rx + rw, height: ry + rh },
          worldToScreen: toScreen,
          cam: { zoom: scale },
        };
        tm.render(adapter);
        return;
      }

      // Node/Cairo 轻量栅格保真绘制（直接采样真实 BayTerrainField.heightGrid / waterMask / mountainMask）
      const bf = tm.bayField;
      if (bf && bf.active) {
        const stepW = Math.max(36, Math.round((zone.bounds.halfW * 2) / 72));
        for (let wx = -zone.bounds.halfW; wx <= zone.bounds.halfW; wx += stepW) {
          for (let wy = -zone.bounds.halfH; wy <= zone.bounds.halfH; wy += stepW) {
            const sp = toScreen(wx, wy);
            const sp2 = toScreen(wx + stepW, wy + stepW);
            const cw = Math.ceil(sp2.x - sp.x) + 1;
            const ch = Math.ceil(sp2.y - sp.y) + 1;
            const bIdx = bf._toIdx ? bf._toIdx(wx, wy) : -1;
            const isWater = bIdx >= 0 && bf.waterMask && bf.waterMask[bIdx] >= 1;
            const isMtn = !isWater && bIdx >= 0 && bf.mountainMask && bf.mountainMask[bIdx] === 1;
            if (isWater) {
              ctx.fillStyle = '#3b82a6';
              ctx.fillRect(sp.x, sp.y, cw, ch);
            } else if (isMtn) {
              ctx.fillStyle = '#8b997a';
              ctx.fillRect(sp.x, sp.y, cw, ch);
            }
          }
        }
      }
      if (tm.features && tm.features.length) {
        for (const ft of tm.features) {
          if (!ft.pts || ft.pts.length < 3) continue;
          ctx.beginPath();
          ft.pts.forEach((pt, idx) => {
            const sp = toScreen(pt.x, pt.y);
            if (idx === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
          });
          ctx.closePath();
          ctx.fillStyle = (ft.type === 'lake' || ft.type === 'wetland') ? '#4fa3c7' : (ft.type === 'park' ? '#95c47a' : '#8d9b7e');
          ctx.fill();
        }
      }
    }

    _drawRoadsList(ctx, roads, toScreen, widthPx, color, casingColor, dashed = false) {
      if (!roads || !roads.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (casingColor && !dashed) {
        ctx.strokeStyle = casingColor;
        ctx.lineWidth = widthPx + 1.8;
        ctx.beginPath();
        for (let i = 0; i < roads.length; i++) {
          const pts = roads[i].pts;
          if (!pts || pts.length < 2) continue;
          const p0 = toScreen(pts[0].x, pts[0].y);
          ctx.moveTo(p0.x, p0.y);
          for (let k = 1; k < pts.length; k++) {
            const pk = toScreen(pts[k].x, pts[k].y);
            ctx.lineTo(pk.x, pk.y);
          }
        }
        ctx.stroke();
      }
      if (dashed) ctx.setLineDash([6, 4]);
      ctx.strokeStyle = color;
      ctx.lineWidth = widthPx;
      ctx.beginPath();
      for (let i = 0; i < roads.length; i++) {
        const pts = roads[i].pts;
        if (!pts || pts.length < 2) continue;
        const p0 = toScreen(pts[0].x, pts[0].y);
        ctx.moveTo(p0.x, p0.y);
        for (let k = 1; k < pts.length; k++) {
          const pk = toScreen(pts[k].x, pts[k].y);
          ctx.lineTo(pk.x, pk.y);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    _renderZoneInRect(ctx, zone, rx, ry, rw, rh, isGridCell) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(rx, ry, rw, rh);
      ctx.clip();

      ctx.fillStyle = '#ece9df';
      ctx.fillRect(rx, ry, rw, rh);

      const scale = Math.min((rw * 0.94) / (zone.bounds.halfW * 2), (rh * 0.88) / (zone.bounds.halfH * 2));
      const cx = rx + rw * 0.5;
      const cy = ry + rh * 0.52;
      const toScreen = (wx, wy) => ({ x: cx + wx * scale, y: cy + wy * scale });

      // 1. 先画真实地形底图（海港 / 湖泊山川 / 平原），再叠加柔和分区色调
      this._drawTerrainBackdrop(ctx, zone, toScreen, scale, rx, ry, rw, rh);
      ctx.fillStyle = zone.preset.bgTint;
      ctx.fillRect(rx, ry, rw, rh);

      // 2. 避邻设施缓冲隔离圈（Buffer Zone）
      if (zone.bufferZone) {
        const bz = zone.bufferZone;
        const p = toScreen(bz.x, bz.y);
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i <= 36; i++) {
          const a = (i / 36) * Math.PI * 2;
          const sp = toScreen(bz.x + Math.cos(a) * bz.outerR, bz.y + Math.sin(a) * bz.outerR);
          if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(220, 38, 38, 0.12)';
        ctx.fill();
        ctx.setLineDash([7, 5]);
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 2.0;
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.beginPath();
        for (let i = 0; i <= 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          const sp = toScreen(bz.x + Math.cos(a) * bz.innerR * 0.72, bz.y + Math.sin(a) * bz.innerR * 0.55);
          if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(120, 113, 108, 0.42)';
        ctx.fill();
        ctx.strokeStyle = '#57534e';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }

      // 3. 张量十字场（包含第一自然地形张量场方向！）
      if (this.showCrossField) {
        ctx.save();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
        ctx.lineWidth = 1;
        const step = Math.round((zone.bounds.halfW * 2) / 16);
        for (let x = -zone.bounds.halfW + step * 0.5; x <= zone.bounds.halfW - step * 0.5; x += step) {
          for (let y = -zone.bounds.halfH + step * 0.5; y <= zone.bounds.halfH - step * 0.5; y += step) {
            if (zone.terrain && zone.terrain.isRoadBlocked(x, y, 10)) continue;
            const t = zone.field.sample(x, y);
            const v = t.getMajor();
            const p = toScreen(x, y);
            const len = Math.max(7, step * 0.24 * scale);
            ctx.beginPath();
            ctx.moveTo(p.x - v.x * len, p.y - v.y * len);
            ctx.lineTo(p.x + v.x * len, p.y + v.y * len);
            ctx.moveTo(p.x + v.y * len * 0.65, p.y - v.x * len * 0.65);
            ctx.lineTo(p.x - v.y * len * 0.65, p.y + v.x * len * 0.65);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 4. 步行广场
      if (this.showPedestrian && zone.plazas && zone.plazas.length) {
        for (const pl of zone.plazas) {
          const p = toScreen(pl.x, pl.y);
          ctx.save();
          ctx.fillStyle = 'rgba(251, 146, 60, 0.34)';
          ctx.strokeStyle = '#ea580c';
          ctx.lineWidth = 1.6;
          ctx.fillRect(p.x - pl.rx * scale, p.y - pl.ry * scale, pl.rx * 2 * scale, pl.ry * 2 * scale);
          ctx.strokeRect(p.x - pl.rx * scale, p.y - pl.ry * scale, pl.rx * 2 * scale, pl.ry * 2 * scale);
          ctx.restore();
        }
      }

      // 5. 分级道路渲染
      if (this.showPedestrian && zone.pedestrianRoads.length) {
        const pedCol = zone.preset.isVilla ? '#10b981' : '#ea580c';
        this._drawRoadsList(ctx, zone.pedestrianRoads, toScreen, Math.max(1.5, 4.2 * scale), pedCol, '#fed7aa', true);
      }
      if (this.stage >= 3) {
        this._drawRoadsList(ctx, zone.minorRoads, toScreen, Math.max(1.2, 3.6 * scale), '#ffffff', '#94a3b8', false);
      }
      if (this.stage >= 2) {
        const artCol = zone.preset.isFarmlandRoad ? '#bef264' : '#fde047';
        this._drawRoadsList(ctx, zone.arterialRoads, toScreen, Math.max(2.0, 6.2 * scale), artCol, '#64748b', false);
      }
      const majCol = zone.preset.isNimby ? '#ef4444' : '#fb923c';
      this._drawRoadsList(ctx, zone.majorRoads, toScreen, Math.max(3.0, 9.2 * scale), majCol, '#334155', false);

      // 6. 历史老城石墙
      if (zone.wallPts && zone.wallPts.length >= 3) {
        ctx.save();
        ctx.beginPath();
        zone.wallPts.forEach((pt, idx) => {
          const sp = toScreen(pt.x, pt.y);
          if (idx === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();
        ctx.strokeStyle = '#57534e';
        ctx.lineWidth = Math.max(3.5, 10 * scale);
        ctx.stroke();
        ctx.strokeStyle = '#d6d3d1';
        ctx.lineWidth = Math.max(1.4, 3.6 * scale);
        ctx.stroke();
        ctx.restore();
      }

      // 7. 分区标题与定量指标条
      const m = zone.metrics;
      const tLabel = this.terrainMode === 'bay' ? '海港半岛' : this.terrainMode === 'inland_hills' ? '湖泊山川' : '无限平原';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
      const boxH = isGridCell ? 46 : 56;
      const boxW = Math.min(rw - 16, isGridCell ? rw - 16 : 720);
      ctx.fillRect(rx + 8, ry + 8, boxW, boxH);
      ctx.strokeStyle = zone.preset.accent;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(rx + 8, ry + 8, boxW, boxH);
      ctx.fillStyle = '#f8fafc';
      ctx.font = `bold ${isGridCell ? 13 : 16}px "DejaVu Sans", "Droid Sans Fallback", sans-serif`;
      ctx.fillText(`${zone.preset.name} [${tLabel}]`, rx + 16, ry + (isGridCell ? 25 : 29));
      ctx.fillStyle = '#93c5fd';
      ctx.font = `${isGridCell ? 11 : 12}px "DejaVu Sans", "Droid Sans Fallback", sans-serif`;
      const statTxt = isGridCell
        ? `密度 ${m.totalDensity} km/km2 | 街区 ${m.avgBlockM}m | 1/2/3级 ${m.majorLenKm}/${m.arterialLenKm}/${m.minorLenKm}km${m.pedLenKm > 0 ? ' 步' + m.pedLenKm : ''}`
        : `总密度 ${m.totalDensity} km/km2 | 街区 ${m.avgBlockM}m | 一级:${m.majorLenKm}km 二级:${m.arterialLenKm}km 三级:${m.minorLenKm}km${m.pedLenKm > 0 ? ' 步行:' + m.pedLenKm + 'km' : ''} | T字/尽端:${m.tOrDeadPct}%`;
      ctx.fillText(statTxt, rx + 16, ry + (isGridCell ? 43 : 51));

      ctx.restore();
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(rx, ry, rw, rh);
    }

    render(renderer) {
      const ctx = renderer.ctx;
      const w = renderer.canvas.width;
      const h = renderer.canvas.height;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);

      if (!this.panels.length) this.rebuild();

      if (this.presetKey === 'allCompare' && this.panels.length === 6) {
        const cols = 3, rows = 2, pad = 10;
        const cellW = (w - pad * (cols + 1)) / cols;
        const cellH = (h - pad * (rows + 1)) / rows;
        for (let i = 0; i < 6; i++) {
          const c = i % cols, r = Math.floor(i / cols);
          this._renderZoneInRect(ctx, this.panels[i], pad + c * (cellW + pad), pad + r * (cellH + pad), cellW, cellH, true);
        }
      } else if ((this.presetKey === 'exurbanCompare' || this.presetKey === 'industrialCompare') && this.panels.length === 4) {
        const cols = 2, rows = 2, pad = 10;
        const cellW = (w - pad * (cols + 1)) / cols;
        const cellH = (h - pad * (rows + 1)) / rows;
        for (let i = 0; i < 4; i++) {
          const c = i % cols, r = Math.floor(i / cols);
          this._renderZoneInRect(ctx, this.panels[i], pad + c * (cellW + pad), pad + r * (cellH + pad), cellW, cellH, true);
        }
      } else if (this.panels.length >= 1) {
        this._renderZoneInRect(ctx, this.panels[0], 0, 0, w, h, false);
      }
    }
  }

  window.STREET_TYPOLOGY_PRESETS = TYPOLOGY_PRESETS;
  window.StreetTypologyLabController = StreetTypologyLabController;
})();
