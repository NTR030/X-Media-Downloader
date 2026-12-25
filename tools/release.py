"""A release is eligible only on main, for an unpublished, strictly newer version."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.error import HTTPError
from urllib.request import Request, urlopen

NUMBER = r"(?:0|[1-9][0-9]*)"
VERSION = rf"{NUMBER}\.{NUMBER}\.{NUMBER}"
SCRIPT = "X-Media.user.js"


def read_version(text):
    lines = re.findall(r"^//[ \t]+@version[ \t]+([^\n]*)$", text, re.M)
    if len(lines) != 1 or not re.fullmatch(VERSION, lines[0]):
        raise ValueError("Expected exactly one @version in X.Y.Z format")
    return lines[0]


def newer(version, previous):
    if previous is None:
        return True
    if not re.fullmatch(VERSION, previous):
        raise ValueError("Unknown release version: " + previous)
    return tuple(map(int, version.split("."))) > tuple(map(int, previous.split(".")))


def api(path, optional=False):
    req = Request("https://api.github.com/repos/" + os.environ["GITHUB_REPOSITORY"] + "/" + path,
                  headers={"Authorization": "Bearer " + os.environ["GH_TOKEN"],
                           "Accept": "application/vnd.github+json"})
    try:
        with urlopen(req, timeout=25) as response:
            return json.load(response)
    except HTTPError as err:
        if optional and err.code == 404:
            return None
        raise


def eligible(version, env, get):
    if env.get("GITHUB_EVENT_NAME") != "push" or env.get("GITHUB_REF") != "refs/heads/main":
        return False
    if get("git/ref/heads/main")["object"]["sha"] != env["GITHUB_SHA"]:
        print("Superseded commit. Skipping release.")
        return False
    latest = get("releases/latest", True)
    if latest and not newer(version, latest["tag_name"].removeprefix("v")):
        print("Already published or older. Skipping release.")
        return False
    if get("git/ref/tags/v" + version, True) or get("releases/tags/v" + version, True):
        print("Tag or release exists. Never overwrite.")
        return False
    return True


def main():
    action = sys.argv[1]
    version = read_version(Path(SCRIPT).read_text(encoding="utf-8"))
    if action == "plan":
        publish = eligible(version, os.environ, api)
        full = publish or os.environ.get("GITHUB_EVENT_NAME") in ("workflow_dispatch", "pull_request")
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            print("full=" + str(full).lower(), file=out)
            print("publish=" + str(publish).lower(), file=out)
        print(f"v{version} full={full} publish={publish}")
        return
    if action != "publish":
        raise SystemExit("Usage: release.py plan|publish")
    if read_version(Path("dist", SCRIPT).read_text(encoding="utf-8")) != version:
        raise SystemExit("Release script version mismatch")
    if not eligible(version, os.environ, api):
        return
    tag = "v" + version
    repo = os.environ["GITHUB_REPOSITORY"]
    notes = (f"Tampermonkey: **{SCRIPT}** · macOS / Windows: **ZIP**\n\n"
             f"[中文说明](https://github.com/{repo}/blob/{tag}/README.md) · "
             f"[English](https://github.com/{repo}/blob/{tag}/README_EN.md) · "
             f"[CI](https://github.com/{repo}/actions/runs/{os.environ['GITHUB_RUN_ID']})")
    subprocess.run(["gh","release","create",tag,"--repo",repo,"--target",os.environ["GITHUB_SHA"],
                    "--title","X Media "+tag,"--notes",notes, SCRIPT,
                    f"X-Media-{version}-Mac-Win-Source.zip","SHA256SUMS.txt"],
                   cwd="dist",check=True)


if __name__ == "__main__":
    main()
