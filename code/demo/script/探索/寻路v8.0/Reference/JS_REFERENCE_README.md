# JS 参考原型说明（Reference Prototypes）

本目录包含已通过实测验证的两个交互式 HTML/JS 原型，双击即可在任意现代浏览器（Chrome / Edge / Safari）中离线打开运行（无需本地服务器，样式仅依赖 Tailwind CDN，离线状态下核心 Canvas 仿真仍可正常运行）。

---

## 文件清单

1. **`planet_5000_lru_pathfinding_bench.html`（核心主参考）**
   - **对应阶段**：本次 **寻路算法 v8.0** 的直接功能与算法行为基准。
   - **实现特性**：
     - `5000 × 5000` 格映射为 `250 × 250`（62,500 个 `20×20` Chunk）宏网格；
     - 7 大功能区（中·主城、内环·商业、外环·住宅、西·森林、东·工业、北·农业、南·高新），约 216 栋建筑；
     - 稀疏网状主干道 + 大片无路荒野；
     - 120 名默认小人（2~3 人/户），每人独立 `[Home, Work, Shop]` 个人三角，支持点「追踪1人」高亮；
     - 30% 透明度绿/黄/红通路层切换；
     - 3 个 10% 局部更新按钮（山体/缓坡、天堑断层、主干道施工/修复）；
     - 右侧实时监控：累计 LRU 命中率、近 200 次实时命中率、合并次数、版本过期重算、队列排队、单帧寻路耗时、主干道 vs 荒野实时人数。

2. **`demo6_pathfinding_preview.html`（视觉与球面通路层参考）**
   - **对应阶段**：前期 3D 球面局部表皮 30% 透明度绿/黄/红通路层视觉参考，可供对照阻挡与坡度配色质感。

---

## 核心函数 → Unity C# 强解耦模块映射表

> 注意：JS 原型为单文件快速验证版；**Unity C# 正式实现严禁照搬单文件写法**，必须按任务书拆分为强解耦模块。

| JS 参考原型中的函数/数据结构 | 对应 C# 强解耦模块建议 | 核心注意事项 |
| :--- | :--- | :--- |
| `chunkType`, `chunkRegion`, `chunkTraffic`, `rebuildRegions()` | `FlatChunkGridSpace : INavigationSpace` | 使用扁平数组 / `NativeArray`，连通域重建仅在阻挡变化时触发 |
| `chunkVersion[]` | `TerrainVersionService : ITerrainVersionService` | 局部变更仅递增受影响格版本号，不扫描全图小人或全表 LRU |
| `runMacroAStar()` | `HpaStarPathfinder : IPathfindingStrategy` + `MedievalPedestrianCostProvider : ITraversalCostProvider` | 代价计算必须抽离为策略接口，支持未来替换为现代拥堵/星际3D飞行 |
| `lruCache`, `lruGet()`, `lruPut()`, `isPathVersionValid()` | `VersionedLruPathCache : IPathCache` | **仅缓存规范 `建筑→建筑` 路径**；读取时惰性比对路径快照版本号 |
| `requestPath()`, `processPathQueue()`, `pfQueue`, `pfQueueMap` | `PathRequestPipeline` | `O(1)` 连通域预检 → LRU 查询 → 同请求合并 → 限流队列 → Job/多线程求解 |
| `updateAgents()` 前向 6 格检查 | `AgentNavigationComponent` | 仅检查前方若干格版本号，身后断点直接忽略 |
| `relocateTrappedAgents()` + `blockedCooldown` + 道路降级为 `T_GREEN` | `MutationRecoveryHandler` | **关键避坑**：绝不让被困小人每帧死循环发请求刷爆队列与 LRU 分母 |
