# ArchEcho · 郑景文的个人主页

一个简洁的个人介绍和 Markdown 博客，使用 Astro 构建，部署在 GitHub Pages。

网站：https://imwen-97.github.io/

## 发布文章（只需修改 Markdown）

一级文件夹就是文章分类，文件夹名称会自动成为主页按钮和分类页面标题。先使用以下四类：

```text
src/content/BlogPosts/
├── 文献阅读/
│   └── attacc-reading.md
├── 感悟随笔/
│   └── welcome-to-archecho.md
├── 经验记录/
│   └── study-method.md
└── 放松娱乐/
    └── weekend.md
```

每篇文章开头填写：

```yaml
---
title: "AttAcc 论文阅读笔记"
date: "2026-10-30"
tags: ["PIM", "LLM", "Attention"]
excerpt: "简短的文章摘要（可省略，省略时从正文提取）。"
draft: false
pinned: false
---

# 论文要解决什么问题？

这里直接使用标准 Markdown 写正文。
```

- `title` 和 `date` 必填，日期使用 `YYYY-MM-DD`。
- **无需填写 `category`**：类别只由 `.md` 所在的一级文件夹决定，避免分类信息重复或冲突。
- `tags` 是跨分类的关键词，如 `PIM`、`读书`；`tags` 与 `excerpt` 都可省略。
- `draft: true` 表示草稿：公开构建不会生成文章页面，也不会进入分类、标签、搜索和 RSS；本地运行 `npm run dev` 则可预览并显示“草稿预览”标识。默认是 `false`。
- `pinned: true` 表示置顶：文章在全部文章、分类、标签列表中优先显示，默认是 `false`。多篇置顶文章按日期倒序排列。
- 文章页会根据二、三级标题（`##` / `###`）自动生成目录，并显示预计阅读时长、上一篇与下一篇。
- 文件名建议使用英文和连字符；同一分类可以继续创建多层子文件夹。
- 新增一级文件夹时，主页入口和对应分类页面自动生成；目前四个文件夹即使为空也会显示。
- 文章会自动加入 **/blog 文章列表、分类页、标签页、站内搜索和 RSS**。无需手动维护列表或路由。
- 提交到 `main` 后，GitHub Actions 自动构建网站。

例如：新建 `src/content/BlogPosts/文献阅读/attacc-reading.md`，文章将发布在 `/blog/文献阅读/attacc-reading/`，并自动出现在“文献阅读”分类和对应标签筛选中。

> 注意：新增文件夹时 Git 无法追踪纯空目录。可以先放一篇 `.md`，或放一个空的 `.gitkeep` 文件。

> **草稿隐私提醒：此仓库为公开 GitHub 仓库。** `draft: true` 只能隐藏网站中的文章，Markdown 原文件如果已经提交到 GitHub，仍然对所有人可见。敏感或尚未准备公开的稿件请只保存在本地（不要提交到公共仓库）。

## 修改个人信息

- 主页文案：`src/pages/index.astro`
- 网站标题、GitHub 地址等：`src/settings.ts`
- 导航：`src/layouts/Layout.astro`
- 视觉样式：`src/styles/global.css`

## 本地预览及检查

需要 Node.js 24（或满足当前 Astro 的 Node 版本要求）：

```bash
npm ci
npm run dev
```

打开 http://localhost:4321。

```bash
npm test
npm run lint
npm run check
npm run build
```

## GitHub Pages 发布

仓库为 `ImWen-97/ImWen-97.github.io`。请在 **Settings → Pages → Build and deployment** 中将 Source 设为 **GitHub Actions**，使用 `.github/workflows/deploy.yml` 自动发布。

改编自 MIT 许可的 [Astro Academia](https://github.com/maiobarbero/astro_academia)，原始许可证保留在 `LICENSE`。

## 文献调研管理

- 公开入口：`/research/`，包含日常调研、专项调研及人员列表。论文基础数据统一存储，任务和人员独立维护调研记录。
- 本地管理：先运行 `npm ci`，再运行 `npm run research:admin`，浏览器打开 `http://127.0.0.1:4178/`。本地管理工具只绑定 127.0.0.1，不部署至 GitHub Pages。
- 本地可视化工具维护论文、人员、专项、任务和阶段总结，提供 CSV / JSON / BibTeX 论文导入与导出、完整 JSON 备份、数据校验和专项批量分配。
- 论文：`src/data/research/papers.json`；人员：`people.json`；专项：`projects.json`；调研任务：`records.json`；阶段总结索引：`stages.json`。
- 个人调研 Markdown：`src/content/ResearchNotes/<记录ID>.md`；阶段总结 Markdown：`src/content/ResearchStages/<阶段ID>.md`。
- 执行 `npm run research:validate`、`npm test`、`npm run check`、`npm run build` 检查，之后 `git add . && git commit -m 'Update research data' && git push` 自动发布。
- **安全限制**：公开仓库内的论文、人员姓名、任务分配和调研总结均公开可读；不要提交私密文件或未公开调研材料。`.research-backups/` 已被 Git 忽略，但仍建议在本地加密备份。管理员不支持远程写入。JSON 恢复会替换当前五份元数据，导入前请另存备份。

- 专项综合总结：`src/content/ResearchProjects/<专项ID>.md`；在本地管理工具的专项列表点击「综合总结」编辑。

- 本地管理工具支持「合并标签」批量更新所有调研记录标签，以及「日常批量分配」。项目列表中的「批量分配」仅作用于对应专项。批量分配输入的是论文和人员的稳定 ID，可从列表中复制。

## 会议 Session 分组

Session 是**专项中的论文分组信息**，不属于全局论文基础信息，也不绑定调研人员。同一论文可在不同专项中拥有不同 Session，多个负责人共享同一专项的 Session 归属。无需更改旧 JSON：若专项缺少 `paperSessions`，默认显示“未分组”。

- 打开本地管理后台，在“专项”列表点击「Session 分组」，可以为已分配论文设置 Session。相同名字的 Session 自动合并分组。
- 在专项页面的“论文清单”区域，选择「列表视图」或「按 Session 分组」。支持 Session 下拉筛选，并与关键词、人员、状态、多标签筛选组合使用；分组显示记录总数和已完成数。“未分组”保持可见。
- 在后台“导入 / 导出”页面选择专项，导入 CSV / JSON / BibTeX。CSV 可使用 `title,doi,session,personId,status,tags` 等列；BibTeX 可携带自定义 `session` 字段。后台复用已有论文，创建独立专项任务并更新当前专项的 Session 分组。CSV 按专项导出时包含 Session。
- 完整 JSON 的 `projects.json` 中，一个专项可含 `paperSessions: {"paper-id":"Session 3: Memory Systems"}`。原有文章与调研数据无需迁移。
