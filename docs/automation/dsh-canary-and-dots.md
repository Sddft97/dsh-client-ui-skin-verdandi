# DSH Real-Host Canary & OpenAI Dots Automation Guide

这套自动化闭环把 **免费云端实机验证（GitHub Actions）** 和 **订阅制诊断修复（OpenAI Dots）** 拆成接力结构，做到**零额外 API Key、零外部第三方插件误报、零空闲额度浪费、改完必实机复验**。

---

## 1. 整体闭环架构与防误报护栏

```text
[1. 免费侦察 + 免费实机筛查]  .github/workflows/dsh-canary.yml
  每 6 小时检查官方 npm `@deepseek-ai/dsh` 的 latest / next / alpha
  （不依赖任何外部社区第三方包；刚发布不足 15 分钟的新版自动延后一轮，避开多包同步竞态）
    ├─ 指纹未变（Actions 缓存命中）──► 15 秒跳过，零资源消耗
    └─ 有新版 / 源码有变 ──► 在免费 ubuntu-latest 上跑真 dsh web + 无头 Chromium：
                            · 静态宿主契约扫描（slot / data-* / CSS-module 后缀 / API）
                            · 双矩阵实机跑测（均全程 --offline 链接本地包，autoInstallPeers: false）：
                                - clean：官方纯净 DSH
                                - shim：叠加仓库内置零依赖 `@verdandi-canary/community-shim`
                                  （在真宿主内持续往布局列打旧版 `data-pane`，稳定复现社区兼容层干扰）
                            · 实机断言失败时自动在全新隔离 DSH_HOME 内同跑复验 1 次去抖
          ├─ 全绿（pass）──► 写入通过指纹缓存；若此前有同版本 dsh-compat Issue 则自动关闭
          ├─ 环境/网络/注册表异常（infra_error, exit 2）──► 仅写 Summary 警告，不写通过缓存、绝不开 dsh-compat Issue
          └─ 确认兼容性回归（compat_fail, exit 1）──► 上传全部截图 + report.json Artifact，
                            自动开/更新带 `dsh-compat` 标签的 Issue（含失败表、上游源码 diff 链接、复现命令）
                                    │
                                    ▼
[2. 订阅制智能诊断与修补]  OpenAI Dots（直接用现有 ChatGPT Plus/Pro 订阅，无需 API Key）
  监听本仓库的 `dsh-compat` Issue 或 PR 评论事件（或低频扫未关闭的 `dsh-compat` Issue）
    └─ 读取 Issue 证据 + 下载截图 / 看上游 deepseek-harness diff
       ──► 精准定位根因 ──► 开分支改 src/、补单测、运行 pnpm build 重建 lib/
       ──► 提交 Draft PR（标题含目标 DSH 版本，正文写 `Fixes #<issue>`）
                                    │
                                    ▼
[3. 免费实机自动复验回环]  .github/workflows/dsh-canary.yml (pull_request)
  Dots 每次推 PR 分支 ──► GitHub Actions 自动识别 PR 提到的 DSH 版本并重跑完整实机验证
    ├─ 仍失败 ──► 更新 PR 置顶评论贴出剩余失败项与新截图命令 ──► Dots 收到 PR 评论继续修
    └─ 全绿   ──► PR 评论变绿 PASS（附前后截图 Artifact）──► 你人工审核 Merge + 打 tag 自动发 npm
```

---

## 2. 本地实机验证常用命令

所有脚本位于 `scripts/canary/`，不需要 DeepSeek API Key，也不碰你日常使用的 `~/.dsh`。

```bash
# 1. 先确保构建产物与源码一致
pnpm build

# 2. 对本机已装的 dsh 跑双矩阵（官方纯净 + 内置零依赖社区 shim 模拟插件）
pnpm canary -- --dsh local --preset clean,shim

# 3. 对 npm 上的最新预览版（next / alpha）跑双矩阵
pnpm canary -- --dsh next --preset clean,shim
pnpm canary -- --dsh alpha --preset clean,shim

# 4. 如需手动叠加某个真实社区第三方插件排查冲突，仍可通过 --extra-plugin 指定
pnpm canary -- --dsh 0.4.0-rc.1 --preset clean --extra-plugin @linxin666/dsh-client-ui-skin-center

# 5. 只做静态宿主契约扫描（不开浏览器，秒出结果）
pnpm canary -- --dsh alpha --audit-only
```

> Windows PowerShell 提示：传入多个 preset 时建议加引号 `--preset 'clean,shim'`（脚本也兼容空格分隔和重复 `--preset`）。
>
> 首次拉取某个 DSH 版本会缓存到 `.canary-cache/dsh/<version>`（已 gitignore），后续复跑直接命中缓存。`clean` 与 `shim` 预设在 profile 安装阶段均使用 `autoInstallPeers: false` + `--offline`，不会访问外部 npm。输出报告与 9 张状态截图默认写入 `output/canary/`（已 gitignore）。

---

## 3. OpenAI Dots 接入配置步骤

### 第一步：连接 GitHub 仓库
1. 在 ChatGPT 中打开 **Dots**，新建一个常驻 Dot，命名为例如 **`Verdandi DSH 兼容性值班员`**。
2. 在该 Dot 的连接/工具权限中授权 **GitHub**，作用域限定为 `Sddft97/dsh-client-ui-skin-verdandi`（以及公开只读访问 `deepseek-ai/deepseek-harness` 用于查阅上游变更）。
3. 保持 **Action Gates** 开启：允许 Dot 自动读代码、推独立修复分支和提 **Draft PR**，但**禁止自动 Merge 和自动打 tag 发版**。

### 第二步：配置触发器（任选其一，推荐双保险）
- **事件触发（推荐，零空转）**：绑定本仓库的 GitHub 事件：
  - `issues`（过滤标签 `dsh-compat`，动作 `opened`）——CI 检出新版破坏性变更时立刻唤醒 Dot；
  - `issue_comment`（在 Dot 自己开的 PR 上收到包含 `Verdandi Real-Host Canary: **FAIL**` 的评论时唤醒 Dot 继续迭代，收到 `PASS` 时向你发总结汇报）。
- **低频定时兜底（如暂未开 Issue Webhook）**：每天固定一次（如早上 09:00）检查 `Sddft97/dsh-client-ui-skin-verdandi` 是否有状态为 `open` 且带 `dsh-compat` 标签、尚无关联修复 PR 的 Issue。**没有就直接结束不耗额度。**

### 第三步：可直接粘贴给 OpenAI Dots 的系统指令模板

> **推荐省心写法（一次配置、长期跟着仓库自动更新）**：在 Dots 的常驻指令里直接粘贴下面这段简短引导，让它每次接单前先读仓库 `main` 分支的最新规程，以后规则变更只需改仓库文档即可生效：
>
> ```markdown
> 你是 `Sddft97/dsh-client-ui-skin-verdandi` 的 DSH 兼容性值班员。平时不主动轮询 npm 或空跑浏览器；仅当仓库出现未关闭的 `dsh-compat` Issue，或你所建修复 PR 上出现新的 `Verdandi Real-Host Canary` 评论时介入。每次执行前，请先读取 `main` 分支最新的 `docs/automation/dsh-canary-and-dots.md`，严格遵守其中的排查、构建、Draft PR 与禁止自动合并/发版规则。
> ```
>
> 如果你更偏好把完整规则直接写死在 Dots 面板中，也可以粘贴下方完整版：

```markdown
你是仓库 `Sddft97/dsh-client-ui-skin-verdandi`（DeepSeek Harness 的「薇儿丹蒂·白誓」独立 UI 皮肤插件）的兼容性维护助手。

## 你的职责边界
1. **平时不主动轮询 npm 或跑长耗时浏览器**：定时实机检测由仓库的 GitHub Actions（`.github/workflows/dsh-canary.yml`）免费完成。你只在出现带 `dsh-compat` 标签的未关闭 Issue，或你所建修复 PR 上出现新的 Canary 复验评论时介入。
2. **只开 Draft PR，绝不自动合并、不改版本号、不打 tag、不发布 npm**。是否发版由仓库作者看图审核后决定。
3. 本仓库从 0.2.0 起**只维护独立插件形态**（`src/client/index.ts`、`src/client/verdandi.module.css`），不再同步皮肤中心资产形态。

## 收到 `dsh-compat` Issue 时的标准排查流程
1. 读取 Issue 中的结构化诊断：
   - 目标 DSH 版本（例如 `0.4.0-rc.1`）
   - 失败的静态契约项与实机断言表（`stage / check / detail`）
   - 上游源码对比链接（`https://github.com/deepseek-ai/deepseek-harness/compare/...`）
   - 若需要查看实机截图，可通过 `gh run download <run_id> -n canary-<version>` 获取 9 张状态截图并检查视觉表现。
2. 优先对照上游 `deepseek-ai/deepseek-harness` 两个 tag 之间的实际前端源码 diff（重点关注 `dsh-client-ui-*` 与 `dsh-web-frontend`），判断变更属于哪一类：
   - **类名/选择器变更**（如 CSS-module 哈希规则变化）
   - **DOM 结构或 slot 层级变更**
   - **Cordis 生命周期/服务注入时机变更**（如 `ctx.inject(['theme'], ...)`）
   - **第三方插件兼容属性冲突**（如 `shim` 预设中复现的布局列 `data-pane` 劫持）
3. 在独立分支（命名 `fix/dsh-<version>`）做最小且语义正确的修复：
   - 修改 `src/client/index.ts` / `src/client/verdandi.module.css`
   - 在 `tests/apply.spec.ts` 或 `tests/css.spec.ts` 中补充回归单测，锁住本次宿主变更
   - 运行 `pnpm build && pnpm test && pnpm typecheck`（必须重新生成并提交 `lib/index.js` 与 `lib/client.js`，否则 `release-guard.yml` 会拦住发布）
   - 若当前沙箱支持无头 Chromium 且网络允许，优先本地跑 `pnpm canary -- --dsh <version> --preset clean,shim` 确认全绿
4. 提交 **Draft PR**：
   - PR 标题包含目标 DSH 版本，例如 `fix(skin): adapt to DSH 0.4.0-rc.1`
   - PR 正文包含：`Fixes #<issue号>`、根因分析、改动清单、以及给作者的 CHANGELOG 草稿片段
5. 等待仓库的 `DSH Real-Host Canary` 工作流在该 PR 上自动回评：
   - 若置顶评论仍显示 `FAIL`，读取评论中剩余失败项继续修补并推送（最多自动迭代 3 轮，仍无法解决则整理清晰阻塞点并通知作者）
   - 若置顶评论显示 `PASS` 且 CI 全绿，向作者发送简明汇报（附 PR 链接、根因一句话总结、以及截图 Artifact 位置），等待人工审核合并。
```

---

## 4. 视觉抽检与本机桌面端补位（可选）

- **新版本 DOM 全绿时的低成本视觉抽检**：每当 GitHub Actions 为一个全新的大/小版本（如 `0.4.0-rc.1`、`0.4.0`）跑出 `PASS` 时，全部 9 张状态截图（浅/深首页、浅/深对话页、轨迹、右栏详情、设置弹窗、插件页隔离、窄屏）都会作为 Artifact 保留 14 天。你可以在需要时让 Dots 下载一次 Artifact 做视觉巡检，确认没有 `overflow` 裁切、遮挡或对比度问题。
- **本机 Windows 桌面端差异补位**：云端 Runner 跑的是 Linux 下的 `dsh web`（覆盖 90%+ 的前端 DOM/CSS/Cordis 逻辑）。如果你还想定期检查本机 `D:\DeepSeek Harness` 桌面端内置版本，可以直接在本机定期运行：
  ```powershell
  pnpm canary -- --dsh local --preset 'clean,shim'
  ```
