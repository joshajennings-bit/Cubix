// Pure game rules. Shared by the game page and the level tools.
const Engine = (() => {
  const MIX = { ry: 'o', yr: 'o', yb: 'g', by: 'g', rb: 'p', br: 'p' };
  const PRIM = { r: 1, y: 1, b: 1 };
  const DIRS = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };

  function init(L) {
    const S = {
      // ax: 'h' or 'v' for a brick that only slides along that axis.  ice: gate exits still needed before it thaws.
      blocks: L.blocks.map((b, i) => ({ id: i, c: b.c, k: b.k || null, ax: b.ax || null, ice: b.ice || 0, cells: b.cells.map(c => [c[0], c[1]]) })),
      caps: L.gates.map(g => (g.cap == null ? -1 : g.cap)),
    };
    if (L.gates.some(g => g.bl != null)) S.ph = 0;      // shutter gates: gate.bl is the phase (0 or 1) in which it is open; the phase flips every move
    return S;
  }
  function gateAt(L, side, lane) {
    for (let i = 0; i < L.gates.length; i++) {
      const g = L.gates[i];
      if (g.side === side && lane >= g.at && lane < g.at + g.len) return i;
    }
    return -1;
  }
  function grid(L, S) {
    const G = new Int16Array(L.w * L.h).fill(-1);
    if (L.walls) for (const [x, y] of L.walls) G[y * L.w + x] = -2;
    if (L.voids) for (const [x, y] of L.voids) G[y * L.w + x] = -2;   // cells cut out of the board's outline
    S.blocks.forEach((b, i) => { for (const [x, y] of b.cells) G[y * L.w + x] = i; });
    return G;
  }

  // Slide block `bi` in direction `d`. Returns null when nothing happens,
  // otherwise { state, ev } where ev describes what to animate.
  function move(L, S, bi, d, G) {
    const W = L.w, H = L.h, [dx, dy] = DIRS[d], B = S.blocks[bi];
    if (B.ice > 0 || (B.ax && (B.ax === 'h') !== (dx !== 0))) return null;
    G = G || grid(L, S);
    // every move flips the shutter phase; a brick leaving through a gate thaws frozen bricks by one
    const done = (blocks, caps, ev, thaw) => {
      if (thaw) blocks = blocks.map(b => b.ice > 0 ? { id: b.id, c: b.c, k: b.k, ax: b.ax, ice: b.ice - 1, cells: b.cells } : b);
      const state = { blocks, caps }; if (S.ph !== undefined) state.ph = S.ph ^ 1;
      return { state, ev };
    };
    let k = 0, out = false, hits = [];
    for (;;) {
      let blocked = false; out = false; hits = [];
      for (const [x, y] of B.cells) {
        const nx = x + dx * (k + 1), ny = y + dy * (k + 1);
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) { out = true; continue; }
        const g = G[ny * W + nx];
        if (g !== -1 && g !== bi) { blocked = true; if (g >= 0 && hits.indexOf(g) < 0) hits.push(g); }
      }
      if (out || blocked) break;
      k++;
    }
    const shifted = () => B.cells.map(([x, y]) => [x + dx * k, y + dy * k]);

    if (out) {
      let gi = -2, ok = true;
      for (const [x, y] of B.cells) {
        const g = gateAt(L, d, dx ? y : x);
        if (g < 0 || (gi !== -2 && g !== gi) || (L.gates[g].bl != null && L.gates[g].bl !== S.ph)) { ok = false; break; }
        gi = g;
        let cx = x + dx * (k + 1), cy = y + dy * (k + 1);
        while (cx >= 0 && cy >= 0 && cx < W && cy < H) {
          const q = G[cy * W + cx];
          if (q !== -1 && q !== bi) { ok = false; break; }
          cx += dx; cy += dy;
        }
        if (!ok) break;
      }
      if (ok) {
        const cap = S.caps[gi], n = B.cells.length;
        if (L.gates[gi].c === B.c && (cap === -1 || cap >= n)) {
          const caps = S.caps.slice();
          if (cap !== -1) caps[gi] -= n;
          if (B.k) {
            const blocks = S.blocks.slice();
            blocks[bi] = { id: B.id, c: B.k, k: null, ax: B.ax, ice: 0, cells: shifted() };
            return done(blocks, caps, { type: 'peel', id: B.id, d, dist: k, gate: gi, from: B.c }, true);
          }
          return done(S.blocks.filter((_, i) => i !== bi), caps, { type: 'exit', id: B.id, d, dist: k, gate: gi, from: B.c }, true);
        }
      }
    }

    if (hits.length && PRIM[B.c] && !B.k) {
      const can = h => { const o = S.blocks[h]; return PRIM[o.c] && !o.k && !o.ice && o.c !== B.c; };
      const t = hits.find(can);
      if (t !== undefined) {
        const oc = S.blocks[t].c;
        const group = [t];
        let cells = shifted();
        for (const h of group) cells = cells.concat(S.blocks[h].cells);
        const blocks = [];
        S.blocks.forEach((b, i) => {
          if (i === bi) blocks.push({ id: B.id, c: MIX[B.c + oc], k: null, ax: B.ax, ice: 0, cells });
          else if (group.indexOf(i) < 0) blocks.push(b);
        });
        return done(blocks, S.caps, { type: 'merge', id: B.id, d, dist: k, absorbed: group.map(h => S.blocks[h].id), from: B.c, other: oc });
      }
    }
    if (k === 0) return null;
    const blocks = S.blocks.slice();
    blocks[bi] = { id: B.id, c: B.c, k: B.k, ax: B.ax, ice: 0, cells: shifted() };
    return done(blocks, S.caps, { type: 'slide', id: B.id, d, dist: k });
  }

  function bkey(b, W) {
    return b._k || (b._k = b.c + (b.k || '') + (b.ax || '') + (b.ice || '') + ':' + b.cells.map(c => c[1] * W + c[0]).sort((p, q) => p - q).join(','));
  }
  function key(L, S) {
    const a = S.blocks.map(b => bkey(b, L.w));
    a.sort();
    return a.join('|') + '#' + S.caps.join(',') + (S.ph ? '~' : '');
  }

  // True when the position can certainly never be cleared (a block has no gate left to use).
  function dead(L, S) {
    const fits = (c, n) => { for (let i = 0; i < L.gates.length; i++) if (L.gates[i].c === c && (S.caps[i] === -1 || S.caps[i] >= n)) return true; return false; };
    const room = {}, open = {}, load = {};
    L.gates.forEach((g, i) => { if (S.caps[i] === -1) open[g.c] = 1; else room[g.c] = (room[g.c] || 0) + S.caps[i]; });
    for (const b of S.blocks) {
      const n = b.cells.length;
      if (PRIM[b.c] && !b.k) {
        if (fits(b.c, n)) continue;
        let ok = false;
        for (const o of 'ryb') if (o !== b.c && fits(MIX[b.c + o], n + 1)) ok = true;
        if (!ok) return true;
      } else {
        if (!fits(b.c, n)) return true;
        load[b.c] = (load[b.c] || 0) + n;
      }
    }
    for (const c in load) if (!open[c] && load[c] > (room[c] || 0)) return true;
    return false;
  }

  // A* search for the shortest solution. Every move removes at most one block
  // or one shell, so (blocks + shells) never overestimates the moves left.
  // Returns null (unsolvable), { limit: true } (gave up) or { moves, path }.
  function solve(L, S0, limit) {
    limit = limit || 200000;
    const h = S => { let n = S.blocks.length; for (const b of S.blocks) if (b.k) n++; return n; };
    const best = new Map([[key(L, S0), 0]]);
    const buckets = [];
    const push = n => (buckets[n.f] || (buckets[n.f] = [])).push(n);
    push({ S: S0, prev: null, mv: null, g: 0, f: h(S0), key: key(L, S0) });
    for (let f = 0; f < buckets.length; f++) {
      const q = buckets[f];
      while (q && q.length) {
        const node = q.pop(), S = node.S;
        if (best.get(node.key) < node.g) continue;
        if (!S.blocks.length) {
          const path = [];
          for (let n = node; n.prev; n = n.prev) path.unshift(n.mv);
          return { moves: node.g, path, states: best.size };
        }
        const G = grid(L, S);
        for (let bi = 0; bi < S.blocks.length; bi++) {
          for (const d of 'UDLR') {
            const r = move(L, S, bi, d, G);
            if (!r) continue;
            const kk = key(L, r.state), g = node.g + 1, old = best.get(kk);
            if (old !== undefined && old <= g) continue;
            if (old === undefined && dead(L, r.state)) { best.set(kk, -1); continue; }
            best.set(kk, g);
            if (best.size > limit) return { limit: true };
            push({ S: r.state, prev: node, mv: { id: S.blocks[bi].id, d, type: r.ev.type }, g, f: g + h(r.state), key: kk });
          }
        }
      }
    }
    return null;
  }

  return { MIX, PRIM, DIRS, init, move, key, solve, dead, gateAt };
})();
if (typeof module !== 'undefined') module.exports = Engine;
