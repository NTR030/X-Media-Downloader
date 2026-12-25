"""Start the exact distribution binary. No extension, account or X request required."""
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import tempfile
import time
from urllib.request import Request, build_opener, ProxyHandler
from urllib.error import HTTPError
from urllib.parse import urljoin

exe = Path(sys.argv[1]).resolve()
expected = Path("dist/X-Media.user.js").read_bytes()
version = Path("build/version").read_text()
if sys.platform == "win32":
    data = exe.read_bytes()
    pe = struct.unpack_from("<I", data, 60)[0]
    assert data[pe:pe+4] == b"PE\0\0"
    assert struct.unpack_from("<H", data, pe+4)[0] == 0x8664
    assert struct.unpack_from("<H", data, pe+92)[0] == 2
    assert b"ShellExecuteW" in data and b"MessageBoxW" in data

client = build_opener(ProxyHandler({}))
def request(url, code=200, method="GET", headers=None):
    try:
        response = client.open(Request(url, headers=headers or {}, method=method), timeout=5)
    except HTTPError as err:
        response = err
    with response:
        assert response.status == code, (response.status, code)
        return response.headers, response.read()

with tempfile.TemporaryDirectory(prefix="X Media ") as d:
    process = subprocess.Popen([str(exe), "--smoke-test"], cwd=d)
    try:
        address = Path(d, "test-url.txt")
        for _ in range(200):
            assert process.poll() is None, process.returncode
            if address.exists() and address.stat().st_size:
                break
            time.sleep(.05)
        url = address.read_text().strip()
        assert re.fullmatch(r"http://127\.0\.0\.1:\d+/[a-f0-9]{32}/", url)
        headers, html = request(url)
        assert headers.get_content_type()=="text/html"
        assert version.encode() in html and b"{{VERSION}}" not in html
        link = re.search(rb'href="(\./[^"]+\.user\.js)"',html)[1].decode()
        js = urljoin(url,link)
        assert js == url+"X-Media.user.js"
        headers, payload = request(js)
        assert headers.get_content_type()=="application/javascript"
        assert headers["Cache-Control"]=="no-store" and payload==expected
        assert request(js,method="HEAD")[1]==b""
        request(url+"missing",404)
        request(urljoin(url,"/X-Media.user.js"),404)
        request(url,403,"POST")
        request(url,403,headers={"Host":"invalid.example"})
        if sys.platform=="win32":
            edge = next(Path(os.environ[k],"Microsoft/Edge/Application/msedge.exe")
                        for k in ("ProgramFiles(x86)","ProgramFiles")
                        if Path(os.environ[k],"Microsoft/Edge/Application/msedge.exe").exists())
            result = subprocess.run([str(edge),"--headless","--no-first-run","--disable-background-networking",
                "--disable-gpu","--user-data-dir="+str(Path(d,"profile")),"--dump-dom",url],
                capture_output=True,timeout=35,check=True)
            assert link.encode() in result.stdout and b"Tampermonkey" in result.stdout
            print("Edge rendered the local setup page")
        assert process.poll() is None
        print("PASS",exe.name,"local HTTP, installer link, embedded script and rejection checks")
    finally:
        if process.poll() is None:
            process.terminate()
        process.wait(timeout=8)
