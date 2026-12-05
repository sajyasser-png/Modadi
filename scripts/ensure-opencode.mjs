import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';
import SevenZip from '7z-wasm';

const ROOT = process.cwd();
const NODE_MODULES = path.join(ROOT, 'node_modules');

function isElfFile(filePath) {
  try {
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
  } catch {
    return false;
  }
}

async function decompressXzWith7z(srcPath, destPath) {
  const srcDir = path.dirname(srcPath);
  const srcName = path.basename(srcPath);
  const tmpDir = fs.mkdtempSync(path.join(srcDir, '.extract-'));
  try {
    const sz = await SevenZip({ print: () => {}, printErr: () => {} });
    sz.FS.mkdir('/src');
    sz.FS.mkdir('/dst');
    sz.FS.mount(sz.NODEFS, { root: srcDir }, '/src');
    sz.FS.mount(sz.NODEFS, { root: tmpDir }, '/dst');
    sz.callMain(['e', '-y', '-o/dst', `/src/${srcName}`]);

    const files = fs.readdirSync(tmpDir);
    if (files.length === 0) {
      throw new Error(`No output extracted from ${srcName}`);
    }
    const extracted = path.join(tmpDir, files[0]);
    fs.chmodSync(extracted, 0o755);
    fs.renameSync(extracted, destPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function decompressGz(srcPath, destPath) {
  const tmpPath = `${destPath}.tmp.${process.pid}`;
  try {
    await pipeline(fs.createReadStream(srcPath), zlib.createGunzip(), fs.createWriteStream(tmpPath, { mode: 0o755 }));
    fs.chmodSync(tmpPath, 0o755);
    fs.renameSync(tmpPath, destPath);
  } catch (err) {
    if (fs.existsSync(tmpPath)) fs.rmSync(tmpPath, { force: true });
    throw err;
  }
}

function pickPrimaryElf(elfPaths) {
  const arch = os.arch();
  const preferredOrder =
    arch === 'arm64'
      ? ['opencode-linux-arm64', 'opencode-linux-arm64-musl']
      : ['opencode-linux-x64-baseline', 'opencode-linux-x64', 'opencode-linux-x64-baseline-musl', 'opencode-linux-x64-musl'];
  for (const pkg of preferredOrder) {
    const match = elfPaths.find((item) => item.pkg === pkg);
    if (match) return match;
  }
  return elfPaths[0] || null;
}

async function main() {
  if (!fs.existsSync(NODE_MODULES)) return;
  const entries = fs.readdirSync(NODE_MODULES, { withFileTypes: true });
  const restoredElfs = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('opencode-') || entry.name === 'opencode-ai') {
      continue;
    }
    const binDir = path.join(NODE_MODULES, entry.name, 'bin');
    if (!fs.existsSync(binDir)) continue;
    const binPath = path.join(binDir, 'opencode');
    const xzPath = path.join(binDir, 'opencode.bin.xz');
    const gzPath = path.join(binDir, 'opencode.bin.gz');

    for (const leftover of fs.readdirSync(binDir)) {
      if (leftover.startsWith('opencode.tmp.') || leftover.startsWith('.extract-')) {
        fs.rmSync(path.join(binDir, leftover), { recursive: true, force: true });
      }
    }

    if (!isElfFile(binPath)) {
      if (fs.existsSync(xzPath)) {
        console.log(`[ensure-opencode] Restoring ELF from ${path.relative(ROOT, xzPath)}...`);
        await decompressXzWith7z(xzPath, binPath);
      } else if (fs.existsSync(gzPath)) {
        console.log(`[ensure-opencode] Restoring ELF from ${path.relative(ROOT, gzPath)}...`);
        await decompressGz(gzPath, binPath);
      }
    }

    if (isElfFile(binPath)) {
      restoredElfs.push({ pkg: entry.name, path: binPath });
      if (fs.existsSync(xzPath)) fs.rmSync(xzPath, { force: true });
      if (fs.existsSync(gzPath)) fs.rmSync(gzPath, { force: true });
    }
  }

  const primary = pickPrimaryElf(restoredElfs);
  const opencodeExe = path.join(NODE_MODULES, 'opencode-ai', 'bin', 'opencode.exe');
  if (primary && !isElfFile(opencodeExe)) {
    fs.mkdirSync(path.dirname(opencodeExe), { recursive: true });
    if (fs.existsSync(opencodeExe)) fs.unlinkSync(opencodeExe);
    try {
      fs.linkSync(primary.path, opencodeExe);
    } catch {
      fs.copyFileSync(primary.path, opencodeExe);
    }
    fs.chmodSync(opencodeExe, 0o755);
    console.log(`[ensure-opencode] Linked ${path.relative(ROOT, opencodeExe)} -> ${path.relative(ROOT, primary.path)}`);
  }
}

main().catch((err) => {
  console.error('[ensure-opencode] Error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
