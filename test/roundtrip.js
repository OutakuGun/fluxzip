'use strict';
// Round-trip test of the engine: compress -> inspect -> test -> extract -> compare.
// Usage: node test/roundtrip.js <work dir>
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const E = require('../src/main/engine');
const B = require('../src/main/backends');

const work = path.resolve(process.argv[2] || path.join(require('os').tmpdir(), 'fluxzip-rt'));
let pass = 0;
let fail = 0;

function ok(name, cond, extra = '') {
  if (cond) { pass += 1; console.log(`  PASS ${name}`); } else { fail += 1; console.log(`  FAIL ${name} ${extra}`); }
}

async function tree(dir) {
  const out = {};
  async function walk(d, rel) {
    for (const n of (await fsp.readdir(d)).sort()) {
      const p = path.join(d, n);
      const r = rel ? `${rel}/${n}` : n;
      const st = await fsp.stat(p);
      if (st.isDirectory()) { out[`${r}/`] = 'dir'; await walk(p, r); } else out[r] = crypto.createHash('sha1').update(await fsp.readFile(p)).digest('hex');
    }
  }
  await walk(dir, '');
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function expectErr(fn, code) {
  try { await fn(); return `no error (wanted ${code})`; } catch (e) { return e.code === code ? true : `${e.code}: ${e.message}`; }
}

async function main() {
  await fsp.rm(work, { recursive: true, force: true });
  const src = path.join(work, 'src', '项目资料 🚀');
  await fsp.mkdir(path.join(src, '子目录', '深层'), { recursive: true });
  await fsp.mkdir(path.join(src, '空文件夹'), { recursive: true });
  await fsp.writeFile(path.join(src, '说明文档.txt'), '压缩测试 compression test 圧縮テスト\n'.repeat(500));
  await fsp.writeFile(path.join(src, '子目录', 'data.bin'), crypto.randomBytes(300000));
  await fsp.writeFile(path.join(src, '子目录', '深层', '한국어 ñ é.md'), '# hello\n');
  const single = path.join(work, 'src', '单个文件.log');
  await fsp.writeFile(single, 'log line 日志\n'.repeat(20000));
  const expectFolder = await tree(path.join(work, 'src'));
  const expectSingle = crypto.createHash('sha1').update(await fsp.readFile(single)).digest('hex');
  const outDir = path.join(work, 'out');
  const ctx = () => E.createContext();

  const multi = ['zip', '7z', 'tar', 'tar.gz', 'tar.bz2', 'tar.xz', 'tar.zst', 'tar.br'];
  for (const fmt of multi) {
    console.log(`[${fmt}]`);
    const r = await E.compress(ctx(), { sources: [src, single], outDir, name: `多项-${fmt}`, format: fmt, level: 5 });
    ok('compress', fs.existsSync(r.output), r.output);
    const info = await E.inspectArchive(r.output);
    ok('detect', info.format === fmt, `got ${info.format}`);
    ok('list', info.files === 4, `files=${info.files} entries=${info.entries.map((e) => e.path).join('|')}`);
    await E.test(ctx(), { file: r.output });
    ok('test', true);
    const x = await E.extract(ctx(), { file: r.output, outDir: path.join(work, 'x', fmt), mode: 'smart' });
    ok('extract smart -> new folder', path.basename(x.output) === `多项-${fmt}`, x.output);
    ok('content identical', same(await tree(x.output), expectFolder));
  }

  for (const fmt of ['gz', 'bz2', 'xz', 'zst', 'br']) {
    console.log(`[${fmt} single]`);
    const r = await E.compress(ctx(), { sources: [single], outDir, format: fmt, level: 7 });
    const info = await E.inspectArchive(r.output);
    ok('detect', info.format === fmt, `got ${info.format}`);
    await E.test(ctx(), { file: r.output });
    const x = await E.extract(ctx(), { file: r.output, outDir: path.join(work, 'x', `single-${fmt}`), mode: 'smart' });
    const h = crypto.createHash('sha1').update(await fsp.readFile(x.output)).digest('hex');
    ok('content identical', h === expectSingle, x.output);
    ok('single-file rejects folders', (await expectErr(() => E.compress(ctx(), { sources: [src], outDir, format: fmt }), 'SINGLE')) === true);
  }

  console.log('[smart: single top folder]');
  {
    const r = await E.compress(ctx(), { sources: [src], outDir, name: 'one-folder', format: 'zip' });
    const dest = path.join(work, 'x', 'smart1');
    const x = await E.extract(ctx(), { file: r.output, outDir: dest, mode: 'smart' });
    ok('no double folder', x.output === path.join(dest, '项目资料 🚀'), x.output);
    const x2 = await E.extract(ctx(), { file: r.output, outDir: dest, mode: 'smart', overwrite: 'rename' });
    ok('conflict renamed', x2.output === path.join(dest, '项目资料 🚀 (2)'), x2.output);
    const x3 = await E.extract(ctx(), { file: r.output, outDir: dest, mode: 'here', overwrite: 'overwrite' });
    ok('here + overwrite', fs.readdirSync(dest).length === 2, fs.readdirSync(dest).join('|'));
    ok('stale staging removed', !fs.readdirSync(dest).some((n) => n.startsWith('.fluxzip-')));
    void x3;
  }

  console.log('[passwords]');
  ok('zip rejects non-ASCII password', (await expectErr(() => E.compress(ctx(), { sources: [src], outDir, format: 'zip', password: '中文' }), 'ZIP_PASSWORD')) === true);
  for (const fmt of ['zip', '7z']) {
    const secret = fmt === 'zip' ? 'Open-Sesame#123' : '芝麻开门123';
    const r = await E.compress(ctx(), { sources: [src], outDir, name: `secret-${fmt}`, format: fmt, password: secret, encryptNames: true });
    if (fmt === '7z') ok('7z header encrypted -> NEED_PASSWORD on list', (await expectErr(() => E.inspectArchive(r.output), 'NEED_PASSWORD')) === true);
    else ok('zip lists encrypted flag', (await E.inspectArchive(r.output)).encrypted);
    ok(`${fmt} no password -> NEED_PASSWORD`, (await expectErr(() => E.extract(ctx(), { file: r.output, outDir: path.join(work, 'x', 'pw') }), 'NEED_PASSWORD')) === true);
    ok(`${fmt} wrong password -> BAD_PASSWORD`, (await expectErr(() => E.extract(ctx(), { file: r.output, outDir: path.join(work, 'x', 'pw'), password: 'nope' }), 'BAD_PASSWORD')) === true);
    const x = await E.extract(ctx(), { file: r.output, outDir: path.join(work, 'x', `pw-${fmt}`), password: secret });
    ok(`${fmt} right password`, fs.existsSync(path.join(x.output, '说明文档.txt')), x.output);
  }

  console.log('[volumes]');
  {
    const r = await E.compress(ctx(), { sources: [src], outDir, name: 'vol', format: '7z', level: 0, volumeMB: 0.1 });
    ok('split output .001', r.output.endsWith('.7z.001'), r.output);
    const x = await E.extract(ctx(), { file: r.output, outDir: path.join(work, 'x', 'vol') });
    ok('split extract', fs.existsSync(path.join(x.output, '子目录', 'data.bin')), x.output);
  }

  console.log('[legacy GBK zip names]');
  {
    const gbk = path.join(work, 'gbk.zip');
    execFileSync(B.za(), ['a', '-tzip', '-mcp=936', gbk, path.join(src, '说明文档.txt')], { stdio: 'ignore' });
    const auto = await E.inspectArchive(gbk);
    const fixed = await E.inspectArchive(gbk, { encoding: '936' });
    ok('encoding=936 restores Chinese name', fixed.entries[0].path === '说明文档.txt', `auto=${auto.entries[0].path} fixed=${fixed.entries[0].path}`);
    const x = await E.extract(ctx(), { file: gbk, outDir: path.join(work, 'x', 'gbk'), encoding: '936' });
    ok('extract with 936', path.basename(x.output) === '说明文档.txt', x.output);
  }

  console.log('[libarchive formats]');
  {
    const asc = path.join(work, 'ascii');
    await fsp.mkdir(path.join(asc, 'dir'), { recursive: true });
    await fsp.writeFile(path.join(asc, 'a.txt'), 'hello');
    await fsp.writeFile(path.join(asc, 'dir', 'b.txt'), 'world');
    const T = B.bsdtar();
    const mk = (name, args) => { execFileSync(T, [...args, '-cf', path.join(work, name), '-C', asc, 'a.txt', 'dir'], { stdio: 'ignore' }); return path.join(work, name); };
    for (const [name, args, fmt] of [['img.iso', ['--format', 'iso9660'], 'iso'], ['a.cpio', ['--format', 'cpio'], 'cpio'], ['a.xar', ['--format', 'xar'], 'xar'], ['a.tar.lz', ['--lzip'], 'tar.lz'], ['a.tar.Z', ['-Z'], 'tar.Z'], ['a.tar.lzma', ['--lzma'], 'tar.lzma']]) {
      const f = mk(name, args);
      const info = await E.inspectArchive(f);
      ok(`${name} detect`, info.format === fmt, info.format);
      const x = await E.extract(ctx(), { file: f, outDir: path.join(work, 'x', `la-${name}`), mode: 'folder' });
      ok(`${name} extract`, fs.readFileSync(path.join(x.output, 'dir', 'b.txt'), 'utf8') === 'world', x.output);
    }
  }

  console.log('[errors]');
  {
    const junk = path.join(work, 'junk.zip');
    await fsp.writeFile(junk, crypto.randomBytes(5000));
    ok('junk zip -> NOT_ARCHIVE', (await expectErr(() => E.extract(ctx(), { file: junk, outDir: path.join(work, 'x', 'junk') }), 'NOT_ARCHIVE')) === true);
    const zipFile = path.join(outDir, '多项-zip.zip');
    const buf = await fsp.readFile(zipFile);
    for (let i = 4000; i < 4100; i++) buf[i] ^= 0xff;
    const bad = path.join(work, 'corrupt.zip');
    await fsp.writeFile(bad, buf);
    const r = await expectErr(() => E.test(ctx(), { file: bad }), 'CORRUPT');
    ok('corrupt zip -> CORRUPT on test', r === true, r);
    const fakeRar = path.join(work, 'fake.rar');
    await fsp.writeFile(fakeRar, Buffer.concat([Buffer.from('Rar!\x1a\x07\x01\x00', 'latin1'), crypto.randomBytes(200)]));
    const rr = await expectErr(() => E.inspectArchive(fakeRar), 'CORRUPT');
    ok('broken rar handled by WASM decoder', rr === true || /FAILED|CORRUPT/.test(String(rr)), rr);
  }

  console.log('[cancel]');
  {
    const big = path.join(work, 'big.bin');
    await fsp.writeFile(big, crypto.randomBytes(80 * 1024 * 1024));
    const c = E.createContext();
    setTimeout(() => c.cancel(), 400);
    const r = await expectErr(() => E.compress(c, { sources: [big], outDir, name: 'big', format: '7z', level: 9 }), 'CANCELLED');
    ok('cancel 7z', r === true, r);
    ok('partial output removed', !fs.existsSync(path.join(outDir, 'big.7z')));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
}

main().catch((e) => { console.error('CRASH', e); process.exitCode = 2; });
