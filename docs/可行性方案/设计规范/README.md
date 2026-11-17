# 设计规范

给「少写 Unity、习惯 SpringBoot / Android」的维护者用的仓库约定。先看目录与交付，再看代码分层。

| 文档 | 内容 |
|------|------|
| [仓库目录与交付规范.md](./仓库目录与交付规范.md) | `art` / `resource` / 归档·废弃 / gitignore |
| [Unity代码分层规范.md](./Unity代码分层规范.md) | Demo 工程怎么按模块分，对照 Spring / Android |

原则一句话：

- **权威数据在脚本 + resource（本机）**  
- **给人看的交付在 art/yyyymmdd**  
- **中间垃圾进 archive / 废弃（不入库）**  
- **Unity 只放可运行与可引用的代码/场景/.meta**
