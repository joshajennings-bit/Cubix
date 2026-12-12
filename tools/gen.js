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
  const used = new Set(), walls = [], voids = [];
  if (cfg.shaped && R() < cfg.shaped) {                    // cut the outline: corners, bites, stairs, an island
    const cut = (x0, y0, a, b) => { for (let x = x0; x < x0 + a; x++) for (let y = y0; y < y0 + b; y++) if (x >= 0 && y >= 0 && x < w && y < h && !used.has(x + ',' + y)) { used.add(x + ',' + y); voids.push([x, y]); } };
    const corner = (i, a, b) => cut(i & 1 ? w - a : 0, i & 2 ? h - b : 0, a, b);
    const stair = i => { const sx = i & 1 ? w - 1 : 0, sy = i & 2 ? h - 1 : 0, dx = i & 1 ? -1 : 1, dy = i & 2 ? -1 : 1; cut(sx, sy, 1, 1); cut(sx + dx, sy, 1, 1); cut(sx, sy + dy, 1, 1); };
    const kind = pick(['corners', 'corners', 'plus', 'stairs', 'bite', 'bite', 'island', 'ell']);
    const sz = () => R() < .5 ? [1, 1] : R() < .5 ? [2, 1] : R() < .5 ? [1, 2] : [2, 2];
    if (kind === 'corners') { const k = ri(1, 3), cs = [0, 1, 2, 3].sort(() => R() - .5).slice(0, k); for (const c of cs) corner(c, ...sz()); }
    else if (kind === 'plus') { const [a, b] = R() < .5 ? [1, 1] : [2, 2]; for (let c = 0; c < 4; c++) corner(c, Math.min(a, w - 4 >> 1 || 1), Math.min(b, h - 4 >> 1 || 1)); }
    else if (kind === 'stairs') { const cs = [0, 1, 2, 3].sort(() => R() - .5).slice(0, ri(1, 4)); for (const c of cs) stair(c); }
    else if (kind === 'bite') { const n = ri(1, 2), sides = ['U', 'D', 'L', 'R'].sort(() => R() - .5).slice(0, n);
      for (const sd of sides) { const span = sd === 'U' || sd === 'D' ? w : h, len = ri(1, 2), at = ri(1, span - len - 1);
        if (sd === 'U') cut(at, 0, len, 1); else if (sd === 'D') cut(at, h - 1, len, 1); else if (sd === 'L') cut(0, at, 1, len); else cut(w - 1, at, 1, len); } }
    else if (kind === 'island') { const a = ri(1, 2), b = ri(1, 2); cut(ri(1, w - a - 1), ri(1, h - b - 1), a, b); if (R() < .5) corner(ri(0, 3), 1, 1); }
    else { corner(ri(0, 3), ri(2, 3), ri(2, 3)); }
    // the open cells must stay one connected room
    const open = []; for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) if (!used.has(x + ',' + y)) open.push(x + ',' + y);
    const seen = new Set([open[0]]), q = [open[0]];
    while (q.length) { const [x, y] = q.pop().split(',').map(Number); for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const k = (x + dx) + ',' + (y + dy); if (x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h && !used.has(k) && !seen.has(k)) { seen.add(k); q.push(k); } } }
    if (seen.size !== open.length || !voids.length) return null;
  }
  const isVoid = new Set(voids.map(c => c + ''));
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
      let ok = true; for (let i = at; i < at + len; i++) if (taken[side].has(i) || isVoid.has(side === 'U' ? i + ',0' : side === 'D' ? i + ',' + (h - 1) : side === 'L' ? '0,' + i : (w - 1) + ',' + i)) ok = false;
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
  if (voids.length) L.voids = voids;
  return L;
}

function rate(L, cfg) {
  const s = E.solve(L, E.init(L), cfg.cores ? 12000 : 9000);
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
  { name: 'Slide', count: 30, chapters: [0], sizes: [[5,5],[5,6]], n: [3,5], walls: [0,2], colors: 3, par: [4,12], extra: 1 },
  { name: 'Mix',   count: 60, chapters: [1, 2], sizes: [[5,5],[5,6],[6,6]], n: [4,6], walls: [0,3], shaped: .4, colors: 2, merges: [1,2], par: [5,15], extra: 1 },
  { name: 'Pack',  intro: { sizes: [[5,5]], n: [3,4], walls: [0,0], par: [3,5], extra: 0 },
    count: 60, chapters: [3, 4], sizes: [[5,6],[6,6],[6,7]], n: [4,6], walls: [0,3], shaped: .6, colors: 3, merges: [1,2], caps: .8, par: [6,18], extra: 1 },
  { name: 'Peel',  intro: { sizes: [[5,5]], n: [3,3], walls: [0,0], par: [4,6], extra: 0, merges: [0,1] },
    count: 90, chapters: [5, 6, 7], sizes: [[5,6],[6,6],[6,7],[7,7]], n: [4,6], walls: [0,4], shaped: .7, colors: 3, merges: [1,2], cores: [1,2], caps: .6, par: [7,20], extra: 2 },
];

const HAND = [
  { ch: 0, w: 4, h: 4, blocks: [{ c: 'b', cells: [[0,0],[1,0]] }, { c: 'o', cells: [[0,2],[1,2],[0,3],[1,3]] }],
    gates: [{ side: 'R', at: 0, len: 1, c: 'b' }, { side: 'D', at: 2, len: 2, c: 'o' }] },
  { ch: 1, w: 5, h: 5, blocks: [{ c: 'r', cells: [[0,1]] }, { c: 'b', cells: [[4,1]] }, { c: 'g', cells: [[1,4],[2,4]] }],
    gates: [{ side: 'U', at: 3, len: 2, c: 'p' }, { side: 'L', at: 4, len: 1, c: 'g' }] },
];

// node tools/gen.js pool <tier> <ms> <seed>   collect solvable candidates into a pool file
// node tools/gen.js select                      pick the final levels from all pool files
const poolFile = (t, seed) => path.join(__dirname, `../src/.pool-${t}-${seed}.json`);
const sig = L => JSON.stringify([L.w, L.h, L.blocks, L.gates, L.walls || [], L.voids || []]);

if (process.argv[2] === 'pool') {
  const t = +process.argv[3], ms = +process.argv[4], seed = +process.argv[5], T = TIERS[t], R = rng(seed);
  const run = (cfg, ms) => { const acc = [], t0 = Date.now();
    while (Date.now() - t0 < ms) { const L = gen(cfg, R); if (!L) continue; const s = rate(L, cfg); if (s) acc.push({ L, par: s.moves, states: s.states }); }
    return acc; };
  const intro = T.intro ? run(Object.assign({}, T, T.intro), 8000) : [];
  const all = run(T, ms);
  fs.writeFileSync(poolFile(t, seed), JSON.stringify({ intro, all }));
  console.log(T.name, 'seed', seed, 'accepted', all.length);
} else if (process.argv[2] === 'select') {
  const out = [];
  TIERS.forEach((T, t) => {
    const files = fs.readdirSync(path.join(__dirname, '../src')).filter(f => f.startsWith(`.pool-${t}-`));
    let intro = [], all = [];
    for (const f of files) { const d = JSON.parse(fs.readFileSync(path.join(__dirname, '../src', f))); intro = intro.concat(d.intro); all = all.concat(d.all); }
    const seen = new Set(); all = all.filter(x => { const k = sig(x.L); if (seen.has(k)) return false; seen.add(k); return true; });
    all.sort((x, y) => x.par - y.par || x.states - y.states);
    const hand = HAND.filter(x => x.ch === T.chapters[0]).map(L => { const s = E.solve(L, E.init(L)); if (!s) throw new Error('hand level unsolvable'); return { L, par: s.moves }; });
    intro.sort((x, y) => x.par - y.par || x.states - y.states); intro = intro.slice(0, 1);
    const want = T.count - hand.length - intro.length, chosen = [];
    if (all.length <= want) chosen.push(...all);
    else for (let i = 0; i < want; i++) { const x = all[Math.floor((all.length - 1) * (0.08 + 0.92 * i / (want - 1)))]; if (!chosen.includes(x)) chosen.push(x); }
    const list = hand.concat(intro, chosen), per = Math.ceil(list.length / T.chapters.length);
    console.log(T.name, 'pool', all.length, 'used', list.length, 'par', list[0].par, '..', list[list.length - 1].par);
    list.forEach((x, i) => { const L = Object.assign({}, x.L, { par: x.par }); L.ch = T.chapters[Math.min(T.chapters.length - 1, Math.floor(i / per))]; out.push(L); });
  });
  fs.writeFileSync(path.join(__dirname, '../src/levels.json'), '[\n' + out.map(l => JSON.stringify(l)).join(',\n') + '\n]\n');
  console.log('wrote', out.length, 'levels');
} else console.log('usage: node tools/gen.js pool <tier> <ms> <seed> | select');
