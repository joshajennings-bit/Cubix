// Renders src/icon.png (the home-screen icon). Needs Playwright: node tools/icon.js
const { chromium } = require('playwright'); const path = require('path');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180" width="180" height="180">
<rect width="180" height="180" fill="#1A1524"/>
<rect x="22" y="22" width="136" height="136" rx="26" fill="#3B3153"/>
<rect x="34" y="34" width="112" height="112" rx="14" fill="#211A31"/>
<rect x="104" y="14" width="42" height="20" rx="7" fill="#A55CFF"/>
<path d="M42 49h44a8 8 0 018 8v32a8 8 0 01-8 8H42z" transform="translate(0,3)" fill="#A92823"/><rect x="40" y="44" width="54" height="48" rx="12" fill="#F4493F"/>
<rect x="96" y="47" width="46" height="48" rx="12" fill="#1A45B0"/><rect x="96" y="44" width="46" height="48" rx="12" fill="#3277FF"/>
<rect x="40" y="101" width="102" height="40" rx="12" fill="#C48600"/><rect x="40" y="98" width="102" height="40" rx="12" fill="#FFC629"/>
<rect x="50" y="51" width="34" height="5" rx="2.5" fill="#fff" opacity=".3"/><rect x="106" y="51" width="26" height="5" rx="2.5" fill="#fff" opacity=".3"/><rect x="50" y="105" width="82" height="5" rx="2.5" fill="#fff" opacity=".3"/>
</svg>`;
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 180, height: 180 } });
  await p.setContent(`<body style="margin:0">${svg}`); await p.screenshot({ path: path.join(__dirname, '../src/icon.png') }); await b.close(); })();
