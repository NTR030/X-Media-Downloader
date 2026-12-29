# X Media Downloader

[English](README_EN.md) · [更新日志](CHANGELOG.md) · [上传与发布](PUBLISH.md)

在 X 上右键点击帖子中的图片、视频或 GIF，即可加入下载队列。按住 Shift 再右键可以使用浏览器原菜单。脚本为每个标签页提供三个独立队列，图片、视频和 GIF 各最多同时处理 5 项。

文件名使用帖子在本地时区的发布日期和作者账号，例如 `20261219_@ChatGPT.mp4`。重名由浏览器处理。无法确认来源时使用 `X-Media` 加扩展名。

## 安装

1. 从 [Tampermonkey 官网](https://www.tampermonkey.net/) 安装扩展，并按浏览器提示启用用户脚本权限。
2. 打开本仓库的 **Releases**，选择最新正式版，下载 **X-Media.user.js**。如果油猴没有自动打开确认页，在管理面板的「实用工具」中从文件导入。
3. 确认安装并启用。更新后检查仅一份脚本启用，然后刷新 X。

也可以从同一版本下载双系统 ZIP，完整解压后双击 Mac 中的 X-Media.app 或 Win 中的 X-Media.exe。安装助手只在本机回环地址提供 10 分钟的安装页，授权由浏览器和油猴确认。Mac 版为 Intel 与 Apple 芯片通用程序，仅有本地签名。Windows 版为 x64，未做发行者签名。系统拦截时可直接审阅并导入发布版脚本。

## 日常使用

- 右键点多图帖中的某一张，只下载该图。进度面板支持取消单项、全部取消和清除记录。离开或刷新标签页会中断工作。显示「已交给浏览器」后，从浏览器下载列表查看最终结果。
- **2K 是上限**，长边最多 2560、短边最多 1440。图片优先请求原图，小图不放大。视频优先选择符合尺寸的最高分辨率 MP4，同档优先高码率。例如 4K 和 1080p 并存时选 1080p。
- 只有超限 MP4 时会尝试前台实时转码。浏览器可能要求点击页面以处理音频，输出取决于编码能力，可能为 WebM。纯 HLS、受限帖子、无法解码的资源不保证可用。
- 视频型 GIF 在本地编码，最高 25 FPS、360 帧，并按累计像素预算降低采样率。多个高清 GIF 同时转换会增加内存和处理器负载。

## 更新与权限

公开发行版在构建时将更新地址写入脚本。使用旧版离线包或直接导入本仓库根目录源码的用户，需要手动安装一次 **Releases 中的脚本**，检查油猴的更新开关及地址。后续自动检查频率由油猴决定。私有仓库无法保证匿名更新可用。

脚本使用 unsafeWindow 监听 X 页面自身的 XHR 和 fetch 响应，在内存中索引媒体地址与码率。通过 GM_xmlhttpRequest 从 pbs.twimg.com 和 video.twimg.com 读取媒体。媒体处理在浏览器本地完成。只下载有权保存的内容。

## 构建与验证

从仓库根目录运行，需 Go 1.23+、Python 3.10+、Node.js 22+。无需 npm 或 pip 依赖。

```sh
python3 tools/prepare.py
python3 tools/build.py win
python3 tools/build.py mac
```

Windows 可把 python3 换成 python，运行前两步。macOS 需安装 Xcode 命令行工具，第三步会将已有 EXE 和通用 app 打包到 dist。单纯交叉编译无法验证 EXE 在 Windows 上的运行情况。

- [脚本测试](tests/) 使用模拟数据覆盖队列、事件监听、尺寸选档和 GIF 编码。
- [Windows 测试](installer/open_windows_test.go) 检查系统函数是否可用，模拟启动失败、超时、重试及取消。随后在 Windows 上运行真实 EXE 的测试模式并使用 Edge 无头浏览器打开安装页。
- [发布工作流](.github/workflows/release.yml) 在 Windows 与 macOS 并行测试，Linux 汇总通过测试的文件。只需调高 X-Media.user.js 内的 @version 并推送到 main，测试全部成功后自动发布。测试不会授权安装扩展，也不会访问真实 X 帖子。

项目许可与内置 gifenc 的版权声明见 [LICENSE](LICENSE)。
