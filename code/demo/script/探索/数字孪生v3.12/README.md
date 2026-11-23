# 数字孪生 v3.12 · 树分布自然化

- **反思**：`docs/问题修复及反思/17-树分布/20261123-v3.11网格占位导致等距与假截图.md`
- **规则**：`TreeDistributionCore`（密区 CTC≈0.22×冠幅、心密缘疏）
- **接线**：`PlanetManager.BuildTreeSpecs`（主斑 + 卫星 + 纬向林带 + 微簇散生）
- **验收（只用 script/unity，不开 Hub 菜单）**：

```powershell
cd code\demo\script\unity
powershell -ExecutionPolicy Bypass -File .\capture-sixviews.ps1
```

输出：`art/探索/数字孪生v3.12/`（六视图 + 近景）。玩家包会自动从 MainMenu 切到 Demo4。
