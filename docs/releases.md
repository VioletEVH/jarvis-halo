# JarvisHalo · Windows 发布与升级

推荐把**轻量源码版**作为常规发行包。使用者安装 Python 3.11+，解压后双击 `启动 JarvisHalo.cmd`。本机构建的桌面程序 `JarvisHalo.exe` 依赖构建机器上的项目目录和语音环境，复制到另一台电脑无法直接使用。等桌面版能在干净的 Windows 上独立启动，再把它作为单独的附件发布。

日常改动照常提交。等一批功能能一起交付时，用 Git 标签固定代码版本，再用 GitHub Release 提供更新说明和下载附件。**私有仓库的 Release 仅对有仓库读取权限的人可见**，管理发布需要写入权限。参见 [GitHub：关于版本发布](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)。

自 `v0.7.1` 起，源码和轻量包随附 [JarvisHalo 源码共享许可](../LICENSE)：免费使用、修改和分享；禁止未经另行书面授权出售软件、商业打包和收费服务。打包脚本会检查 `LICENSE` 是否存在，缺失时停止。发布说明应链接到对应标签中的许可。旧标签及其附件保留原样，不用修改新版本许可的方式覆盖旧快照。

下面用 **`v0.7.1` 作为版本示例**。实际发布请替换成未使用的版本号。小修复可递增到 `v0.7.2`，下一批功能可用 `v0.8.0`，想先试用则用 `v0.8.0-rc.1`。

## 下载与升级

1. 在[版本发布页](https://github.com/VioletEVH/jarvis-halo/releases)找到需要的版本。从 **Assets** 下载 `JarvisHalo-v0.7.1-win-source.zip` 和 `JarvisHalo-v0.7.1-win-source.zip.sha256`。GitHub 自动附带的 **Source code** 是完整仓库快照，和维护者准备的轻量包内容不同。
2. 在下载目录打开 PowerShell，核对文件后解压到新目录。保留旧目录，便于必要时切回。

   ```powershell
   $zip = '.\JarvisHalo-v0.7.1-win-source.zip'
   $expected = (Get-Content -LiteralPath "$zip.sha256" -First 1).Split(' ')[0]
   if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $expected) {
       throw '校验失败，请重新下载同一版本的两个文件。'
   }
   Expand-Archive -LiteralPath $zip -DestinationPath .
   ```

3. 手动保存草稿，等任务结束，关闭旧版窗口与标签页。等旧服务退出（空闲约 5 分钟），双击新目录中的 `启动 JarvisHalo.cmd`。已配置离线音色的用户，在新目录双击 **离线语音.cmd**，选 **3** 启动。
4. 用原来的浏览器配置和 `http://127.0.0.1:18471` 查看会话、记忆与偏好。若顶栏显示「备用」，请先检查端口，**不要清除站点数据**。桌面窗口与浏览器版的记录也分开保存。详见[数据保存与升级](../使用说明.md#数据保存与升级)。

## 维护者：生成待测包

在完整 Git 仓库根目录打开 PowerShell。按 [README](../README.md) 中的说明运行相关测试。检查本次改动，只暂存要发布的文件，确认没有录音、账户配置、会话、日志、密钥或模型文件。GitHub 的自动源码快照会包含该标签下的仓库内容，即使自制 ZIP 已排除某些目录。

```powershell
git status --short
git diff --cached --stat
git diff --cached --check
```

确认暂存区正确后提交。**打包脚本读取 Git 提交，不读取尚未提交的修改。** 若候选代码已经提交，可跳过第一行。

```powershell
git commit -m "JarvisHalo：简报与记忆批量管理"
$version = 'v0.7.1'
$build = .\tools\package-release.ps1 -Version $version -Ref HEAD -OutputDir ..\releases
$build | Format-List Commit, Files, Archive, SHA256
```

脚本在仓库外生成 ZIP 及其 `.zip.sha256`，不会覆盖同名文件。解压到空目录，在不依赖开发目录的环境中启动，检查中文文件名、图标、窗口标题、界面加载和本机问答。双击 **离线语音.cmd**，按 README 里的顺序验证安装、导入和试听；测试用的参考录音与模型均应留在解压目录之外。

发布前再按[语音准备](../README.md#语音准备)检查两条路径：普通安装能打开 **AUDIO** 并列出系统提供的音色；可选安装能在独立目录加载模型，用测试音频合成一句话。只分发安装工具，不把下载的模型、录音和私人音色配置打进发行包。

若需修改代码，重新提交，用新的输出目录打包并重测。在同一个 PowerShell 窗口保留通过验证的 `$build`；其中的 `Commit` 就是将要打标签的提交。

## 维护者：固定标签并上传

以下示例假定本地发布分支是 `main`，远端是 `origin`。先核对当前提交仍是验过的版本，再把标签直接绑定到它。任何一步失败都先停下来检查，不要覆盖已有标签。

```powershell
if (!$build.Commit -or (git rev-parse HEAD) -ne $build.Commit) { throw '提交已变化，请重新打包验证。' }
git tag -a $version $build.Commit -m "JarvisHalo $version"
if ($LASTEXITCODE -ne 0) { throw '创建标签失败。' }
git push origin main
if ($LASTEXITCODE -ne 0) { throw '请先完成主分支推送或合并。' }
git push origin "refs/tags/$version"
```

确认推送成功后，按 [GitHub 的发布流程](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)操作：

1. 打开 [Releases](https://github.com/VioletEVH/jarvis-halo/releases)，点 **Draft a new release**。在 **Choose a tag** 选刚推送的标签。
2. 填写标题和说明，写清楚主要变化、运行要求、如何升级及已知限制。上传本次验证过的 ZIP 和 `.zip.sha256` 两个文件，先点 **Save draft**。
3. 核对标签、附件版本号、更新说明。试用版勾选 **This is a pre-release**；正式版不勾选，按需设置 **Set as latest release**。最后点 **Publish release**。

试用结束后，用正式版本号重新执行打包、验证和发布。已经发布的版本发现问题时，保留原标签，改用新补丁版本发布修复。
