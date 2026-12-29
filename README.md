# 薇儿丹蒂 · 纯白圣誓

> 《深空之眼》薇儿丹蒂主题的 DeepSeek Harness Web UI 皮肤插件。

**语言 / Language：** [简体中文](README.md) | [English](README.en.md)

[设计说明](docs/design/verdandi-white-vow.md) · [发布清单](RELEASING.md) · [素材与权利说明](THIRD_PARTY_NOTICES.zh-CN.md)

![亮色模式预览](preview/light.png)

![新会话页面（亮色）](preview/hero-light.png)

## 主题特色

- 深红 `#8E2438` 承担导航、身份与会话选中态，婚纱白承担阅读和编辑区域，柔金用于骑士纹章与交互刻线。
- 覆盖侧边栏、会话顶栏、聊天记录、输入区、统计栏、轨迹页、右侧详情栏、设置弹窗和终端宿主。
- 使用誓约名片、婚纱头像、戒指、圣树、时序之剑、烤肉与 Q 版形象等角色元素。
- 亮色与暗色模式使用不同场景背景；人物舞台会随会话状态平滑缩放，并适配窄屏、侧边栏收起与减少动态效果偏好。
- 工作区保留完整插画舞台，同时用「可读性护栏」守住文字对比：一层只在有正文时落下的头纱纱幕，加上每条过程元数据行与新会话工作区 chip 自己的纸面承托（系统提示词、运行失败、过程控件、轮尾时间与操作、工作目录／预设／分支 chip）。两种主题下新墨色最坏情况均 ≥5.3:1。
- 纯呈现层：不注册服务，不读取或修改模型请求，不上传数据。

![新会话页面（暗色）](preview/hero-dark.png)

![暗色模式预览](preview/dark.png)

## 安装

从 0.2.0 起，薇儿丹蒂只维护**独立插件**这一种形态。

### 独立插件安装（唯一维护渠道）

从 npm 安装：

```powershell
dsh plugin --profile web add @hjbztlbr/dsh-client-ui-skin-verdandi
```

或从 GitHub 安装：

```powershell
dsh plugin --profile web add github:Sddft97/dsh-client-ui-skin-verdandi
```

安装后在插件/皮肤管理界面启用「薇儿丹蒂 · 纯白圣誓」，再按 `Ctrl+F5` 强制刷新页面。

> 桌面端请装到 `desktop` profile。该 profile 由应用自己托管，`dsh plugin --profile desktop` 会被拒绝，需要在应用内的插件管理界面安装或更新。

### 已停止维护：皮肤市场（资产形态）

0.1.x 时代本仓库同时提供一份「资产形态」，由皮肤中心 [`@linxin666/dsh-client-ui-skin-center`](https://github.com/zhu1090093659/dsh-skins) 加载（源码仓库 [zhu1090093659/dsh-skins](https://github.com/zhu1090093659/dsh-skins)，随 dsh-web 全家桶提供）。**从 0.2.0 起这份形态不再随本仓库更新**：皮肤市场里的「薇儿丹蒂 · 纯白圣誓」停留在 1.0.x，不会再有新版本。

已经用皮肤市场装过的环境可以继续使用，但不会再收到修复。想跟进新版请改用上面的独立插件，并**先在皮肤中心里停用或卸载资产形态**——两者是同一套视觉的两种加载方式，同时启用会叠加渲染。

### 注意事项

- 多个皮肤会同时修改相同界面区域，请一次只启用一个完整皮肤。

## 外观模式

在 DSH 的“设置 → 通用设置 → 外观”中选择亮色、暗色或跟随系统。若 DSH 已保存为固定模式，只切换浏览器或操作系统主题不会覆盖该设置。

## 更新与卸载

```powershell
# 更新
dsh plugin --profile web update @hjbztlbr/dsh-client-ui-skin-verdandi

# 卸载
dsh plugin --profile web remove @hjbztlbr/dsh-client-ui-skin-verdandi
```

卸载后刷新页面即生效。仍在使用皮肤市场资产形态的环境：卸载在皮肤列表中操作，或直接删除 DSH 主目录下的 `skins/verdandi/`。

## 兼容性

- 0.2.1 修复了 BTW 查询历史记录后对话底部出现空红条的问题。已在 DeepSeek Harness `0.4.0-rc.1` 的 Web profile 中搭配 BTW `1.6.2` 验证，浅色和深色模式下空行均消失，正常命令卡片保持原有高度。
- 已在 DeepSeek Harness `0.1.5-rc.1`、`0.1.7-rc.2`、`0.2.0-rc.2`、`0.2.1-rc.2`、`0.2.1-rc.3` 与 `0.3.0-rc.4` 的 Web profile 上测试；`0.3.0-rc.5` 桌面端内置运行时经包级标记比对确认宿主结构无变化。0.2.0 修复了 0.3 上助手消息不出现头像与纸面卡片的问题——宿主 markdown 类名在 0.3 变为以 `_markdown` 结尾，旧选择器匹配不到；区域识别不再被社区插件打在布局列上的 `data-pane` 兼容属性劫持，会话区回到会话根节点，插件页不再被刷上工作区背景与人物舞台，右栏收起时不再挂装饰；主题 token 覆盖层改为等 `theme` 服务就绪后再注册，品牌色在面板之外也真正生效；composer 统计条改为整条 dock，上下文用量并入同一条纸带。此前的 0.1.8 区域适配、0.1.7 头部/触发行/时钟行适配、0.2.0 的运行状态接管（`[data-chat-running]`，**0.2.0 起的能力**，更早宿主保持原样）与 macOS 拖动区修复均已包含并继续有效。
- 对 better-sidebar、AionUI、SSH、Cordis、`.xterm` 与设置 portal 使用定向样式，避免改写终端 ANSI 调色板或全局系统 token。
- 小尺寸窗口会隐藏装饰性头像和人物舞台，优先保证操作区域与文字可读。

![设置界面兼容性预览](preview/settings.png)

DSH 仍处于快速迭代阶段。升级后若出现选择器失效或布局异常，请提交 Issue，并附上 DSH 版本、浏览器版本、问题页面和截图。

## 常见问题

### 安装后没有变化

确认插件已启用、其他完整皮肤已禁用，然后按 `Ctrl+F5`。若仍无效，请检查浏览器控制台是否出现 `__ModuleLoader__` 或 client bundle 加载错误。

### 设置页按钮或文字对比度异常

先暂时禁用其他会修改全局主题 token 的插件进行排查。本皮肤只对已知 DSH 宿主区域做兼容处理；复现时请同时提供已启用插件列表。

### 暗色背景没有切换

请在 DSH 自身的外观设置中切换。浏览器的深色偏好只有在 DSH 选择“跟随系统”时才会生效。

## 本地开发

```powershell
pnpm install
pnpm build
pnpm test
pnpm typecheck
dsh plugin --profile web add link:C:/absolute/path/to/dsh-client-ui-skin-verdandi
```

插件遵循 DSH skin plugin 结构：`cordis.patch.yml` 注册 bundle row，`skin.json` 提供皮肤元数据，客户端实现保持可逆的 `apply()` / `dispose()` 契约。运行时样式位于 `body[data-dsh-verdandi]` 作用域。

## 许可证与素材

仓库中的代码、CSS、构建脚本和项目原创通用装饰按 [MIT License](LICENSE) 提供。来自《深空之眼》的角色、场景、图标及其处理版本不属于 MIT 授权范围，相关权利归原权利人所有。项目是免费、非商业、非官方的同人皮肤，与游戏开发商、发行商及 DeepSeek Harness 官方均无隶属或授权关系。

详见[中文素材与权利说明](THIRD_PARTY_NOTICES.zh-CN.md)，其英文规范文本见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。如权利人认为内容需要调整或移除，请通过 GitHub Issues 联系。
