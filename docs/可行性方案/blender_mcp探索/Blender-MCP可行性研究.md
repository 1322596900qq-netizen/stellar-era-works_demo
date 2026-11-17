# Blender MCP 可行性研究：会不会比「AI 直接写脚本建图」更提效？

> 对应任务树 view：`研究Blender MCP`  
> 本文只做调研与结论，**本机尚未接入 MCP、未做实测建图**。  
> 日期：2026-11-17

---

## 1. 问题

当前工作流常见两种：

| 方式 | 做法 |
|------|------|
| **A. AI 直接建图 / 写脚本** | 让 AI 生成 `.py` / 改工程脚本 → 人在 Blender 里跑，或批处理 `blender -b -P` |
| **B. Blender MCP** | Cursor / Claude 通过 MCP 连上正在开着的 Blender，现场执行 `bpy`、看视口截图、再改 |

想确认：**这台电脑若接入 Blender MCP，探索建图是否比 A 更好、更快？**

---

## 2. Blender MCP 是什么（两类）

### 2.1 社区主流：`mcp-for-blender`（原 `blender-mcp`）

- 仓库：[ahujasid/mcp-for-blender](https://github.com/ahujasid/mcp-for-blender)（星数很高，持续维护）  
- 站点：[mcp-for-blender.com](https://www.mcp-for-blender.com/)  
- **要求 Blender ≥ 3.0**（对我们现有工具链友好）  
- 架构：

```text
Cursor / Claude
    │  MCP tools
    ▼
mcp-for-blender（本地 Python / uvx）
    │  TCP JSON  localhost:9876
    ▼
Blender 插件（在已打开的 GUI Blender 里跑 bpy）
```

核心能力（与建图相关）：

| 能力 | 作用 |
|------|------|
| `execute_blender_code` | AI 写的 Python 直接在当前 Blender 里执行 |
| `get_scene_info` / 物体摘要 | 读场景结构，避免瞎改 |
| `look` / 视口截图类 | AI **看见**当前画面再迭代 |
| 资产检索 / 生成（可选） | Poly Haven、Sketchfab、Meshy / Tripo / Rodin 等（常需 API Key） |

安全：默认可执行任意 Python；可用 `BLENDER_MCP_SAFE_MODE=1` 挡一部分危险调用。官方/社区均强调：**先存盘、别暴露 9876 端口**。

### 2.2 官方 Lab：`blender.org/lab/mcp-server`

- [Blender Lab MCP Server](https://www.blender.org/lab/mcp-server/)  
- **要求 Blender 5.1+**  
- 更偏「文档 / 场景分析 / 受控工具集」，也有 `execute_blender_code`  
- 对我们短期：**版本门槛高**，不是第一优先；长期可跟官方路线。

**本仓库短期建议跟社区 `mcp-for-blender`，除非你们已升到 5.1。**

---

## 3. 和「AI 直接写脚本」差在哪

```text
方式 A：写脚本
  提示 → 生成 .py → （人跑 / -b 跑）→ 出图或 .blend
  AI 默认「看不见」视口，除非你再把截图丢回对话

方式 B：MCP
  提示 → 连活 Blender → 改场景 → 截图回来 → 再改 → …
  闭环在同一会话里，人也能在 Blender 窗口里盯着看
```

| 维度 | A 脚本 | B MCP |
|------|--------|-------|
| **视觉闭环** | 弱（要手动截图回传） | **强**（工具直接看视口） |
| **探索速度（第一版长什么样）** | 中：改脚本→重跑有摩擦 | **快**：口头改「弓再尖一点」立刻生效 |
| **可复现 / 入库** | **强**：脚本即真理 | 弱：结果在会话里，历史靠聊天 |
| **批量 / 并行** | **强**（多进程 -b） | 弱：一个 Blender、一个端口、不能多代理抢 |
| **质量门禁**（面数、命名） | 可写进脚本 assert | 难自动卡死，靠人眼 |
| **适合我们的母星 / 河流管线** | **生产主路径** | **探索 / 调造型主路径** |
| **风险** | 写坏文件可 git 回滚脚本 | 可能改坏当前打开的 .blend |

业界实践（SumGuy 等 2026 实测总结）也收敛到同一句：

> **Live MCP 探索造型；定稿后抽出 headless 脚本做可复现生产。**

这和我们 `code/demo/script/` + `resource/探索` 的方向一致，不是二选一替换。

---

## 4. 会不会提效？——针对我们项目的判断

### 4.1 会明显提效的场景

1. **概念探索**：新建筑块、新道具、河流预览造型、「先看看像不像」  
2. **对着现有 `.blend` 改**：打开 `m0_little_planet_r1000.blend`，让 AI 查物体树、改材质、挪相机、出预览图  
3. **人机共创**：你看着视口说「湖面再透一点 / 云再少」，比反复改 py 再跑整颗星快  
4. **排障**：脚本跑挂了，MCP 读场景摘要 + 截图，比纯日志快

### 4.2 不一定更快、甚至更慢的场景

1. **已定算法的批量生成**（整星地形、河流策略拟合、r1000 重建）——脚本一次跑完更稳  
2. **要入库的权威资产**——必须以可复现脚本 / 固定参数为准，MCP 会话不能当权威源  
3. **复杂空间关系一次到位**——LLM 空间感仍弱，常要多轮截图纠偏，token 与时间都会烧  
4. **两人/两 Agent 同时改同一颗星**——MCP 单会话，会互相踩

### 4.3 相对「纯口头让 AI 建图（不跑 Blender）」

若「直接建图」= 只生成描述或假想结构、**不进 Blender**：MCP **一定更强**（有真实 mesh / 灯光 / 相机）。  
若「直接建图」= **已经在写 bpy 脚本并跑**：MCP 主要赢在 **反馈环**，不赢在最终资产质量上限。

**结论（预期，待实测验证）：**

- **探索提效：是（中高）** —— 尤其第一次造型、改现有 blend、视觉迭代。  
- **生产提效：有限** —— 定稿后仍应落回脚本；MCP 不替代 `build_m0_planet.py` / 河流策略脚本。  
- **推荐姿态：MCP 当「探索加速器 + 审稿窗」，脚本当「数字孪生权威」。**

---

## 5. 接入成本（本机）

| 项 | 说明 |
|----|------|
| 软件 | Blender 3.0+（社区 MCP）；官方 MCP 要 5.1+ |
| 运行时 | `uv` / `uvx`；Windows Cursor 常用 `cmd /c uvx mcp-for-blender` |
| 插件 | `uvx mcp-for-blender install-addon`，视口 N 面板启 MCP Server |
| Cursor | Settings → MCP，或项目 `.cursor/mcp.json` |
| 约束 | **同一时间只连一个客户端**（别 Cursor + Claude Desktop 双挂） |
| 安全 | 先复制 `.blend` 再玩；生产盘建议 `BLENDER_MCP_SAFE_MODE=1` |

示例（Windows Cursor）：

```json
{
  "mcpServers": {
    "blender": {
      "command": "cmd",
      "args": ["/c", "uvx", "mcp-for-blender"],
      "env": {
        "BLENDER_MCP_SAFE_MODE": "1",
        "DISABLE_TELEMETRY": "true"
      }
    }
  }
}
```

---

## 6. 建议的验证实验（小、可量化）

若决定试接入，用同一需求对比 A/B，各做一轮：

**实验题（建议）：** 在副本 `m0_little_planet_r1000` 上，给赤道某大陆加一条「可视化示意河」（不必进生产水文），并导出一张预览 PNG。

| 指标 | 记什么 |
|------|--------|
| 墙钟时间 | 从提需求到满意预览 |
| 迭代次数 | 改了几轮 |
| 是否可复现 | 能否一键重放得到近似结果 |
| 事故 | 是否弄坏 blend、是否误删物体 |

验收标准（提效成立）：

- MCP 路径墙钟时间 **明显短于**「写完整脚本再跑」的探索阶段；且  
- 结束后能让 AI **抽出**一段可入库的 bpy / 说明，接到现有 `script/探索`。

若不短、或弄坏文件成本高 → 维持脚本为主，MCP 仅作偶尔审稿。

---

## 7. 与现有管线怎么叠

```text
探索：Cursor + Blender MCP（活会话、截图迭代）
    ↓ 满意后
抽取：生成/更新 code/demo/script/... 可复现脚本
    ↓
生产：blender -b / Unity 导入 resource/探索 权威 FBX
    ↓
交付：art/日期/ 只留 gif 等约定产物；过程进 art/archive/
```

**不要**让 MCP 直接改 `resource/探索` 里唯一权威 blend 而不备份。

---

## 8. 总判

| 问题 | 答案 |
|------|------|
| 接入会不会比「AI 直接建图」好？ | **探索阶段：大概率更好**（有视口闭环）；**生产阶段：脚本仍更优** |
| 值不值得在这台电脑接？ | **值得做一次小实验**；成本低，风险可控（用副本 + safe mode） |
| 会不会替代现有星球/河流脚本？ | **不会、也不该**；是上游探索加速，不是权威源 |

---

## 9. 参考

- [mcp-for-blender.com](https://www.mcp-for-blender.com/) / [How it works](https://www.mcp-for-blender.com/docs/concepts/how-it-works)  
- [GitHub ahujasid/mcp-for-blender](https://github.com/ahujasid/mcp-for-blender)  
- [Blender Lab 官方 MCP](https://www.blender.org/lab/mcp-server/)  
- [Blender MCP vs Headless bpy（实践对比）](https://sumguy.com/blender-mcp-vs-headless-bpy/)  
- [ChatForest 评测：空间感与安全](https://chatforest.com/reviews/blender-mcp-server/)  

---

*状态：调研完成，待你决定是否在本机做 §6 小实验。*
