#!/usr/bin/env bash
# Puts the Windows program together in $1. Downloads the official Electron, Python and library files.
# Needs: bash, curl, uv, npm, python3. Nothing here runs on the user's computer.
set -euo pipefail
OUT=$1; HERE=$(cd "$(dirname "$0")" && pwd); REPO=$HERE/..; EL=45.8.3; PY=cpython-3.12-windows-x86_64-none
W=${PT_CACHE:-$(mktemp -d)}; mkdir -p "$W" "$OUT/app/lib"
Z=electron-v$EL-win32-x64.zip; R=https://github.com/electron/electron/releases/download/v$EL
[ -f "$W/$Z" ] || curl -fsSL -o "$W/$Z" $R/$Z
(cd "$W"; curl -fsSL $R/SHASUMS256.txt | grep -E " \*?$Z\$" | sha256sum -c -)
# The app window: Electron with this program's own name and icon
unzip -qo "$W/$Z" -d "$OUT/app"; find "$OUT/app/locales" -type f ! -name en-US.pak -delete; rm "$OUT/app/resources/default_app.asar"
mkdir -p "$OUT/app/resources/app"; cp "$HERE"/app/* "$OUT/app/resources/app/"
mkdir -p "$W/brand"; (cd "$W/brand"; [ -d node_modules/resedit ] || npm i --prefix . --silent --no-save --ignore-scripts resedit@3.1.1)
cp "$HERE/brand.mjs" "$W/brand/"; node "$W/brand/brand.mjs" "$OUT/app/electron.exe" "$HERE/icon.ico" "$OUT/app/Practice Test.exe"; rm "$OUT/app/electron.exe"
cp "$HERE/server.mjs" "$REPO/connector/server/chatgpt.mjs" "$OUT/app/"
cp "$REPO/notebooks/server/main.py" "$OUT/app/notebooks.py"; cp "$HERE/local.js" "$OUT/app/lib/"; cp "$HERE/Start Practice Test.cmd" "$HERE/READ ME.txt" "$OUT/"
# The page, with its libraries and fonts beside it instead of on the web
(cd "$W"; [ -d node_modules/pdfjs-dist ] || npm i --silent --no-save --ignore-scripts pdfjs-dist@3.11.174 jszip@3.10.1 @fontsource/barlow@5.2.8 @fontsource/barlow-semi-condensed@5.2.7)
cp "$W"/node_modules/pdfjs-dist/build/pdf.min.js "$W"/node_modules/pdfjs-dist/build/pdf.worker.min.js "$W"/node_modules/jszip/dist/jszip.min.js "$OUT/app/lib/"
python3 - "$REPO/index.html" "$OUT/app" "$W/node_modules/@fontsource" <<'P'
import sys, re, shutil, pathlib
src, out, fonts = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])
s, css = src.read_text(encoding='utf8'), ''
for fam, name, ws in (('barlow', 'Barlow', (400, 500, 600, 700)), ('barlow-semi-condensed', 'Barlow Semi Condensed', (600, 700))):
    for w in ws:
        for sub in ('latin-ext', 'latin'):
            f = f'{fam}-{sub}-{w}-normal.woff2'; shutil.copy(fonts / fam / 'files' / f, out / 'lib' / f)
            rng = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' if sub == 'latin' else 'U+0100-02BA,U+1E00-1E9F,U+1EF2-1EFF,U+20A0-20AB,U+2113'
            css += f"@font-face{{font-family:'{name}';font-weight:{w};font-display:swap;src:url({f}) format('woff2');unicode-range:{rng}}}\n"
(out / 'lib' / 'fonts.css').write_text(css)
s, n = re.subn(r'<link rel="stylesheet" href="https://fonts\.googleapis[^>]*>', '<link rel="stylesheet" href="/lib/fonts.css">\n<script>window.PT_TOKEN="%PT_TOKEN%";window.PT_UI="%PT_UI%"</script><script src="/lib/local.js"></script>', s); assert n == 1
s = re.sub(r'<link rel="preconnect"[^>]*>\n?', '', s)
for a, b in (('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/', '/lib/'), ('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/', '/lib/')):
    assert s.count(a) == 1; s = s.replace(a, b)
(out / 'index.html').write_text(s, encoding='utf8')
P
# Python with the notebook reader's packages, at the versions in notebooks/uv.lock
if [ ! -d "$W/python" ]; then
  UV_PYTHON_INSTALL_DIR=$W/pyi uv python install $PY; rm -f "$W"/pyi/cpython-3.12.*-none/python; cp -rL "$(ls -d "$W"/pyi/cpython-3.12.*-windows-x86_64-none | head -1)" "$W/python"
  (cd "$REPO/notebooks"; uv export --frozen -q -o "$W/req.txt")
  UV_LINK_MODE=copy uv pip install -q --python-platform x86_64-pc-windows-msvc --python-version 3.12 --only-binary :all: --require-hashes --target "$W/python/Lib/site-packages" -r "$W/req.txt"
  (cd "$W/python"; rm -rf tcl include libs Scripts BUILD Lib/test Lib/idlelib Lib/tkinter Lib/turtledemo Lib/ensurepip Lib/site-packages/*.chm Lib/site-packages/bin DLLs/tcl* DLLs/tk* DLLs/_tkinter*)
  uv run -q --no-project --python 3.12 python -m compileall -q -j 0 --invalidation-mode unchecked-hash "$W/python/Lib" || true
fi
cp -r "$W/python" "$OUT/app/python"
