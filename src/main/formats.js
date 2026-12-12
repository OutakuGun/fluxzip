'use strict';
// Format catalog, detection (magic bytes + extension) and engine routing.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const B = require('./backends');

/*
 * create: true | 'single' (one file only) | 'winrar' | false
 * group : common | stream | image
 */
const FORMATS = [
  { id: 'zip', label: 'ZIP', group: 'common', ext: ['zip', 'zipx', 'jar', 'war', 'ear', 'apk', 'aab', 'xpi', 'ipa', 'appx', 'msix', 'nupkg', 'whl', 'crx', 'vsix', 'cbz', 'epub', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'], create: true, password: true, desc: '兼容性最好，Windows / macOS 都能直接打开' },
  { id: '7z', label: '7Z', group: 'common', ext: ['7z', 'cb7'], create: true, password: true, desc: '高压缩率，AES-256 加密，可隐藏文件名' },
  { id: 'rar', label: 'RAR', group: 'common', ext: ['rar', 'cbr'], create: 'winrar', password: true, desc: 'RAR4 / RAR5，支持密码' },
  { id: 'tar', label: 'TAR', group: 'common', ext: ['tar', 'cbt', 'ova'], create: true, desc: '只打包不压缩，保留目录结构' },
  { id: 'tar.gz', label: 'TAR.GZ', group: 'common', ext: ['tar.gz', 'tgz'], create: true, desc: 'Linux 最常见的发布格式' },
  { id: 'tar.xz', label: 'TAR.XZ', group: 'common', ext: ['tar.xz', 'txz'], create: true, desc: '压缩率高，适合源码与发行包' },
  { id: 'tar.zst', label: 'TAR.ZST', group: 'common', ext: ['tar.zst', 'tar.zstd', 'tzst'], create: true, desc: 'Zstandard：又快又小' },
  { id: 'tar.bz2', label: 'TAR.BZ2', group: 'common', ext: ['tar.bz2', 'tbz2', 'tbz', 'tb2'], create: true, desc: '经典的 bzip2 打包' },
  { id: 'tar.br', label: 'TAR.BR', group: 'common', ext: ['tar.br'], create: true, desc: 'Brotli 压缩的 TAR' },
  { id: 'tar.lzma', label: 'TAR.LZMA', group: 'common', ext: ['tar.lzma', 'tlzma'], create: false, desc: 'LZMA 压缩的 TAR' },
  { id: 'tar.lz', label: 'TAR.LZ', group: 'common', ext: ['tar.lz', 'tlz'], create: false, desc: 'lzip 压缩的 TAR' },
  { id: 'tar.Z', label: 'TAR.Z', group: 'common', ext: ['tar.z', 'taz', 'tz'], create: false, desc: 'Unix compress 的 TAR' },
  { id: 'gz', label: 'GZ', group: 'stream', ext: ['gz', 'gzip'], create: 'single', desc: '单文件 gzip' },
  { id: 'xz', label: 'XZ', group: 'stream', ext: ['xz'], create: 'single', desc: '单文件 xz' },
  { id: 'zst', label: 'ZST', group: 'stream', ext: ['zst', 'zstd'], create: 'single', desc: '单文件 Zstandard' },
  { id: 'bz2', label: 'BZ2', group: 'stream', ext: ['bz2', 'bzip2'], create: 'single', desc: '单文件 bzip2' },
  { id: 'br', label: 'BR', group: 'stream', ext: ['br'], create: 'single', desc: '单文件 Brotli' },
  { id: 'lzma', label: 'LZMA', group: 'stream', ext: ['lzma'], create: false, desc: '单文件 LZMA' },
  { id: 'lz', label: 'LZ', group: 'stream', ext: ['lz'], create: false, desc: '单文件 lzip' },
  { id: 'Z', label: 'Z', group: 'stream', ext: ['z'], create: false, desc: 'Unix compress' },
  { id: 'split', label: '分卷', group: 'common', ext: ['001'], create: false, desc: '7-Zip / ZIP 分卷（选第一个 .001）' },
  { id: 'iso', label: 'ISO', group: 'image', ext: ['iso'], create: false, desc: '光盘镜像' },
  { id: 'cab', label: 'CAB', group: 'image', ext: ['cab'], create: false, desc: 'Windows 安装包压缩' },
  { id: 'wim', label: 'WIM', group: 'image', ext: ['wim', 'swm', 'esd'], create: false, desc: 'Windows 映像' },
  { id: 'msi', label: 'MSI', group: 'image', ext: ['msi', 'msp'], create: false, desc: 'Windows 安装程序' },
  { id: 'dmg', label: 'DMG', group: 'image', ext: ['dmg'], create: false, desc: 'macOS 磁盘映像' },
  { id: 'vhd', label: 'VHD', group: 'image', ext: ['vhd', 'vhdx', 'vmdk', 'vdi', 'qcow2'], create: false, desc: '虚拟磁盘' },
  { id: 'deb', label: 'DEB', group: 'image', ext: ['deb', 'udeb'], create: false, desc: 'Debian 软件包' },
  { id: 'rpm', label: 'RPM', group: 'image', ext: ['rpm'], create: false, desc: 'Red Hat 软件包' },
  { id: 'cpio', label: 'CPIO', group: 'image', ext: ['cpio'], create: false, desc: 'Unix cpio 归档' },
  { id: 'xar', label: 'XAR', group: 'image', ext: ['xar', 'pkg'], create: false, desc: 'macOS 安装包' },
  { id: 'ar', label: 'AR', group: 'image', ext: ['ar'], create: false, desc: 'Unix ar 归档' },
  { id: 'lzh', label: 'LZH', group: 'image', ext: ['lzh', 'lha'], create: false, desc: '日本常见的 LHA 格式' },
  { id: 'arj', label: 'ARJ', group: 'image', ext: ['arj'], create: false, desc: '老牌 DOS 压缩格式' },
  { id: 'chm', label: 'CHM', group: 'image', ext: ['chm'], create: false, desc: '编译的 HTML 帮助' },
];

const BY_ID = Object.fromEntries(FORMATS.map((f) => [f.id, f]));
const DOC_LIKE = new Set(['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'epub']);
const STREAMS = new Set(['gz', 'bz2', 'xz', 'zst', 'lzma', 'lz', 'Z', 'br']);
const ZA_SET = new Set(['zip', '7z', 'cab', 'tar', 'gz', 'bz2', 'xz', 'lzma', 'split']);
const BSD_SET = new Set(['iso', 'cpio', 'xar', 'ar', 'deb', 'rpm', 'lzh', 'tar.lz', 'tar.Z']);
const TARPIPE_NATIVE = new Set(['tar.gz', 'tar.bz2', 'tar.xz', 'tar.lzma', 'tar.zst', 'tar.br']);

function matchExt(file) {
  const n = path.basename(file).toLowerCase();
  let best = null;
  for (const f of FORMATS) {
    for (const e of f.ext) {
      if (n.endsWith('.' + e) && (!best || e.length > best.e.length)) best = { id: f.id, e };
    }
  }
  return best;
}

function magic(b) {
  const s = (o, str) => b.length >= o + str.length && b.toString('latin1', o, o + str.length) === str;
  if (s(0, 'PK\x03\x04') || s(0, 'PK\x05\x06') || s(0, 'PK\x07\x08')) return 'zip';
  if (s(0, '7z\xBC\xAF\x27\x1C')) return '7z';
  if (s(0, 'Rar!\x1A\x07')) return 'rar';
  if (b[0] === 0x1f && b[1] === 0x8b) return 'gz';
  if (s(0, 'BZh')) return 'bz2';
  if (s(0, '\xFD7zXZ\x00')) return 'xz';
  if (b[0] === 0x28 && b[1] === 0xb5 && b[2] === 0x2f && b[3] === 0xfd) return 'zst';
  if (s(0, 'LZIP')) return 'lz';
  if (b[0] === 0x1f && b[1] === 0x9d) return 'Z';
  if (s(0, 'MSCF')) return 'cab';
  if (s(0, 'MSWIM\0\0\0')) return 'wim';
  if (s(0, 'xar!')) return 'xar';
  if (s(0, '!<arch>\n')) return 'ar';
  if (b[0] === 0xed && b[1] === 0xab && b[2] === 0xee && b[3] === 0xdb) return 'rpm';
  if (s(0, 'ITSF')) return 'chm';
  if (s(0, '070701') || s(0, '070702') || s(0, '070707') || (b[0] === 0xc7 && b[1] === 0x71) || (b[0] === 0x71 && b[1] === 0xc7)) return 'cpio';
  if (b.length > 7 && b[2] === 0x2d && b[3] === 0x6c && (b[4] === 0x68 || b[4] === 0x7a) && b[6] === 0x2d) return 'lzh';
  if (b[0] === 0x60 && b[1] === 0xea) return 'arj';
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return 'ole';
  if (s(0x8001, 'CD001') || s(0x8801, 'CD001') || s(0x9001, 'CD001')) return 'iso';
  if (isTarHeader(b)) return 'tar';
  if (b[0] === 0x5d && b[1] === 0x00 && b[2] === 0x00) return 'lzma?';
  return null;
}

function isTarHeader(b) {
  if (!b || b.length < 512) return false;
  if (b.toString('latin1', 257, 262) === 'ustar') return true;
  // v7 tar: validate the header checksum
  const field = b.toString('latin1', 148, 156).replace(/\0.*$/, '').trim();
  if (!/^[0-7]+$/.test(field)) return false;
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : b[i];
  return sum === parseInt(field, 8) && b[0] !== 0;
}

async function readHead(file, n = 0x9006) {
  const fd = await fsp.open(file, 'r');
  try {
    const buf = Buffer.alloc(n);
    const { bytesRead } = await fd.read(buf, 0, n, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fd.close();
  }
}

/** Decompress the first 512+ bytes of a stream file to see whether a tar is inside. */
function peekDecompressed(file, kind) {
  return new Promise((resolve) => {
    const chunks = [];
    let got = 0;
    let finished = false;
    const finish = (cleanup) => {
      if (finished) return;
      finished = true;
      try { cleanup(); } catch { /* ignore */ }
      resolve(Buffer.concat(chunks));
    };
    const timer = setTimeout(() => finish(stop), 8000);
    let stop = () => {};
    const onData = (d) => {
      chunks.push(d);
      got += d.length;
      if (got >= 1024) { clearTimeout(timer); finish(stop); }
    };
    if (kind === 'gz' || kind === 'zst' || kind === 'br') {
      const src = fs.createReadStream(file, { end: 4 * 1024 * 1024 });
      const dec = kind === 'gz' ? zlib.createGunzip() : kind === 'zst' ? zlib.createZstdDecompress() : zlib.createBrotliDecompress();
      stop = () => { src.destroy(); dec.destroy(); };
      dec.on('data', onData);
      const end = () => { clearTimeout(timer); finish(stop); };
      dec.on('end', end); dec.on('error', end); src.on('error', end);
      src.pipe(dec);
    } else {
      const exe = B.sys7z() || B.za();
      const p = spawn(exe, ['x', '-so', '-bsp0', '-bse0', file], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      stop = () => p.kill();
      p.stdout.on('data', onData);
      p.on('close', () => { clearTimeout(timer); finish(() => {}); });
      p.on('error', () => { clearTimeout(timer); finish(() => {}); });
    }
  });
}

/** Detect the archive type of a file. Returns { id, size } (id null when not an archive). */
async function detect(file) {
  const st = await fsp.stat(file);
  if (st.isDirectory()) return { id: null, dir: true, size: 0 };
  const byExt = matchExt(file);
  const nameId = byExt ? byExt.id : null;
  let head;
  try { head = await readHead(file); } catch { return { id: nameId, size: st.size }; }
  let m = magic(head);
  let id = nameId;
  if (m === 'lzma?') m = nameId === 'lzma' || nameId === 'tar.lzma' ? 'lzma' : null;
  if (m === 'ole') m = nameId === 'msi' ? 'msi' : null;
  if (m) {
    if (STREAMS.has(m)) {
      if (nameId && nameId.startsWith('tar.')) id = nameId;
      else if (nameId === 'split') id = 'split';
      else if (m === 'lz' || m === 'Z') id = m;
      else id = isTarHeader(await peekDecompressed(file, m)) ? `tar.${m}` : m;
    } else if (m === 'ar') id = nameId === 'deb' ? 'deb' : 'ar';
    else if (m === 'xar') id = 'xar';
    else if (m === 'zip') id = 'zip';
    else id = m;
  } else if (nameId === 'br' || nameId === 'tar.br') {
    id = nameId === 'tar.br' ? 'tar.br' : isTarHeader(await peekDecompressed(file, 'br')) ? 'tar.br' : 'br';
  } else if (nameId && !['zip', '7z', 'rar', 'gz', 'bz2', 'xz', 'zst', 'cab', 'iso'].includes(nameId)) {
    // formats without a reliable signature keep the name-based guess (vhd, dmg, split, ...)
    id = nameId;
  } else {
    id = null;
  }
  const ext = byExt ? byExt.e : '';
  return { id, size: st.size, docLike: DOC_LIKE.has(ext) };
}

/** Which engine handles extraction of a format. null = not available without full 7-Zip. */
function routeFor(id) {
  const sys = B.sys7z();
  if (id === 'zst' || id === 'br') return 'node';
  if (id === 'tar.zst' || id === 'tar.br') return 'tarpipe';
  if (id === 'rar') return sys ? 'sys7z' : 'rarwasm';
  if (sys) return TARPIPE_NATIVE.has(id) || id === 'tar.lz' || id === 'tar.Z' ? 'tarpipe' : 'sys7z';
  if (ZA_SET.has(id)) return '7za';
  if (TARPIPE_NATIVE.has(id)) return 'tarpipe';
  if (BSD_SET.has(id) && B.bsdtar()) return 'bsdtar';
  return null;
}

const ROUTE_LABEL = {
  '7za': '内置 7-Zip',
  sys7z: '系统 7-Zip',
  tarpipe: '7-Zip 流水线',
  node: '原生 zlib',
  rarwasm: 'UnRAR WASM',
  bsdtar: 'libarchive',
};

function createSupport(f) {
  if (f.create === 'winrar') return B.rar() ? 'yes' : 'winrar';
  if (f.create === 'single') return 'single';
  return f.create ? 'yes' : 'no';
}

function publicList() {
  return FORMATS.map((f) => {
    const route = routeFor(f.id);
    return {
      id: f.id, label: f.label, group: f.group, ext: f.ext, desc: f.desc,
      password: !!f.password,
      extract: route ? 'yes' : 'needs7z',
      engine: route ? ROUTE_LABEL[route] : '需安装 7-Zip',
      create: createSupport(f),
      canonicalExt: f.ext[0],
    };
  });
}

/** Archive base name without its (compound) extension. */
function stem(file) {
  let b = path.basename(file);
  b = b.replace(/\.\d{3}$/, '');
  b = b.replace(/\.part\d+(?=\.rar$)/i, '');
  const m = b.toLowerCase().match(/\.(tar\.(gz|bz2|xz|zst|zstd|lzma|lz|z|br))$/);
  if (m) return b.slice(0, -m[0].length) || b;
  const ext = path.extname(b);
  return ext && ext.length < b.length ? b.slice(0, -ext.length) : `${b}_files`;
}

module.exports = { FORMATS, BY_ID, STREAMS, detect, routeFor, publicList, stem, isTarHeader, ROUTE_LABEL };
