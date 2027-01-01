// Heat pump cycle for the Tesla Thermal R&D role: a P-h diagram beside a schematic, drawn on a 2D canvas.
// The data is a textbook R-134a cycle from CoolProp: evaporating at 0 C, condensing at 50 C, 5 K superheat and subcooling,
// 70 % isentropic efficiency, no pressure drop in the coils or lines. Generic choices, not product data. h in kJ/kg, P in bar.
(() => {
  const D = {"liq":[[160.8,0.844],[167.2,1.064],[173.6,1.328],[180.1,1.64],[186.7,2.007],[193.3,2.435],[200.0,2.93],[206.8,3.499],[213.6,4.149],[220.5,4.887],[227.5,5.721],[234.6,6.659],[241.8,7.709],[249.1,8.878],[256.5,10.175],[264.0,11.61],[271.7,13.192],[279.5,14.93],[287.6,16.836],[295.8,18.919],[304.4,21.192],[313.2,23.668],[322.5,26.363],[332.3,29.293],[343.1,32.481],[355.4,35.957],[358.3,36.69],[360.1,37.146],[362.0,37.608],[364.1,38.075],[366.4,38.548],[368.9,39.027],[371.8,39.513],[375.6,40.006],[383.2,40.509]],"vap":[[380.3,0.844],[383.5,1.064],[386.6,1.328],[389.6,1.64],[392.7,2.007],[395.7,2.435],[398.6,2.93],[401.5,3.499],[404.3,4.149],[407.1,4.887],[409.8,5.721],[412.3,6.659],[414.8,7.709],[417.2,8.878],[419.4,10.175],[421.5,11.61],[423.5,13.192],[425.2,14.93],[426.6,16.836],[427.8,18.919],[428.7,21.192],[429.0,23.668],[428.8,26.363],[427.7,29.293],[425.4,32.481],[420.6,35.957],[419.1,36.69],[418.0,37.146],[416.8,37.608],[415.4,38.075],[413.7,38.548],[411.7,39.027],[409.1,39.513],[405.3,40.006],[396.8,40.509]],"comp":[[403.1,2.928],[408.7,3.534],[414.4,4.265],[420.1,5.147],[425.9,6.212],[431.7,7.497],[437.5,9.048],[443.3,10.92],[449.1,13.179]],"h":[403.1,449.1,263.9,263.9],"P":[2.928,13.179],"satE":[200.0,398.6],"satC":[271.6,423.4]};
  const $ = id => document.getElementById(id), stage = $('stage'), box = $('cycle'), [low, top] = box.children, c = low.getContext('2d'), t2 = top.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const C = { bg: '#080a1e', line: '#3a4690', ink: '#dfe4ff', dim: '#8f9ad6', liquid: '#2f8cff', vapor: '#f1e9ff', hot: '#ff5fa8', cold: '#4fdcf5', comp: '#b394ff', valve: '#ffd166', mark: '#fff27a' };
  const [h1, h2, h3, h4] = D.h, [Pe, Pc] = D.P, lerp = (a, b, k) => a + (b - a) * k, clamp = v => Math.min(1, Math.max(0, v));
  // the four steps: seconds, colour, caption, and the state (h, P) a fraction u of the way through
  const STEPS = {
    comp: [2.5, C.comp, 'Compressor raises pressure', u => { const k = u * (D.comp.length - 1), i = Math.min(D.comp.length - 2, Math.floor(k)), a = D.comp[i], b = D.comp[i + 1]; return [lerp(a[0], b[0], k - i), a[1] * (b[1] / a[1]) ** (k - i)]; }],
    cond: [3.5, C.hot, 'Vapor condenses, heat out', u => [lerp(h2, h3, u), Pc]],
    exv: [2.1, C.valve, 'EXV drops the pressure', u => [h3, Pc * (Pe / Pc) ** u]],
    evap: [3.5, C.cold, 'Liquid boils, heat in', u => [lerp(h4, h1, u), Pe]],
  }, PIPE = .35, ORDER = ['comp', 'cond', 'exv', 'evap'];
  // vapor fraction at a state, from the saturation lines
  const sat = (line, P) => { let i = 0; while (i < line.length - 2 && line[i + 1][1] < P) i++; const a = line[i], b = line[i + 1]; return lerp(a[0], b[0], clamp(Math.log(P / a[1]) / Math.log(b[1] / a[1]))); };
  const quality = ([h, P]) => { const f = sat(D.liq, P), g = sat(D.vap, P); return clamp((h - f) / (g - f)); };
  const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  let W = 0, H = 0, G = null, path = [], on = false, seen = true, raf = 0, last = 0, clock = 0;

  const layout = () => {
    const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; const r = Math.min(3, devicePixelRatio || 1);
    W = Math.ceil(w / 2); H = Math.ceil(h / 2); low.width = W; low.height = H; top.width = w * r; top.height = h * r; t2.setTransform(r, 0, 0, r, 0, 0);
    const wide = W >= 225, tall = Math.min(H - 32, 205), y0 = Math.round((H - tall) / 2) - 2;
    G = wide ? { ph: { x: 16, y: y0 + 16, w: Math.round(W * .43) - 16, h: tall - 34 }, s: { x: Math.round(W * .43) + 30, y: y0 + 26, w: W - Math.round(W * .43) - 48, h: tall - 54 } }
      : { ph: { x: 16, y: 17, w: W - 28, h: Math.round(H * .4) - 21 }, s: { x: 26, y: Math.round(H * .4) + 31, w: W - 52, h: Math.round(H * .6) - 57 } }; G.small = !wide;
    // refrigerant path, clockwise on the P-h diagram: compressor on the right, condenser on top, valve on the left, evaporator below
    const { x, y, w: sw, h: sh } = G.s, R = x + sw, B = y + sh, my = Math.round(y + sh / 2), a = x + 13, b = R - 13, A = Math.min(9, Math.round(sh * .1)), n = Math.max(3, Math.floor((b - a) / 22)), step = (b - a) / (2 * n);
    const coil = (yy, back) => { const p = []; for (let i = 0; i <= 2 * n; i++) { const q = Math.round(a + i * step); p.push([q, yy + (i % 2 ? A : -A)], [Math.round(a + (i + 1) * step), yy + (i % 2 ? A : -A)]); } p.length -= 1; p.unshift([a, yy]); p.push([b, yy]); return back ? p.reverse() : p; };
    path = []; const seg = (name, pts) => { const s = path.length; for (let i = 0; i < pts.length - 1; i++) { const [ax, ay] = pts[i], [bx, by] = pts[i + 1], m = Math.round(Math.hypot(bx - ax, by - ay)); for (let k = 0; k < m; k++) path.push({ x: Math.round(lerp(ax, bx, k / m)), y: Math.round(lerp(ay, by, k / m)), nx: Math.abs(by - ay) > Math.abs(bx - ax) ? 1 : 0, name }); } for (let i = s; i < path.length; i++) path[i].u = (i - s) / (path.length - s); };
    seg('comp', [[R, my + 13], [R, my - 13]]); seg(2, [[R, my - 13], [R, y], [b, y]]); seg('cond', coil(y, true)); seg(3, [[a, y], [x, y], [x, my - 9]]); seg('exv', [[x, my - 9], [x, my + 9]]); seg(4, [[x, my + 9], [x, B], [a, B]]); seg('evap', coil(B)); seg(1, [[b, B], [R, B], [R, my + 13]]);
    const corner = { 1: STEPS.comp[3](0), 2: STEPS.comp[3](1), 3: [h3, Pc], 4: [h4, Pe] }; path.forEach(p => { p.q = quality(STEPS[p.name] ? STEPS[p.name][3](p.u) : corner[p.name]); });
    Object.assign(G, { R, B, my, a, b, A });
  };

  const px = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); };
  const X = h => G.ph.x + (h - 150) / (480 - 150) * G.ph.w, Y = P => G.ph.y + G.ph.h * (1 - Math.log(P / .8) / Math.log(75));
  const stroke = (pts, col, size) => { for (let i = 0; i < pts.length - 1; i++) { const [ax, ay] = pts[i], [bx, by] = pts[i + 1], m = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)))); for (let k = 0; k <= m; k++) px(lerp(ax, bx, k / m) - size / 2, lerp(ay, by, k / m) - size / 2, size, size, col); } };
  const text = (s, x, y, col, size = 17, align = 'center', turn = 0) => { t2.save(); t2.translate(x * 2, y * 2); if (turn) t2.rotate(turn); t2.font = `400 ${size}px Jersey, sans-serif`; t2.textAlign = align; t2.textBaseline = 'middle'; t2.fillStyle = col; t2.fillText(s, 0, 0); t2.restore(); };
  const badge = (n, x, y, lit) => { px(x - 5, y - 5, 10, 10, lit ? C.mark : C.line); px(x - 4, y - 4, 8, 8, lit ? C.mark : C.bg); text(n, x, y + .3, lit ? C.bg : C.ink, 16); };

  const draw = t => {
    // where the tracer is: inside one of the four parts, or in the pipe after it
    const total = ORDER.reduce((s, k) => s + STEPS[k][0] + PIPE, 0); let left = t % total, name = 'comp', u = 0, pipe = false;
    for (const k of ORDER) { if (left < STEPS[k][0]) { name = k; u = left / STEPS[k][0]; break; } left -= STEPS[k][0]; if (left < PIPE) { name = k; u = 1; pipe = left / PIPE; break; } left -= PIPE; }
    const inPipe = pipe !== false, lit = name, state = STEPS[name][3](u), nextPipe = { comp: 2, cond: 3, exv: 4, evap: 1 }[name];
    c.fillStyle = C.bg; c.fillRect(0, 0, W, H); t2.clearRect(0, 0, W * 2, H * 2);

    // --- P-h diagram
    const { x, y, w, h } = G.ph, liq = D.liq.map(([a, b]) => [X(a), Y(b)]), vap = D.vap.map(([a, b]) => [X(a), Y(b)]);
    for (let yy = Math.ceil(Math.min(...liq.map(p => p[1]))); yy < y + h; yy += 1) { const P = .8 * 75 ** (1 - (yy - y) / h); if (P < D.liq[0][1]) break; const a = Math.round(X(sat(D.liq, P))), b = Math.round(X(sat(D.vap, P))); px(a, yy, b - a, 1, '#121a48'); for (let q = a + (yy % 4 ? 2 : 0); q < b; q += 4) if (!(yy % 2)) px(q, yy, 1, 1, '#22306e'); }
    px(x, y, 1, h, C.dim); px(x, y + h, w, 1, C.dim); px(x - 1, y - 2, 3, 2, C.dim); px(x + w, y + h - 1, 2, 3, C.dim);
    stroke(liq, C.liquid, 2); stroke([...vap, liq[liq.length - 1]], C.vapor, 2);
    ORDER.forEach(k => { const n = k === 'comp' ? 8 : 1, pts = Array.from({ length: n + 1 }, (_, i) => STEPS[k][3](i / n)).map(([a, b]) => [X(a), Y(b)]); stroke(pts, STEPS[k][1], k === lit && !inPipe ? 4 : 2); });
    text('Pressure', x - 8, y + h / 2, C.dim, 16, 'center', -Math.PI / 2); text('Enthalpy', x + w / 2, y + h + 8, C.dim, 16); text('P-h diagram', G.small ? x : x + w / 2, y - 8, C.ink, 19, G.small ? 'left' : 'center');
    { const P = G.small ? 17 : 28; text('Liquid', x + (X(sat(D.liq, P)) - x) * .5, Y(P), C.liquid, 16); } text('Liquid + vapor', G.small ? X(345) : X(285), G.small ? Y(6.2) : Y(1.6), C.dim, 16); text('Vapor', X(G.small ? 460 : 458), Y(G.small ? 4.2 : 3.9), C.vapor, 16);
    badge(1, X(h1) + 4, Y(Pe) + 8, inPipe && name === 'evap'); badge(2, X(h2) + 5, Y(Pc) - 8, inPipe && name === 'comp'); badge(3, X(h3) - 5, Y(Pc) - 8, inPipe && name === 'cond'); badge(4, X(h4) - 5, Y(Pe) + 8, inPipe && name === 'exv');
    const mx = X(state[0]), mY = Y(state[1]); px(mx - 4, mY - 4, 8, 8, C.bg); px(mx - 3, mY - 3, 6, 6, C.mark);

    // --- schematic
    const S = G.s, { R, B, my, a, b, A } = G, coilBox = (yy, col, fill, hot) => { px(a - 5, yy - A - 6, b - a + 10, 2 * A + 12, hot ? col : C.line); px(a - 4, yy - A - 5, b - a + 8, 2 * A + 10, fill); };
    coilBox(S.y, C.hot, '#2a1438', lit === 'cond' && !inPipe); coilBox(B, C.cold, '#0d2744', lit === 'evap' && !inPipe);
    path.forEach(p => px(p.x - 3, p.y - 3, 6, 6, '#4a569f')); path.forEach(p => px(p.x - 2, p.y - 2, 4, 4, '#151c4c'));
    // the fluid: cells drift along the path; each is vapor or liquid with the local vapor fraction, so boiling and condensing show as bubbles
    const run = t * 26; path.forEach((p, i) => { if (p.name === 'comp' || p.name === 'exv') return; const cell = Math.floor((i - run) / 3), edge = Math.floor((i - run) / 9); [-2, 0].forEach(l => { const gas = hash(cell, l) < p.q, v = gas ? (hash(edge, 3) < .5 ? C.vapor : '#a9a3d8') : (hash(edge, 5) < .5 ? C.liquid : '#1c62d0'); px(p.nx ? p.x + l : p.x, p.nx ? p.y : p.y + l, p.nx ? 2 : 1, p.nx ? 1 : 2, v); }); });
    // compressor: the schematic trapezoid, wide at the inlet and narrow at the outlet
    const onC = lit === 'comp' && !inPipe, cr = G.small ? 11 : 13, half = q => 6 + (q + cr) / (2 * cr) * (G.small ? 6 : 8);
    for (let q = -cr; q <= cr; q++) { const k = Math.round(half(q)); px(R - k, my + q, 2 * k + 1, 1, onC ? C.mark : '#d9ccff'); } for (let q = -cr + 2; q <= cr - 2; q++) { const k = Math.round(half(q)) - 2; px(R - k, my + q, 2 * k + 1, 1, onC ? '#6a53bd' : '#4b3a8c'); }
    // expansion valve: two triangles meeting at a throat, with its actuator
    const onV = lit === 'exv' && !inPipe; for (let q = -9; q <= 9; q++) { const k = Math.abs(q) * .8 + 1; px(S.x - k - 1, my + q, 2 * k + 2, 1, onV ? C.mark : '#fff0c2'); } for (let q = -8; q <= 8; q++) { const k = Math.max(0, Math.abs(q) * .8 - 1); px(S.x - k, my + q, 2 * k, 1, '#b57b1e'); } px(S.x - 13, my - 1, 11, 2, '#fff0c2'); px(S.x - 18, my - 4, 7, 8, '#b57b1e');
    // heat leaving the condenser and entering the evaporator
    const arrow = (cx, cy, col) => { [0, 1, 2].forEach(k => px(cx - k, cy + k, 2 * k + 1, 1, col)); px(cx, cy + 3, 1, 4, col); }, drift = Math.floor(t * 7) % 8;
    (G.small ? [.1, .25, .4] : [-.3, 0, .3]).forEach(k => { const cx = Math.round((a + b) / 2 + k * (b - a)); arrow(cx, S.y - A - 15 - (drift >> 1), C.hot); arrow(cx, B + A + 12 - (drift >> 1), C.cold); });
    const inner = G.small ? 15 : 17; text('Condenser', G.small ? a - 5 : S.x + S.w / 2, G.small ? S.y - A - 12 : S.y + A + 13, lit === 'cond' ? C.hot : C.ink, inner, G.small ? 'left' : 'center'); text('Evaporator', G.small ? a - 5 : S.x + S.w / 2, G.small ? B + A + 13 : B - A - 13, lit === 'evap' ? C.cold : C.ink, inner, G.small ? 'left' : 'center');
    text('Compressor', R - 19, my, lit === 'comp' ? C.comp : C.ink, inner, 'right'); text('EXV', S.x + 12, my, lit === 'exv' ? C.valve : C.ink, inner, 'left');
    badge(1, R, Math.round((my + 14 + B) / 2) + 2, inPipe && name === 'evap'); badge(2, R, Math.round((my - 14 + S.y) / 2) - 1, inPipe && name === 'comp'); badge(3, S.x, Math.round((my - 9 + S.y) / 2), inPipe && name === 'cond'); badge(4, S.x, Math.round((my + 9 + B) / 2), inPipe && name === 'exv');
    const part = path.filter(p => p.name === (inPipe ? nextPipe : name)), at = part[Math.min(part.length - 1, Math.floor((inPipe ? pipe : u) * part.length))]; px(at.x - 4, at.y - 4, 8, 8, C.bg); px(at.x - 3, at.y - 3, 6, 6, C.mark);
    // key
    const ky = G.small ? 9 : Math.min(H - 8, G.B + G.A + 32), kx = G.small ? W - 50 : S.x + S.w / 2; px(kx - 44, ky - 3, 6, 6, C.liquid); text('Liquid', kx - 35, ky, C.dim, 15, 'left'); px(kx + 6, ky - 3, 6, 6, C.vapor); text('Vapor', kx + 15, ky, C.dim, 15, 'left');
    const say = STEPS[name][2]; self.heatPump = say; if ($('state').textContent !== say) $('state').textContent = say;
  };

  const tick = now => { raf = 0; if (!on) return; if (now - last >= 32) { clock += Math.min(.1, (now - last) / 1000); last = now; if (G) draw(clock); } if (seen && !document.hidden && !$('more').open) raf = requestAnimationFrame(tick); };
  const wake = () => { if (on && !still && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  new ResizeObserver(() => { if (on) { layout(); if (G) draw(still ? 4 : clock); } }).observe(stage);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(stage);
  document.addEventListener('visibilitychange', wake); $('more').addEventListener('close', wake);
  document.addEventListener('part', e => { on = e.detail === 'thermal'; box.hidden = !on; if (!on) return; clock = 0; layout(); if (G) draw(still ? 4 : 0); wake(); });
})();
