'use strict';
// FluxZip engine: list / extract / test / compress across all supported formats.
// Independent of Electron so it can be tested with plain Node.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { Worker } = require('worker_threads');
const { pipeline } = require('stream/promises');
const B = require('./backends');
const F = require('./formats');

const NO_PW = 'fluxzip-no-password';
const MAX_LIST = 50000;

class FluxError extends Error {
  constructor(code, message, detail) {
    super(message);
    this.code = code;
    this.detail = detail || '';
  }
}
const cancelledError = () => new FluxError('CANCELLED', '已取消');

/* ------------------------------------------------------------------ context */

function createContext(onProgress) {
  return {
    cancelled: false,
    procs: new Set(),
    workers: new Set(),
    streams: new Set(),
    lastP: -2,
    progress(v, msg) {
      if (onProgress) onProgress(v, msg);
    },
    cancel() {
      this.cancelled = true;
      for (const p of this.procs) { try { p.kill(); } catch { /* ignore */ } }
      for (const w of this.workers) { try { w.terminate(); } catch { /* ignore */ } }
      for (const s of this.streams) { try { s.destroy(); } catch { /* ignore */ } }
    },
  };
}

function guard(ctx) {
  if (ctx.cancelled) throw cancelledError();
}

/* ------------------------------------------------------------------ processes */

function spawnTool(ctx, exe, args, { stdin = false, collect = false, pipeOut = false, onOut, onErr } = {}) {
  guard(ctx);
  const child = spawn(exe, args, { windowsHide: true, stdio: [stdin ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
  ctx.procs.add(child);
  const bufs = [];
  let outTail = '';
  let errBufs = [];
  let errLen = 0;
  if (!pipeOut) {
    child.stdout.on('data', (d) => {
      if (collect) bufs.push(d);
      else outTail = (outTail + d.toString('utf8')).slice(-12000);
      if (onOut) onOut(d);
    });
  }
  child.stderr.on('data', (d) => {
    if (errLen < 256 * 1024) { errBufs.push(d); errLen += d.length; }
    if (onErr) onErr(d);
  });
  if (stdin) child.stdin.on('error', () => {});
  const done = new Promise((resolve, reject) => {
    child.on('error', (e) => {
      ctx.procs.delete(child);
      reject(new FluxError('SPAWN', `无法启动组件 ${path.basename(exe)}`, e.message));
    });
    child.on('close', (code, signal) => {
      ctx.procs.delete(child);
      const stdout = collect ? Buffer.concat(bufs) : null;
      const errBuf = Buffer.concat(errBufs);
      resolve({ code, signal, stdout, out: collect ? stdout.toString('utf8') : outTail, err: errBuf.toString('utf8'), errBuf });
    });
  });
  return { child, done };
}

function percentParser(cb) {
  let last = -1;
  return (d) => {
    const s = d.toString('latin1');
    const re = /(\d{1,3})%/g;
    let m;
    let v = null;
    while ((m = re.exec(s))) v = Number(m[1]);
    if (v !== null && v <= 100 && v !== last) {
      last = v;
      cb(v / 100);
    }
  };
}

function sevenError(res, password) {
  const t = `${res.err}\n${res.out}`;
  const usedPw = password && password !== NO_PW;
  if (/Wrong password|Can ?not open encrypted archive|Enter password/i.test(t) || (/Data Error in encrypted file/i.test(t))) {
    return usedPw ? new FluxError('BAD_PASSWORD', '密码错误，请重新输入', tail(t)) : new FluxError('NEED_PASSWORD', '此压缩包已加密，请输入密码', tail(t));
  }
  if (/Unsupported Method/i.test(t)) return new FluxError('UNSUPPORTED', '压缩方法不受内置引擎支持，安装 7-Zip 后即可处理', tail(t));
  if (/Can ?not open (the )?file as|Is not archive|Can not open the file/i.test(t)) return new FluxError('NOT_ARCHIVE', '无法识别为压缩包，文件可能已损坏或格式不受支持', tail(t));
  if (/Data Error|CRC Failed|Headers Error|Unexpected end|Unavailable data|There are some data after the end/i.test(t)) return new FluxError('CORRUPT', '压缩包数据损坏（CRC 或数据错误）', tail(t));
  if (/not enough space|There is not enough space/i.test(t)) return new FluxError('DISK_FULL', '磁盘空间不足', tail(t));
  if (/Access is denied|拒绝访问|アクセスが拒否/i.test(t)) return new FluxError('ACCESS', '没有访问权限（文件被占用或需要管理员权限）', tail(t));
  if (/cannot find|The system cannot find/i.test(t)) return new FluxError('NOT_FOUND', '找不到文件', tail(t));
  return new FluxError('FAILED', `处理失败（代码 ${res.code}）`, tail(t));
}

function tail(t) {
  return String(t || '').trim().split(/\r?\n/).filter((l) => l.trim()).slice(-8).join('\n');
}

function check7z(ctx, res, password) {
  if (ctx.cancelled) throw cancelledError();
  if (res.code === 0 || res.code === 1) return res;
  throw sevenError(res, password);
}

function sevenExe() {
  return B.sys7z() || B.za();
}

/* ------------------------------------------------------------------ fs helpers */

async function exists(p) {
  try { await fsp.lstat(p); return true; } catch { return false; }
}

async function uniquePath(p) {
  if (!(await exists(p))) return p;
  const dir = path.dirname(p);
  const base = path.basename(p);
  const m = base.toLowerCase().match(/\.(tar\.\w+)$/);
  const ext = m ? base.slice(-m[0].length) : path.extname(base);
  const name = ext ? base.slice(0, -ext.length) : base;
  for (let i = 2; i < 10000; i++) {
    const cand = path.join(dir, `${name} (${i})${ext}`);
    if (!(await exists(cand))) return cand;
  }
  return path.join(dir, `${name}-${Date.now()}${ext}`);
}

async function rmrf(p) {
  try { await fsp.rm(p, { recursive: true, force: true, maxRetries: 3 }); } catch { /* ignore */ }
}

async function moveEntry(src, dst) {
  try {
    await fsp.rename(src, dst);
  } catch (e) {
    if (e.code !== 'EXDEV' && e.code !== 'EPERM') throw e;
    await fsp.cp(src, dst, { recursive: true, force: true });
    await rmrf(src);
  }
}

/** Move everything from src into dest, resolving name conflicts with the policy. */
async function mergeInto(src, dest, policy) {
  await fsp.mkdir(dest, { recursive: true });
  for (const name of await fsp.readdir(src)) {
    const s = path.join(src, name);
    const d = path.join(dest, name);
    if (!(await exists(d))) { await moveEntry(s, d); continue; }
    const [ss, ds] = await Promise.all([fsp.lstat(s), fsp.lstat(d)]);
    if (ss.isDirectory() && ds.isDirectory()) { await mergeInto(s, d, policy); continue; }
    if (policy === 'skip') continue;
    if (policy === 'rename') { await moveEntry(s, await uniquePath(d)); continue; }
    await rmrf(d);
    await moveEntry(s, d);
  }
  await rmrf(src);
}

async function walkSize(paths, limitMs = 4000) {
  const start = Date.now();
  let total = 0;
  let files = 0;
  let partial = false;
  const stack = [...paths];
  while (stack.length) {
    if (Date.now() - start > limitMs) { partial = true; break; }
    const p = stack.pop();
    let st;
    try { st = await fsp.lstat(p); } catch { continue; }
    if (st.isDirectory()) {
      try { for (const n of await fsp.readdir(p)) stack.push(path.join(p, n)); } catch { /* ignore */ }
    } else { total += st.size; files += 1; }
  }
  return { total, files, partial };
}

/* ------------------------------------------------------------------ ANSI decoding for bsdtar */

let acpDecoder = null;
function decodeAcp(buf) {
  if (!acpDecoder) {
    let enc = 'utf-8';
    try {
      const out = execFileSync('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Nls\\CodePage', '/v', 'ACP'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      const cp = (out.match(/ACP\s+REG_SZ\s+(\d+)/) || [])[1];
      enc = { 936: 'gbk', 932: 'shift_jis', 950: 'big5', 949: 'euc-kr', 1252: 'windows-1252', 1251: 'windows-1251', 1250: 'windows-1250', 65001: 'utf-8' }[cp] || 'utf-8';
    } catch { /* default */ }
    try { acpDecoder = new TextDecoder(enc); } catch { acpDecoder = new TextDecoder('utf-8'); }
  }
  return acpDecoder.decode(buf);
}

function bsdtarError(res) {
  if (res.code === 3221225477 || res.code === -1073741819) {
    return new FluxError('UNICODE', '文件名含有系统编码无法表示的字符，系统组件无法处理。安装 7-Zip 后即可正常解压。');
  }
  const msg = decodeAcp(res.errBuf || Buffer.alloc(0));
  if (/passphrase|encrypt/i.test(msg)) return new FluxError('UNSUPPORTED', '该格式的加密内容需安装 7-Zip 才能解压', tail(msg));
  if (/Unrecognized archive format|not.*archive/i.test(msg)) return new FluxError('NOT_ARCHIVE', '无法识别为压缩包，文件可能已损坏', tail(msg));
  return new FluxError('FAILED', `处理失败（代码 ${res.code}）`, tail(msg));
}

/* ------------------------------------------------------------------ listing */

function parseSlt(text) {
  const sep = text.indexOf('\n----------');
  const body = sep >= 0 ? text.slice(text.indexOf('\n', sep + 1) + 1) : text;
  const info = {};
  if (sep >= 0) {
    for (const l of text.slice(0, sep).split(/\r?\n/)) {
      const m = l.match(/^([\w ]+?) = (.*)$/);
      if (m) info[m[1]] = m[2];
    }
  }
  const entries = [];
  let cur = null;
  const flush = () => {
    if (cur && cur.Path !== undefined) {
      entries.push({
        path: cur.Path.replace(/\\/g, '/'),
        size: Number(cur.Size) || 0,
        packed: Number(cur['Packed Size']) || 0,
        dir: cur.Folder === '+' || /^D/.test(cur.Attributes || ''),
        mtime: cur.Modified || '',
        encrypted: cur.Encrypted === '+',
      });
    }
    cur = null;
  };
  for (const raw of body.split(/\r?\n/)) {
    if (!raw.trim()) { flush(); continue; }
    const m = raw.match(/^([\w ]+?) = ?(.*)$/);
    if (!m) continue;
    if (!cur) cur = {};
    cur[m[1]] = m[2];
  }
  flush();
  return { info, entries };
}

function cpArgs(encoding, id) {
  return encoding && (id === 'zip' || id === 'split') ? [`-mcp=${encoding}`] : [];
}

async function list7z(ctx, exe, file, { password, encoding, id }) {
  const pw = password || NO_PW;
  const p = spawnTool(ctx, exe, ['l', '-slt', '-sccUTF-8', `-p${pw}`, ...cpArgs(encoding, id), '--', file], { collect: true });
  const res = check7z(ctx, await p.done, pw);
  return parseSlt(res.out).entries;
}

/** Decompressed byte stream of a .gz/.bz2/.xz/.zst/.br/... file. */
function openDecompressed(ctx, file, kind, size, onProgress) {
  if (kind === 'gz' || kind === 'zst' || kind === 'br') {
    const src = fs.createReadStream(file, { highWaterMark: 1 << 20 });
    const dec = kind === 'gz' ? zlib.createGunzip()
      : kind === 'zst' ? zlib.createZstdDecompress({ params: { [zlib.constants.ZSTD_d_windowLogMax]: 31 } })
        : zlib.createBrotliDecompress();
    ctx.streams.add(src);
    ctx.streams.add(dec);
    let read = 0;
    src.on('data', (d) => { read += d.length; if (onProgress && size) onProgress(read / size); });
    src.pipe(dec);
    const done = new Promise((resolve, reject) => {
      let failed = false;
      const fail = (e) => {
        if (failed) return;
        failed = true;
        reject(ctx.cancelled ? cancelledError() : new FluxError('CORRUPT', '数据流解压失败，文件可能已损坏', e && e.message));
      };
      src.on('error', fail);
      dec.on('error', fail);
      dec.on('close', () => { if (!failed) resolve(); });
    });
    return { stream: dec, done, abort: () => { src.destroy(); dec.destroy(); } };
  }
  const exe = sevenExe();
  const p = spawnTool(ctx, exe, ['x', '-so', '-bsp2', `-p${NO_PW}`, '--', file], { pipeOut: true, onErr: onProgress ? percentParser(onProgress) : null });
  const done = p.done.then((res) => {
    if (ctx.cancelled) throw cancelledError();
    if (res.code > 1) throw sevenError(res);
  });
  return { stream: p.child.stdout, done, abort: () => p.child.kill() };
}

/** Run a 7-Zip "-si -ttar" consumer fed from a decompressed stream. */
async function tarPipe(ctx, file, kind, size, consumerArgs, { collect = false, onProgress } = {}) {
  const dec = openDecompressed(ctx, file, kind, size, onProgress);
  const c = spawnTool(ctx, sevenExe(), consumerArgs, { stdin: true, collect });
  dec.stream.on('error', () => {});
  dec.stream.pipe(c.child.stdin);
  const res = await c.done;
  if (res.code > 1) dec.abort();
  let decErr = null;
  try { await dec.done; } catch (e) { decErr = e; }
  if (ctx.cancelled) throw cancelledError();
  if (res.code > 1) throw decErr || sevenError(res);
  if (decErr) throw decErr;
  return res;
}

function runRarWorker(ctx, data, onProgress) {
  guard(ctx);
  return new Promise((resolve, reject) => {
    const w = new Worker(path.join(__dirname, 'rarworker.js'), { workerData: data });
    ctx.workers.add(w);
    let settled = false;
    const end = (fn, v) => { if (!settled) { settled = true; ctx.workers.delete(w); w.terminate(); fn(v); } };
    w.on('message', (m) => {
      if (m.type === 'progress') { if (onProgress) onProgress(m.value, m.name); return; }
      if (m.type === 'done') return end(resolve, m);
      const r = m.reason || '';
      if (r === 'ERAR_MISSING_PASSWORD') return end(reject, new FluxError('NEED_PASSWORD', '此压缩包已加密，请输入密码'));
      if (r === 'ERAR_BAD_PASSWORD') return end(reject, new FluxError('BAD_PASSWORD', '密码错误，请重新输入'));
      if (r === 'ERAR_BAD_DATA' || r === 'ERAR_BAD_ARCHIVE') return end(reject, new FluxError('CORRUPT', '压缩包数据损坏', m.message));
      if (r === 'ERAR_EOPEN') return end(reject, new FluxError('VOLUME', '缺少分卷文件，请把所有分卷放在同一文件夹', m.message));
      return end(reject, new FluxError('FAILED', `RAR 处理失败：${m.message}`, m.message));
    });
    w.on('error', (e) => end(reject, new FluxError('FAILED', 'RAR 解码器出错', e.message)));
    w.on('exit', () => end(reject, ctx.cancelled ? cancelledError() : new FluxError('FAILED', 'RAR 解码器意外退出')));
  });
}

function parseBsdtarList(text) {
  const entries = [];
  const re = /^([\-dlbcphs][rwxsStT\-]{9})\s+\d+\s+\S+\s+\S+\s+(\d+)\s+(\w{3}\s+\d+\s+[\d:]+)\s(.*)$/;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(re);
    if (!m) continue;
    let name = m[4].replace(/ (->|link to) .*$/, '').replace(/^\.\//, '');
    if (!name || name === '.') continue;
    const dir = m[1][0] === 'd' || name.endsWith('/');
    entries.push({ path: name.replace(/\/$/, ''), size: Number(m[2]) || 0, packed: 0, dir, mtime: m[3], encrypted: false });
  }
  return entries;
}

async function listBsdtar(ctx, file) {
  const p = spawnTool(ctx, B.bsdtar(), ['-tvf', file], { collect: true });
  const res = await p.done;
  guard(ctx);
  if (res.code !== 0) throw bsdtarError(res);
  return parseBsdtarList(decodeAcp(res.stdout));
}

async function listEntries(ctx, file, det, { password, encoding } = {}) {
  const id = det.id;
  const route = id ? F.routeFor(id) : 'sys7z-or-za';
  switch (route) {
    case '7za': return list7z(ctx, B.za(), file, { password, encoding, id });
    case 'sys7z': return list7z(ctx, B.sys7z(), file, { password, encoding, id });
    case 'sys7z-or-za': return list7z(ctx, sevenExe(), file, { password, encoding, id });
    case 'tarpipe': {
      const kind = id.slice(4);
      const res = await tarPipe(ctx, file, kind, det.size, ['l', '-slt', '-sccUTF-8', '-si', '-ttar'], { collect: true });
      return parseSlt(res.out).entries;
    }
    case 'node': return [{ path: F.stem(file), size: 0, packed: det.size, dir: false, mtime: '', encrypted: false, unknownSize: true }];
    case 'rarwasm': return (await runRarWorker(ctx, { op: 'list', file, password })).entries;
    case 'bsdtar': return listBsdtar(ctx, file);
    default: throw new FluxError('NEEDS_7Z', `${F.BY_ID[id] ? F.BY_ID[id].label : '该'} 格式需要安装 7-Zip（免费）后才能处理`);
  }
}

/** Public: archive overview for the UI. */
async function inspectArchive(file, { password, encoding } = {}) {
  const ctx = createContext();
  const det = await F.detect(file);
  if (!det.id && det.dir) throw new FluxError('NOT_ARCHIVE', '这是一个文件夹');
  let entries = await listEntries(ctx, file, det, { password, encoding });
  let files = 0; let dirs = 0; let size = 0; let packed = 0; let encrypted = false;
  for (const e of entries) {
    if (e.dir) dirs += 1; else { files += 1; size += e.size; packed += e.packed; }
    if (e.encrypted) encrypted = true;
  }
  const count = entries.length;
  const truncated = count > MAX_LIST;
  if (truncated) entries = entries.slice(0, MAX_LIST);
  const fmt = det.id ? F.BY_ID[det.id] : null;
  return {
    format: det.id, label: fmt ? fmt.label : '未知', route: det.id ? F.ROUTE_LABEL[F.routeFor(det.id)] || '' : '7-Zip',
    archiveSize: det.size, entries, count, files, dirs, size, packed, encrypted, truncated,
    unknownSize: entries.some((e) => e.unknownSize),
  };
}

/* ------------------------------------------------------------------ extraction */

function countFiles(entries) {
  return Math.max(1, entries.length);
}

async function extractInto(ctx, file, det, dest, { password, encoding }) {
  const id = det.id;
  const route = id ? F.routeFor(id) : 'sys7z-or-za';
  const prog = (v) => ctx.progress(v);
  switch (route) {
    case '7za':
    case 'sys7z':
    case 'sys7z-or-za': {
      const exe = route === '7za' ? B.za() : route === 'sys7z' ? B.sys7z() : sevenExe();
      const pw = password || NO_PW;
      const p = spawnTool(ctx, exe, ['x', '-y', '-aoa', '-bsp1', '-bso0', '-sccUTF-8', `-p${pw}`, ...cpArgs(encoding, id), `-o${dest}`, '--', file], { onOut: percentParser(prog) });
      check7z(ctx, await p.done, pw);
      return;
    }
    case 'tarpipe': {
      await tarPipe(ctx, file, id.slice(4), det.size, ['x', '-si', '-ttar', '-y', '-aoa', '-bso0', '-bsp0', '-sccUTF-8', `-o${dest}`], { onProgress: prog });
      return;
    }
    case 'node': {
      const out = path.join(dest, F.stem(file));
      const dec = openDecompressed(ctx, file, id, det.size, prog);
      const ws = fs.createWriteStream(out);
      ctx.streams.add(ws);
      dec.stream.pipe(ws);
      await Promise.all([dec.done, new Promise((res, rej) => { ws.on('finish', res); ws.on('error', (e) => rej(new FluxError('WRITE', '写入文件失败', e.message))); })]);
      guard(ctx);
      return;
    }
    case 'rarwasm': {
      await runRarWorker(ctx, { op: 'extract', file, targetPath: dest, password }, (v) => prog(v));
      return;
    }
    case 'bsdtar': {
      let total = 0;
      try { total = (await listBsdtar(ctx, file)).length; } catch (e) { if (e.code === 'CANCELLED') throw e; }
      let n = 0;
      const p = spawnTool(ctx, B.bsdtar(), ['-xvf', file, '-C', dest], {
        onErr: (d) => {
          n += (d.toString('latin1').match(/^x /gm) || []).length;
          if (total) prog(Math.min(1, n / total));
        },
      });
      const res = await p.done;
      guard(ctx);
      if (res.code !== 0) throw bsdtarError(res);
      return;
    }
    default:
      throw new FluxError('NEEDS_7Z', `${F.BY_ID[id] ? F.BY_ID[id].label : '该'} 格式需要安装 7-Zip（免费）后才能处理`);
  }
}

/**
 * Extract an archive.
 * mode: smart (single top-level item goes straight in, otherwise a new folder),
 *       here (into outDir), folder (into outDir/<name>)
 * overwrite: rename | overwrite | skip
 */
async function extract(ctx, { file, outDir, mode = 'smart', overwrite = 'rename', password, encoding }) {
  const det = await F.detect(file);
  if (det.dir) throw new FluxError('NOT_ARCHIVE', '这是一个文件夹，不是压缩包');
  outDir = outDir || path.dirname(file);
  await fsp.mkdir(outDir, { recursive: true });
  const staging = path.join(outDir, `.fluxzip-${crypto.randomBytes(4).toString('hex')}`);
  await fsp.mkdir(staging);
  ctx.progress(-1, '正在解压');
  try {
    await extractInto(ctx, file, det, staging, { password, encoding });
    guard(ctx);
    ctx.progress(1, '正在整理文件');
    const names = await fsp.readdir(staging);
    const stem = F.stem(file);
    let output;
    if (mode === 'here') {
      await mergeInto(staging, outDir, overwrite);
      output = names.length === 1 ? path.join(outDir, names[0]) : outDir;
    } else if (mode === 'folder') {
      output = path.join(outDir, stem);
      await mergeInto(staging, output, overwrite);
    } else if (names.length === 1) {
      const target = path.join(outDir, names[0]);
      if (await exists(target)) {
        const st = await fsp.lstat(path.join(staging, names[0]));
        if (overwrite === 'rename' || !st.isDirectory()) {
          output = overwrite === 'rename' ? await uniquePath(target) : target;
          if (overwrite === 'skip') { output = target; await rmrf(staging); return { output, files: 0, skipped: true }; }
          if (overwrite === 'overwrite') await rmrf(target);
          await moveEntry(path.join(staging, names[0]), output);
          await rmrf(staging);
        } else {
          output = target;
          await mergeInto(path.join(staging, names[0]), target, overwrite);
          await rmrf(staging);
        }
      } else {
        output = target;
        await moveEntry(path.join(staging, names[0]), target);
        await rmrf(staging);
      }
    } else {
      output = await uniquePath(path.join(outDir, stem));
      await moveEntry(staging, output);
    }
    return { output };
  } catch (e) {
    await rmrf(staging);
    throw e;
  }
}

async function test(ctx, { file, password, encoding }) {
  const det = await F.detect(file);
  const id = det.id;
  const route = id ? F.routeFor(id) : 'sys7z-or-za';
  ctx.progress(-1, '正在校验');
  const prog = (v) => ctx.progress(v);
  switch (route) {
    case '7za':
    case 'sys7z':
    case 'sys7z-or-za': {
      const exe = route === '7za' ? B.za() : route === 'sys7z' ? B.sys7z() : sevenExe();
      const pw = password || NO_PW;
      const p = spawnTool(ctx, exe, ['t', '-bsp1', '-bso0', '-sccUTF-8', `-p${pw}`, ...cpArgs(encoding, id), '--', file], { onOut: percentParser(prog) });
      check7z(ctx, await p.done, pw);
      break;
    }
    case 'tarpipe':
      await tarPipe(ctx, file, id.slice(4), det.size, ['t', '-si', '-ttar', '-bso0', '-bsp0'], { onProgress: prog });
      break;
    case 'node': {
      const dec = openDecompressed(ctx, file, id, det.size, prog);
      dec.stream.resume();
      await dec.done;
      break;
    }
    case 'rarwasm': {
      const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'fluxzip-test-'));
      try { await runRarWorker(ctx, { op: 'extract', file, targetPath: tmp, password }, prog); } finally { await rmrf(tmp); }
      break;
    }
    case 'bsdtar': {
      const p = spawnTool(ctx, B.bsdtar(), ['-tf', file]);
      const res = await p.done;
      guard(ctx);
      if (res.code !== 0) throw bsdtarError(res);
      break;
    }
    default:
      throw new FluxError('NEEDS_7Z', '该格式需要安装 7-Zip 后才能校验');
  }
  return { output: null, message: '校验通过，数据完整' };
}

/* ------------------------------------------------------------------ compression */

const LEVELS = [0, 1, 3, 5, 7, 9];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ZSTD_LEVEL = { 0: 1, 1: 1, 3: 3, 5: 9, 7: 15, 9: 19 };
const BR_LEVEL = { 0: 1, 1: 2, 3: 4, 5: 6, 7: 9, 9: 11 };
const RAR_LEVEL = { 0: 0, 1: 1, 3: 2, 5: 3, 7: 4, 9: 5 };
const SEVEN_TYPE = { gz: 'gzip', bz2: 'bzip2', xz: 'xz' };

function nodeCompressor(kind, level, sizeHint) {
  if (kind === 'zst') {
    return zlib.createZstdCompress({ params: { [zlib.constants.ZSTD_c_compressionLevel]: ZSTD_LEVEL[level] ?? 9, [zlib.constants.ZSTD_c_checksumFlag]: 1 } });
  }
  if (kind === 'gz') return zlib.createGzip({ level: clamp(level, 1, 9) });
  const params = { [zlib.constants.BROTLI_PARAM_QUALITY]: BR_LEVEL[level] ?? 6 };
  if (sizeHint) params[zlib.constants.BROTLI_PARAM_SIZE_HINT] = Math.min(sizeHint, 2 ** 31 - 1);
  return zlib.createBrotliCompress({ params });
}

/**
 * Create an archive.
 * format: zip 7z tar tar.gz tar.bz2 tar.xz tar.zst tar.br gz bz2 xz zst br rar
 */
async function compress(ctx, { sources, outDir, name, format, level = 5, password, encryptNames = false, volumeMB = 0 }) {
  const spec = F.BY_ID[format];
  if (!spec || !spec.create) throw new FluxError('UNSUPPORTED', '不支持创建该格式');
  if (!sources || !sources.length) throw new FluxError('EMPTY', '没有要压缩的文件');
  level = LEVELS.includes(Number(level)) ? Number(level) : 5;
  if (spec.create === 'single') {
    if (sources.length !== 1 || (await fsp.stat(sources[0])).isDirectory()) {
      throw new FluxError('SINGLE', `${spec.label} 只能压缩单个文件，打包多个文件请选择 TAR.${spec.label} 或 ZIP / 7Z`);
    }
  }
  outDir = outDir || path.dirname(sources[0]);
  await fsp.mkdir(outDir, { recursive: true });
  const ext = spec.ext[0];
  const safeName = String(name || F.stem(sources[0])).replace(/[\\/:*?"<>|]/g, '_').trim() || 'archive';
  const out = await uniquePath(path.join(outDir, `${safeName}.${ext}`));
  const prog = (v) => ctx.progress(v);
  ctx.progress(-1, '正在压缩');
  const pw = password ? String(password) : '';
  if (pw && format === 'zip' && /[^\x20-\x7e]/.test(pw)) {
    throw new FluxError('ZIP_PASSWORD', 'ZIP 密码只能使用英文字母、数字和符号。想用中文密码请选择 7Z 格式');
  }
  const vol = Number(volumeMB) > 0 ? [`-v${Math.max(64, Math.round(Number(volumeMB) * 1024))}k`] : [];
  try {
    if (format === 'zip' || format === '7z' || format === 'tar') {
      const args = ['a', `-t${format}`, '-y', '-bsp1', '-bso0', '-sccUTF-8'];
      if (format !== 'tar') args.push(`-mx=${level}`);
      if (format === 'zip') args.push('-mcu=on');
      if (pw && format === 'zip') args.push(`-p${pw}`, '-mem=AES256');
      if (pw && format === '7z') { args.push(`-p${pw}`); if (encryptNames) args.push('-mhe=on'); }
      if (format !== 'tar') args.push(...vol);
      args.push('--', out, ...sources);
      const p = spawnTool(ctx, B.za(), args, { onOut: percentParser(prog) });
      check7z(ctx, await p.done);
    } else if (format.startsWith('tar.')) {
      const kind = format.slice(4);
      const producer = spawnTool(ctx, B.za(), ['a', '-ttar', '-so', '-bsp2', '-sccUTF-8', '--', 'fluxzip.tar', ...sources], { pipeOut: true, onErr: percentParser(prog) });
      producer.child.stdout.on('error', () => {});
      if (SEVEN_TYPE[kind]) {
        const consumer = spawnTool(ctx, B.za(), ['a', `-si${safeName}.tar`, `-t${SEVEN_TYPE[kind]}`, `-mx=${clamp(level, 1, 9)}`, '-y', '-bso0', '-bsp0', '--', out], { stdin: true });
        producer.child.stdout.pipe(consumer.child.stdin);
        const [pr, cr] = await Promise.all([producer.done, consumer.done]);
        check7z(ctx, pr);
        check7z(ctx, cr);
      } else {
        const z = nodeCompressor(kind, level);
        const ws = fs.createWriteStream(out);
        ctx.streams.add(z); ctx.streams.add(ws);
        const [pr] = await Promise.all([producer.done, pipeline(producer.child.stdout, z, ws).catch((e) => { throw ctx.cancelled ? cancelledError() : new FluxError('WRITE', '写入压缩包失败', e.message); })]);
        check7z(ctx, pr);
      }
    } else if (SEVEN_TYPE[format] && format !== 'gz') {
      const p = spawnTool(ctx, B.za(), ['a', `-t${SEVEN_TYPE[format]}`, `-mx=${clamp(level, 1, 9)}`, '-y', '-bsp1', '-bso0', '--', out, sources[0]], { onOut: percentParser(prog) });
      check7z(ctx, await p.done);
    } else if (format === 'gz' || format === 'zst' || format === 'br') {
      const st = await fsp.stat(sources[0]);
      const rs = fs.createReadStream(sources[0], { highWaterMark: 1 << 20 });
      let read = 0;
      rs.on('data', (d) => { read += d.length; if (st.size) prog(read / st.size); });
      const z = nodeCompressor(format, level, st.size);
      const ws = fs.createWriteStream(out);
      ctx.streams.add(rs); ctx.streams.add(z); ctx.streams.add(ws);
      try { await pipeline(rs, z, ws); } catch (e) { throw ctx.cancelled ? cancelledError() : new FluxError('WRITE', '压缩失败', e.message); }
    } else if (format === 'rar') {
      const exe = B.rar();
      if (!exe) throw new FluxError('NEEDS_WINRAR', '创建 RAR 需要安装 WinRAR（RAR 为专有格式）');
      const args = ['a', '-ep1', '-r', '-idc', '-y', '-ma5', `-m${RAR_LEVEL[level]}`];
      if (pw) args.push(encryptNames ? `-hp${pw}` : `-p${pw}`);
      if (Number(volumeMB) > 0) args.push(...vol);
      args.push('--', out, ...sources);
      const p = spawnTool(ctx, exe, args, { onOut: percentParser(prog) });
      const res = await p.done;
      guard(ctx);
      if (res.code !== 0) throw new FluxError('FAILED', `RAR 创建失败（代码 ${res.code}）`, tail(res.out + res.err));
    } else {
      throw new FluxError('UNSUPPORTED', '不支持创建该格式');
    }
  } catch (e) {
    await rmrf(out);
    throw e;
  }
  guard(ctx);
  let output = out;
  if (vol.length && !(await exists(out)) && (await exists(`${out}.001`))) output = `${out}.001`;
  let size = 0;
  try { size = (await fsp.stat(output)).size; } catch { /* volumes */ }
  return { output, size };
}

module.exports = {
  FluxError, createContext, inspectArchive, extract, test, compress, walkSize, parseSlt, parseBsdtarList, NO_PW,
};
