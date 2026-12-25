"""Render public release metadata from the repository that runs the workflow."""
from pathlib import Path
import os
import re
import subprocess
from release import read_version

root = Path(__file__).resolve().parents[1]
os.chdir(root)
script = Path("X-Media.user.js").read_text(encoding="utf-8")
version = read_version(script)
script = re.sub(r"const label = '\[X-Media [0-9.]+\]';", f"const label = '[X-Media {version}]';", script)
repo = os.environ.get("GITHUB_REPOSITORY", "")
if repo:
    if not re.fullmatch(r"[A-Za-z0-9-]+/[A-Za-z0-9_.-]+", repo):
        raise SystemExit("Expected OWNER/REPO")
    url = f"https://github.com/{repo}/releases/latest/download/X-Media.user.js"
    script = re.sub(r"(?m)^// @downloadURL +none$", f"// @updateURL    {url}\n// @downloadURL  {url}", script)
    if script.count(url) != 2:
        raise SystemExit("Release URL injection failed")
for d in ("dist", "build"):
    Path(d).mkdir(exist_ok=True)
for name in ("dist/X-Media.user.js", "installer/script.js"):
    Path(name).write_bytes(script.encode())
Path("build/version").write_bytes(version.encode())
guide = Path("installer/说明.txt").read_text(encoding="utf-8").replace("{{VERSION}}", version)
Path("build/说明.txt").write_bytes(guide.replace("\n", "\r\n").encode("utf-8-sig"))
subprocess.run(["node", "--check", "dist/X-Media.user.js"], check=True)
for suite in ("run-hooks", "run-quality", "media-review", "mixed"):
    subprocess.run(["node", "--unhandled-rejections=strict", f"tests/{suite}.cjs"], check=True)
print("Prepared", version, repo or "(local, updates disabled)")
