'use strict';
// Locates the external engines FluxZip can drive.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const cache = {};

function unpacked(p) {
  return p.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
}

/** Bundled 7-Zip standalone (7za.exe): zip / 7z / tar / gz / bz2 / xz / lzma / cab / split. */
function za() {
  if (!cache.za) cache.za = unpacked(require('7zip-bin').path7za);
  return cache.za;
}

function programDirs() {
  return [process.env.ProgramW6432, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')]
    .filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i);
}

function regValue(key, name) {
  try {
    const out = execFileSync('reg', ['query', key, '/v', name], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const m = out.match(new RegExp(`${name}\\s+REG_\\w+\\s+(.+)`));
    return m ? m[1].trim() : null;
  } catch {
    return null;
  }
}

/** Full 7-Zip installed on the system (7z.exe + 7z.dll): unlocks ISO, WIM, MSI, DMG, VHD, ARJ, CHM... */
function sys7z() {
  if (cache.sys7z !== undefined) return cache.sys7z;
  const candidates = programDirs().map((d) => path.join(d, '7-Zip', '7z.exe'));
  for (const key of ['HKCU\\Software\\7-Zip', 'HKLM\\Software\\7-Zip']) {
    const p = regValue(key, 'Path64') || regValue(key, 'Path');
    if (p) candidates.unshift(path.join(p, '7z.exe'));
  }
  cache.sys7z = candidates.find((f) => fs.existsSync(f)) || null;
  return cache.sys7z;
}

/** WinRAR console (Rar.exe) for creating RAR archives. */
function rar() {
  if (cache.rar !== undefined) return cache.rar;
  const candidates = programDirs().map((d) => path.join(d, 'WinRAR', 'Rar.exe'));
  cache.rar = candidates.find((f) => fs.existsSync(f)) || null;
  return cache.rar;
}

/** Windows' built-in libarchive (bsdtar). Reliable only for names in the system ANSI code page. */
function bsdtar() {
  if (cache.bsdtar !== undefined) return cache.bsdtar;
  const p = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  cache.bsdtar = fs.existsSync(p) ? p : null;
  return cache.bsdtar;
}

function versionOf(exe, args, re) {
  try {
    const out = execFileSync(exe, args, { encoding: 'utf8', windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'] });
    const m = out.match(re);
    return m ? m[1] : '';
  } catch (e) {
    const m = String(e.stdout || '').match(re);
    return m ? m[1] : '';
  }
}

function describe() {
  if (cache.describe) return cache.describe;
  const list = [];
  list.push({ id: '7za', name: '内置 7-Zip 引擎', path: za(), ok: fs.existsSync(za()), version: fs.existsSync(za()) ? versionOf(za(), ['i'], /7-Zip \(a\) ([\d.]+)/) : '', role: 'ZIP · 7Z · TAR · GZ · BZ2 · XZ · CAB 的压缩与解压' });
  list.push({ id: 'zlib', name: '原生 zlib / zstd / brotli', ok: true, version: `zstd ${process.versions.zstd || ''}`.trim(), role: 'ZST · BR · GZ 数据流' });
  list.push({ id: 'rarwasm', name: 'UnRAR 解码器 (WebAssembly)', ok: true, version: safeVersion('node-unrar-js'), role: 'RAR4 / RAR5 解压，支持密码' });
  const bt = bsdtar();
  list.push({ id: 'bsdtar', name: 'Windows libarchive', path: bt, ok: !!bt, version: bt ? versionOf(bt, ['--version'], /libarchive ([\d.]+)/) : '', role: 'ISO · CPIO · XAR · DEB · RPM · LZH 等兜底解压' });
  const s7 = sys7z();
  list.push({ id: 'sys7z', name: '系统 7-Zip', path: s7, ok: !!s7, optional: true, version: s7 ? versionOf(s7, ['i'], /7-Zip (?:\(\w\) )?([\d.]+)/) : '', role: s7 ? '已接管全部格式（含 WIM、MSI、DMG、VHD、加密 RAR 等）' : '安装 7-Zip（免费）后自动启用 WIM、MSI、DMG、VHD、ARJ、CHM 等格式' });
  const r = rar();
  list.push({ id: 'winrar', name: 'WinRAR', path: r, ok: !!r, optional: true, version: '', role: r ? '可创建 RAR 压缩包' : '安装 WinRAR 后可创建 RAR 压缩包' });
  cache.describe = list;
  return list;
}

function safeVersion(pkg) {
  try {
    return require(`${pkg}/package.json`).version;
  } catch {
    return '';
  }
}

module.exports = { za, sys7z, rar, bsdtar, describe };
