# X Media Downloader

[简体中文](README.md) · [Changelog](CHANGELOG.md) · [Release guide](PUBLISH.md)

Right-click a photo, video or GIF in an X post to queue a download. Shift + right-click opens the browser menu. The script runs up to five jobs per media type in each tab, for a maximum of 15.

Files use the local publication date and author handle, e.g. `20261219_@ChatGPT.mp4`. The browser handles duplicates. Unidentified media use `X-Media` plus the extension.

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) and enable userscripts if your browser prompts you.
2. Open **Releases** in this repository and download **X-Media.user.js** from the latest stable release. If the browser saves the file, import it in Tampermonkey Dashboard → Utilities.
3. Confirm installation, leave only one copy enabled and reload X.

Alternatively, extract the release ZIP and run Mac/X-Media.app or Win/X-Media.exe. The helper serves a local installation page on loopback for ten minutes. The browser and extension still require your approval. The universal macOS app is ad-hoc signed and not notarized. The Windows x64 binary is unsigned. If blocked, review and import the standalone release script.

## Behavior and limits

- Select one photo in a gallery by right-clicking it. The task panel shows progress, cancellation and history controls. Keep the tab open. Once handed off, check the browser download manager for the final result.
- The long and short edges are capped at 2560 and 1440 pixels. Smaller photos stay at their original size. The highest eligible MP4 wins, with bitrate as the tiebreaker. For a choice of 4K and 1080p, the script takes 1080p.
- When only oversized MP4 files remain, keep the tab visible during real-time conversion. Audio may require a click. Output can be WebM. HLS-only posts, restricted media and unsupported codecs may fail.
- Video-based GIFs are encoded locally at up to 25 FPS and 360 frames, with adaptive sampling based on pixel count. Multiple large GIFs can use considerable CPU and memory.

## Updates and permissions

Public release builds contain the repository's stable update URL. If you installed a local build or the source file in the repository root, import the **release asset** once and verify updates are enabled in Tampermonkey. Private releases may require authentication that the updater cannot provide.

The script uses unsafeWindow to read media variants from X page requests in memory. GM_xmlhttpRequest retrieves media from pbs.twimg.com and video.twimg.com. Processing runs locally. Only download media you have permission to save.

## Build and test

Use Go 1.23+, Python 3.10+ and Node.js 22+. No npm or pip dependencies are required. Run from the repository root.

```sh
python3 tools/prepare.py
python3 tools/build.py win
python3 tools/build.py mac
```

Use python on Windows and run the first two commands. Packaging requires macOS with Xcode Command Line Tools and an existing build/X-Media.exe. Local builds disable updates unless GITHUB_REPOSITORY is set to a trusted OWNER/REPO.

The [workflow](.github/workflows/release.yml) runs mocked userscript regression tests, Windows native binding and retry tests, launches the actual EXE in test mode, renders the setup page with headless Edge and checks the script bytes. The macOS smoke test runs in parallel. Linux packages the exact tested binaries. This does not automate browser authorization or test live X posts.

Raise @version in X-Media.user.js and push to main. A newer version is released only after all checks succeed. Manual runs and pull requests never publish. See [LICENSE](LICENSE) for licensing and gifenc attribution.
