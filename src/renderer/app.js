'use strict';
/* FluxZip renderer */
(() => {
  const flux = window.flux;

  /* ---------------------------------------------------------- helpers */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const base = (p) => String(p).split(/[\\/]/).filter(Boolean).pop() || p;
  const dirname = (p) => { const s = String(p).replace(/[\\/]+$/, ''); const i = Math.max(s.lastIndexOf('\\'), s.lastIndexOf('/')); return i > 0 ? s.slice(0, i) : s; };
  const fmtBytes = (n) => {
    if (n == null || Number.isNaN(n)) return '—';
    if (n < 1024) return `${n} B`;
    const u = ['KB', 'MB', 'GB', 'TB'];
    let v = n / 1024; let i = 0;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i += 1; }
    return `${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)} ${u[i]}`;
  };
  const fmtDur = (ms) => {
    const s = Math.max(0, Math.round(ms / 1000));
    if (ms < 1000) return '不到 1 秒';
    if (s < 60) return `${s} 秒`;
    const m = Math.floor(s / 60);
    return m < 60 ? `${m} 分 ${s % 60} 秒` : `${Math.floor(m / 60)} 时 ${m % 60} 分`;
  };
  const stripExt = (name) => {
    const m = name.toLowerCase().match(/\.(tar\.\w+)$/);
    if (m) return name.slice(0, -m[0].length);
    const i = name.lastIndexOf('.');
    return i > 0 ? name.slice(0, i) : name;
  };

  const I = {
    unpack: '<path d="M4 11v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M2 11h20"/><path d="M12 16V3"/><path d="m7.5 7.5 4.5-4.5 4.5 4.5"/>',
    pack: '<path d="M4 11v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M2 11h20"/><path d="M12 3v12"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/>',
    pulse: '<path d="M22 12h-4l-3 8L9 4l-3 8H2"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.2h7.5A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    open: '<path d="M14 4h6v6M10 14 20 4M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2.5"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
    filePlus: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 12v6M9 15h6"/>',
    folderPlus: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.2h7.5A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><path d="M12 10.5v6M9 13.5h6"/>',
    redo: '<path d="M3 12a9 9 0 0 0 15.5 6.2"/><path d="M21 12A9 9 0 0 0 5.5 5.8"/><path d="M3 4v4h4M21 20v-4h-4"/>',
  };
  const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n] || ''}</svg>`;
  const hydrateIcons = (root = document) => $$('[data-icon]', root).forEach((el) => { el.innerHTML = icon(el.dataset.icon, el.closest('.drop-orb') ? 'xl' : ''); });

  /* ---------------------------------------------------------- state */
  const S = {
    view: 'extract',
    env: null,
    set: {},
    arcs: [],
    cur: 0,
    srcs: [],
    srcInfo: null,
    comp: { format: 'zip', level: 5, name: '', outDir: '', password: '', encryptNames: true, volume: 0, nameTouched: false, outTouched: false, showPw: false },
    jobs: new Map(),
    showPw: false,
  };
  const LEVELS = [0, 1, 3, 5, 7, 9];
  const LEVEL_NAMES = ['仅存储', '最快', '快速', '标准', '最大', '极限'];
  const COMP_ORDER = ['zip', '7z', 'tar.gz', 'tar.xz', 'tar.zst', 'tar.bz2', 'tar', 'tar.br', 'rar', 'gz', 'xz', 'zst', 'bz2', 'br'];
  const COMP_DESC = { zip: '通用', '7z': '高压缩', 'tar.gz': 'Linux', 'tar.xz': '高压缩', 'tar.zst': '极速', 'tar.bz2': '经典', tar: '仅打包', 'tar.br': 'Brotli', rar: 'WinRAR', gz: '单文件', xz: '单文件', zst: '单文件', bz2: '单文件', br: '单文件' };
  const ENCODINGS = [['', '自动识别'], ['65001', 'UTF-8'], ['936', '简体中文 GBK'], ['950', '繁体中文 Big5'], ['932', '日文 Shift-JIS'], ['949', '韩文 EUC-KR'], ['866', '俄文 CP866'], ['437', '英文 CP437']];

  /* ---------------------------------------------------------- toast & modal */
  function toast(msg, type = '', ms = 3200) {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `${icon(type === 'ok' ? 'check' : type === 'err' ? 'alert' : 'bolt')}<span>${esc(msg)}</span>`;
    $('#toasts').appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, ms);
  }

  function askPassword(title, sub, wrong) {
    return new Promise((resolve) => {
      const root = $('#modalRoot');
      root.innerHTML = `<div class="modal-bg"><div class="modal">
        <div class="lock-orb ${wrong ? 'err-orb' : ''}">${icon('lock', 'lg')}</div>
        <h3>${esc(title)}</h3><p>${esc(sub)}</p>
        <div class="input-wrap"><input class="input" id="mPw" type="password" placeholder="输入密码" autocomplete="off"><button class="eye" id="mEye" type="button">${icon('eye', 'sm')}</button></div>
        <div class="row"><button class="btn ghost" id="mCancel">取消</button><button class="btn primary" id="mOk">${icon('unpack', 'sm')}确定</button></div>
      </div></div>`;
      const input = $('#mPw');
      const close = (v) => { root.innerHTML = ''; resolve(v); };
      $('#mOk').onclick = () => close(input.value);
      $('#mCancel').onclick = () => close(null);
      $('#mEye').onclick = () => { input.type = input.type === 'password' ? 'text' : 'password'; };
      input.onkeydown = (e) => { if (e.key === 'Enter') close(input.value); if (e.key === 'Escape') close(null); };
      $('.modal-bg').onclick = (e) => { if (e.target.classList.contains('modal-bg')) close(null); };
      setTimeout(() => input.focus(), 50);
    });
  }

  /* ---------------------------------------------------------- navigation */
  function setView(v) {
    S.view = v;
    $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
    $$('.view').forEach((s) => s.classList.toggle('active', s.id === `view-${v}`));
    render();
  }

  function render() {
    ({ extract: renderExtract, compress: renderCompress, tasks: renderTasks, formats: renderFormats, settings: renderSettings })[S.view]();
  }

  /* ---------------------------------------------------------- drop zone markup */
  function marquee() {
    const labels = (S.env ? S.env.formats : []).map((f) => f.label);
    const items = [...labels, ...labels].map((l) => `<span>${esc(l)}</span>`).join('');
    return `<div class="marquee"><div class="marquee-track">${items}</div></div>`;
  }

  function dropzone(kind, compact) {
    const isX = kind === 'extract';
    if (compact) {
      return `<div class="dz compact" data-act="${isX ? 'pickArchives' : 'pickFiles'}" style="cursor:pointer">
        <div class="orb">${icon(isX ? 'unpack' : 'pack', 'lg')}</div>
        <div class="grow"><h2>${isX ? '继续添加压缩包' : '继续添加文件或文件夹'}</h2><p>拖到这里，或点击选择</p></div>
        ${isX ? '' : `<button class="btn sm" data-act="pickFolders">${icon('folderPlus', 'sm')}添加文件夹</button>`}
      </div>`;
    }
    const count = S.env ? S.env.formats.filter((f) => f.extract === 'yes').length : 30;
    return `<div class="dz">
      <div class="orb">${icon(isX ? 'unpack' : 'pack', 'xl')}</div>
      <h2>${isX ? '拖入压缩包，一键解压' : '拖入文件，一键压缩'}</h2>
      <p>${isX ? `已支持 ${count} 种格式：ZIP、7Z、RAR、TAR、GZ、XZ、ZST、ISO、CAB……自动识别，无需选择` : '支持 ZIP、7Z、TAR.GZ、TAR.XZ、TAR.ZST 等格式，可加密、可分卷'}</p>
      <div class="actions">
        ${isX
    ? `<button class="btn primary big" data-act="pickArchives">${icon('folder')}选择压缩包</button>`
    : `<button class="btn primary big" data-act="pickFiles">${icon('filePlus')}选择文件</button><button class="btn big" data-act="pickFolders">${icon('folderPlus')}选择文件夹</button>`}
      </div>
      ${marquee()}
    </div>`;
  }

  /* ---------------------------------------------------------- extract view */
  function curArc() { return S.arcs[S.cur] || null; }

  async function addArchives(paths) {
    if (!paths.length) return;
    const infos = await flux.inspect(paths);
    const others = [];
    let firstNew = -1;
    for (const it of infos) {
      if (it.error) { toast(`无法读取：${it.name}`, 'err'); continue; }
      if (it.isDir) { others.push(it.path); continue; }
      if (S.arcs.some((a) => a.path === it.path)) { firstNew = S.arcs.findIndex((a) => a.path === it.path); continue; }
      if (!it.format) { others.push(it.path); continue; }
      S.arcs.push({ ...it, info: null, loading: false, err: null, password: '', encoding: '', filter: '', jobId: null });
      if (firstNew < 0) firstNew = S.arcs.length - 1;
    }
    if (others.length) {
      if (!infos.some((i) => i.format && !i.isDir)) {
        toast('这些不是压缩包，已转到“压缩”', '');
        await addSources(others);
        setView('compress');
        return;
      }
      toast(`${others.length} 项不是压缩包，已忽略`, '');
    }
    if (firstNew >= 0) { S.cur = firstNew; loadListing(S.arcs[firstNew]); }
    setView('extract');
  }

  async function loadListing(a) {
    if (!a || a.loading) return;
    a.loading = true; a.err = null;
    if (S.view === 'extract') renderExtract();
    const r = await flux.list({ file: a.path, password: a.password || undefined, encoding: a.encoding || undefined });
    a.loading = false;
    if (r.ok) { a.info = r; a.err = null; } else { a.info = null; a.err = r; }
    if (S.view === 'extract') renderExtract();
  }

  function arcTabs() {
    if (S.arcs.length < 2) return '';
    return `<div class="arc-tabs">${S.arcs.map((a, i) => {
      const j = a.jobId ? S.jobs.get(a.jobId) : null;
      const dot = j ? (j.status === 'done' ? 'ok' : j.status === 'error' ? 'bad' : j.status === 'running' ? 'warn' : '') : '';
      return `<div class="arc-tab ${i === S.cur ? 'on' : ''}" data-act="selArc" data-i="${i}"><i class="dot ${dot}"></i><span>${esc(a.name)}</span><button class="x" data-act="closeArc" data-i="${i}" title="移除">${icon('x', 'sm')}</button></div>`;
    }).join('')}</div>`;
  }

  function arcHeader(a) {
    const inf = a.info;
    const pills = [];
    pills.push(`<span class="pill">${fmtBytes(a.size)}</span>`);
    if (inf) {
      pills.push(`<span class="pill">${inf.files} 个文件${inf.dirs ? ` · ${inf.dirs} 个文件夹` : ''}</span>`);
      if (!inf.unknownSize && inf.size) pills.push(`<span class="pill">解压后 ${fmtBytes(inf.size)}</span>`);
      if (!inf.unknownSize && inf.size && a.size) pills.push(`<span class="pill hot">压缩率 ${Math.max(0, Math.min(100, Math.round((a.size / inf.size) * 100)))}%</span>`);
      if (inf.encrypted) pills.push(`<span class="pill hot">${icon('lock', 'sm')}已加密</span>`);
      if (inf.route) pills.push(`<span class="pill">${esc(inf.route)}</span>`);
    } else if (a.err && a.err.code === 'NEED_PASSWORD') pills.push(`<span class="pill hot">${icon('lock', 'sm')}文件列表已加密</span>`);
    const j = a.jobId ? S.jobs.get(a.jobId) : null;
    return `<div class="card">
      <div class="arc-head">
        <div class="badge ${a.supported ? '' : 'gray'}">${esc(a.label || '?')}</div>
        <div class="grow"><h3>${esc(a.name)}</h3><div class="arc-meta">${pills.join('')}</div></div>
        <button class="btn ghost icon" data-act="revealArc" title="在资源管理器中显示">${icon('open')}</button>
      </div>
      ${j ? `<div class="arc-progress" id="arcProg">${jobBarHtml(j)}</div>` : ''}
    </div>`;
  }

  function jobBarHtml(j, noLink) {
    const run = j.status === 'running';
    const indet = run && j.progress < 0;
    const cls = j.status === 'done' ? 'done' : j.status === 'error' ? 'err' : run ? `run${indet ? ' indet' : ''}` : '';
    const pct = j.status === 'done' ? 100 : Math.max(0, Math.round((j.progress || 0) * 100));
    const right = run ? (indet ? '' : `${pct}%`) : j.status === 'done' ? `用时 ${fmtDur((j.endedAt || 0) - (j.startedAt || 0))}` : '';
    let msg = j.message || '';
    if (j.status === 'done' && j.output && !noLink) msg = `${msg} · <a class="link" data-act="openPath" data-p="${esc(j.output)}">打开</a>`;
    else msg = esc(msg);
    return `<div class="bar ${cls}"><i style="width:${pct}%"></i></div><div class="prog-line"><span>${msg}</span><span class="num">${right}</span></div>`;
  }

  function contentList(a) {
    if (a.loading) return `<div class="card list-card"><div class="state-box"><div class="spinner"></div><h4>正在读取压缩包</h4><p>大型或流式压缩包需要多一点时间</p></div></div>`;
    if (a.err) {
      if (a.err.code === 'NEED_PASSWORD' || a.err.code === 'BAD_PASSWORD') {
        return `<div class="card list-card"><div class="state-box"><div class="lock-orb ${a.err.code === 'BAD_PASSWORD' ? 'err-orb' : ''}">${icon('lock', 'lg')}</div>
          <h4>${a.err.code === 'BAD_PASSWORD' ? '密码不正确' : '文件名也被加密了'}</h4><p>输入密码后即可查看内容并解压</p>
          <div class="row" style="max-width:360px;margin:16px auto 0"><input class="input" type="password" id="unlockPw" placeholder="输入密码" value="${esc(a.password)}"><button class="btn primary" data-act="unlock">解锁</button></div></div></div>`;
      }
      return `<div class="card list-card"><div class="state-box"><div class="lock-orb err-orb">${icon('alert', 'lg')}</div><h4>${esc(a.err.message)}</h4>
        ${a.err.detail ? `<div class="job-detail" style="max-width:560px;margin:12px auto 0;text-align:left">${esc(a.err.detail)}</div>` : ''}
        ${a.err.code === 'NEEDS_7Z' || a.err.code === 'UNICODE' || a.err.code === 'UNSUPPORTED' ? `<div class="row"><button class="btn" data-act="get7zip">${icon('open', 'sm')}获取 7-Zip（免费）</button></div>` : `<div class="row"><button class="btn" data-act="relist">${icon('refresh', 'sm')}重试</button></div>`}
      </div></div>`;
    }
    if (!a.info) return '';
    return `<div class="card list-card">
      <div class="list-tools">
        <div class="search">${icon('search', 'sm')}<input class="input" id="arcFilter" placeholder="搜索文件名" value="${esc(a.filter)}"></div>
        <span class="grow"></span>
        <span class="pill num">${a.info.count} 项${a.info.truncated ? '（仅显示前 50000 项）' : ''}</span>
      </div>
      <div class="tbl" id="arcTable">${tableRows(a)}</div>
    </div>`;
  }

  function tableRows(a) {
    const f = (a.filter || '').toLowerCase();
    const list = a.info.entries.filter((e) => !f || e.path.toLowerCase().includes(f));
    const max = 3000;
    const rows = list.slice(0, max).map((e) => {
      const i = e.path.lastIndexOf('/');
      const dir = i >= 0 ? e.path.slice(0, i + 1) : '';
      const nm = i >= 0 ? e.path.slice(i + 1) : e.path;
      return `<div class="tr"><div class="nm">${icon(e.dir ? 'folder' : 'file', `sm ${e.dir ? 'folder' : 'file'}`)}<span class="fn">${esc(nm)}</span>${dir ? `<span class="dirp">${esc(dir.replace(/\/$/, ''))}</span>` : ''}${e.encrypted ? icon('lock', 'lock') : ''}</div>
        <div class="r num">${e.dir ? '' : e.unknownSize ? '—' : fmtBytes(e.size)}</div><div class="r num">${e.dir || !e.packed ? '' : fmtBytes(e.packed)}</div><div class="t num">${esc(String(e.mtime || '').slice(0, 19))}</div></div>`;
    }).join('');
    const more = list.length > max ? `<div class="empty-note">还有 ${list.length - max} 项未显示，可用搜索筛选</div>` : '';
    const none = !list.length ? `<div class="empty-note">${icon('search', 'lg')}<div>没有匹配的文件</div></div>` : '';
    return `<div class="tr th"><span>名称</span><span class="r">大小</span><span class="r">压缩后</span><span>修改时间</span></div>${rows}${more}${none}`;
  }

  function radio(name, value, cur, title, sub) {
    return `<div class="radio ${value === cur ? 'on' : ''}" data-act="setOpt" data-k="${name}" data-v="${value}"><i class="rd"></i><div><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div></div>`;
  }

  function extractOptions(a) {
    const set = S.set;
    const zipLike = a && (a.format === 'zip' || a.format === 'split');
    const isCustom = set.outputMode === 'custom' && set.customOut;
    const busy = a && a.jobId && ['running', 'queued'].includes((S.jobs.get(a.jobId) || {}).status);
    const n = S.arcs.length;
    return `<div class="card opt-card">
      <div class="card-title">解压选项</div>
      <div class="field"><label>解压方式</label><div class="radio-list">
        ${radio('extractMode', 'smart', set.extractMode, '智能解压', '只有一个文件夹时直接放出，否则新建同名文件夹')}
        ${radio('extractMode', 'folder', set.extractMode, '解压到同名文件夹', '总是新建以压缩包命名的文件夹')}
        ${radio('extractMode', 'here', set.extractMode, '解压到当前位置', '直接放在目标文件夹里')}
      </div></div>
      <div class="field"><label>保存位置</label>
        <div class="seg"><button class="${!isCustom ? 'on' : ''}" data-act="outBeside">压缩包旁边</button><button class="${isCustom ? 'on' : ''}" data-act="outCustom">自定义…</button></div>
        ${isCustom ? `<div class="path-box" title="${esc(set.customOut)}"><span>${esc(set.customOut)}</span><button class="btn sm ghost" data-act="outCustom">更改</button></div>` : ''}
      </div>
      <div class="field"><label>同名文件</label>
        <div class="seg">
          <button class="${set.overwrite === 'rename' ? 'on' : ''}" data-act="setOpt" data-k="overwrite" data-v="rename">自动重命名</button>
          <button class="${set.overwrite === 'overwrite' ? 'on' : ''}" data-act="setOpt" data-k="overwrite" data-v="overwrite">覆盖</button>
          <button class="${set.overwrite === 'skip' ? 'on' : ''}" data-act="setOpt" data-k="overwrite" data-v="skip">跳过</button>
        </div>
      </div>
      ${zipLike ? `<div class="field"><label>文件名编码<span class="hint">乱码时切换</span></label><select class="input" id="encSel">${ENCODINGS.map(([v, l]) => `<option value="${v}" ${a.encoding === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}
      <div class="field"><label>密码<span class="hint">${a && a.info && a.info.encrypted ? '此压缩包需要密码' : '可选'}</span></label>
        <div class="input-wrap"><input class="input" id="arcPw" type="${S.showPw ? 'text' : 'password'}" placeholder="${a && a.info && a.info.encrypted ? '输入解压密码' : '未加密可留空'}" value="${esc(a ? a.password : '')}" autocomplete="off"><button class="eye" data-act="togglePw" type="button">${icon(S.showPw ? 'eyeOff' : 'eye', 'sm')}</button></div>
      </div>
      <div class="cta-dock"><button class="btn primary big cta" data-act="extract" ${!a || busy || a.supported === false ? 'disabled' : ''}>${icon('bolt')}${busy ? '正在解压…' : '立即解压'}</button>
      <div class="opt-sub">
        <button class="btn sm" data-act="testArc" ${!a || a.supported === false ? 'disabled' : ''}>${icon('shield', 'sm')}校验完整性</button>
        ${n > 1 ? `<button class="btn sm" data-act="extractAll">${icon('unpack', 'sm')}全部解压（${n}）</button>` : `<button class="btn sm" data-act="clearArcs">${icon('trash', 'sm')}清空</button>`}
      </div></div>
    </div>`;
  }

  function renderExtract() {
    const el = $('#view-extract');
    if (!S.arcs.length) {
      el.innerHTML = `<div class="view-head"><div><h1>解压<span class="g">任意压缩包</span></h1><p>自动识别格式，支持密码、分卷、乱码修复与完整性校验</p></div></div>${dropzone('extract')}`;
      return;
    }
    const a = curArc();
    const active = document.activeElement && document.activeElement.id;
    const caret = active === 'arcFilter' ? document.activeElement.selectionStart : null;
    el.innerHTML = `<div class="view-head"><div><h1>解压<span class="g">任意压缩包</span></h1><p>拖入更多压缩包可批量解压</p></div><div class="spacer"></div>
        <button class="btn" data-act="pickArchives">${icon('plus', 'sm')}添加压缩包</button></div>
      ${arcTabs()}
      <div class="split">
        <div>${arcHeader(a)}${contentList(a)}</div>
        <div>${extractOptions(a)}</div>
      </div>`;
    if (active === 'arcFilter') { const f = $('#arcFilter'); f.focus(); if (caret != null) f.setSelectionRange(caret, caret); }
  }

  function extractParams(a) {
    const set = S.set;
    return {
      file: a.path,
      mode: set.extractMode,
      overwrite: set.overwrite,
      password: a.password || undefined,
      encoding: a.encoding || undefined,
      outDir: set.outputMode === 'custom' && set.customOut ? set.customOut : undefined,
    };
  }

  async function startExtract(list) {
    const ids = await flux.extract(list.map(extractParams));
    list.forEach((a, i) => { a.jobId = ids[i]; });
    toast(list.length > 1 ? `已开始解压 ${list.length} 个压缩包` : `开始解压 ${list[0].name}`);
    renderExtract();
  }

  /* ---------------------------------------------------------- compress view */
  async function addSources(paths) {
    if (!paths.length) return;
    const infos = await flux.inspect(paths);
    for (const it of infos) {
      if (it.error || S.srcs.some((s) => s.path === it.path)) continue;
      S.srcs.push({ path: it.path, name: it.name, isDir: it.isDir, size: it.size });
    }
    const c = S.comp;
    if (!c.nameTouched) c.name = S.srcs.length === 1 ? (S.srcs[0].isDir ? S.srcs[0].name : stripExt(S.srcs[0].name)) : (base(dirname(S.srcs[0].path)) || '新建压缩包');
    if (!c.outTouched) c.outDir = dirname(S.srcs[0].path);
    fixFormat();
    S.srcInfo = null;
    setView('compress');
    const snapshot = S.srcs.map((s) => s.path);
    const info = await flux.size(snapshot);
    if (JSON.stringify(snapshot) === JSON.stringify(S.srcs.map((s) => s.path))) { S.srcInfo = info; if (S.view === 'compress') renderCompress(); }
  }

  function singleOk() { return S.srcs.length === 1 && !S.srcs[0].isDir; }
  function fmtById(id) { return S.env.formats.find((f) => f.id === id); }
  function canCreate(f) {
    if (!f) return false;
    if (f.create === 'yes') return true;
    if (f.create === 'single') return singleOk();
    return false;
  }
  function fixFormat() {
    const f = fmtById(S.comp.format);
    if (S.srcs.length && !canCreate(f)) S.comp.format = 'zip';
  }

  function renderCompress() {
    const el = $('#view-compress');
    const head = `<div class="view-head"><div><h1>压缩<span class="g">成任意格式</span></h1><p>多种格式、加密、分卷，一次搞定</p></div><div class="spacer"></div>
      ${S.srcs.length ? `<button class="btn" data-act="pickFiles">${icon('filePlus', 'sm')}添加文件</button><button class="btn" data-act="pickFolders">${icon('folderPlus', 'sm')}添加文件夹</button>` : ''}</div>`;
    if (!S.srcs.length) { el.innerHTML = head + dropzone('compress'); return; }
    const c = S.comp;
    const f = fmtById(c.format);
    const chips = COMP_ORDER.map((id) => fmtById(id)).filter(Boolean).map((fm) => {
      const ok = canCreate(fm);
      const why = fm.create === 'winrar' ? '需要安装 WinRAR' : fm.create === 'single' && !ok ? '只能压缩单个文件' : '';
      return `<button class="chip ${c.format === fm.id ? 'on' : ''} ${ok ? '' : 'off'}" data-act="${ok ? 'setFmt' : 'fmtWhy'}" data-id="${fm.id}" title="${esc(why || fm.desc)}"><b>${esc(fm.label)}</b><small>${esc(COMP_DESC[fm.id] || '')}</small>${fm.id === 'tar.zst' ? '<span class="tag">FAST</span>' : ''}</button>`;
    }).join('');
    const pwOk = f && f.password;
    const volOk = c.format === 'zip' || c.format === '7z' || c.format === 'rar';
    const lvlOk = c.format !== 'tar';
    const li = LEVELS.indexOf(c.level);
    const pct = (li / (LEVELS.length - 1)) * 100;
    const job = c.jobId ? S.jobs.get(c.jobId) : null;
    const busy = job && ['running', 'queued'].includes(job.status);
    const total = S.srcInfo ? `${fmtBytes(S.srcInfo.total)}${S.srcInfo.partial ? '+' : ''}` : '计算中…';
    const pwWarn = c.format === 'zip' && /[^\x20-\x7e]/.test(c.password);
    el.innerHTML = `${head}
      <div class="split">
        <div>
          ${dropzone('compress', true)}
          <div class="card src-list">
            ${S.srcs.map((s, i) => `<div class="src-item" style="animation-delay:${Math.min(i, 12) * 25}ms">
              <div class="src-ic ${s.isDir ? 'dir' : ''}">${icon(s.isDir ? 'folder' : 'file')}</div>
              <div style="min-width:0"><b>${esc(s.name)}</b><small>${esc(s.path)}</small></div>
              <span class="pill num">${s.isDir ? '文件夹' : fmtBytes(s.size)}</span>
              <button class="btn ghost icon sm" data-act="rmSrc" data-i="${i}" title="移除">${icon('x', 'sm')}</button>
            </div>`).join('')}
            <div class="src-sum"><span>共 <b class="num">${S.srcs.length}</b> 项</span><span>${S.srcInfo ? `<b class="num">${S.srcInfo.files}</b> 个文件` : ''}</span><span>总大小 <b class="num">${total}</b></span><span class="grow"></span><button class="btn sm ghost" data-act="clearSrcs">${icon('trash', 'sm')}清空</button></div>
          </div>
          ${job ? `<div class="card pad" style="margin-top:16px" id="compProg"><div class="card-title">当前任务 · ${esc(job.title)}</div>${jobBarHtml(job)}</div>` : ''}
        </div>
        <div>
          <div class="card opt-card">
            <div class="card-title">压缩格式</div>
            <div class="chips">${chips}</div>
            <div class="note">${esc(f ? f.desc : '')}</div>
            <div style="height:14px"></div>
            <div class="field"><label>压缩包名称</label><div class="name-row"><input class="input" id="cName" value="${esc(c.name)}" spellcheck="false"><span class="ext">.${esc(f ? f.canonicalExt : c.format)}</span></div></div>
            <div class="field"><label>保存到</label><div class="path-box" title="${esc(c.outDir)}"><span>${esc(c.outDir)}</span><button class="btn sm ghost" data-act="pickOut">更改</button></div></div>
            <div class="field" style="${lvlOk ? '' : 'opacity:.35;pointer-events:none'}"><label>压缩级别<span class="hint">${lvlOk ? LEVEL_NAMES[li] : 'TAR 不压缩'}</span></label>
              <input type="range" class="range" id="cLevel" min="0" max="5" step="1" value="${li}" style="background:linear-gradient(90deg,#e11a27,#f2501a ${pct * 0.6}%,#edab36 ${pct}%,rgba(255,255,255,.08) ${pct}%)">
              <div class="range-labels">${LEVEL_NAMES.map((n, i) => `<span class="${i === li ? 'on' : ''}">${n}</span>`).join('')}</div>
            </div>
            <div class="field" style="${pwOk ? '' : 'opacity:.35;pointer-events:none'}"><label>${icon('lock', 'sm')}加密密码<span class="hint">${pwOk ? (c.format === 'zip' ? 'AES-256' : 'AES-256') : '该格式不支持加密'}</span></label>
              <div class="input-wrap"><input class="input" id="cPw" type="${c.showPw ? 'text' : 'password'}" placeholder="留空则不加密" value="${esc(c.password)}" autocomplete="new-password"><button class="eye" data-act="toggleCPw" type="button">${icon(c.showPw ? 'eyeOff' : 'eye', 'sm')}</button></div>
              ${pwWarn ? '<div class="note warn">ZIP 密码只能用英文字母、数字和符号；想用中文密码请选 7Z</div>' : ''}
              ${(c.format === '7z' || c.format === 'rar') && c.password ? `<label class="check-row" style="margin-top:6px"><span class="toggle"><input type="checkbox" id="cEnc" ${c.encryptNames ? 'checked' : ''}><i></i></span>同时加密文件名（不输入密码看不到内容）</label>` : ''}
            </div>
            <div class="field" style="${volOk ? '' : 'opacity:.35;pointer-events:none'}"><label>分卷大小<span class="hint">${volOk ? '适合网盘 / 邮件' : '仅 ZIP / 7Z / RAR'}</span></label>
              <select class="input" id="cVol">${[[0, '不分卷'], [10, '10 MB'], [25, '25 MB（邮件）'], [100, '100 MB'], [700, '700 MB（CD）'], [1024, '1 GB'], [4092, '4 GB（FAT32）']].map(([v, l]) => `<option value="${v}" ${Number(c.volume) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
            </div>
            <div class="cta-dock"><button class="btn primary big cta" data-act="compress" ${busy || pwWarn ? 'disabled' : ''}>${icon('bolt')}${busy ? '正在压缩…' : '开始压缩'}</button></div>
          </div>
        </div>
      </div>`;
  }

  /* ---------------------------------------------------------- tasks view */
  function jobCard(j) {
    const kindName = { extract: '解压', compress: '压缩', test: '校验' }[j.kind];
    const ic = j.status === 'done' ? 'check' : j.status === 'error' ? 'alert' : j.status === 'needpass' ? 'lock' : j.kind === 'compress' ? 'pack' : j.kind === 'test' ? 'shield' : 'unpack';
    const statusPill = {
      queued: '<span class="pill">排队中</span>', running: '<span class="pill hot">进行中</span>', done: '<span class="pill ok">完成</span>',
      error: '<span class="pill bad">失败</span>', canceled: '<span class="pill">已取消</span>', needpass: '<span class="pill hot">需要密码</span>',
    }[j.status];
    const acts = [];
    if (j.status === 'running' || j.status === 'queued') acts.push(`<button class="btn sm danger" data-act="cancelJob" data-id="${j.id}">${icon('stop', 'sm')}取消</button>`);
    if (j.status === 'done' && j.output) acts.push(`<button class="btn sm" data-act="openPath" data-p="${esc(j.output)}">${icon('open', 'sm')}打开</button>`);
    if (j.status === 'done' && j.output) acts.push(`<button class="btn sm ghost" data-act="revealPath" data-p="${esc(j.output)}">${icon('folder', 'sm')}位置</button>`);
    if (j.status === 'error' || j.status === 'canceled') acts.push(`<button class="btn sm" data-act="retryJob" data-id="${j.id}">${icon('redo', 'sm')}重试</button>`);
    if (!['running', 'queued'].includes(j.status)) acts.push(`<button class="btn sm ghost icon" data-act="rmJob" data-id="${j.id}" title="移除">${icon('x', 'sm')}</button>`);
    const sizeNote = j.status === 'done' && j.outSize ? ` · ${fmtBytes(j.outSize)}` : '';
    return `<div class="card job ${j.status}" id="job-${j.id}">
      <div class="job-ic ${j.kind === 'test' ? 'test' : ''}">${icon(ic, 'lg')}</div>
      <div style="min-width:0">
        <div class="job-title"><span class="pill">${kindName}</span><b title="${esc(j.title)}">${esc(j.title)}</b>${statusPill}</div>
        ${jobBarHtml(j, true)}
        ${j.status === 'done' ? `<div class="job-msg"><span>${esc(j.output || '')}${sizeNote}</span></div>` : ''}
        ${j.status === 'needpass' ? `<div class="job-pw"><input class="input" type="password" placeholder="输入密码后重试" data-pw="${j.id}"><button class="btn sm primary" data-act="pwRetry" data-id="${j.id}">${icon('unpack', 'sm')}重试</button></div>` : ''}
        ${j.status === 'error' && j.errorCode === 'NEEDS_7Z' ? `<div style="margin-top:8px"><button class="btn sm" data-act="get7zip">${icon('open', 'sm')}获取 7-Zip（免费）</button></div>` : ''}
        ${j.status === 'error' && j.detail ? `<div class="job-detail">${esc(j.detail)}</div>` : ''}
      </div>
      <div class="job-actions">${acts.join('')}</div>
    </div>`;
  }

  function renderTasks() {
    const el = $('#view-tasks');
    const list = [...S.jobs.values()].sort((a, b) => b.id - a.id);
    const finished = list.filter((j) => !['running', 'queued'].includes(j.status)).length;
    el.innerHTML = `<div class="view-head"><div><h1>任务<span class="g">中心</span></h1><p>所有压缩、解压与校验任务都在这里，最多同时进行 2 个</p></div><div class="spacer"></div>
      ${finished ? `<button class="btn" data-act="clearJobs">${icon('trash', 'sm')}清除已完成</button>` : ''}</div>
      ${list.length ? `<div class="jobs">${list.map(jobCard).join('')}</div>` : `<div class="empty-hero"><div class="orb">${icon('pulse', 'xl')}</div><h3>暂时没有任务</h3><p>在资源管理器中右键压缩包也可以直接解压</p></div>`}`;
  }

  function patchJob(j) {
    if (S.view === 'tasks') {
      const card = document.getElementById(`job-${j.id}`);
      const pwFocused = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.pw;
      if (!card) renderTasks();
      else if (!pwFocused) {
        const tmp = document.createElement('div');
        tmp.innerHTML = jobCard(j);
        const fresh = tmp.firstElementChild;
        fresh.style.animation = 'none';
        card.replaceWith(fresh);
      }
    }
    if (S.view === 'extract') {
      const a = curArc();
      if (a && a.jobId === j.id) {
        const box = $('#arcProg');
        if (box && j.status === 'running') box.innerHTML = jobBarHtml(j);
        else renderExtract();
      } else if (S.arcs.some((x) => x.jobId === j.id) && j.status !== 'running') renderExtract();
    }
    if (S.view === 'compress' && S.comp.jobId === j.id) {
      const box = $('#compProg');
      if (box && j.status === 'running') box.innerHTML = `<div class="card-title">当前任务 · ${esc(j.title)}</div>${jobBarHtml(j)}`;
      else renderCompress();
    }
  }

  function updateActivity() {
    const list = [...S.jobs.values()];
    const act = list.filter((j) => j.status === 'running' || j.status === 'queued');
    const badge = $('#taskBadge');
    badge.hidden = !act.length;
    badge.textContent = act.length;
    const ring = $('#ringFill');
    const box = $('#activity');
    const ts = $('#titleStatus');
    if (!act.length) {
      box.classList.remove('spin');
      const last = list.sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0))[0];
      ring.style.strokeDashoffset = last && last.status === 'done' ? '0' : '125.66';
      $('#activityTitle').textContent = last && last.status === 'done' ? '全部完成' : '空闲';
      $('#activitySub').textContent = last ? last.title : '拖入文件即可开始';
      ts.innerHTML = '';
      return;
    }
    const known = act.filter((j) => j.progress >= 0);
    const indet = !known.length;
    const p = known.reduce((s, j) => s + j.progress, 0) / act.length;
    box.classList.toggle('spin', indet);
    ring.style.strokeDashoffset = String(125.66 * (1 - p));
    $('#activityTitle').textContent = indet ? '处理中' : `${Math.round(p * 100)}%`;
    $('#activitySub').textContent = act.length > 1 ? `${act.length} 个任务进行中` : act[0].title;
    ts.innerHTML = `<i class="pulse-dot"></i>${act.length} 个任务进行中`;
  }

  /* ---------------------------------------------------------- formats view */
  function renderFormats() {
    const el = $('#view-formats');
    const fs = S.env.formats;
    const ex = fs.filter((f) => f.extract === 'yes').length;
    const cr = fs.filter((f) => f.create === 'yes' || f.create === 'single').length;
    const exts = new Set(fs.flatMap((f) => f.ext)).size;
    const groups = [['common', '常用归档'], ['stream', '单文件压缩流'], ['image', '镜像、安装包与其他']];
    const capPills = (f) => {
      const p = [];
      p.push(f.extract === 'yes' ? `<span class="pill ok">${icon('check', 'sm')}解压</span>` : '<span class="pill">需 7-Zip</span>');
      if (f.create === 'yes') p.push(`<span class="pill ok">${icon('check', 'sm')}压缩</span>`);
      else if (f.create === 'single') p.push('<span class="pill ok">单文件压缩</span>');
      else if (f.create === 'winrar') p.push('<span class="pill">压缩需 WinRAR</span>');
      if (f.password) p.push(`<span class="pill hot">${icon('lock', 'sm')}密码</span>`);
      return p.join('');
    };
    el.innerHTML = `<div class="view-head"><div><h1>格式<span class="g">支持</span></h1><p>FluxZip 会根据文件内容自动识别格式，扩展名写错也没关系</p></div></div>
      <div class="stat-strip">
        <div class="card stat"><b class="num">${ex}</b><span>种格式可直接解压</span></div>
        <div class="card stat"><b class="num">${cr}</b><span>种格式可以创建</span></div>
        <div class="card stat"><b class="num">${exts}</b><span>个可识别的扩展名</span></div>
      </div>
      ${groups.map(([g, t]) => `<div class="fmt-group"><h3>${t}</h3><div class="fmt-grid">${fs.filter((f) => f.group === g).map((f) => `
        <div class="card fmt"><div class="fmt-top"><b>${esc(f.label)}</b><span class="eng">${esc(f.engine)}</span></div>
        <p>${esc(f.desc)}</p><div class="exts">${f.ext.map((e) => `.${esc(e)}`).join('  ')}</div><div class="caps">${capPills(f)}</div></div>`).join('')}</div></div>`).join('')}`;
  }

  /* ---------------------------------------------------------- settings view */
  function renderSettings() {
    const el = $('#view-settings');
    const s = S.set;
    const tg = (k) => `<span class="toggle"><input type="checkbox" data-set="${k}" ${s[k] ? 'checked' : ''}><i></i></span>`;
    el.innerHTML = `<div class="view-head"><div><h1>设置</h1><p>偏好会自动保存</p></div></div>
      <div class="set-wrap">
        <div class="card set-sec"><h3>常规</h3>
          <div class="set-row"><div class="lbl"><b>完成后打开所在文件夹</b><small>解压后直接打开结果，压缩后定位到压缩包</small></div><div class="ctl">${tg('openAfter')}</div></div>
          <div class="set-row"><div class="lbl"><b>后台完成时发送通知</b><small>窗口不在前台时，用系统通知提醒</small></div><div class="ctl">${tg('notify')}</div></div>
          <div class="set-row"><div class="lbl"><b>默认解压位置</b><small>${s.outputMode === 'custom' && s.customOut ? esc(s.customOut) : '与压缩包放在同一个文件夹'}</small></div>
            <div class="ctl"><div class="seg" style="width:260px"><button class="${s.outputMode !== 'custom' ? 'on' : ''}" data-act="outBeside">压缩包旁边</button><button class="${s.outputMode === 'custom' ? 'on' : ''}" data-act="outCustom">自定义…</button></div></div></div>
          <div class="set-row"><div class="lbl"><b>右键菜单</b><small>安装版已在资源管理器右键加入“FluxZip”菜单（Windows 11 位于“显示更多选项”）</small></div><div class="ctl"><span class="pill ${S.env.packaged ? 'ok' : ''}">${S.env.packaged ? '已集成' : '开发模式'}</span></div></div>
        </div>
        <div class="card set-sec"><h3>压缩引擎</h3>
          ${S.env.backends.map((b) => `<div class="eng-row"><i class="dot ${b.ok ? 'ok' : b.optional ? '' : 'bad'}"></i><div class="lbl"><b>${esc(b.name)}</b> <span class="pill num" style="margin-left:6px">${b.ok ? esc(b.version || '已就绪') : '未安装'}</span><small>${esc(b.role)}</small></div>
            ${!b.ok && b.id === 'sys7z' ? `<button class="btn sm" data-act="get7zip">${icon('open', 'sm')}获取</button>` : ''}${!b.ok && b.id === 'winrar' ? `<button class="btn sm" data-act="getWinrar">${icon('open', 'sm')}获取</button>` : ''}</div>`).join('')}
        </div>
        <div class="card about">
          <svg viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="17" fill="url(#lg-logo)"/><path d="M37 11 19 36h12l-4 17 18-26H33z" fill="#fff"/></svg>
          <div><b style="font-size:16px">FluxZip 流光压缩</b><div style="color:var(--sub)">版本 ${esc(S.env.version)} · 内置 7-Zip、zstd、Brotli 与 UnRAR 解码器</div></div>
        </div>
      </div>`;
  }

  /* ---------------------------------------------------------- actions */
  const ACT = {
    pickArchives: async () => addArchives(await flux.pickFiles({ title: '选择压缩包', archives: true })),
    pickFiles: async (_el, e) => { if (e.target.closest('[data-act="pickFolders"]')) return; await addSources(await flux.pickFiles({ title: '选择要压缩的文件' })); },
    pickFolders: async (_el, e) => { e.stopPropagation(); await addSources(await flux.pickFolder({ title: '选择要压缩的文件夹', multi: true })); },
    selArc: (el, e) => { if (e.target.closest('.x')) return; S.cur = Number(el.dataset.i); const a = curArc(); if (a && !a.info && !a.err) loadListing(a); renderExtract(); },
    closeArc: (el, e) => { e.stopPropagation(); S.arcs.splice(Number(el.dataset.i), 1); S.cur = Math.max(0, Math.min(S.cur, S.arcs.length - 1)); renderExtract(); },
    clearArcs: () => { S.arcs = []; S.cur = 0; renderExtract(); },
    revealArc: () => { const a = curArc(); if (a) flux.reveal(a.path); },
    relist: () => loadListing(curArc()),
    unlock: () => { const a = curArc(); a.password = $('#unlockPw').value; loadListing(a); },
    togglePw: () => { S.showPw = !S.showPw; renderExtract(); },
    setOpt: async (el) => { S.set = await flux.setSettings({ [el.dataset.k]: el.dataset.v }); render(); },
    outBeside: async () => { S.set = await flux.setSettings({ outputMode: 'beside' }); render(); },
    outCustom: async () => { const d = await flux.pickFolder({ title: '选择解压位置' }); if (d) { S.set = await flux.setSettings({ outputMode: 'custom', customOut: d }); render(); } },
    extract: async () => {
      const a = curArc();
      if (!a) return;
      if (a.info && a.info.encrypted && !a.password) {
        const pw = await askPassword('需要密码', `“${a.name}”已加密，请输入解压密码`);
        if (pw == null) return;
        a.password = pw;
      }
      startExtract([a]);
    },
    extractAll: () => startExtract(S.arcs.filter((a) => a.supported !== false)),
    testArc: async () => { const a = curArc(); const [id] = await flux.test([{ file: a.path, password: a.password || undefined, encoding: a.encoding || undefined }]); a.jobId = id; toast('开始校验完整性'); renderExtract(); },
    openPath: (el) => flux.open(el.dataset.p),
    revealPath: (el) => flux.reveal(el.dataset.p),
    get7zip: () => flux.openUrl('7zip'),
    getWinrar: () => flux.openUrl('winrar'),
    rmSrc: (el) => { S.srcs.splice(Number(el.dataset.i), 1); if (!S.srcs.length) S.comp.nameTouched = false; S.srcInfo = null; fixFormat(); renderCompress(); if (S.srcs.length) flux.size(S.srcs.map((s) => s.path)).then((i) => { S.srcInfo = i; if (S.view === 'compress') renderCompress(); }); },
    clearSrcs: () => { S.srcs = []; S.srcInfo = null; S.comp.nameTouched = false; S.comp.outTouched = false; renderCompress(); },
    setFmt: async (el) => { S.comp.format = el.dataset.id; S.set = await flux.setSettings({ format: el.dataset.id }); renderCompress(); },
    fmtWhy: (el) => { const f = fmtById(el.dataset.id); toast(f.create === 'winrar' ? 'RAR 是专有格式，安装 WinRAR 后即可创建' : `${f.label} 只能压缩单个文件，多个文件请选 TAR.${f.label}`); },
    pickOut: async () => { const d = await flux.pickFolder({ title: '选择保存位置' }); if (d) { S.comp.outDir = d; S.comp.outTouched = true; renderCompress(); } },
    toggleCPw: () => { S.comp.showPw = !S.comp.showPw; renderCompress(); },
    compress: async () => {
      const c = S.comp;
      if (!c.name.trim()) { toast('请填写压缩包名称', 'err'); return; }
      const f = fmtById(c.format);
      const id = await flux.compress({
        sources: S.srcs.map((s) => s.path), outDir: c.outDir, name: c.name.trim(), format: c.format, ext: f.canonicalExt,
        level: c.level, password: f.password && c.password ? c.password : undefined, encryptNames: c.encryptNames,
        volumeMB: Number(c.volume) || 0,
      });
      c.jobId = id;
      toast(`开始压缩 ${c.name}.${f.canonicalExt}`);
      renderCompress();
    },
    cancelJob: (el) => flux.cancel(Number(el.dataset.id)),
    retryJob: (el) => flux.retry(Number(el.dataset.id)),
    rmJob: (el) => flux.removeJob(Number(el.dataset.id)),
    clearJobs: () => flux.clearJobs(),
    pwRetry: (el) => { const v = $(`[data-pw="${el.dataset.id}"]`).value; if (v) flux.retry(Number(el.dataset.id), v); },
  };

  document.addEventListener('click', (e) => {
    const nav = e.target.closest('.nav-item');
    if (nav) { setView(nav.dataset.view); return; }
    if (e.target.closest('#activity')) { setView('tasks'); return; }
    const a = e.target.closest('[data-act]');
    if (a && ACT[a.dataset.act]) ACT[a.dataset.act](a, e);
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'arcFilter') { const a = curArc(); a.filter = t.value; $('#arcTable').innerHTML = tableRows(a); }
    else if (t.id === 'arcPw') curArc().password = t.value;
    else if (t.id === 'cName') { S.comp.name = t.value; S.comp.nameTouched = true; }
    else if (t.id === 'cPw') {
      const before = S.comp.format === 'zip' && /[^\x20-\x7e]/.test(S.comp.password);
      S.comp.password = t.value;
      const after = S.comp.format === 'zip' && /[^\x20-\x7e]/.test(S.comp.password);
      const encRowNeeded = (S.comp.format === '7z' || S.comp.format === 'rar') && !!t.value !== !!$('#cEnc');
      if (before !== after || encRowNeeded) { const pos = t.selectionStart; renderCompress(); const n = $('#cPw'); n.focus(); n.setSelectionRange(pos, pos); }
    } else if (t.id === 'cLevel') { S.comp.level = LEVELS[Number(t.value)]; renderCompress(); }
  });

  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.id === 'encSel') { const a = curArc(); a.encoding = t.value; loadListing(a); }
    else if (t.id === 'cVol') S.comp.volume = Number(t.value);
    else if (t.id === 'cEnc') S.comp.encryptNames = t.checked;
    else if (t.id === 'cLevel') flux.setSettings({ level: S.comp.level });
    else if (t.dataset.set) { S.set = await flux.setSettings({ [t.dataset.set]: t.checked }); }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'unlockPw') ACT.unlock();
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.pw) ACT.pwRetry({ dataset: { id: e.target.dataset.pw } });
    if (e.ctrlKey && e.key.toLowerCase() === 'o') { e.preventDefault(); if (S.view === 'compress') ACT.pickFiles(null, e); else ACT.pickArchives(); }
  });

  /* ---------------------------------------------------------- drag & drop */
  const overlay = $('#dropOverlay');
  let dragDepth = 0;
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth += 1;
    overlay.hidden = false;
  });
  window.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const zone = e.target.closest && e.target.closest('[data-zone]');
    $$('.drop-half').forEach((z) => z.classList.toggle('hot', z === zone));
  });
  window.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return;
    dragDepth -= 1;
    if (dragDepth <= 0) { dragDepth = 0; overlay.hidden = true; }
  });
  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    dragDepth = 0;
    overlay.hidden = true;
    const zone = e.target.closest && e.target.closest('[data-zone]');
    const paths = [...(e.dataTransfer ? e.dataTransfer.files : [])].map((f) => flux.pathForFile(f)).filter(Boolean);
    if (!paths.length) return;
    const z = zone ? zone.dataset.zone : (S.view === 'compress' ? 'compress' : 'extract');
    if (z === 'compress') await addSources(paths);
    else await addArchives(paths);
  });

  /* ---------------------------------------------------------- launch from shell */
  async function handleLaunch(p) {
    if (!p) return;
    if (p.view === 'tasks') setView('tasks');
    if (p.files && p.files.length) {
      if (p.view === 'compress') await addSources(p.files);
      else await addArchives(p.files);
    } else if (p.view && p.view !== 'auto') setView(p.view);
  }

  /* ---------------------------------------------------------- boot */
  async function boot() {
    hydrateIcons();
    S.env = await flux.env();
    S.set = S.env.settings;
    S.comp.format = S.set.format || 'zip';
    S.comp.level = LEVELS.includes(S.set.level) ? S.set.level : 5;
    for (const j of S.env.jobs) S.jobs.set(j.id, j);
    const missing = S.env.backends.filter((b) => !b.ok && !b.optional);
    $('#engineLine').innerHTML = missing.length ? `<i class="dot bad"></i><span>${missing.length} 个组件缺失</span>` : `<i class="dot ok"></i><span>引擎就绪 · ${S.env.formats.filter((f) => f.extract === 'yes').length} 种格式</span>`;
    flux.onJob((j) => {
      const prev = S.jobs.get(j.id);
      S.jobs.set(j.id, j);
      patchJob(j);
      updateActivity();
      if (prev && prev.status !== j.status) {
        if (j.status === 'done') toast(`${j.title} · ${j.message}`, 'ok');
        else if (j.status === 'error') toast(`${j.title} · ${j.message}`, 'err', 5000);
        else if (j.status === 'needpass') {
          askPassword(j.errorCode === 'BAD_PASSWORD' ? '密码错误' : '需要密码', `“${j.title}”${j.errorCode === 'BAD_PASSWORD' ? '的密码不正确，请重新输入' : '已加密，请输入密码'}`, j.errorCode === 'BAD_PASSWORD').then(async (pw) => {
            if (pw == null) return;
            const nid = await flux.retry(j.id, pw);
            const a = S.arcs.find((x) => x.jobId === j.id);
            if (a) { a.jobId = nid; a.password = pw; }
          });
        }
      }
    });
    flux.onJobRemoved((id) => { S.jobs.delete(id); if (S.view === 'tasks') renderTasks(); updateActivity(); });
    flux.onLaunch(handleLaunch);
    render();
    updateActivity();
    const pending = await flux.ready();
    for (const p of pending) await handleLaunch(p);
  }

  boot();
})();
