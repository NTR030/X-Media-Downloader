# 发布指南 · Release guide

## 发布一个新版本

完成代码修改后，在仓库根目录的 X-Media.user.js 中只改一处版本号。例如将 `// @version      3.1.2` 改为 `// @version      3.1.3`。版本号使用三段非负整数，不加 v。将修改提交并推送到 main，或通过 GitHub 网页提交。你不需要打标签、创建 Release、上传附件或更新安装程序中的版本字符串。

1. 每次提交先验证用户脚本和版本规则。版本已发布时跳过原生构建与发布。
2. 若 main 仍指向本次提交、版本比最新正式版高且目标标签与发布不存在，Windows 和 Mac 会并行运行。Windows 运行实际 EXE 和无头 Edge，Mac 构建双架构 app 并运行安装服务测试。
3. Linux 只打包已测的二进制文件，校验脚本、副本、可执行权限与 SHA-256。任意必要步骤失败、被取消或跳过都会阻止发布。
4. 发布前再次核对 main、最新正式版和目标标签。发布附件为 X-Media.user.js、双系统 ZIP 和 SHA256SUMS.txt。脚本内置当前仓库的 releases/latest/download/X-Media.user.js 地址。

## 重试与排队

- 修改失败的代码后，保持尚未发布的版本号不变并再次推送。只有当前 main 的最新提交具备发布资格。若目标标签或 Release 已存在，流程不会覆盖，请先检查现有版本。
- GitHub 的排队时间不计入作业超时。独立的 Mac queue guard 在首次运行中检查排队状态。当 Windows 已通过、Mac 排队满 180 秒且未获分配时，它会尝试取消并重跑同一次运行一次，改用 Intel 池。两类运行器都构建通用版。若两个池均拥堵仍需等待。监控仅拥有 Actions 写入和仓库读取权限，不检出源码，也不能发布。若组织策略限制重试，可在原运行中使用 Re-run all jobs。
- PR 和 Run workflow 手动运行均只测试及打包，不发布。标签推送不触发工作流。手动测试的 release-files 在运行记录中下载。
- 仅发布作业拥有 contents: write。仓库策略必须允许该权限。Windows 程序未做发行者签名，Mac 为本地签名。云端测试不代替真实用户授权、浏览器默认关联或 X 实际登录测试。

## English

Bump the single X-Media.user.js @version field (for example 3.1.2 to 3.1.3) and push to main. CI derives the tag, installer versions, update URLs and assets. Native Windows and macOS tests run concurrently. Linux packages their exact outputs. Publication requires all checks to succeed, the current main SHA, a newer release number and an unused tag. A failed unreleased version can be fixed and pushed again. PRs and manual dispatches only test and package. Tag pushes do not trigger CI. A separate queue guard requests one retry on Intel if the initial Mac job has no runner after 180 seconds and Windows has succeeded. Both pools may still have queues. The guard does not check out source code or publish releases.
