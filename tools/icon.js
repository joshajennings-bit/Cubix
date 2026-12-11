// Renders src/icon.png (the home-screen icon). Needs Playwright: node tools/icon.js
const { chromium } = require('playwright'); const path = require('path');
const C = 42, G = 3, OX = 27, OY = 24;                       // cell, gap, board origin
const brick = (x, y, w, h, top, side, hi) => {
  const X = OX + x * C + G / 2, Y = OY + y * C + G / 2, W = w * C - G, H = h * C - G; let o = '';
  o += `<rect x="${X}" y="${Y + 7}" width="${W}" height="${H}" rx="7" fill="${side}"/>`;
  o += `<rect x="${X}" y="${Y}" width="${W}" height="${H}" rx="7" fill="${top}"/>`;
  o += `<rect x="${X + 1.5}" y="${Y + 1.5}" width="${W - 3}" height="${H - 3}" rx="5.5" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.5"/>`;
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) {
    const cx = OX + (x + i + .5) * C, cy = OY + (y + j + .5) * C;
    o += `<ellipse cx="${cx}" cy="${cy + 3}" rx="12.5" ry="12.5" fill="${side}"/>`;
    o += `<circle cx="${cx}" cy="${cy - 1.5}" r="12.5" fill="${hi}"/><circle cx="${cx}" cy="${cy - 1.5}" r="10.8" fill="${top}"/>`;
    o += `<path d="M${cx - 7} ${cy - 5}a9 9 0 0 1 9 -5" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="2.4" stroke-linecap="round"/>`;
  }
  return o; };
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180" width="180" height="180">
<defs><radialGradient id="bg" cx="50%" cy="42%" r="75%"><stop offset="0" stop-color="#4A2A6E"/><stop offset="1" stop-color="#150F22"/></radialGradient></defs>
<rect width="180" height="180" fill="url(#bg)"/>
<rect x="${OX - 7}" y="${OY - 7}" width="${3 * C + 14}" height="${3 * C + 21}" rx="14" fill="#0E0A18" opacity=".55"/>
${brick(0, 0, 1, 2, '#FF3B4E', '#A3122A', '#FF8E99')}
${brick(1, 0, 2, 1, '#2E7BFF', '#1242AE', '#86B5FF')}
${brick(1, 1, 2, 1, '#1FD67A', '#0B874A', '#8BF0BF')}
${brick(0, 2, 3, 1, '#FFC61A', '#C47E00', '#FFE88A')}
</svg>`;
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 180, height: 180 } });
  await p.setContent(`<body style="margin:0">${svg}`); await p.screenshot({ path: path.join(__dirname, '../src/icon.png') }); await b.close(); })();
