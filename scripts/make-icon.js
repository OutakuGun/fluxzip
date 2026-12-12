'use strict';
// Renders the app icon (PNG 512 + multi-size ICO) with Electron's offscreen renderer.
// Run: npx electron scripts/make-icon.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const SVG = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#e11a27"/><stop offset=".55" stop-color="#f2501a"/><stop offset="1" stop-color="#edab36"/>
    </linearGradient>
    <linearGradient id="hl" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <filter id="s" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="1.2" stdDeviation="1.4" flood-color="#5a0a10" flood-opacity=".55"/></filter>
  </defs>
  <rect x="3" y="3" width="58" height="58" rx="16" fill="url(#g)"/>
  <rect x="3" y="3" width="58" height="58" rx="16" fill="url(#hl)"/>
  <g fill="#fff" opacity=".22"><rect x="10" y="14" width="7" height="2.6" rx="1.3"/><rect x="10" y="20" width="10" height="2.6" rx="1.3"/><rect x="10" y="26" width="6" height="2.6" rx="1.3"/><rect x="45" y="38" width="9" height="2.6" rx="1.3"/><rect x="48" y="44" width="6" height="2.6" rx="1.3"/></g>
  <path d="M37 10 18.5 36H31l-4.2 18L46 27H33.5z" fill="#fff" filter="url(#s)"/>
</svg>`;

function ico(pngs) {
  // ICO container with embedded PNG images
  const count = pngs.length;
  const header = Buffer.alloc(6 + 16 * count);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);
  let offset = header.length;
  pngs.forEach(({ size, buf }, i) => {
    const o = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, o);
    header.writeUInt8(size >= 256 ? 0 : size, o + 1);
    header.writeUInt8(0, o + 2);
    header.writeUInt8(0, o + 3);
    header.writeUInt16LE(1, o + 4);
    header.writeUInt16LE(32, o + 6);
    header.writeUInt32LE(buf.length, o + 8);
    header.writeUInt32LE(offset, o + 12);
    offset += buf.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.buf)]);
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const out = path.join(__dirname, '..', 'build');
  fs.mkdirSync(out, { recursive: true });
  const sizes = [16, 24, 32, 48, 64, 128, 256, 512];
  const tmp = path.join(app.getPath('temp'), 'fluxzip-icon.html');
  fs.writeFileSync(tmp, `<html><body style="margin:0;background:transparent;overflow:hidden">${SVG(512)}</body></html>`);
  const win = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, useContentSize: true, webPreferences: { offscreen: true } });
  await win.loadFile(tmp);
  await new Promise((r) => setTimeout(r, 500));
  const big = await win.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
  win.destroy();
  const result = sizes.map((size) => ({ size, buf: (size === 512 ? big : big.resize({ width: size, height: size, quality: 'best' })).toPNG() }));
  fs.writeFileSync(path.join(out, 'icon.png'), result.find((r) => r.size === 512).buf);
  fs.writeFileSync(path.join(out, 'icon.ico'), ico(result.filter((r) => r.size <= 256)));
  console.log('icon written to', out);
  app.quit();
});
