"""Run from the project root after prepare.py. Native tests run independently before packaging."""
import hashlib
import os
from pathlib import Path
import plistlib
import subprocess
import sys
import zipfile

def run(*args, **kw):
    subprocess.run(args, check=True, **kw)

def compile_for(system, arch, out):
    env = dict(os.environ, GOOS=system, GOARCH=arch, CGO_ENABLED="0")
    run("go", "vet", "./installer", env=env)
    flags = "-s -w" + (" -H=windowsgui" if system=="windows" else "")
    run("go","build","-buildvcs=false","-trimpath","-ldflags",flags,"-o",out,"./installer",env=env)

version = Path("build/version").read_text()
script = Path("dist/X-Media.user.js")
win = Path("build/X-Media.exe")
if sys.argv[1:] == ["win"]:
    compile_for("windows","amd64",win)
    if sys.platform=="win32":
        run("go","test","-v","-timeout","30s","./installer")
        run(sys.executable,"tests/smoke.py",win)
    else:
        print("Cross-build only. No Windows runtime test.")
    sys.exit(0)
if sys.argv[1:] == ["mac-native"]:
    if sys.platform!="darwin":
        raise SystemExit("Native macOS tests require macOS")
    app=Path("build/X-Media.app")
    binary=app/"Contents/MacOS/X-Media"
    binary.parent.mkdir(parents=True,exist_ok=True)
    for arch in ("amd64","arm64"):
        compile_for("darwin",arch,"build/"+arch)
    run("lipo","-create","build/amd64","build/arm64","-output",binary)
    assert set(subprocess.check_output(["lipo","-archs",binary],text=True).split())=={"x86_64","arm64"}
    (app/"Contents/Info.plist").write_bytes(plistlib.dumps(dict(
        CFBundleExecutable="X-Media",CFBundleName="X-Media",CFBundleIdentifier="local.xmedia.installer",
        CFBundleVersion=version,CFBundleShortVersionString=version,CFBundlePackageType="APPL",
        LSUIElement=True,LSMinimumSystemVersion="12.0")))
    run("codesign","--force","--sign","-",app)
    run("codesign","--verify","--strict","--all-architectures",app)
    run(sys.executable,"tests/smoke.py",binary)
    with zipfile.ZipFile("build/mac.zip","w",zipfile.ZIP_DEFLATED) as z:
        for f in sorted(app.rglob("*")):
            if f.is_file():
                z.write(f,"Mac/"+f.relative_to("build").as_posix())
    sys.exit(0)
if sys.argv[1:] == ["mac"]:
    run(sys.executable,"tools/build.py","mac-native")
elif sys.argv[1:] != ["package"]:
    raise SystemExit("Expected win, mac-native, mac or package")
if script.read_bytes() not in win.read_bytes():
    raise SystemExit("Windows script mismatch")
archive=Path(f"dist/X-Media-{version}-Mac-Win-Source.zip")
with zipfile.ZipFile(archive,"w",zipfile.ZIP_DEFLATED) as z:
    with zipfile.ZipFile("build/mac.zip") as mac:
        for entry in mac.infolist():
            if not entry.filename.startswith("Mac/X-Media.app/") or ".." in entry.filename:
                raise SystemExit("Unexpected macOS bundle entry")
            content=mac.read(entry)
            if entry.filename.endswith("/MacOS/X-Media") and content.count(script.read_bytes())!=2:
                raise SystemExit("macOS script mismatch")
            z.writestr(entry,content)
    z.write(win,"Win/X-Media.exe")
    z.write(script,script.name)
    z.write("build/说明.txt","说明.txt")
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
    assert z.read("Win/X-Media.exe")==win.read_bytes()
    assert z.read(script.name)==script.read_bytes()
    assert z.getinfo("Mac/X-Media.app/Contents/MacOS/X-Media").external_attr>>16 & 0o111
Path("dist/SHA256SUMS.txt").write_bytes("".join(
    f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n" for p in (archive,script)).encode())
print(archive)
