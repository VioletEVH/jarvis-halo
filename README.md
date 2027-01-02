<p align="center">
  <img src="./ui/mark.svg" width="84" height="84" alt="">
</p>

<h1 align="center">JarvisHalo</h1>

<p align="center">Windows 上的个人 AI 工作台</p>

<p align="center">
  <a href="https://violetevh.github.io/jarvis-halo/">观看演示</a> ·
  <a href="#快速启动">快速启动</a> ·
  <a href="#连接一个-agent">连接 Agent</a> ·
  <a href="#语音准备">语音准备</a> ·
  <a href="#horizon-简报">Horizon 简报</a> ·
  <a href="./使用说明.md">使用手册</a> ·
  <a href="https://github.com/VioletEVH/jarvis-halo/releases">下载版本</a>
</p>

JarvisHalo 把对话、简报、记忆和日程放在一个窗口里。早上打开工作台，听 Selena 读一篇简报，点「带到对话」继续追问。换成 Jarvis 后，你可以接着聊，也可以从左侧调出昨天的会话。

**免费使用 · 源码可用 · 禁止售卖及收费服务**。允许学习、修改、免费分享和公司内部使用；出售软件、商业打包、收费托管及为外部客户收费部署或定制，需要另行书面授权。[许可范围](#许可) · [完整条款](./LICENSE)

<p align="center">
  <a href="https://violetevh.github.io/jarvis-halo/"><strong>▶ 观看 JarvisHalo 实机演示</strong></a>　07:02 · 1080p · 无声录屏
</p>

[![点击播放 JarvisHalo 演示：Selena 对话、阅读简报、形态图鉴与切换到 Jarvis](./docs/selena-dashboard.png)](https://violetevh.github.io/jarvis-halo/)

## 快速启动

**第一次打开只需要 Windows 和 Python。** 可以先试用本机功能，再按需连接模型、添加声音或接入日报。

1. **安装 Python。** 从 [Python 官网](https://www.python.org/downloads/windows/)安装 64 位 Python 3.11 或更高版本。已安装的用户可在 PowerShell 输入 `python --version` 查看版本。
2. **下载并解压。** 在 [Releases](https://github.com/VioletEVH/jarvis-halo/releases) 的 **Assets** 里选 以 `-win-source.zip` 结尾的轻量包，右键「全部解压」。如果还没有这个附件，打开[仓库首页](https://github.com/VioletEVH/jarvis-halo)，选择 **Code → Download ZIP**。
3. **打开工作台。** 进入解压后能看到 `server.py` 的文件夹，双击 **启动 JarvisHalo.cmd**。它会用 Chrome 或 Edge 打开独立窗口，也能使用默认浏览器。
4. **验证启动。** 按 `/` 聚焦输入框，输入「现在几点」并按 `Enter`。右侧显示本机时间，就说明启动成功。

| 接下来想做什么 | 还要准备什么 |
| --- | --- |
| 查看系统状态、记日程、整理记忆、阅读已有简报 | 无，直接使用 |
| 自由对话、分析附件、让助手主动聊天 | [连接一个 Agent](#连接一个-agent) |
| 点击看板、回答或简报听朗读 | [先试听本机声音](#语音准备)，也可导入自己的音色 |
| 阅读自己生成的 AI 日报 | [接入 Horizon](#horizon-简报) |

> 发行包使用浏览器窗口。`JarvisHalo.exe` 是需要配套目录和语音环境的本机桌面启动器，轻量包不含此文件。

## 连接一个 Agent

**Jarvis 和 Selena 是两位助手，Agent 是负责回答问题的程序。** 两位助手可以共用同一个 Agent，也可以分别选用不同模型。下面三种客户端任选一种。

| 客户端 | 安装后先做什么 |
| --- | --- |
| [Codex CLI](https://learn.chatgpt.com/docs/codex/cli) | 在 PowerShell 运行 `codex`，按提示登录，先在终端里试问一句。 |
| [Claude Code](https://code.claude.com/docs/en/setup) | 安装 Windows 版本，运行 `claude`，完成登录并确认能收到回复。 |
| [DeepSeek Harness](https://www.deepseek.com/download/)（DSH） | 安装 Windows 桌面端，确认能找到 `dsh.cmd`。按客户端要求设置环境变量 `DEEPSEEK_API_KEY`，启动工作台的进程需要能读到它。 |

1. 客户端配置好后，重启 JarvisHalo。在左侧「助手模块」点当前客户端，进入「Agent 与模型」。
2. 点「重新检测客户端」，选中刚安装的客户端和有使用权限的模型。
3. 发送 **「请给我的工作台写一句开场白」**。这句会调用模型，使用对应账户和额度。顶栏的「在线」只表示本机服务已连接。

找不到客户端或模型列表为空时，按[连接模型](./使用说明.md#连接模型)检查安装路径、登录状态和权限。

## 语音准备

**解压后可以使用电脑已有的声音。** 发行包提供离线模型的安装工具，模型和个人录音需要另行准备。只想听回答，先试第一种。

### 直接用电脑的声音

打开左侧 **AUDIO → 本机**，把「播报语言」设为「跟随界面」，选择音色并点「试听」。满意后点「使用本机音色」。如果已经显示「使用中」，直接关闭面板即可。

- **读一句**：点击星环下方的看板文字，再点一次停止。想让助手自动读出新回答，打开「语音播报」。
- **听问候**：启动时按时间问候，切换助手时由新助手报上名字。在 **AUDIO → 启动与切换问候** 可单独关闭声音。
- **列表为空**：换一个已有系统音色的播报语言，或安装对应的系统语音包再点「刷新音色」。也可以双击 **用 Edge 打开.cmd**，看看「浏览器在线」有没有自然音。在线音色会把朗读文字发送给对应服务。

### 让助手用自己的录音说话

适用于 **Windows x64 + 64 位 Python 3.11 或更高版本**。准备一段 **2–8 秒**的清晰单人录音（WAV、FLAC 或 MP3），再写下录音里的每个字。比如你录的是「早上好，今天从哪件事开始？」，导入时就填这句话。

**双击 `离线语音.cmd`**，输入数字并按回车。首次使用依次选 **1 → 2 → 3**。需要日韩语音或翻译时，在选 3 之前[加装语言模型](#选装其他语言)。

| 步骤 | 你要做什么 | 看到什么算成功 |
| --- | --- | --- |
| **1 · 安装** | 首次联网下载约 170 MB 模型资源和额外的 Python 依赖。 | 窗口提示「安装成功」，返回菜单。 |
| **2 · 导入** | 选择录音，起名如 `Demo_01`，按录音逐字输入原文（最多 100 字）。为 Selena 准备另一份录音时，再选一次 2，换一个名字。 | 弹窗提示「已保存到本机」。 |
| **3 · 启动** | 先关闭普通版窗口，等旧服务退出，再选 3。使用期间保留终端窗口。 | 工作台的 **AUDIO** 里出现「离线克隆」。 |
| **选择音色** | 点「离线克隆」，选刚导入的名字，点「试听」→「使用离线音色」。第一次试听需加载模型。 | 听到一段新例句，所选音色旁显示「使用中」。 |

<details>
<summary>对照图片找到「离线克隆」和「使用离线音色」</summary>

图中正在给 Jarvis 设置音色，`Demo_01` 是导入时起的名字。先点左边的「试听」，再点右边的「使用离线音色」。

<img src="./docs/audio-setup.png" alt="AUDIO 设置页，选中了离线克隆和 Demo_01 音色，下面可试听并应用" width="415">

</details>

**以后只需打开 `离线语音.cmd`，选 3。** 顶栏切换到另一位助手，再到 AUDIO 给它指定音色。两位助手分别记住音色和语速，试听不会覆盖已保存的选择。

[ZipVoice](https://k2-fsa.github.io/sherpa/onnx/tts/zipvoice.html) 在本机合成中文和英文。录音与朗读内容留在电脑上。安装目录是 `%LOCALAPPDATA%\JarvisHalo\Voice`，换新版目录后仍可继续使用。

### 选装其他语言

完成步骤 1 和 2 后，可在启动前选装。只需朗读中英文原文的用户可以跳过。

| 我想要的效果 | 在离线语音菜单中选择 |
| --- | --- |
| 直接朗读日文或韩文原文 | **4 · 日韩预设音色**，[Supertonic 3](https://github.com/k2-fsa/sherpa-onnx/blob/master/kotlin-api-examples/test_supertonic_tts.kt)，约 129 MB。使用预设声音，不会复刻导入的录音。 |
| 屏幕保留中文，听到英文 | **5 · 离线翻译**，[M2M100](https://huggingface.co/jncraton/m2m100_418M-ct2-int8/tree/7c1b2620a4e58dacecbd8bf89cfd6da7eb9eb7b0)，约 496 MB，另需 Python 依赖。 |
| 把中文回答读成日语或韩语 | 依次安装 **4 和 5**。翻译先转换文字，再由相应预设音色朗读。 |

安装后选 **3** 启动。进入 **AUDIO**，将「界面语言」设为「中文」，把「播报语言」切到想听的语言。选「跟随界面」可恢复联动。

<details>
<summary>离线语音安装失败，或想用命令行安装</summary>

打开解压目录，在资源管理器地址栏输入 `powershell` 并回车。以下三条命令对应菜单的 1、2、3。选装 4 或 5 时，在启动前运行 `python tools/voice.py multi` 或 `python tools/voice.py translate`。

```powershell
python tools/voice.py install
python tools/voice.py import
python tools/voice.py start
```

- 提示缺少 Tcl/Tk 或 pip：从 Python 安装程序补装相应组件。
- 模型下载中断或校验失败：检查磁盘空间及 GitHub Releases、PyPI 的连接；翻译模型还需访问 Hugging Face。再选对应的安装项。重新安装会保留已导入的音色。
- 只有「自选服务」，没有「离线克隆」：确认用的是菜单 3 打开的窗口。若原窗口仍在运行，先保存草稿并关闭，等约 5 分钟再启动。

更多选项：[自选语音服务](./使用说明.md#接入自选语音服务) · [语音输入与主动提醒](./使用说明.md#语音与主动提醒)

</details>

## Horizon 简报

首次打开有 6 篇示例文章。点右侧「AI 简报」旁的刷新按钮，JarvisHalo 会先找近 48 小时内生成的本地日报。没有可用日报时，它会从公开订阅里筛选 AI 消息。**只想阅读简报，可以跳过以下配置。**

如果你希望每天读到自己订阅的内容：

1. 按 [Horizon 的安装说明](https://github.com/Thysrael/Horizon)配置自己的信息源和模型，先生成一份日报。确认 `data\summaries` 文件夹里出现近期的 `horizon-*.md` 文件。
2. 在 Windows 搜索「编辑账户的环境变量」，新建用户变量 `HORIZON_PATH`。值填实际的日报文件夹，例如 `D:\Horizon\data\summaries`。
3. 让旧服务退出，重新打开 JarvisHalo，刷新简报。文章来源带有 **Horizon**，就说明读取成功。

Horizon 负责生成日报，JarvisHalo 读取已有文件。想调整筛选条件或接入别的日报格式，可从仓库中的 `live.py` 入手。

## 日常使用

| 想做的事 | 从哪里开始 |
| --- | --- |
| 接着昨天的工作聊 | **TREE → 本地会话**，打开旧对话恢复助手、客户端和模型。展开「工作汇报」中的某一轮，点「沿用此轮配置」。[会话与上下文](./使用说明.md#会话与上下文) |
| 讨论一篇文章或一张图 | 点简报标题 →「带到对话」，或拖入文件、粘贴截图。每轮最多 6 份，读图需视觉模型；读 PDF 前双击 **启用 PDF.cmd**。[文件与图片](./使用说明.md#文件与图片) |
| 告诉助手自己的偏好 | 点看板笑脸填写个人信息，或在 **MEMORY** 写一条记忆。只有开启「带入对话」的记忆才会随提问发送全文。[本地记忆](./使用说明.md#本地记忆) |
| 保存一批文章或记忆 | 「AI 简报 → 全部」和 **MEMORY** 都支持跨页多选。下载合并为一份 Markdown，删除前会再次确认。[简报管理](./使用说明.md#简报天气与系统状态) |
| 按日期整理简报 | 「AI 简报 → 全部」默认打开最近有内容的一天。点日期选择某天或起止范围，核对篇数后可跨页删除。 |
| 每隔 5 分钟听一句随想 | 点顶栏铃铛，打开「看板短句」和「朗读看板短句」，间隔填 5 分钟。点「现在来一句」试听。短句来自本地；「主动找我聊天」才会调用模型。[看板与提醒](./使用说明.md#语音与主动提醒) |

## 更新与常见问题

**升级前**，保存草稿，等当前任务结束，关闭旧窗口和标签页。解压新版到新目录，等旧服务退出（约 5 分钟），再用原来的浏览器配置、端口和启动方式打开。离线音色保存在程序目录之外，升级后一般不需要重新导入。

- **双击没反应**：在解压目录打开 PowerShell，运行 `python -B server.py --serve`，保持窗口打开，再访问[本机工作台](http://127.0.0.1:18471/star05/index.html)。终端里的错误可以帮助判断原因。
- **聊天或记忆看起来消失了**：先查看顶栏是否显示「备用」。不同端口、不同浏览器配置和桌面窗口分别保存记录。不要清除站点数据，先按[数据保存与升级](./使用说明.md#数据保存与升级)回到原来的入口。
- **模型没有回答**：先用原客户端问一句，确认登录、权限和额度正常。再检查工作台中选择的客户端与模型。
- **想了解更多操作**：[九种星环形态](./使用说明.md#九种形态) · [环境树](./使用说明.md#环境树) · [个人信息](./使用说明.md#个人信息) · [通讯协议](./使用说明.md#通讯协议)

## 开发进展

「通讯协议」目前处于测试阶段。不同客户端版本对唤起窗口、定位未读会话的支持不一致，定位失败时需要在客户端中手动选择。后续重点是减少长对话中重复带入的内容，改善 JarvisHalo 与各 Agent 原生会话的衔接。

## 许可

本项目采用自定义的 **[JarvisHalo 源码共享许可 1.0](./LICENSE)**，属于附带商业限制的源码可用软件，不是 OSI 批准的开源许可。

| 使用方式 | 是否允许 |
| --- | --- |
| 免费下载、自用、学习、研究、修改；公司内部使用或辅助日常工作 | 允许 |
| 免费分享原版或修改版，保留许可、署名和来源，并标明修改 | 允许 |
| 将正常使用产生的独立输出用于商业活动 | 本许可不限制；输出本身的其他权利仍需遵守 |
| 卖软件、改名倒卖、纳入收费产品或会员套餐 | 需另行书面授权 |
| 收费托管、付费 API，或为外部客户收费部署、定制本软件 | 需另行书面授权 |

第三方依赖、模型和素材遵循各自的许可。本项目的许可不会替你取得录音、音色或其他第三方内容的使用权。具体范围以仓库及发行包内的 `LICENSE` 为准；需要其他授权可通过仓库联系维护者。

[使用手册](./使用说明.md) · [发布与升级指南](./docs/releases.md) · [报告问题](https://github.com/VioletEVH/jarvis-halo/issues)

<details>
<summary>开发验证与图标生成</summary>

在完整仓库根目录执行。轻量发行包不含测试目录。以下命令使用 PowerShell。

```powershell
foreach ($suite in 'service','launch','brief','documents_test','pictures_test','narration') {
    python -B "tests/$suite.py"
    if ($LASTEXITCODE) { throw "$suite failed" }
}
```

界面测试需要 Node.js、Chrome 和 `playwright-core`。先启动工作台，再在项目目录打开 PowerShell。测试使用模拟接口；如果使用备用端口，先设置 `$env:JARVIS_TEST_PORT`。

```powershell
npm install --no-save --package-lock=false playwright-core
foreach ($suite in 'station','directory','reading','collections','composer','languages','checkins') {
    node "tests/$suite.cjs"
    if ($LASTEXITCODE) { throw "$suite failed" }
}
```

浏览器标签和工作台使用 `ui/mark.svg`。修改后运行 `node tools/build-icon.cjs` 可重新生成 Windows 多尺寸图标 `windows/halo.ico`。

</details>
