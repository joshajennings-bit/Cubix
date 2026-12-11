// Generates solver-verified levels into src/levels.json.  Run: node tools/gen.js
const fs = require('fs'), path = require('path');
const E = require('../src/engine.js');

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const SHAPES = [
  { w: 3, c: [[0,0]] },
  { w: 3, c: [[0,0],[1,0]] }, { w: 3, c: [[0,0],[0,1]] },
  { w: 2, c: [[0,0],[1,0],[2,0]] }, { w: 2, c: [[0,0],[0,1],[0,2]] },
  { w: 1, c: [[0,0],[1,0],[0,1]] }, { w: 1, c: [[0,0],[1,0],[1,1]] }, { w: 1, c: [[0,0],[0,1],[1,1]] }, { w: 1, c: [[1,0],[0,1],[1,1]] },
  { w: 1.5, c: [[0,0],[1,0],[0,1],[1,1]] },
  { w: .5, c: [[0,0],[0,1],[0,2],[1,2]] }, { w: .5, c: [[0,0],[1,0],[2,0],[1,1]] },
];
const MIXED = ['o', 'g', 'p'], PRIMS = ['r', 'y', 'b'];

function gen(cfg, R) {
  const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
  const pick = a => a[Math.floor(R() * a.length)];
  const [w, h] = pick(cfg.sizes);
  const used = new Set(), walls = [];
  for (let i = ri(cfg.walls[0], cfg.walls[1]); i > 0; i--) {
    const x = ri(0, w - 1), y = ri(0, h - 1);
    if (!used.has(x + ',' + y)) { used.add(x + ',' + y); walls.push([x, y]); }
  }
  const n = ri(cfg.n[0], cfg.n[1]), blocks = [];
  const tw = SHAPES.reduce((s, x) => s + x.w, 0);
  for (let i = 0; i < n; i++) {
    for (let t = 0; t < 60; t++) {
      let r = R() * tw, sh = SHAPES[0];
      for (const s of SHAPES) { r -= s.w; if (r <= 0) { sh = s; break; } }
      const ox = ri(0, w - 1), oy = ri(0, h - 1);
      const cells = sh.c.map(([x, y]) => [x + ox, y + oy]);
      if (cells.some(([x, y]) => x >= w || y >= h || used.has(x + ',' + y))) continue;
      cells.forEach(([x, y]) => used.add(x + ',' + y));
      blocks.push({ c: null, cells });
      break;
    }
  }
  if (blocks.length < cfg.n[0]) return null;

  // Colour plan: which blocks are meant to mix, which carry a core.
  const need = {};                       // colour -> list of cell counts that must leave
  const add = (c, n) => (need[c] = need[c] || []).push(n);
  const idx = blocks.map((_, i) => i).sort(() => R() - .5);
  let merges = cfg.merges ? ri(cfg.merges[0], cfg.merges[1]) : 0;
  while (merges-- > 0 && idx.length >= 2) {
    const a = blocks[idx.pop()], b = blocks[idx.pop()];
    a.c = pick(PRIMS); b.c = pick(PRIMS.filter(c => c !== a.c));
    add(E.MIX[a.c + b.c], a.cells.length + b.cells.length);
  }
  let cores = cfg.cores ? ri(cfg.cores[0], cfg.cores[1]) : 0;
  const soloPal = cfg.merges ? MIXED.concat(R() < .5 ? [pick(PRIMS)] : []) : [pick(PRIMS)].concat(MIXED);
  const pal = soloPal.sort(() => R() - .5).slice(0, cfg.colors || 3);
  for (const i of idx) {
    const b = blocks[i];
    b.c = pick(pal);
    if (cores-- > 0) { b.k = pick(['r','y','b','o','g','p'].filter(c => c !== b.c)); add(b.k, b.cells.length); }
    add(b.c, b.cells.length);
  }

  // Gates.
  const gates = [], taken = { U: new Set(), D: new Set(), L: new Set(), R: new Set() };
  const place = (c, len, cap) => {
    for (let t = 0; t < 40; t++) {
      const side = pick(['U', 'D', 'L', 'R']), span = (side === 'U' || side === 'D') ? w : h;
      if (len > span) continue;
      const at = ri(0, span - len);
      let ok = true; for (let i = at; i < at + len; i++) if (taken[side].has(i)) ok = false;
      if (!ok) continue;
      for (let i = at; i < at + len; i++) taken[side].add(i);
      gates.push(cap == null ? { side, at, len, c } : { side, at, len, c, cap });
      return true;
    }
    return false;
  };
  for (const c of Object.keys(need)) {
    const list = need[c], total = list.reduce((a, b) => a + b, 0);
    const len = () => Math.min(3, ri(1, 2) + (R() < .35 ? 1 : 0));
    if (cfg.caps && list.length >= 2 && R() < .6) {
      const a = list.slice(0, Math.ceil(list.length / 2)).reduce((x, y) => x + y, 0);
      if (!place(c, len(), a) || !place(c, len(), total - a)) return null;
    } else if (!place(c, Math.max(len(), list.length > 1 ? 2 : 1), cfg.caps && R() < cfg.caps ? total : null)) return null;
  }
  const L = { w, h, blocks, gates };
  if (walls.length) L.walls = walls;
  return L;
}

function rate(L, cfg) {
  const s = E.solve(L, E.init(L), 8000);
  if (!s || s.limit) return null;
  if (s.moves < cfg.par[0] || s.moves > cfg.par[1]) return null;
  const count = t => s.path.filter(m => m.type === t).length;
  if (cfg.merges && count('merge') < 1) return null;
  if (cfg.cores && count('peel') < 1) return null;
  if (cfg.caps && !L.gates.some(g => g.cap != null)) return null;
  if (s.moves < L.blocks.length + (cfg.extra || 0)) return null;
  return s;
}

const TIERS = [
  { name: 'Slide', count: 4, tries: 20000, sizes: [[5,5]], n: [3,5], walls: [0,2], colors: 3, par: [4,10], extra: 1 },
  { name: 'Mix',   count: 6, tries: 20000, sizes: [[5,5],[5,6]], n: [4,6], walls: [1,3], colors: 2, merges: [1,2], par: [5,13], extra: 1 },
  { name: 'Pack',  intro: { sizes: [[5,5]], n: [3,4], walls: [0,0], par: [3,5], extra: 0 },
    count: 8, tries: 20000, sizes: [[5,6]], n: [4,6], walls: [1,4], colors: 3, merges: [1,2], caps: .8, par: [6,15], extra: 1 },
  { name: 'Peel',  intro: { sizes: [[5,5]], n: [3,3], walls: [0,0], par: [4,6], extra: 0, merges: [0,1] },
    count: 10, tries: 20000, sizes: [[5,6],[6,6]], n: [4,6], walls: [2,5], colors: 3, merges: [1,2], cores: [1,2], caps: .6, par: [7,17], extra: 2 },
];

const HAND = [
  { ch: 0, w: 4, h: 4, blocks: [{ c: 'b', cells: [[0,0],[1,0]] }, { c: 'o', cells: [[0,2],[1,2],[0,3],[1,3]] }],
    gates: [{ side: 'R', at: 0, len: 1, c: 'b' }, { side: 'D', at: 2, len: 2, c: 'o' }] },
  { ch: 1, w: 5, h: 5, blocks: [{ c: 'r', cells: [[0,1]] }, { c: 'b', cells: [[4,1]] }, { c: 'g', cells: [[1,4],[2,4]] }],
    gates: [{ side: 'U', at: 3, len: 2, c: 'p' }, { side: 'L', at: 4, len: 1, c: 'g' }] },
];

const { execFileSync, spawn } = require('child_process');
const outFile = ch => path.join(__dirname, `../src/.levels-${ch}.json`);

function tier(ch) {
  const T = TIERS[ch], R = rng(20261210 + ch * 977), out = [];
  const run = (cfg, ms) => { const acc = [], t0 = Date.now();
    while (Date.now() - t0 < ms) { const L = gen(cfg, R); if (!L) continue; const s = rate(L, cfg); if (s) acc.push({ L, par: s.moves, states: s.states }); }
    return acc; };
  const hand = HAND.filter(x => x.ch === ch).map(L => { const s = E.solve(L, E.init(L)); if (!s) throw new Error('hand level unsolvable'); return { L, par: s.moves }; });
  let intro = [];
  if (T.intro) { const a = run(Object.assign({}, T, T.intro), 8000).sort((x, y) => x.par - y.par || x.states - y.states); if (a.length) intro = [a[0]]; }
  const all = run(T, +process.argv[3] || 60000).sort((x, y) => x.par - y.par || x.states - y.states);
  const want = T.count - hand.length - intro.length, chosen = [];
  for (let i = 0; i < want && all.length; i++) { const x = all[Math.floor((all.length - 1) * (0.2 + 0.8 * i / Math.max(1, want - 1)))]; if (!chosen.includes(x)) chosen.push(x); }
  console.log(T.name, 'accepted', all.length, 'pars', hand.concat(intro, chosen).map(x => x.par).join(' '));
  for (const x of hand.concat(intro, chosen)) out.push(Object.assign({}, x.L, { ch, par: x.par }));
  fs.writeFileSync(outFile(ch), JSON.stringify(out));
}

if (process.argv[2] !== undefined) tier(+process.argv[2]);
else {
  let left = TIERS.length;
  TIERS.forEach((_, ch) => spawn(process.execPath, [__filename, ch, process.env.MS || 60000], { stdio: 'inherit' }).on('exit', () => {
    if (--left) return;
    const out = [].concat(...TIERS.map((_, c) => JSON.parse(fs.readFileSync(outFile(c)))));
    fs.writeFileSync(path.join(__dirname, '../src/levels.json'), '[\n' + out.map(l => JSON.stringify(l)).join(',\n') + '\n]\n');
    TIERS.forEach((_, c) => fs.unlinkSync(outFile(c)));
    console.log('wrote', out.length, 'levels');
  }));
}
