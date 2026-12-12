// 3D renderer. The board is ray-marched in a fragment shader (real perspective,
// extruded gel blocks, glossy floor, glowing gates), then a bloom pass adds the
// glow. A 2D canvas on top carries particles, numerals and symbols.
const Render = (() => {
  const MAXR = 24, MAXC = 12, MAXG = 8, MAXRIP = 4, MAXV = 10;
  let TILT = .56, VW = 1, VH = 1, voidN = 0, bg = 0;
  const fV = new Float32Array(MAXV * 4);
  const FR = .46, BH = .5, FOV = 36 * Math.PI / 180;
  const COMMON = `
precision highp float;
uniform vec2 uRes, uCen, uBoard;
uniform vec3 uRo, uFw, uRt, uUp;
uniform float uF, uTime, uK, uIntro, uTop;
uniform int uN, uCoreN, uGateN;
uniform vec4 uRect[${MAXR}], uCol[${MAXR}], uPar[${MAXR}], uExt[${MAXR}], uStud[${MAXR}];
uniform vec4 uCore[${MAXC}]; uniform vec3 uCoreCol[${MAXC}];
uniform vec4 uGate[${MAXG}], uGateCol[${MAXG}], uGateDir[${MAXG}];
uniform vec4 uRip[${MAXRIP}]; uniform vec3 uRipCol[${MAXRIP}];
uniform float uTrG, uTrT, uTrK; uniform vec2 uTrO, uTrD; uniform vec3 uTrA, uTrB;
uniform vec3 uAmb[3];
uniform vec4 uVoid[${MAXV}]; uniform int uVoidN; uniform float uBg;
const float INSET = .035, RAD = .075, FR = .46, BH = .5, FH = .36, ER = .035, SR = .285, SH = .115;

float sdBox(vec2 p, vec2 b){ vec2 q = abs(p) - b; return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float rectD(vec4 r, float s, vec2 p){ return sdBox(p - r.xy, max(r.zw - (INSET + RAD) * s, vec2(0.))) - RAD * s; }
float extr(float d2, float y, float h, float r){ vec2 w = vec2(d2 + r, abs(y - h * .5) - h * .5 + r); return min(max(w.x, w.y), 0.) + length(max(w, 0.)) - r; }
`;
  const SCENE = COMMON + `
vec2 studF(vec2 p, vec4 st){ return fract((p - st.xy) / st.z + vec2(mod(st.w, 2.), floor(st.w * .5)) * .5) - .5; }
// one brick: the body plus the studs on top of it
float brickD(vec3 p, float dg, vec4 ex, vec4 st){
  float h = BH * ex.y, yl = p.y - ex.x, d = extr(dg, yl, h, ER);
  if (st.w < 0. || yl < h - .06) return d;
  float cyl = max(length(studF(p.xz, st)) * st.z - SR, abs(yl - h - SH * .5 + .02) - SH * .5 - .02);
  return min(d, max(cyl, dg + .13));
}
float bodiesD(vec3 p){
  float d = 1e3, cur = -1., dg = 1e3; vec4 ex = vec4(0.), sg = vec4(0.);
  for (int i = 0; i < ${MAXR}; i++){
    if (i >= uN) break;
    float di = rectD(uRect[i], uPar[i].w, p.xz); float g = uCol[i].a;
    if (g != cur){ if (cur >= 0.) d = min(d, brickD(p, dg, ex, sg)); cur = g; dg = di; ex = uExt[i]; sg = uStud[i]; }
    else dg = smin(dg, di, cur == uTrG ? uK + uTrK : uK);
  }
  if (cur >= 0.) d = min(d, brickD(p, dg, ex, sg));
  vec2 hb = uBoard * .5;
  return max(d, sdBox(p.xz - hb, hb + FR - .02));
}
// nearest body in plan view, with everything needed to shade it
void scene2(vec2 p, out float d, out vec3 col, out vec4 par, out vec4 ex, out float grp, out vec4 rc, out vec3 pool, out vec4 st){
  d = 1e3; col = vec3(0.); par = vec4(0.); ex = vec4(0., 1., 0., 0.); grp = -1.; rc = vec4(0., 0., 1., 1.); pool = vec3(0.); st = vec4(0., 0., 1., -1.);
  float cur = -1., dg = 1e3, dmin = 1e3, gl = 0.; vec3 cg = vec3(0.); vec4 pg = vec4(0.), eg = vec4(0.), rg = vec4(0.), sg = vec4(0.);
  for (int i = 0; i < ${MAXR}; i++){
    if (i >= uN) break;
    float di = rectD(uRect[i], uPar[i].w, p); vec4 c = uCol[i];
    if (c.a != cur){
      if (cur >= 0.){ pool += cg * gl * (1. - pg.y); if (dg < d){ d = dg; col = cg; par = pg; ex = eg; grp = cur; rc = rg; st = sg; } }
      cur = c.a; dg = di; dmin = di; cg = c.rgb; pg = uPar[i]; eg = uExt[i]; rg = uRect[i]; sg = uStud[i]; gl = 0.;
    } else { dg = smin(dg, di, cur == uTrG ? uK + uTrK : uK); if (di < dmin){ dmin = di; rg = uRect[i]; } }
    gl = max(gl, exp(-max(di, 0.) * 4.2) * (.45 + uExt[i].z * 1.6) / (1. + uExt[i].x * 3.));
  }
  if (cur >= 0.){ pool += cg * gl * (1. - pg.y); if (dg < d){ d = dg; col = cg; par = pg; ex = eg; grp = cur; rc = rg; st = sg; } }
}
float plan(vec2 p, out vec3 col){
  float d = 1e3; col = vec3(0.);
  for (int i = 0; i < ${MAXR}; i++){ if (i >= uN) break; float di = rectD(uRect[i], uPar[i].w, p) + uExt[i].x; if (di < d){ d = di; col = uCol[i].rgb * (1. - uPar[i].y * .8); } }
  return d;
}
float ringD(vec2 q, vec2 hb, out float dOut, out float dIn){
  dOut = sdBox(q, hb + FR - .42) - .42; dIn = sdBox(q, hb + .05 - .20) - .20;
  for (int i = 0; i < ${MAXV}; i++){ if (i >= uVoidN) break;            // cells cut out of the outline become part of the frame
    dIn = max(dIn, .14 - sdBox(q + hb - uVoid[i].xy, uVoid[i].zw - .19)); }
  return max(dOut, -dIn);
}
float frameD(vec3 p){
  vec2 hb = uBoard * .5; float dOut, dIn; float ring = ringD(p.xz - hb, hb, dOut, dIn);
  if (ring > .45) return ring;
  float cut = 1e3, door = 1e3;
  for (int i = 0; i < ${MAXG}; i++){ if (i >= uGateN) break;
    float dg = sdBox(p.xz - uGate[i].xy, uGate[i].zw); cut = min(cut, dg);
    door = min(door, max(dg + .015, p.y - FH * (1. - uGateDir[i].w) * .9)); }
  return min(extr(max(ring, -cut), p.y, FH, .06), max(door, ring));
}
float mapD(vec3 p){ return min(bodiesD(p), frameD(p)); }

float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + 17.3; a *= .5; } return s; }
vec3 stars(vec2 uv, float dens){
  vec2 g = floor(uv * uRes / 3.); float h = hash(g);
  return vec3(.8, .85, 1.) * step(dens, h) * (.25 + .75 * abs(sin(uTime * (.6 + h * 30.) + h * 90.))) * .45;
}
// One backdrop per chapter. All of them stay dark and keep their detail away from the middle, where the board sits.
vec3 nebula(vec2 uv){
  float asp = uRes.x / uRes.y, t = uTime; vec2 q = vec2((uv.x - .5) * asp, uv.y - .5);
  vec3 c = vec3(.006, .004, .018);
  if (uBg < .5){                                                          // 0 deep space
    for (int i = 0; i < 3; i++){ float f = float(i);
      vec2 o = vec2(.5 + .42 * sin(t * (.11 + .04 * f) + f * 2.1), .5 + .40 * cos(t * (.09 + .03 * f) + f * 1.3));
      vec2 w = uv - o; w.x *= asp; c += uAmb[i] * exp(-dot(w, w) * 5.) * .045; }
    c += mix(vec3(.10, .05, .24), vec3(.03, .10, .22), fbm(q * 1.3 + 5.)) * pow(fbm(q * 2.2 + vec2(t * .01, 0.)), 2.5) * .55;
    c += stars(uv, .9965);
  } else if (uBg < 1.5){                                                  // 1 aurora over a reactor sky
    float n = fbm(vec2(q.x * 1.5 + t * .03, q.y * .8 - t * .02) * 2.);
    float band = exp(-pow((q.y + .34 - (n - .5) * .45) * 4.2, 2.)) + .8 * exp(-pow((q.y - .38 + (n - .5) * .40) * 4.6, 2.));
    float rays = .55 + .45 * sin(q.x * 38. + n * 14. + t * .35);
    c = vec3(.003, .008, .014) + mix(vec3(.02, .22, .15), vec3(.10, .05, .32), uv.y) * band * rays * .42;
    c += stars(uv, .9975) * .7;
  } else if (uBg < 2.5){                                                  // 2 the limb of a dying star
    vec2 o = q - vec2(asp * .5 + .30, -.78); float r = length(o), R = .74;
    float ang = atan(o.x, o.y);
    c = vec3(.006, .003, .006);
    c += vec3(.30, .09, .02) * (.20 + .55 * fbm(o * 7. + vec2(t * .02, 0.))) * smoothstep(R + .004, R - .004, r) * .55;
    c += vec3(.40, .13, .03) * exp(-max(r - R, 0.) * 7.) * step(R, r) * (.55 + .45 * fbm(vec2(ang * 9., r * 4. - t * .06))) * .50;
    c += vec3(.20, .05, .02) * exp(-max(r - R, 0.) * 2.4) * .035;
    c += stars(uv, .997) * step(R, r) * .8;
  } else if (uBg < 3.5){                                                  // 3 light-grid horizon
    float d = abs(q.y) + .03, z = .9 / d, x = q.x * z;
    float gx = abs(fract(x * .9) - .5), gz = abs(fract(z * .8 + t * .10) - .5), lw = .012 + .012 * z;
    float l = max(1. - smoothstep(0., lw, gx), 1. - smoothstep(0., lw, gz));
    c = vec3(.005, .003, .015) + mix(vec3(.30, .04, .34), vec3(.03, .22, .38), step(0., q.y)) * l * smoothstep(.08, .46, abs(q.y)) * .20;
    c += vec3(.16, .04, .22) * exp(-abs(q.y) * 7.) * .10 + vec3(.20, .05, .26) * smoothstep(.30, .52, abs(q.y)) * .06;
    c += stars(uv, .998) * step(q.y, -.1) * .5;
  } else if (uBg < 4.5){                                                  // 4 station hull panels
    vec2 p = q * 6.5, rr = vec2(1., 1.732), hh = rr * .5, a = mod(p, rr) - hh, b = mod(p - hh, rr) - hh;
    vec2 g = dot(a, a) < dot(b, b) ? a : b, id = p - g;
    float ed = .5 - max(abs(g.x), dot(abs(g), vec2(.5, .866)));
    float line = smoothstep(.045, .0, ed), pulse = pow(.5 + .5 * sin(hash(id) * 40. + t * .7), 10.);
    float scan = exp(-pow((q.y - mod(t * .10, 2.6) + 1.3) * 5., 2.));
    c = vec3(.004, .007, .013) + vec3(.03, .17, .22) * line * (.13 + .55 * scan) + vec3(.05, .26, .32) * pulse * .05 * smoothstep(0., .1, ed);
    c *= .55 + .45 * smoothstep(.15, .7, length(q));
  } else if (uBg < 5.5){                                                  // 5 ringed giant
    vec2 o = q - vec2(asp * .30, -.30); float r = length(o), R = .17;
    vec2 e = vec2(o.x * .94 + o.y * .34, -o.x * .34 + o.y * .94); float rr = length(vec2(e.x, e.y * 3.6));
    float ring = smoothstep(.255, .27, rr) * smoothstep(.47, .44, rr) * (.55 + .45 * sin(rr * 190.)) * (.6 + .4 * smoothstep(.33, .36, rr));
    float disc = smoothstep(R + .003, R - .003, r);
    float lit = clamp(dot(normalize(vec3(o, sqrt(max(R * R - r * r, 0.)))), normalize(vec3(-.6, -.35, .7))), 0., 1.);
    vec3 pl = mix(vec3(.10, .05, .16), vec3(.22, .12, .10), fbm(vec2(e.y * 30., e.x * 2.))) * (.04 + .96 * lit) * .55;
    c = vec3(.005, .004, .015);
    c += vec3(.26, .20, .16) * ring * .16 * (1. - disc * step(e.y, 0.));
    c = mix(c, pl + vec3(.26, .20, .16) * ring * .16 * step(0., e.y), disc * (1. - ring * step(0., e.y) * .0));
    c += vec3(.12, .06, .2) * exp(-max(r - R, 0.) * 14.) * .08;
    c += stars(uv, .9968) * (1. - disc);
  } else if (uBg < 6.5){                                                  // 6 data rain
    vec2 cell = floor(uv * uRes / 13.), f = fract(uv * uRes / 13.);
    float h = hash(vec2(cell.x, 3.)), y = fract(uv.y * .7 - t * (.03 + .09 * h) + h * 7.);
    float trail = pow(1. - y, 7.), flick = step(.45, hash(vec2(cell.x, cell.y + floor(t * (1. + 3. * h)))));
    float dot2 = smoothstep(.46, .30, max(abs(f.x - .5), abs(f.y - .5)));
    c = vec3(.003, .007, .008) + vec3(.04, .34, .20) * trail * flick * dot2 * step(.5, h) * .20;
    c += vec3(.02, .10, .08) * exp(-abs(q.y) * 3.) * .05;
    c *= .5 + .5 * smoothstep(.1, .75, length(q));
  } else {                                                                // 7 wormhole
    float r = length(q), a = atan(q.y, q.x), z = .32 / (r + .06);
    vec2 w = vec2(cos(a + z * .6 + t * .05), sin(a + z * .6 + t * .05));
    float st = fbm(w * 2.6 + vec2(z * 1.4 - t * .22, z * .7));
    c = vec3(.005, .004, .018) + mix(vec3(.28, .06, .42), vec3(.05, .22, .48), st) * pow(st, 2.2) * smoothstep(.10, .70, r) * 1.25;
    c += stars(uv, .998) * .6;
  }
  vec2 v = uv - .5; return c * (1. - dot(v, v) * .8);
}
vec3 envMap(vec3 r){
  vec3 c = mix(vec3(.010, .008, .030), vec3(.05, .04, .12), smoothstep(-.2, .9, r.y));
  c += (uAmb[0] * .04 + uAmb[1] * .025) * smoothstep(.0, 1., r.y);
  c += vec3(1.) * smoothstep(.80, .92, dot(r, normalize(vec3(-.45, .70, -.55)))) * .30;
  c += vec3(.7, .8, 1.) * smoothstep(.93, .97, dot(r, normalize(vec3(.65, .45, .35)))) * .25;
  return c;
}
vec3 floorCol(vec2 p){
  vec2 f = fract(p) - .5;
  float dw = sdBox(f, vec2(.5 - .075 - .15)) - .15;
  vec3 c = mix(vec3(.0030, .0022, .0080), vec3(.0095, .0070, .0240), smoothstep(.012, -.012, dw));
  vec2 g = normalize(f + 1e-4);
  float rim = smoothstep(.10, 0., -dw) * step(dw, 0.);
  c *= 1. - rim * .55 * max(dot(g, vec2(-.4, -.9)), 0.);
  c += rim * .012 * max(dot(g, vec2(.4, .9)), 0.);
  float line = smoothstep(.045, .0, min(abs(abs(f.x) - .5), abs(abs(f.y) - .5)));
  float pulse = pow(.5 + .5 * sin(dot(p, vec2(1.1, 1.7)) * 1.3 - uTime * 1.4), 6.);
  c += mix(uAmb[0], uAmb[1], .5 + .5 * sin(p.x * .7 + uTime * .3)) * line * (.035 + .30 * pulse);
  return c;
}
vec3 gateLight(vec3 p, vec3 n){
  vec3 s = vec3(0.);
  for (int i = 0; i < ${MAXG}; i++){ if (i >= uGateN) break;
    vec3 l = vec3(uGate[i].x, .22, uGate[i].y) - p; float d2 = dot(l, l);
    s += uGateCol[i].rgb * uGateCol[i].a * (.06 + .94 * max(dot(n, l * inversesqrt(d2)), 0.)) / (1. + d2 * 2.4); }
  return s * .30;
}
vec3 ripples(vec2 p){
  vec3 rip = vec3(0.);
  for (int i = 0; i < ${MAXRIP}; i++){ vec4 r = uRip[i]; if (r.w <= 0.) continue;
    float q = length(p - r.xy) - r.z * 5.2; rip += uRipCol[i] * exp(-q * q * 11.) * r.w * (1. - r.z) * (1. - r.z); }
  return rip;
}
vec3 portal(vec2 p, vec3 base){
  float gd = 1e3; vec3 gcol = vec3(0.); float I = 0., cap = 0.; vec2 gdir = vec2(0.), loc = vec2(0.);
  for (int i = 0; i < ${MAXG}; i++){ if (i >= uGateN) break;
    float d = sdBox(p - uGate[i].xy, uGate[i].zw);
    if (d < gd){ gd = d; gcol = uGateCol[i].rgb; I = uGateCol[i].a; gdir = uGateDir[i].xy; cap = uGateDir[i].z; loc = p - uGate[i].xy; } }
  if (gd > .03) return base;
  float along = dot(loc, gdir), across = dot(loc, vec2(-gdir.y, gdir.x));
  float ph = fract((along - abs(across) * .85) * 2.6 - uTime * 1.6);
  float flow = smoothstep(.0, .12, ph) * smoothstep(.62, .40, ph);
  flow = mix(flow, flow * .55 + .2, cap);
  float edge = smoothstep(0., .08, -gd);
  vec3 c = gcol * (.22 + .85 * flow * edge) * min(I, 1.5) + (gcol + vec3(.4)) * max(I - 1., 0.) * .8 + vec3(1.) * flow * edge * .10 * min(I, 1.);
  c = mix(vec3(.010, .008, .024) + gcol * .05, c, smoothstep(.05, .5, I));
  return mix(base, c, smoothstep(.03, 0., gd));
}

void main(){
  vec2 sp = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 uv = sp / uRes;
  vec3 col = nebula(uv);
  if (uBoard.x < .5){ gl_FragColor = vec4(pow(max(col, 0.), vec3(.4545)), 1.); return; }

  vec3 ro = uRo, rd = normalize(uFw * uF + uRt * (sp.x - uCen.x) - uUp * (sp.y - uCen.y));
  vec2 hb = uBoard * .5;
  vec3 Ld = normalize(vec3(-.42 + .08 * sin(uTime * .37), .78, -.46 + .06 * cos(uTime * .29)));

  vec3 bmin = vec3(-FR, 0., -FR), bmax = vec3(uBoard.x + FR, uTop, uBoard.y + FR);
  vec3 t1 = (bmin - ro) / rd, t2 = (bmax - ro) / rd;
  vec3 ta = min(t1, t2), tb = max(t1, t2);
  float tN = max(max(ta.x, ta.y), ta.z), tF = min(min(tb.x, tb.y), tb.z);
  float tEnd = 1e3; vec3 surf = vec3(0.); float have = 0.;

  if (tN < tF && tF > 0.){
    float t = max(tN, 0.); bool hit = false; vec3 p = ro;
    for (int i = 0; i < 44; i++){
      p = ro + rd * t; float d = mapD(p);
      if (d < .003){ hit = true; break; }
      t += d * .97; if (t > tF) break;
    }
    if (!hit){ p = ro + rd * tF; t = tF; }
    float dOut, dIn; ringD(p.xz - hb, hb, dOut, dIn);
    bool onFloor = !hit && p.y < .02 && dOut < 0.;
    if (hit || onFloor){
      have = smoothstep(.0, -.03, dOut); tEnd = t;
      float d2; vec3 bc; vec4 par, ex, rc, st; float grp; vec3 pool;
      scene2(p.xz, d2, bc, par, ex, grp, rc, pool, st);
      vec3 rip = ripples(p.xz), V = -rd, c;
      float dB = hit ? bodiesD(p) : 1., dFr = hit ? frameD(p) : 1.;

      if (hit && dB <= dFr){
        vec2 q = p.xz - rc.xy, b2 = max(rc.zw - (INSET + RAD) * par.w, vec2(0.)), w2 = abs(q) - b2;
        vec2 g2 = (w2.x > 0. || w2.y > 0.) ? normalize(max(w2, 0.) + 1e-5) * sign(q) : (w2.x > w2.y ? vec2(sign(q.x), 0.) : vec2(0., sign(q.y)));
        float h = BH * ex.y, yl = p.y - ex.x;
        vec2 w = vec2(d2 + ER, abs(yl - h * .5) - h * .5 + ER);
        vec3 n; float top = 0.;
        if (w.x > 0. && w.y > 0.) n = normalize(vec3(g2.x * w.x, sign(yl - h * .5) * w.y, g2.y * w.x));
        else if (w.x > w.y) n = vec3(g2.x, 0., g2.y);
        else { n = vec3(0., 1., 0.); top = 1.; }
        float ao = 1.;
        if (st.w >= 0.){
          vec2 f = studF(p.xz, st); float r = length(f) * st.z; vec3 nr = vec3(f.x, 0., f.y) / max(length(f), 1e-4);
          if (yl > h + .008){                                               // on a stud
            float cap = smoothstep(h + SH - .03, h + SH - .005, yl);
            n = normalize(mix(nr, vec3(0., 1., 0.) + nr * smoothstep(SR - .05, SR, r) * .7, cap)); top = cap;
            ao = mix(.72, 1., smoothstep(h, h + SH * .7, yl));
          } else if (top > .5 && d2 < -.12) ao = mix(.55, 1., smoothstep(SR, SR + .09, r));   // shadow gathered round each stud
        }
        vec3 base = bc;
        if (grp == uTrG){
          float m = dot(uTrD, uTrD) > 0. ? abs(dot(p.xz - uTrO, uTrD)) : length(p.xz - uTrO);
          vec3 from = dot(p.xz - uTrO, uTrD) > 0. ? uTrB : uTrA;
          float nz = sin(p.x * 9. + uTime * 6.) * sin(p.z * 8. - uTime * 5.) * .16;
          float wv = smoothstep(0., .55, uTrT * 3.4 - m + nz);
          base = mix(from, bc, wv) + vec3(1.) * wv * (1. - wv) * 2.2;
        }
        float ndl = max(dot(n, Ld), 0.), fres = pow(1. - max(dot(n, V), 0.), 3.);
        vec3 R = reflect(rd, n);
        if (par.y > .5){
          c = base * (.20 + .95 * ndl) + envMap(R) * (.04 + .40 * fres) + gateLight(p, n) * .5 + rip * .2;
          c += vec3(1.) * pow(max(dot(n, normalize(Ld + V)), 0.), 90.) * .5;
          c += mix(uAmb[0], uAmb[1], .5) * smoothstep(.03, .0, abs(d2 + .13)) * top * .35;
        } else {
          float ndh = max(dot(n, normalize(Ld + V)), 0.);
          if (par.x > .5){                                                   // clear brick with a core inside
            vec3 rr = refract(rd, n, .74);
            vec2 pf = p.xz + rr.xz / max(-rr.y, .25) * max(yl, 0.);
            vec3 under = floorCol(pf);
            float depth = clamp(yl / h, 0., 1.);
            c = base * (.14 + .55 * ndl);
            c += base * (under * 7. + .02) * .5;
            c += base * (.10 + .30 * fres + (1. - depth) * .30 * (1. - top)) * (1. + ex.z * 1.6);
            c += base * (vnoise(pf * 3. + uTime * .3) - .5) * .16;
            for (int i = 0; i < ${MAXC}; i++){
              if (i >= uCoreN) break; vec4 k = uCore[i]; if (k.w != grp) continue;
              vec2 pc = p.xz + rr.xz / max(-rr.y, .25) * max(yl - h * .45, 0.);
              float dc = sdBox(pc - k.xy, vec2(k.z - .08)) - .08;
              float m2 = smoothstep(.02, -.02, dc);
              c = mix(c * (1. - .5 * smoothstep(.10, 0., dc)), uCoreCol[i] * (.95 + .25 * sin(uTime * 3.)) + vec3(.10), m2);
              c += uCoreCol[i] * exp(-max(dc, 0.) * 9.) * .22;
            }
            c += envMap(R) * (.10 + .60 * fres) + vec3(1.) * pow(ndh, 160.) * 1.2;
          } else {                                                           // solid ABS-style plastic
            c = base * (.07 + .88 * ndl) + base * base * .04;
            c += base * (1. - ndl) * max(n.y, 0.) * .10;
            c *= ao;
            c += envMap(R) * (.035 + .50 * fres) * mix(.6, 1., ao);
            c += vec3(1.) * (pow(ndh, 190.) * 1.25 + pow(ndh, 22.) * .06);
          }
          c += base * ex.z * .55;
          float sw = dot(p.xz, vec2(.707)) - mod(uTime * 2.4, 18.) + 3.;
          c += (vec3(.4) + base) * exp(-sw * sw * 5.) * .07;
          c += gateLight(p, n) * .45 + rip * .3;
          c += (vec3(.10) + base * .30) * par.z * (.7 + .3 * sin(uTime * 6.));
        }
      } else if (hit){
        vec2 e = vec2(.012, 0.);
        vec3 n = normalize(vec3(frameD(p + e.xyy) - frameD(p - e.xyy), frameD(p + e.yxy) - frameD(p - e.yxy), frameD(p + e.yyx) - frameD(p - e.yyx)));
        float ndl = max(dot(n, Ld), 0.), fres = pow(1. - max(dot(n, V), 0.), 3.);
        c = vec3(.012, .009, .032) * (.25 + .95 * ndl) + envMap(reflect(rd, n)) * (.04 + .30 * fres);
        c += vec3(1.) * pow(max(dot(n, normalize(Ld + V)), 0.), 60.) * .12;
        c += mix(uAmb[0], uAmb[2], .5 + .5 * sin(uTime * .4)) * smoothstep(.035, .0, abs(dIn - .10)) * step(.3, n.y) * .30;
        c += gateLight(p, n) + rip * .25;
        c = portal(p.xz, c);
      } else {
        c = floorCol(p.xz);
        vec3 pc2; float sh = 1. - smoothstep(-.03, .20, plan(p.xz - Ld.xz / Ld.y * .22, pc2));
        c *= 1. - .55 * sh;
        c *= 1. - .50 * exp(-max(d2, 0.) * 11.) / (1. + ex.x * 6.);
        c *= 1. - .45 * smoothstep(.20, 0., -dIn);
        c += pool * .050 * (.6 + .4 * smoothstep(0., .3, d2));
        vec2 rs = rd.xz / max(-rd.y, .2); vec3 rc1, rc2;
        float r1 = plan(p.xz + rs * .14, rc1), r2 = plan(p.xz + rs * .40, rc2);
        float fr = .22 + .5 * pow(1. - max(-rd.y, 0.), 3.);
        c += rc1 * smoothstep(.04, -.04, r1) * fr * .40 + rc2 * smoothstep(.06, -.06, r2) * fr * .22 * (1. - smoothstep(.04, -.04, r1));
        c += (vec3(.5) + bc) * par.z * exp(-max(d2, 0.) * 9.) * step(0., d2) * .35 * (.75 + .25 * sin(uTime * 6.));
        c += gateLight(p, vec3(0., 1., 0.)) * .8 + rip * .55;
        c = portal(p.xz, c);
      }
      surf = c;
    }
  }
  if (have < 1. && rd.y < 0.){
    float tg = -ro.y / rd.y; vec3 pg = ro + rd * tg; float dOut, dIn; ringD(pg.xz - hb, hb, dOut, dIn);
    vec3 g = col * (1. - .7 * exp(-max(dOut, 0.) * 2.2));
    g += gateLight(pg, vec3(0., 1., 0.)) * .9 * exp(-max(dOut, 0.) * .8);
    g += mix(uAmb[0], uAmb[1], .5) * exp(-max(dOut, 0.) * 5.) * .05;
    col = mix(col, g, uIntro);
  }
  col = mix(col, surf, have * uIntro);
  for (int i = 0; i < ${MAXG}; i++){ if (i >= uGateN) break;
    vec3 G = vec3(uGate[i].x, .2, uGate[i].y); float tc = clamp(dot(G - ro, rd), 0., tEnd);
    vec3 v = ro + rd * tc - G; vec2 ax = vec2(-uGateDir[i].y, uGateDir[i].x); float hl = abs(dot(uGate[i].zw, abs(ax)));
    v.xz -= ax * clamp(dot(v.xz, ax), -hl, hl);
    col += uGateCol[i].rgb * uGateCol[i].a * .010 / (dot(v, v) + .08) * uIntro; }
  col = col / (1. + col * .55) * 1.25;
  gl_FragColor = vec4(pow(max(col, 0.), vec3(.4545)), 1.);
}`;
  const VERT = 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }';
  const BRIGHT = `precision mediump float; uniform sampler2D uT; uniform vec2 uPx;
void main(){ vec2 uv = gl_FragCoord.xy * uPx; vec2 o = uPx * .5;
  vec3 c = (texture2D(uT, uv + vec2(-o.x, -o.y)).rgb + texture2D(uT, uv + vec2(o.x, -o.y)).rgb + texture2D(uT, uv + vec2(-o.x, o.y)).rgb + texture2D(uT, uv + o).rgb) * .25;
  float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(.62, 1., l), 1.); }`;
  const BLUR = `precision mediump float; uniform sampler2D uT; uniform vec2 uPx, uDir;
void main(){ vec2 uv = gl_FragCoord.xy * uPx; vec2 d = uDir * uPx;
  vec3 c = texture2D(uT, uv).rgb * .2270270 + (texture2D(uT, uv + d * 1.3846).rgb + texture2D(uT, uv - d * 1.3846).rgb) * .3162162
         + (texture2D(uT, uv + d * 3.2308).rgb + texture2D(uT, uv - d * 3.2308).rgb) * .0702703;
  gl_FragColor = vec4(c, 1.); }`;
  const FINAL = `precision mediump float; uniform sampler2D uA, uB; uniform vec2 uPx; uniform float uTime;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){ vec2 uv = gl_FragCoord.xy * uPx; vec2 c = uv - .5; float ca = dot(c, c) * .006;
  vec3 col = vec3(texture2D(uA, uv + c * ca).r, texture2D(uA, uv).g, texture2D(uA, uv - c * ca).b);
  vec3 bl = texture2D(uB, uv).rgb; col += bl * .75;
  col *= 1. - dot(c, c) * .35;
  col += (hash(gl_FragCoord.xy + uTime) - .5) / 200.;
  gl_FragColor = vec4(col, 1.); }`;

  let gl, cv, fx, ctx, dpr = 1, ok = false, P = {}, fbA, fbB, fbC, scale = 1.4, slow = 0, frames = 0;
  let L = null, t0 = performance.now(), stage = { left: 0, top: 0, width: 300, height: 300 };
  const bodies = [], gates = [], rips = [], parts = [];
  const shake = { x: 0, y: 0, vx: 0, vy: 0 }, lean = { x: 0, y: 0, tx: 0, ty: 0 };
  const cam = { ro: [0, 10, 0], fw: [0, -1, 0], rt: [1, 0, 0], up: [0, 0, -1], F: 1000, cx: 0, cy: 0, D: 20 };
  const trans = { g: -1, t: 0, k0: 0, o: [0, 0], d: [0, 0], a: [0, 0, 0], b: [0, 0, 0], body: null };
  let amb = [[.6, .2, .9], [.1, .4, 1], [1, .4, .1]], intro = 1, overlay = null;

  const fR = new Float32Array(MAXR * 4), fC = new Float32Array(MAXR * 4), fP = new Float32Array(MAXR * 4), fE = new Float32Array(MAXR * 4), fS = new Float32Array(MAXR * 4);
  const fK = new Float32Array(MAXC * 4), fKC = new Float32Array(MAXC * 3);
  const fG = new Float32Array(MAXG * 4), fGC = new Float32Array(MAXG * 4), fGD = new Float32Array(MAXG * 4);
  const fRip = new Float32Array(MAXRIP * 4), fRipC = new Float32Array(MAXRIP * 3), fAmb = new Float32Array(9);

  function program(fs, names) {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (const n of names) u[n] = gl.getUniformLocation(p, n);
    return { p, u };
  }
  function target(w, h) {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fb, tex, w, h };
  }
  function drop(t) { if (t) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); } }
  function init(glCanvas, fxCanvas) {
    cv = glCanvas; fx = fxCanvas; ctx = fx.getContext('2d');
    try {
      gl = cv.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('no webgl');
      P.scene = program(SCENE, ['uRes', 'uCen', 'uBoard', 'uRo', 'uFw', 'uRt', 'uUp', 'uF', 'uTime', 'uK', 'uIntro', 'uTop', 'uN', 'uCoreN', 'uGateN', 'uRect', 'uCol', 'uPar', 'uExt', 'uStud',
        'uCore', 'uCoreCol', 'uGate', 'uGateCol', 'uGateDir', 'uRip', 'uRipCol', 'uTrG', 'uTrT', 'uTrK', 'uTrO', 'uTrD', 'uTrA', 'uTrB', 'uAmb', 'uVoid', 'uVoidN', 'uBg']);
      P.bright = program(BRIGHT, ['uT', 'uPx']); P.blur = program(BLUR, ['uT', 'uPx', 'uDir']); P.final = program(FINAL, ['uA', 'uB', 'uPx', 'uTime']);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      ok = true;
    } catch (e) { console.error('renderer', e); ok = false; }
    scale = Math.min(window.devicePixelRatio || 1, 2);
    resize();
    return ok;
  }
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    VW = cv.clientWidth || innerWidth; VH = cv.clientHeight || innerHeight;   // the canvas box, not the window: iOS web apps report a stale window size
    const w = Math.round(VW * dpr), h = Math.round(VH * dpr);
    for (const c of [cv, fx]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    if (!ok) return;
    const sw = Math.max(2, Math.round(VW * scale)), sh = Math.max(2, Math.round(VH * scale));
    if (!fbA || fbA.w !== sw || fbA.h !== sh) {
      drop(fbA); drop(fbB); drop(fbC);
      fbA = target(sw, sh); const bw = Math.max(2, sw >> 2), bh = Math.max(2, sh >> 2); fbB = target(bw, bh); fbC = target(bw, bh);
    }
  }

  function maxRects(cells) {
    const set = new Set(cells.map(c => c[0] + ',' + c[1]));
    const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), all = [];
    for (let a = x0; a <= x1; a++) for (let b = y0; b <= y1; b++) for (let c = a; c <= x1; c++) for (let d = b; d <= y1; d++) {
      let full = true;
      for (let x = a; x <= c && full; x++) for (let y = b; y <= d; y++) if (!set.has(x + ',' + y)) { full = false; break; }
      if (full) all.push([a, b, c, d]);
    }
    return all.filter(r => !all.some(o => o !== r && o[0] <= r[0] && o[1] <= r[1] && o[2] >= r[2] && o[3] >= r[3]))
      .map(r => ({ x: (r[0] + r[2] + 1) / 2, y: (r[1] + r[3] + 1) / 2, hw: (r[2] - r[0] + 1) / 2, hh: (r[3] - r[1] + 1) / 2 }));
  }
  function shape(b, cells) {
    b.cells = cells; b.rects = maxRects(cells);
    const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
    b.cx = (Math.min(...xs) + Math.max(...xs) + 1) / 2; b.cy = (Math.min(...ys) + Math.max(...ys) + 1) / 2;
  }
  function addBody(o) {
    const b = Object.assign({ ox: 0, oy: 0, sqx: 0, sqy: 0, vqx: 0, vqy: 0, jx: 0, jy: 0, vjx: 0, vjy: 0, scale: 1, sel: 0, selT: 0,
      lift: 0, hop: 0, vhop: 0, glow: 0, matte: 0, col: [1, 1, 1], core: null }, o);
    shape(b, o.cells); bodies.push(b); return b;
  }
  const body = id => bodies.find(b => b.id === id);
  function removeBody(b) { const i = bodies.indexOf(b); if (i >= 0) bodies.splice(i, 1); }
  function setLevel(level, gateList, ambient) {
    L = level; bodies.length = 0; gates.length = 0; parts.length = 0; rips.length = 0; trans.g = -1; trans.body = null;
    for (const g of gateList) gates.push(g);
    if (ambient) amb = ambient;
    voidN = 0; fV.fill(0);
    for (const r of maxRects(level.voids || []).slice(0, MAXV)) {       // grow each cut-out into the frame so the two fuse
      let x0 = r.x - r.hw, x1 = r.x + r.hw, y0 = r.y - r.hh, y1 = r.y + r.hh;
      if (x0 <= 0) x0 -= .6; if (y0 <= 0) y0 -= .6; if (x1 >= level.w) x1 += .6; if (y1 >= level.h) y1 += .6;
      fV.set([(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2], voidN++ * 4);
    }
  }
  function layout(r) { stage = r; }

  function camera(time) {
    if (!L) return;
    const th = TILT + Math.sin(time * .17) * .014 + lean.y, yaw = Math.sin(time * .23) * .04 + lean.x;
    const W = L.w + 2 * FR + .3, H = (L.h + 2 * FR) * Math.cos(TILT) + (BH + .25) * Math.sin(TILT) + .35;
    const cell = Math.min(stage.width / W, stage.height / H, 92) * .95;
    cam.F = VH / (2 * Math.tan(FOV / 2)); cam.D = cam.F / cell; cam.cell = cell;
    cam.cx = stage.left + stage.width / 2; cam.cy = stage.top + stage.height / 2 + cell * .12;
    const tg = [L.w / 2 + shake.x, .14, L.h / 2 + shake.y];
    const dir = [Math.sin(yaw) * Math.sin(th), Math.cos(th), Math.cos(yaw) * Math.sin(th)];
    cam.ro = [tg[0] + dir[0] * cam.D, tg[1] + dir[1] * cam.D, tg[2] + dir[2] * cam.D];
    const fw = [-dir[0], -dir[1], -dir[2]], rl = Math.hypot(fw[2], fw[0]);
    const rt = [-fw[2] / rl, 0, fw[0] / rl];
    cam.fw = fw; cam.rt = rt; cam.up = [rt[1] * fw[2] - rt[2] * fw[1], rt[2] * fw[0] - rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]];
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function project(x, h, z) {
    const r = [x - cam.ro[0], h - cam.ro[1], z - cam.ro[2]], zc = dot(r, cam.fw);
    return { x: cam.cx + cam.F * dot(r, cam.rt) / zc, y: cam.cy - cam.F * dot(r, cam.up) / zc, s: cam.F / zc };
  }
  function pick(px, py, height) {
    const a = px - cam.cx, b = py - cam.cy;
    const rd = [0, 1, 2].map(i => cam.fw[i] * cam.F + cam.rt[i] * a - cam.up[i] * b);
    const t = (height - cam.ro[1]) / rd[1];
    return [cam.ro[0] + rd[0] * t, cam.ro[2] + rd[2] * t];
  }

  function squash(b, dx, dy, amt) { b.vqx += (dx ? -amt : amt * .75); b.vqy += (dy ? -amt : amt * .75); }
  function knock(b, dx, dy, amt) { b.vjx += dx * amt; b.vjy += dy * amt; }
  function ripple(x, y, col, strength) { rips.push({ x, y, col, s: strength || 1, age: 0 }); if (rips.length > MAXRIP) rips.shift(); }
  function shakeBy(dx, dy, amt) { shake.vx += dx * amt; shake.vy += dy * amt; }
  function startTrans(b, o, d, colA, colB, dur, k) { Object.assign(trans, { body: b, t: 0, dur: dur || .6, o, d, a: colA, b: colB, k0: k || 0 }); }
  const sprites = {};
  function sprite(col, kind) {
    const key = col.join(',') + kind; if (sprites[key]) return sprites[key];
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const rgb = col.map(v => Math.round(Math.min(1, v) * 255)).join(',');
    if (kind === 'glow') { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.18, `rgba(${rgb},.95)`); gr.addColorStop(.5, `rgba(${rgb},.28)`); gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
    else { g.fillStyle = `rgb(${rgb})`; g.beginPath(); g.moveTo(32, 6); g.lineTo(56, 40); g.lineTo(20, 58); g.lineTo(8, 26); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.moveTo(32, 6); g.lineTo(56, 40); g.lineTo(30, 30); g.closePath(); g.fill(); }
    return sprites[key] = c;
  }
  // x,z in board cells. o: {n, col, speed, spread, dir:[dx,dz], up, h, life, size, kind, grav, drag, jit}
  function burst(x, z, o) {
    const n = o.n || 12;
    for (let i = 0; i < n; i++) {
      const base = o.dir ? Math.atan2(o.dir[1], o.dir[0]) : 0, a = o.dir ? base + (Math.random() - .5) * (o.spread || 1) : Math.random() * 6.283;
      const v = (o.speed || 4) * (.35 + Math.random() * .9), col = o.col[i % o.col.length];
      parts.push({ x: x + (Math.random() - .5) * (o.jit || .1), z: z + (Math.random() - .5) * (o.jit || .1), h: (o.h == null ? .3 : o.h) + Math.random() * .1,
        vx: Math.cos(a) * v, vz: Math.sin(a) * v, vh: (o.up || 0) * (.4 + Math.random() * .9),
        age: 0, life: (o.life || .7) * (.6 + Math.random() * .7), size: (o.size || .16) * (.5 + Math.random()), img: sprite(col, o.kind || 'glow'),
        kind: o.kind || 'glow', grav: o.grav || 0, drag: o.drag == null ? 2.2 : o.drag, rot: Math.random() * 6.3, vr: (Math.random() - .5) * 14 });
    }
    if (parts.length > 460) parts.splice(0, parts.length - 460);
  }
  function pass(prog, dst, w, h) { gl.bindFramebuffer(gl.FRAMEBUFFER, dst); gl.viewport(0, 0, w, h); gl.useProgram(prog.p); }

  let last = performance.now();
  function frame(now) {
    const raw = (now - last) / 1000, dt = Math.min(.05, raw); last = now;
    const time = (now - t0) / 1000;
    // drop the internal resolution if this device cannot keep up
    if (ok && L && raw < .2) { frames++; if (raw > .024) slow++;
      if (frames >= 45) { if (slow > 26 && scale > .7) { scale = Math.max(.7, scale * .84); resize(); } frames = slow = 0; } }
    const SP = [['sqx', 'vqx', 520, 17], ['sqy', 'vqy', 520, 17], ['jx', 'vjx', 700, 30], ['jy', 'vjy', 700, 30], ['hop', 'vhop', 420, 15]];
    const steps = Math.max(1, Math.ceil(dt / .004)), h = dt / steps;
    for (let i = 0; i < steps; i++) {
      for (const b of bodies) for (const [p, v, k, c] of SP) { b[v] += (-k * b[p] - c * b[v]) * h; b[p] += b[v] * h; }
      shake.vx += (-900 * shake.x - 34 * shake.vx) * h; shake.x += shake.vx * h;
      shake.vy += (-900 * shake.y - 34 * shake.vy) * h; shake.y += shake.vy * h;
    }
    for (const b of bodies) { b.selT += ((b.sel ? 1 : 0) - b.selT) * Math.min(1, dt * 12); b.glow += (0 - b.glow) * Math.min(1, dt * 4); }
    lean.x += (lean.tx - lean.x) * Math.min(1, dt * 5); lean.y += (lean.ty - lean.y) * Math.min(1, dt * 5);
    for (const g of gates) { g.I += (g.target - g.I) * Math.min(1, dt * (g.I > g.target ? 4.5 : 12)); g.open += ((g.target > .5 ? 1 : 0) - g.open) * Math.min(1, dt * 9); }
    for (let i = rips.length - 1; i >= 0; i--) { rips[i].age += dt / 1.1; if (rips[i].age >= 1) rips.splice(i, 1); }
    if (trans.body) { trans.t += dt / trans.dur; if (trans.t >= 1) trans.body = null; }
    camera(time);

    if (ok) {
      let n = 0, kn = 0, grp = 0, top = .6; trans.g = -1;
      for (const b of bodies) {
        if (b === trans.body) trans.g = grp;
        const sx = b.scale * (1 + b.sqx), sy = b.scale * (1 + b.sqy), cx = b.cx + b.ox + b.jx, cy = b.cy + b.oy + b.jy;
        const lift = Math.max(0, b.lift + b.selT * .07 + b.hop), hs = Math.max(.2, (b.matte ? .86 : 1) * b.scale * (1 - (b.sqx + b.sqy) * .55));
        top = Math.max(top, lift + BH * hs + .24);
        const code = b.matte ? -1 : (b.cx % 1 ? 1 : 0) + (b.cy % 1 ? 2 : 0);
        for (const r of b.rects) { if (n >= MAXR) break;
          fR[n * 4] = cx + (r.x - b.cx) * sx; fR[n * 4 + 1] = cy + (r.y - b.cy) * sy; fR[n * 4 + 2] = r.hw * sx; fR[n * 4 + 3] = r.hh * sy;
          fC[n * 4] = b.col[0]; fC[n * 4 + 1] = b.col[1]; fC[n * 4 + 2] = b.col[2]; fC[n * 4 + 3] = grp;
          fS[n * 4] = cx; fS[n * 4 + 1] = cy; fS[n * 4 + 2] = Math.max(.001, Math.min(sx, sy)); fS[n * 4 + 3] = code;
          fP[n * 4] = b.core ? 1 : 0; fP[n * 4 + 1] = b.matte; fP[n * 4 + 2] = b.selT; fP[n * 4 + 3] = Math.max(.001, Math.min(sx, sy));
          fE[n * 4] = lift; fE[n * 4 + 1] = hs; fE[n * 4 + 2] = b.glow + b.selT * .35; fE[n * 4 + 3] = 0; n++; }
        if (b.core) for (const c of b.cells) { if (kn >= MAXC) break;
          fK[kn * 4] = cx + (c[0] + .5 - b.cx) * sx; fK[kn * 4 + 1] = cy + (c[1] + .5 - b.cy) * sy; fK[kn * 4 + 2] = .2 * Math.min(sx, sy); fK[kn * 4 + 3] = grp;
          fKC[kn * 3] = b.core[0]; fKC[kn * 3 + 1] = b.core[1]; fKC[kn * 3 + 2] = b.core[2]; kn++; }
        grp++;
      }
      gates.forEach((g, i) => { if (i >= MAXG) return;
        fG.set([g.x, g.y, g.hw, g.hh], i * 4); fGC.set([g.col[0], g.col[1], g.col[2], g.I], i * 4); fGD.set([g.dx, g.dy, g.capped ? 1 : 0, g.open], i * 4); });
      fRip.fill(0);
      rips.forEach((r, i) => { fRip.set([r.x, r.y, r.age, r.s], i * 4); fRipC.set(r.col, i * 3); });
      amb.forEach((a, i) => fAmb.set(a, i * 3));
      const u = P.scene.u, k = fbA.w / VW;
      pass(P.scene, fbA.fb, fbA.w, fbA.h);
      gl.uniform2f(u.uRes, fbA.w, fbA.h); gl.uniform2f(u.uCen, cam.cx * k, cam.cy * k); gl.uniform1f(u.uF, cam.F * k);
      gl.uniform2f(u.uBoard, L ? L.w : 0, L ? L.h : 0);
      gl.uniform3fv(u.uRo, cam.ro); gl.uniform3fv(u.uFw, cam.fw); gl.uniform3fv(u.uRt, cam.rt); gl.uniform3fv(u.uUp, cam.up);
      gl.uniform1f(u.uTime, time % 3600); gl.uniform1f(u.uK, .05); gl.uniform1f(u.uIntro, intro); gl.uniform1f(u.uTop, top);
      gl.uniform1i(u.uN, n); gl.uniform1i(u.uCoreN, kn); gl.uniform1i(u.uGateN, Math.min(gates.length, MAXG));
      gl.uniform4fv(u.uRect, fR); gl.uniform4fv(u.uCol, fC); gl.uniform4fv(u.uPar, fP); gl.uniform4fv(u.uExt, fE); gl.uniform4fv(u.uStud, fS);
      gl.uniform4fv(u.uCore, fK); gl.uniform3fv(u.uCoreCol, fKC);
      gl.uniform4fv(u.uGate, fG); gl.uniform4fv(u.uGateCol, fGC); gl.uniform4fv(u.uGateDir, fGD);
      gl.uniform4fv(u.uRip, fRip); gl.uniform3fv(u.uRipCol, fRipC);
      const tt = trans.body ? trans.t : 0;
      gl.uniform1f(u.uTrG, trans.g); gl.uniform1f(u.uTrT, tt); gl.uniform1f(u.uTrK, trans.body ? trans.k0 * (1 - tt) * (1 - tt) : 0);
      gl.uniform2fv(u.uTrO, trans.o); gl.uniform2fv(u.uTrD, trans.d); gl.uniform3fv(u.uTrA, trans.a); gl.uniform3fv(u.uTrB, trans.b);
      gl.uniform3fv(u.uAmb, fAmb); gl.uniform4fv(u.uVoid, fV); gl.uniform1i(u.uVoidN, voidN); gl.uniform1f(u.uBg, bg);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.activeTexture(gl.TEXTURE0);
      pass(P.bright, fbB.fb, fbB.w, fbB.h); gl.bindTexture(gl.TEXTURE_2D, fbA.tex); gl.uniform1i(P.bright.u.uT, 0); gl.uniform2f(P.bright.u.uPx, 1 / fbB.w, 1 / fbB.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
      for (const spread of [1, 2.2]) {
        pass(P.blur, fbC.fb, fbC.w, fbC.h); gl.bindTexture(gl.TEXTURE_2D, fbB.tex); gl.uniform1i(P.blur.u.uT, 0); gl.uniform2f(P.blur.u.uPx, 1 / fbC.w, 1 / fbC.h); gl.uniform2f(P.blur.u.uDir, spread, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
        pass(P.blur, fbB.fb, fbB.w, fbB.h); gl.bindTexture(gl.TEXTURE_2D, fbC.tex); gl.uniform2f(P.blur.u.uDir, 0, spread); gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      pass(P.final, null, cv.width, cv.height);
      gl.bindTexture(gl.TEXTURE_2D, fbA.tex); gl.uniform1i(P.final.u.uA, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fbB.tex); gl.uniform1i(P.final.u.uB, 1); gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(P.final.u.uPx, 1 / cv.width, 1 / cv.height); gl.uniform1f(P.final.u.uTime, time % 100);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, VW, VH);
    if (!L) return;
    if (overlay) overlay(ctx, time);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.age += dt; if (p.age >= p.life) { parts.splice(i, 1); continue; }
      const dr = Math.exp(-p.drag * dt); p.vx *= dr; p.vz *= dr; p.vh = p.vh * (p.grav ? 1 : dr) - p.grav * dt;
      p.x += p.vx * dt; p.z += p.vz * dt; p.h += p.vh * dt; p.rot += p.vr * dt;
      if (p.h < .03) { p.h = .03; p.vh = Math.abs(p.vh) * .42; p.vx *= .7; p.vz *= .7; p.vr *= .6; }
      const q = project(p.x, p.h, p.z), k = 1 - p.age / p.life, sz = p.size * q.s * (p.kind === 'glow' ? (.4 + .6 * k) : 1);
      ctx.globalCompositeOperation = p.kind === 'glow' ? 'lighter' : 'source-over';
      ctx.globalAlpha = Math.min(1, k * 1.6) * intro;
      if (p.kind === 'glow') ctx.drawImage(p.img, q.x - sz, q.y - sz, sz * 2, sz * 2);
      else { ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.rot * 1.7)); ctx.drawImage(p.img, -sz, -sz, sz * 2, sz * 2); ctx.restore(); }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  return { init, resize, setLevel, setBg(n) { bg = n; }, setTilt(t) { TILT = t; }, size() { return [VW, VH]; }, layout, addBody, removeBody, body, bodies, gates, shape, squash, knock, ripple, burst, shakeBy, startTrans, frame, project, pick, BH,
    lean(x, y) { lean.tx = x; lean.ty = y; },
    set intro(v) { intro = v; }, get intro() { return intro; }, set overlay(f) { overlay = f; }, set level(v) { L = v; }, get ok() { return ok; }, get scale() { return scale; },
    get count() { return bodies.reduce((a, b) => a + b.rects.length, 0); } };
})();
