# 上海现代建筑实验 V2.1（城市沙盘 + 30 套资产图鉴）

面向《星纪工厂》「城市生成 → 转3D → 现代」的 3D 资产与风格化实验工程，视觉色彩与精细度对标 `建设v7.1`（`sRGBEncoding` + `ACESFilmicToneMapping` 哑光黏土基准），图鉴交互 1:1 对齐 `中世纪建筑实验V1.1`。

## 快速运行

- **手机端直开**：直接点击打开 `index_standalone.html`（已内联全部 CSS / JS / Three.js，兼容安卓 `content://` 离线运行）。
- **PC / 本地开发**：用任意静态服务器或浏览器打开 `index.html`；修改源码后执行 `node build_standalone.js` 即可重新生成 `index_standalone.html`。

## 目录结构

- `index.html` / `index_standalone.html` / `build_standalone.js`
- `css/style.css` — 桌面端右侧图鉴抽屉 + 手机竖屏可折叠底部抽屉样式
- `js/palette_and_materials.js` — 哑光黏土/幕墙玻璃/沥青道路程序化材质库
- `js/terrain_and_water.js` — 黄浦江 S 弯水体与地形底座
- `js/asset_library_v2.js` — 30 套精细资产（`低密现代 5` / `中高密现代 6` / `道路系统 6` / `地标与设施 9` / `载具与植被 4`），内置 `LOD0/LOD1/LOD2`
- `js/city_builder_v2.js` — 上海城市微缩沙盘 `InstancedMesh` 合批装配
- `js/camera_and_gallery_v2.js` — 城市全景与资产图鉴双模式控制器
- `vendor/three.min.js` — 本地离线 Three.js

## 资产调用接口

```js
const { catalog, byId } = window.Diorama3D.buildAssetCatalog();
// 例如获取 1F 便利店精模 / 四车道沥青主干道标准 LOD1：
const shopGeo = byId['low_1f_shop'].lods.high.geo;
const roadGeo = byId['road_asphalt_4lane'].lods.medium.geo;
```
