'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const invoke = (ch, arg) => ipcRenderer.invoke(ch, arg);

contextBridge.exposeInMainWorld('flux', {
  ready: () => invoke('app:ready'),
  env: () => invoke('env'),
  setSettings: (patch) => invoke('settings:set', patch),
  pickFiles: (opts) => invoke('dialog:files', opts),
  pickFolder: (opts) => invoke('dialog:folder', opts),
  pathForFile: (file) => {
    try { return webUtils.getPathForFile(file); } catch { return ''; }
  },
  inspect: (paths) => invoke('inspect', paths),
  list: (opts) => invoke('archive:list', opts),
  size: (paths) => invoke('size', paths),
  extract: (list) => invoke('job:extract', list),
  test: (list) => invoke('job:test', list),
  compress: (opts) => invoke('job:compress', opts),
  cancel: (id) => invoke('job:cancel', id),
  retry: (id, password) => invoke('job:retry', { id, password }),
  removeJob: (id) => invoke('job:remove', id),
  clearJobs: () => invoke('job:clear'),
  open: (p) => invoke('shell:open', p),
  reveal: (p) => invoke('shell:reveal', p),
  openUrl: (which) => invoke('shell:url', which),
  onJob: (cb) => ipcRenderer.on('job', (_e, j) => cb(j)),
  onJobRemoved: (cb) => ipcRenderer.on('job-removed', (_e, id) => cb(id)),
  onLaunch: (cb) => ipcRenderer.on('launch', (_e, p) => cb(p)),
});
