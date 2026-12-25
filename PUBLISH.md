# 首次上传与后续发布

## 用 Firefox 上传

1. 解压项目 ZIP。打开解压后的文件夹，在 Finder 按 Command + Shift + . 显示隐藏项目。
2. 登录 GitHub，打开 [新建仓库](https://github.com/new)。建议命名 X-Media-Downloader。若希望任何人都能自动更新，请使用公开仓库。新建时可以不初始化 README 或许可。
3. 在空仓库选择 uploading an existing file，已有仓库选择 Add file → Upload files。拖入解压目录**里面的全部文件和文件夹**，不要只上传 ZIP 或外层文件夹。若已有同名文件，请先检查改动。
4. 确认根目录有 README.md、X-Media.user.js、go.mod、installer、tests、tools 和 .github/workflows/release.yml 等文件。提交到默认分支后检查 Actions。
5. 如果浏览器遗漏隐藏目录，在仓库点 Add file → Create new file，将路径填为 `.github/workflows/release.yml`，粘贴解压包内同名文件的完整文本并提交。其余两个隐藏文件 .gitignore 和 .gitattributes 也可同样补齐。若仓库限制 Actions，请在仓库设置中检查策略。

## 先测试，再发布

普通提交和拉取请求只测试和打包。打开 Actions → X Media CI and Release，查看 Windows x64、macOS Universal 两个任务。普通提交的发布任务会显示跳过，这是预期行为。release-files 中的测试构建可供检查。未创建正式 Release 前，更新地址还不能下载脚本。

首次正式发布任选其一：

- **网页方式**：打开 Actions → X Media CI and Release → Run workflow，选择默认分支，勾选 Publish，运行。它会再次测试，全部通过后创建对应标签和 Release。不需要提前在网页创建同名 Release。
- **Git 方式**：在已同步的发布提交上运行下面的命令。标签须与脚本 @version 完全一致。

```sh
git tag v3.1.2
git push origin v3.1.2
```

发布只使用 GitHub 提供的临时 GITHUB_TOKEN。测试任务仅授予仓库读取权限，发布任务需 contents: write。组织策略可能禁止自动发布。不要把令牌提交到仓库。

## 检查发布结果

Releases 应有三个附件：

- X-Media.user.js，包含当前仓库的自动更新地址
- X-Media-3.1.2-Mac-Win-Source.zip，包含 Mac、Win、脚本和中文说明
- SHA256SUMS.txt，包含上述两个附件的 SHA-256 摘要

系统自动生成的 Source code 压缩包只含仓库源码。安装用的双系统包在 Releases 附件中。将三个附件下载到同一目录后，macOS 可以运行 `shasum -a 256 -c SHA256SUMS.txt`。

发布脚本的 @updateURL 和 @downloadURL 均指向下列固定路径，OWNER/REPO 由工作流自动填写：

```text
https://github.com/OWNER/REPO/releases/latest/download/X-Media.user.js
```

从旧版升级时，手动导入一次正式发布的脚本，检查油猴是否保留了新的更新地址。不要直接安装源码包中 @downloadURL 为 none 的本地模板来测试自动更新。请确保仓库所有最新正式版本都保留同名脚本附件。

## Windows 自动测试覆盖范围

Windows 运行器会编译、检查并启动打包用的 X-Media.exe，自动检测安装页、实际脚本链接、返回内容、Host 和 HTTP 方法限制，再用独立的 Edge 无头配置加载安装页。测试模式跳过系统默认浏览器和授权对话框。系统函数可用性由 Go 测试检查，超时、取消、重试分支用模拟回调验证。

若 Windows 失败，请先查看对应日志。测试失败不会发布。首次公开推广前，建议在真实 Windows 桌面双击 ZIP 中解压后的 EXE，分别确认默认浏览器打开、油猴授权、右键保存及系统安全提示。自动测试不操作用户账号，也无法替代这些人工确认。

## 下个版本

修改 X-Media.user.js 的 @version 和控制台版本标识，更新 CHANGELOG.md 及说明，提交并推送。先确认测试通过，再发布新版本。安装页、附件文件名、应用版本与发布标签从 @version 生成。不要重复使用已发布的版本号。
