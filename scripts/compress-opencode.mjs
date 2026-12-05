import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const NODE_MODULES = path.join(ROOT, 'node_modules');
const MARKER = 'midad-opencode-sh-launcher-v3';

function isElfFile(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size < 1024 * 1024) return false;
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(4);
    fs.readSync(fd, buf, 0, 4, 0);
    return buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46;
  } finally {
    fs.closeSync(fd);
  }
}

function alreadyLauncher(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size > 16384) return false;
  return fs.readFileSync(filePath, 'utf8').includes(MARKER);
}

function makePrimaryLauncherCode() {
  return `#!/bin/sh
# ${MARKER}
set -eu
SELF="$0"
if command -v readlink >/dev/null 2>&1; then
  SELF="$(readlink -f "$SELF" 2>/dev/null || printf '%s' "$SELF")"
fi
DIR="$(CDPATH= cd -- "$(dirname -- "$SELF")" && pwd)"
CACHE_DIR="\${TMPDIR:-/tmp}/midad-opencode-cache"
BIN_PATH="$CACHE_DIR/opencode"
STAMP_PATH="$CACHE_DIR/.stamp"
ARCHIVE_XZ="$DIR/opencode.bin.xz"
ARCHIVE_GZ="$DIR/opencode.bin.gz"

if [ -f "$ARCHIVE_XZ" ]; then
  ARCHIVE="$ARCHIVE_XZ"
  MODE="xz"
elif [ -f "$ARCHIVE_GZ" ]; then
  ARCHIVE="$ARCHIVE_GZ"
  MODE="gz"
else
  echo "[opencode-launcher] Compressed archive missing in $DIR" >&2
  exit 1
fi

EXPECTED="$(wc -c < "$ARCHIVE" | tr -d ' ')"
CURRENT=""
if [ -f "$STAMP_PATH" ]; then
  CURRENT="$(cat "$STAMP_PATH" 2>/dev/null || true)"
fi

if [ ! -x "$BIN_PATH" ] || [ "$CURRENT" != "$EXPECTED" ]; then
  mkdir -p "$CACHE_DIR"
  TMP_BIN="$CACHE_DIR/opencode.tmp.$$"
  if [ "$MODE" = "xz" ]; then
    if command -v xz >/dev/null 2>&1; then
      xz -dc "$ARCHIVE" > "$TMP_BIN"
    elif command -v python3 >/dev/null 2>&1; then
      python3 -c 'import lzma,shutil,sys
with lzma.open(sys.argv[1],"rb") as s, open(sys.argv[2],"wb") as d:
  shutil.copyfileobj(s,d,1048576)' "$ARCHIVE" "$TMP_BIN"
    else
      echo "[opencode-launcher] Neither xz nor python3 found to extract $ARCHIVE" >&2
      exit 1
    fi
  else
    if command -v gzip >/dev/null 2>&1; then
      gzip -dc "$ARCHIVE" > "$TMP_BIN"
    else
      node -e 'const fs=require("fs"),zlib=require("zlib");fs.writeFileSync(process.argv[2],zlib.gunzipSync(fs.readFileSync(process.argv[1])))' "$ARCHIVE" "$TMP_BIN"
    fi
  fi
  chmod 755 "$TMP_BIN"
  mv -f "$TMP_BIN" "$BIN_PATH"
  printf '%s' "$EXPECTED" > "$STAMP_PATH"
fi

exec "$BIN_PATH" "$@"
`;
}

function makeDelegateLauncherCode(relativeTarget) {
  return `#!/bin/sh
# ${MARKER}-delegate
SELF="$0"
if command -v readlink >/dev/null 2>&1; then
  SELF="$(readlink -f "$SELF" 2>/dev/null || printf '%s' "$SELF")"
fi
DIR="$(CDPATH= cd -- "$(dirname -- "$SELF")" && pwd)"
exec "$DIR/${relativeTarget}" "$@"
`;
}

function atomicWriteExec(targetPath, content) {
  const tmpPath = targetPath + '.tmp.' + process.pid;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.chmodSync(tmpPath, 0o755);
  fs.renameSync(tmpPath, targetPath);
}

function findOpenCodeBinaries() {
  if (!fs.existsSync(NODE_MODULES)) return [];
  const entries = fs.readdirSync(NODE_MODULES, { withFileTypes: true });
  const bins = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('opencode-')) continue;
    const binDir = path.join(NODE_MODULES, entry.name, 'bin');
    if (!fs.existsSync(binDir)) continue;
    for (const file of fs.readdirSync(binDir)) {
      if (file === 'opencode' || file === 'opencode.exe') {
        bins.push({ pkg: entry.name, path: path.join(binDir, file) });
      }
    }
  }
  return bins;
}

function pickPrimary(bins) {
  const preferredOrder = [
    'opencode-linux-x64-baseline',
    'opencode-linux-x64',
    'opencode-linux-x64-baseline-musl',
    'opencode-linux-x64-musl',
  ];
  for (const pkg of preferredOrder) {
    const match = bins.find((b) => b.pkg === pkg);
    if (match) return match;
  }
  return bins.find((b) => b.pkg !== 'opencode-ai') || bins[0] || null;
}

function compressPrimary(primaryPath) {
  const binDir = path.dirname(primaryPath);
  const xzPath = path.join(binDir, 'opencode.bin.xz');
  const gzPath = path.join(binDir, 'opencode.bin.gz');

  if (fs.existsSync(xzPath) || fs.existsSync(gzPath)) {
    if (!alreadyLauncher(primaryPath)) {
      atomicWriteExec(primaryPath, makePrimaryLauncherCode());
      console.log('[compress-opencode] Upgraded primary launcher:', path.relative(ROOT, primaryPath));
    } else {
      console.log('[compress-opencode] Primary archive already compressed:', path.relative(ROOT, primaryPath));
    }
    return true;
  }

  if (!isElfFile(primaryPath)) {
    console.log('[compress-opencode] Primary file is not an uncompressed ELF; skipping:', path.relative(ROOT, primaryPath));
    return false;
  }

  const origBytes = fs.statSync(primaryPath).size;
  let mode = 'gz';
  let archivePath = gzPath;
  let archiveName = 'opencode.bin.gz';

  if (process.env.OPENCODE_COMPRESS_XZ === '1') {
    const pyCheck = spawnSync('python3', ['-c', 'import lzma'], { stdio: 'ignore' });
    if (pyCheck.status === 0) {
      console.log('[compress-opencode] Compressing', path.relative(ROOT, primaryPath), 'with x86 BCJ + LZMA2...');
      const res = spawnSync(
        'python3',
        [
          '-c',
          'import lzma,sys\nwith open(sys.argv[1],"rb") as f:\n  data=f.read()\nfilters=[{"id":lzma.FILTER_X86},{"id":lzma.FILTER_LZMA2,"preset":6}]\ncomp=lzma.compress(data,format=lzma.FORMAT_XZ,filters=filters)\nwith open(sys.argv[2],"wb") as f:\n  f.write(comp)\n',
          primaryPath,
          xzPath,
        ],
        { stdio: 'inherit' },
      );
      if (res.status === 0 && fs.existsSync(xzPath)) {
        mode = 'xz';
        archivePath = xzPath;
        archiveName = 'opencode.bin.xz';
      }
    }
  }

  if (mode === 'gz') {
    console.log('[compress-opencode] Compressing', path.relative(ROOT, primaryPath), 'with gzip level 9...');
    const raw = fs.readFileSync(primaryPath);
    fs.writeFileSync(gzPath, zlib.gzipSync(raw, { level: 9 }));
  }

  const compBytes = fs.statSync(archivePath).size;
  atomicWriteExec(primaryPath, makePrimaryLauncherCode());
  console.log(
    `[compress-opencode] Compressed ${(origBytes / 1024 / 1024).toFixed(2)} MB -> ${(compBytes / 1024 / 1024).toFixed(2)} MB (${archiveName})`,
  );
  return true;
}

function deduplicateSecondary(bins, primary) {
  for (const item of bins) {
    if (item.path === primary.path) continue;
    if (alreadyLauncher(item.path)) continue;
    const rel = path.relative(path.dirname(item.path), primary.path).replace(/\\/g, '/');
    atomicWriteExec(item.path, makeDelegateLauncherCode(rel));
    // Clean any secondary archive if one existed from an earlier pass
    for (const extra of ['opencode.bin.xz', 'opencode.bin.gz']) {
      const extraPath = path.join(path.dirname(item.path), extra);
      if (fs.existsSync(extraPath)) fs.rmSync(extraPath, { force: true });
    }
    console.log('[compress-opencode] Deduplicated', path.relative(ROOT, item.path), '->', rel);
  }
}

const allBins = findOpenCodeBinaries();
const primary = pickPrimary(allBins);
if (primary && compressPrimary(primary.path)) {
  deduplicateSecondary(allBins, primary);
}
