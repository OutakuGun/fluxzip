'use strict';
// RAR4/RAR5 decoding with the WebAssembly build of UnRAR, off the main thread.
const { parentPort, workerData } = require('worker_threads');
const { createExtractorFromFile } = require('node-unrar-js');

function post(msg) {
  parentPort.postMessage(msg);
}

(async () => {
  const { op, file, targetPath, password } = workerData;
  try {
    const open = () => createExtractorFromFile({ filepath: file, targetPath, password: password || undefined });
    const lister = await open();
    const list = lister.getFileList();
    const entries = [];
    for (const h of list.fileHeaders) {
      entries.push({
        path: String(h.name).replace(/\\/g, '/'),
        size: h.unpSize || 0,
        packed: h.packSize || 0,
        dir: !!(h.flags && h.flags.directory),
        encrypted: !!(h.flags && h.flags.encrypted),
        mtime: h.time || '',
      });
    }
    if (op === 'list') {
      post({ type: 'done', entries, headerEncrypted: !!(list.arcHeader && list.arcHeader.flags && list.arcHeader.flags.headerEncrypted) });
      return;
    }
    const total = Math.max(entries.length, 1);
    const extractor = await open();
    const result = extractor.extract();
    let i = 0;
    for (const f of result.files) {
      i += 1;
      if (i % 4 === 0 || i === total) post({ type: 'progress', value: i / total, name: f.fileHeader.name });
    }
    post({ type: 'done', count: i });
  } catch (e) {
    post({ type: 'error', reason: (e && e.reason) || '', message: (e && e.message) || String(e) });
  }
})();
