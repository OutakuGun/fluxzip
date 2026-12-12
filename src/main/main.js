'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Notification, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const E = require('./engine');
const F = require('./formats');
const B = require('./backends');
const Jobs = require('./jobs');

const APP_ID = 'com.fluxzip.app';
const ACTIONS = new Set(['open', 'add', 'x-smart', 'x-here', 'x-folder', 'add-zip', 'add-7z']);

let win = null;
let rendererReady = false;
const pendingLaunch = [];
let settings = null;

/* ------------------------------------------------------------------ settings */

const DEFAULTS = {
  extractMode: 'smart',
  overwrite: 'rename',
  outputMode: 'beside', // beside | custom
  customOut: '',
  openAfter: true,
  notify: true,
  format: 'zip',
  level: 5,
};

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  try {
    settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsPath(), 'utf8')) };
  } catch {
    settings = { ...DEFAULTS };
  }
  return settings;
}

function saveSettings(patch) {
  settings = { ...settings, ...patch };
  try {
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2));
  } catch { /* ignore */ }
  return settings;
}

/* ------------------------------------------------------------------ jobs */

const jobs = new Jobs({
  send: (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); },
  onChange: (j) => {
    if (!win || win.isDestroyed()) return;
    const p = j.activeProgress();
    if (p === null) win.setProgressBar(-1);
    else if (p === 2) win.setProgressBar(2, { mode: 'indeterminate' });
    else win.setProgressBar(Math.max(0.01, p));
  },
});

const origExec = jobs.exec.bind(jobs);
jobs.exec = async (job) => {
  await origExec(job);
  afterJob(job);
};

function afterJob(job) {
  if (job.status === 'done' && job.kind !== 'test' && job.output && settings.openAfter && job.params.openAfter !== false) {
    if (job.kind === 'extract') {
      fs.stat(job.output, (err, st) => {
        if (!err && st.isDirectory()) shell.openPath(job.output);
        else shell.showItemInFolder(job.output);
      });
    } else shell.showItemInFolder(job.output);
  }
  const focused = win && !win.isDestroyed() && win.isFocused();
  if (settings.notify && !focused && Notification.isSupported() && ['done', 'error', 'needpass'].includes(job.status)) {
    const title = job.status === 'done' ? `${{ extract: '解压', compress: '压缩', test: '校验' }[job.kind]}完成` : job.status === 'needpass' ? '需要密码' : '处理失败';
    const n = new Notification({ title: `FluxZip · ${title}`, body: `${job.title}\n${job.message}`, silent: job.status === 'done' });
    n.on('click', () => showWindow('tasks'));
    n.show();
  }
}

function outDirFor(file) {
  if (settings.outputMode === 'custom' && settings.customOut) return settings.customOut;
  return path.dirname(file);
}

/* ------------------------------------------------------------------ window */

function createWindow() {
  win = new BrowserWindow({
    width: 1220,
    height: 800,
    minWidth: 980,
    minHeight: 640,
    show: false,
    backgroundColor: '#09090d',
    title: 'FluxZip',
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#09090d', symbolColor: '#d9d9e0', height: 44 },
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('close', (e) => {
    const busy = [...jobs.jobs.values()].filter((j) => j.status === 'running' || j.status === 'queued').length;
    if (!busy) return;
    const r = dialog.showMessageBoxSync(win, {
      type: 'warning', buttons: ['继续任务', '取消任务并退出'], defaultId: 0, cancelId: 0,
      title: 'FluxZip', message: `还有 ${busy} 个任务在进行中`, detail: '退出会中断这些任务，未完成的输出将被清理。',
    });
    if (r === 0) e.preventDefault();
  });
  win.on('closed', () => { win = null; rendererReady = false; });
}

function showWindow(view) {
  if (!win) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (view) sendLaunch({ view });
}

function sendLaunch(payload) {
  if (rendererReady && win) win.webContents.send('launch', payload);
  else pendingLaunch.push(payload);
}

/* ------------------------------------------------------------------ command line / shell integration */

function parseArgs(argv, cwd) {
  let action = 'open';
  const files = [];
  const appPath = app.getAppPath();
  for (const a of argv) {
    if (!a) continue;
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (ACTIONS.has(k)) action = k;
      continue;
    }
    if (a.startsWith('-')) continue;
    const p = path.resolve(cwd || process.cwd(), a);
    if (p === appPath || p.toLowerCase().endsWith('electron.exe') || p === process.execPath) continue;
    if (fs.existsSync(p)) files.push(p);
  }
  return { action, files };
}

const batch = new Map();
function queueLaunch({ action, files }) {
  if (!files.length) return;
  const b = batch.get(action) || { files: [], timer: null };
  for (const f of files) if (!b.files.includes(f)) b.files.push(f);
  clearTimeout(b.timer);
  b.timer = setTimeout(() => { batch.delete(action); dispatch(action, b.files); }, 450);
  batch.set(action, b);
}

function dispatch(action, files) {
  if (action.startsWith('x-')) {
    const mode = { 'x-smart': 'smart', 'x-here': 'here', 'x-folder': 'folder' }[action];
    for (const f of files) jobs.add('extract', { file: f, outDir: path.dirname(f), mode, overwrite: settings.overwrite });
    showWindow('tasks');
    return;
  }
  if (action === 'add-zip' || action === 'add-7z') {
    const format = action === 'add-zip' ? 'zip' : '7z';
    const name = files.length === 1 ? F.stem(files[0]).replace(/_files$/, '') : path.basename(path.dirname(files[0])) || 'archive';
    const isDir = files.length === 1 && fs.statSync(files[0]).isDirectory();
    jobs.add('compress', { sources: files, outDir: path.dirname(files[0]), name: isDir ? path.basename(files[0]) : name, format, ext: format, level: 5 });
    showWindow('tasks');
    return;
  }
  showWindow();
  sendLaunch({ view: action === 'add' ? 'compress' : 'auto', files });
}

/* ------------------------------------------------------------------ IPC */

function ipc() {
  ipcMain.handle('app:ready', () => {
    rendererReady = true;
    const out = pendingLaunch.splice(0);
    return out;
  });

  ipcMain.handle('env', () => ({
    version: app.getVersion(),
    packaged: app.isPackaged,
    backends: B.describe(),
    formats: F.publicList(),
    settings,
    jobs: jobs.list(),
  }));

  ipcMain.handle('settings:set', (_e, patch) => saveSettings(patch || {}));

  ipcMain.handle('dialog:files', async (_e, { title, archives } = {}) => {
    const filters = archives
      ? [{ name: '压缩包', extensions: [...new Set(F.FORMATS.flatMap((f) => f.ext.filter((x) => !x.includes('.'))))] }, { name: '所有文件', extensions: ['*'] }]
      : [{ name: '所有文件', extensions: ['*'] }];
    const r = await dialog.showOpenDialog(win, { title: title || '选择文件', properties: ['openFile', 'multiSelections'], filters });
    return r.canceled ? [] : r.filePaths;
  });

  ipcMain.handle('dialog:folder', async (_e, { title, multi } = {}) => {
    const props = ['openDirectory', 'createDirectory'];
    if (multi) props.push('multiSelections');
    const r = await dialog.showOpenDialog(win, { title: title || '选择文件夹', properties: props });
    return r.canceled ? (multi ? [] : null) : (multi ? r.filePaths : r.filePaths[0]);
  });

  ipcMain.handle('inspect', async (_e, paths) => {
    const out = [];
    for (const p of paths || []) {
      try {
        const st = fs.statSync(p);
        if (st.isDirectory()) { out.push({ path: p, name: path.basename(p) || p, isDir: true, size: 0 }); continue; }
        const d = await F.detect(p);
        const f = d.id ? F.BY_ID[d.id] : null;
        out.push({
          path: p, name: path.basename(p), isDir: false, size: st.size,
          format: d.id, label: f ? f.label : '', isArchive: !!d.id && !d.docLike,
          supported: !!(d.id && F.routeFor(d.id)),
        });
      } catch (e) {
        out.push({ path: p, name: path.basename(p), error: e.message });
      }
    }
    return out;
  });

  ipcMain.handle('archive:list', async (_e, { file, password, encoding }) => {
    try {
      return { ok: true, ...(await E.inspectArchive(file, { password, encoding })) };
    } catch (e) {
      return { ok: false, code: e.code || 'FAILED', message: e.message, detail: e.detail || '' };
    }
  });

  ipcMain.handle('size', async (_e, paths) => E.walkSize(paths || []));

  ipcMain.handle('job:extract', (_e, list) => (list || []).map((p) => jobs.add('extract', { ...p, outDir: p.outDir || outDirFor(p.file) })));
  ipcMain.handle('job:test', (_e, list) => (list || []).map((p) => jobs.add('test', p)));
  ipcMain.handle('job:compress', (_e, p) => jobs.add('compress', p));
  ipcMain.handle('job:cancel', (_e, id) => jobs.cancel(id));
  ipcMain.handle('job:retry', (_e, { id, password }) => jobs.retry(id, password));
  ipcMain.handle('job:remove', (_e, id) => jobs.remove(id));
  ipcMain.handle('job:clear', () => jobs.clearFinished());

  ipcMain.handle('shell:open', (_e, p) => p && shell.openPath(p));
  ipcMain.handle('shell:reveal', (_e, p) => p && shell.showItemInFolder(p));
  ipcMain.handle('shell:url', (_e, which) => {
    const urls = { '7zip': 'https://www.7-zip.org/', winrar: 'https://www.win-rar.com/' };
    if (urls[which]) shell.openExternal(urls[which]);
  });
}

/* ------------------------------------------------------------------ self-test screenshots (development only) */

async function runShotScript(file) {
  const steps = JSON.parse(fs.readFileSync(file, 'utf8'));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  await sleep(1200);
  for (const s of steps) {
    try {
      if (s.launch) { rendererReady = true; dispatch(s.launch.action, s.launch.files); }
      if (s.js) await win.webContents.executeJavaScript(s.js, true);
      if (s.wait) await sleep(s.wait);
      if (s.shot) fs.writeFileSync(s.shot, (await win.webContents.capturePage()).toPNG());
      if (s.eval) fs.writeFileSync(s.eval.out, String(await win.webContents.executeJavaScript(s.eval.js, true)));
    } catch (e) {
      fs.appendFileSync(`${file}.log`, `${JSON.stringify(s).slice(0, 80)}: ${e.stack}\n`);
    }
  }
  win.destroy();
  app.quit();
}

/* ------------------------------------------------------------------ boot */

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId(APP_ID);
  Menu.setApplicationMenu(null);
  app.on('second-instance', (_e, argv, cwd) => {
    const parsed = parseArgs(argv.slice(1), cwd);
    if (parsed.files.length) queueLaunch(parsed);
    else showWindow();
  });
  app.whenReady().then(() => {
    loadSettings();
    ipc();
    const parsed = parseArgs(process.argv.slice(app.isPackaged ? 1 : 2), process.cwd());
    createWindow();
    if (parsed.files.length) queueLaunch(parsed);
    if (process.env.FLUXZIP_SHOT_STEPS) runShotScript(process.env.FLUXZIP_SHOT_STEPS);
  });
  app.on('window-all-closed', () => {
    for (const j of jobs.jobs.values()) if (j.ctx) j.ctx.cancel();
    app.quit();
  });
}
