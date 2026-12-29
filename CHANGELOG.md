# 更新日志 · Changelog

## 3.1.6
- 图片、视频和 GIF 按发布日期与作者命名，例如 `20261219_@ChatGPT.mp4`。区分引用卡片、原生转帖和回复，重名交由浏览器处理。图片加载失败时可利用已记录的图片链接重试。
- Name photos, videos and GIFs by local post date and author. Resolve quoted media, reposts and replies, let the browser handle duplicates, and retry failed photos using known media URLs.

## 3.1.2
- 图片、视频、GIF 分别允许 5 个任务同时运行，每个标签页合计最多 15 个。同类任务完成或取消后自动补位。
- Independent queues for photos, videos and GIFs, with five concurrent jobs per type per tab. Completion and cancellation free a slot in the same queue.
- 新增仓库构建流程、发布版自动更新地址和原生 Windows 测试。脚本的下载界面保持不变。
- Added repository builds, release-specific update configuration and native Windows CI. The downloader UI is unchanged.

## 3.1.1
- 修复文件类型缺失时 GIF 被保存为静态图片的问题。安装助手添加启动失败提示和 Windows 重试。
- Detect GIF signatures even when MIME metadata is missing. Report installer launch failures and allow Windows retries.

## 3.1.0
- 引入分辨率上限、超限视频转码回退、GIF 动态采样和媒体缓存。提供独立安装助手。
- Added capped media selection, transcoding fallback, adaptive GIF sampling, a bounded media cache and standalone setup helpers.

## 3.0.0
- 新增任务列表、进度、排队及取消功能。Added the task panel, progress, queues and cancellation.

## 2.1.0
- 改进 Firefox 沙箱兼容性。Improved Firefox sandbox compatibility.

## 2.0.0
- 新增图片和视频下载。Added photo and video downloads.

## 1.0.0
- 初版支持右键保存 GIF。Initial right-click GIF support.
