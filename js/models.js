// 3D pixel-art models, one per project or internship. Drawn at low resolution, then scaled up with hard edges.
// Simplified models for illustration, not production CAD.
(() => {
  const T = window.THREE, $ = id => document.getElementById(id);
  const cv = $('model'), stage = $('stage');
  T.ColorManagement.enabled = false; // colours below are used exactly as written
  let gl;
  try { gl = new T.WebGLRenderer({ canvas: cv, antialias: false }); } catch { stage.classList.add('no3d'); return; }
  gl.outputColorSpace = T.LinearSRGBColorSpace;
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const V = (x, y, z) => new T.Vector3(x, y, z);

  // ---------- materials ----------
  const time = { value: 0 };
  // A cut removes everything on the positive side of plane a (and of plane b, if set).
  const cut = () => ({ a: { value: new T.Vector4(0, 0, 0, 1) }, b: { value: new T.Vector4(0, 0, 0, -1) } });
  const cuts = { battery: cut(), inverter: cut(), findie: cut(), enedym: cut(), engine: cut(), none: cut() };
  const spots = {}, loops = {}; // animations: each returns the caption for its current stage
  const fade = { value: 0 }; // 1 = hidden, 0 = shown, used to dither a model in
  const BAYER = `float bayer(vec2 p){ vec2 q=floor(mod(p,4.)); float x=q.x,y=q.y;
    float a=mod(x,2.),b=mod(y,2.),c=floor(x/2.),d=floor(y/2.);
    float s=mod(a+b,2.)*2.+b, t=mod(c+d,2.)*2.+d; return (s*4.+t+.5)/16.; }`;
  const ZERO = { value: 0 }, BLANK = { value: new T.DataTexture(new Uint8Array(4), 1, 1, T.RGBAFormat) }; BLANK.value.needsUpdate = true;
  // o.flow: 1 cold to warm along a tube, 2 cold, 3 warm, 4 cold with bubbles across
  // o.heat: 1 one temperature, 2 hottest on the axis, 3 from a map, 4 hottest at the point rect.xy
  const mat = (color, cutName = 'none', o = {}) => new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { col: { value: new T.Color(color) }, cap: { value: new T.Color(o.cap || color) }, a: cuts[cutName].a, b: cuts[cutName].b, fade, time, glow: { value: o.glow || 0 }, flow: { value: o.flow || 0 }, heat: { value: o.heat || 0 }, hv: { value: o.h || 0 }, amp: o.amp || ZERO, mixw: { value: o.mixw ?? 1 }, map: o.map || BLANK, rect: { value: new T.Vector4(...(o.rect || [0, 0, 1, 1])) } },
    vertexShader: `varying vec3 n,p; varying vec2 u;
      void main(){ vec4 q=vec4(position,1.); vec3 m=normal;
      #ifdef USE_INSTANCING
        q=instanceMatrix*q; m=mat3(instanceMatrix)*m;
      #endif
        q=modelMatrix*q; p=q.xyz; n=mat3(modelMatrix)*m; u=uv; gl_Position=projectionMatrix*viewMatrix*q; }`,
    fragmentShader: `varying vec3 n,p; varying vec2 u; uniform vec3 col,cap; uniform vec4 a,b; uniform float fade,time,glow,flow,heat,hv,amp,mixw; uniform sampler2D map; uniform vec4 rect; ${BAYER}
      vec3 ramp(float t){ t=clamp(t,0.,.999)*6.; return t<1.?vec3(.16,.30,.85):t<2.?vec3(.16,.66,.92):t<3.?vec3(.33,.82,.56):t<4.?vec3(1.,.86,.36):t<5.?vec3(1.,.55,.20):vec3(.95,.22,.32); }
      void main(){
        if(dot(p,a.xyz)>a.w && dot(p,b.xyz)>b.w) discard;
        float d=bayer(gl_FragCoord.xy);
        if(fade>d) discard;
        vec3 c;
        if(flow>0.){                                   // coolant: cold blue in, warm pink out
          float w=flow<1.5?u.x*1.3-.15:flow<2.5?-1.:flow<3.5?2.:-1.;
          c=mix(vec3(.12,.62,1.),vec3(1.,.36,.62),step(d,w));
          if(flow>4.5) w=-1.;
          float k=flow>4.5?u.x*14.:flow>3.5?p.z*1.4+p.x*.7:flow>2.5?-u.x*4.:u.x*(flow>1.5?4.:14.); if(flow>1.5&&flow<2.5) k=-k;
          if(fract(k-time*1.6)<.22) c=vec3(.92,.98,1.);
        } else if(gl_FrontFacing){
          float l=dot(normalize(n),normalize(vec3(.35,.8,.5)))*.5+.5;
          l=floor(l*3.4+(d-.5)*.26)/3.;                // four flat tones with dithered edges
          c=mix(col*vec3(.36,.36,.55),col*1.08+.03,clamp(l,0.,1.));
          c=mix(c,col,glow);
        } else {                                       // inside of a cut solid: section hatching
          c=cap*(mod(gl_FragCoord.x+gl_FragCoord.y,5.)<1.?.78:1.);
        }
        if(heat>0.){                                   // false colour temperature, dithered between six bands
          float t=heat<1.5?hv*amp:heat>3.5?amp*exp(-dot(p.xy-rect.xy,p.xy-rect.xy)*.42):heat<2.5?amp*exp(-(gl_FrontFacing?dot(p.yz,p.yz):p.y*p.y)*.75):texture2D(map,vec2((p.z-rect.y)/rect.w,(p.x-rect.x)/rect.z)).r;
          if(heat<2.5||heat>3.5||n.y>.5){ vec3 k=ramp(t+(d-.5)*.12); float lum=dot(c,vec3(.33)); c=mix(c,k*(.55+lum*.6),mixw*(heat>2.5&&heat<3.5?0.:smoothstep(0.,.12,t))); if(heat>2.5&&heat<3.5) c=mix(c,k,amp); }
        }
        gl_FragColor=vec4(c,1.);
      }`
  });
  // see-through skin with thin edge lines
  const ghost = (color, alpha) => new T.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { col: { value: new T.Color(color) }, alpha: { value: alpha }, fade },
    vertexShader: 'varying vec3 n,v; void main(){ vec4 q=modelViewMatrix*vec4(position,1.); n=normalMatrix*normal; v=-q.xyz; gl_Position=projectionMatrix*q; }',
    fragmentShader: `varying vec3 n,v; uniform vec3 col; uniform float alpha,fade;
      void main(){ float rim=length(n)>.1?pow(1.-abs(dot(normalize(n),normalize(v))),3.):0.; gl_FragColor=vec4(col,(alpha+rim*.12)*(1.-fade)); }`
  });

  // ---------- geometry helpers ----------
  const scene = new T.Scene(), M3 = {};
  const model = (id, x = 0, y = 0, z = 0) => { const g = new T.Group(); g.position.set(x, y, z); scene.add(g); M3[id] = g; return g; };
  const add = (g, m, x = 0, y = 0, z = 0, to = scene) => { 
    const o = new T.Mesh(g, m); o.position.set(x, y, z); to.add(o);
    if (m.edge) { const e = new T.EdgesGeometry(g, 28); e.setAttribute('normal', new T.Float32BufferAttribute(new Array(e.attributes.position.count * 3).fill(0), 3)); o.add(new T.LineSegments(e, m.edge)); }
    return o;
  };
  const box = (w, h, d, m, x, y, z, to) => add(new T.BoxGeometry(w, h, d), m, x, y, z, to);
  const cyl = (r, h, m, x, y, z, to, axis = 'y', seg = 12) => { const o = add(new T.CylinderGeometry(r, r, h, seg), m, x, y, z, to); if (axis === 'z') o.rotation.x = Math.PI / 2; if (axis === 'x') o.rotation.z = Math.PI / 2; return o; };
  const tube = (pts, r, m, to, sharp, seg = 6) => {
    const c = new T.CatmullRomCurve3(pts.map(p => V(...p)), false, 'catmullrom', sharp ? 0.05 : 0.5);
    return add(new T.TubeGeometry(c, pts.length * (sharp ? 14 : 8), r, seg), m, 0, 0, 0, to);
  };
  const rod = (p, q, r, m, to) => { const s = V(...p), e = V(...q), o = add(new T.CylinderGeometry(r, r, s.distanceTo(e), 6), m, 0, 0, 0, to); o.position.copy(s).add(e).multiplyScalar(.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), e.sub(s).normalize()); return o; };
  // chamfered skin through sections [x, bottom, top, half width]
  const loft = (secs, m, to) => {
    const ring = ([x, b, t, w]) => { const c = Math.min(w, t - b) * .34; return [[b, w - c], [b + c, w], [t - c, w], [t, w - c], [t, c - w], [t - c, -w], [b + c, -w], [b, c - w]].map(([y, z]) => [x, y, z]); };
    const v = [], tri = (...p) => p.forEach(q => v.push(...q)), R = secs.map(ring), E = R[R.length - 1];
    for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j < 8; j++) { const k = (j + 1) % 8, A = R[i][j], B = R[i][k], C = R[i + 1][k], D = R[i + 1][j]; tri(A, D, C); tri(A, C, B); }
    for (let j = 1; j < 7; j++) { tri(R[0][0], R[0][j], R[0][j + 1]); tri(E[0], E[j + 1], E[j]); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Array(v.length / 3 * 2).fill(0), 2)); g.computeVertexNormals(); return add(g, m, 0, 0, 0, to);
  };
  const solid = v => { const b = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(v, 3)); b.setAttribute('uv', new T.Float32BufferAttribute(new Array(v.length / 3 * 2).fill(0), 2)); b.computeVertexNormals(); return b; };
  // solid between a top line and a bottom line, running from z0 to z1
  const strip = (out, top, bot, z0, z1) => {
    const quad = (a, b, c, d) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i + 1 < top.length; i++) { const [a, b] = [top[i], top[i + 1]], [c, d] = [bot[i], bot[i + 1]], p = (v, z) => [v[0], v[1], z]; quad(p(a, z1), p(b, z1), p(b, z0), p(a, z0)); quad(p(c, z0), p(d, z0), p(d, z1), p(c, z1)); quad(p(c, z1), p(d, z1), p(b, z1), p(a, z1)); quad(p(d, z0), p(c, z0), p(a, z0), p(b, z0)); if (!i) quad(p(c, z0), p(c, z1), p(a, z1), p(a, z0)); if (i === top.length - 2) quad(p(d, z1), p(d, z0), p(b, z0), p(b, z1)); }
    return out;
  };
  // convex outline (anticlockwise) running from z0 to z1
  const slab = (pts, z0, z1) => { const v = []; for (let i = 1; i + 1 < pts.length; i++) { const [a, b, c] = [pts[0], pts[i], pts[i + 1]]; v.push(...a, z1, ...b, z1, ...c, z1, ...a, z0, ...c, z0, ...b, z0); } pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; v.push(...a, z0, ...b, z0, ...b, z1, ...a, z0, ...b, z1, ...a, z1); }); return solid(v); };
  // open ring along x
  const ring = (x, w, r0, r1, m, to) => { const n = 24, v = [], P = (r, a, xx) => [xx, Math.cos(a) * r, Math.sin(a) * r], Q = (a, b, c, d) => v.push(...a, ...c, ...b, ...a, ...d, ...c); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, l = x - w / 2, k = x + w / 2; Q(P(r1, a, l), P(r1, a, k), P(r1, b, k), P(r1, b, l)); Q(P(r0, a, k), P(r0, a, l), P(r0, b, l), P(r0, b, k)); Q(P(r0, a, l), P(r1, a, l), P(r1, b, l), P(r0, b, l)); Q(P(r1, a, k), P(r0, a, k), P(r0, b, k), P(r1, b, k)); } return add(solid(v), m, 0, 0, 0, to); };
  const at = (to, x, y, z) => { const k = new T.Group(); k.position.set(x, y, z); to.add(k); return k; };
  const E = (t, a, b) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); }; // smooth step from a to b
  const many = (g, m, list, to) => { const o = new T.InstancedMesh(g, m, list.length), k = new T.Matrix4(); list.forEach((p, i) => o.setMatrixAt(i, k.makeTranslation(...p))); o.frustumCulled = false; to.add(o); return o; };

  // ---------- battery pack: 6 segments of 96 cells = 144s4p ----------
  // -x end: mounting brackets. +x end: electronics bay with taller walls.
  const bat = model('battery', -5.6, 1.1, 0);
  {
    const M = (c, o) => mat(c, 'battery', o), shell = M('#434e8c', { cap: '#c3cbf2' }), liner = M('#d9cfa8', { cap: '#ffe9a8' }), alu = M('#ccd4f2', { cap: '#f4f6ff' }), P = .19;
    const X = [-2.27, -.67, .93], Z = [-1.2, 1.2], H = 1.8, cells = [], tops = [];
    box(6.3, .1, 4.9, shell, 0, 0, 0, bat);
    [1, -1].forEach(s => { box(4.6, H, .09, shell, -.85, H / 2, s * 2.41, bat); box(1.75, H + .75, .09, shell, 2.3, H / 2 + .37, s * 2.41, bat); box(1.3, .7, .05, liner, 2.4, 2, s * 2.33, bat); box(6.2, .1, .34, shell, -.05, H, s * 2.5, bat); });
    box(.09, H, 4.8, shell, -3.13, H / 2, 0, bat); box(.34, .1, 5.3, shell, -3.2, H, 0, bat); box(.09, H + .75, 4.8, shell, 3.13, H / 2 + .37, 0, bat); box(.05, .7, 4.6, liner, 3.04, 2, 0, bat); box(.09, H - .2, 4.8, shell, 1.78, H / 2 - .1, 0, bat);
    box(4.8, H - .3, .07, shell, -.68, H / 2 - .1, 0, bat); [-1.47, .13].forEach(x => box(.07, H - .3, 4.8, shell, x, H / 2 - .1, 0, bat));
    // mounting brackets along the front edge and the sides
    // U brackets: two side plates on a base plate that sits flush with the bottom of the pack, bolted down through the base
    const bracket = (x, z, turn) => { const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = turn; bat.add(g); [-.36, .36].forEach(k => box(.95, .5, .09, shell, -.47, .2, k, g)); box(.95, .1, .8, M('#6673b8', { cap: '#c3cbf2' }), -.47, 0, 0, g); cyl(.27, .06, M('#98a2cf'), -.52, .08, 0, g, 'y', 12); cyl(.18, .22, M('#ffd166'), -.52, .2, 0, g, 'y', 6); cyl(.1, .75, M('#ffd166'), -.52, -.4, 0, g, 'y', 8); };
    [-1.86, -.62, .62, 1.86].forEach(z => bracket(-3.17, z, 0)); bracket(1.2, 2.45, Math.PI / 2); bracket(1.2, -2.45, -Math.PI / 2);
    // segments
    X.forEach((x, i) => Z.forEach((z, j) => {
      for (let a = 0; a < 8; a++) for (let b = 0; b < 12; b++) { cells.push([x + (a - 3.5) * P, .66, z + (b - 5.5) * P]); tops.push([x + (a - 3.5) * P, 1.24, z + (b - 5.5) * P]); }
      box(1.48, .2, 2.24, M('#2c3569', { cap: '#8f7bd8' }), x, 1.4, z, bat);
      [-.8, .8].forEach(k => { box(.34, .08, .34, M('#d9334a'), x - .45, 1.54, z + k, bat); cyl(.15, .26, M('#ff4d5e', { cap: '#ffc0c6' }), x - .45, 1.66, z + k, bat, 'y', 8); });
      box(.2, .04, .42, M('#eef1ff'), x - .42, 1.52, z, bat); box(.5, .06, .5, M('#4a5596'), x + .35, 1.52, z, bat);
      tube([[x + .5, 1.55, z - .8], [x + .2, 1.8, z - .4], [x - .1, 1.6, z + .1], [x + .3, 1.75, z + .6], [x + .6, 1.6, z + .9]], .045, M('#7d8ad6'), bat);
    }));
    many(new T.CylinderGeometry(.088, .088, 1.1, 8), M('#54c98d', { cap: '#ff9a3d' }), cells, bat); many(new T.CylinderGeometry(.045, .045, .08, 6), M('#e8ecff'), tops, bat);
    // raised aluminium plate on four legs
    box(3, .12, 3.3, alu, -.05, 2.72, 0, bat); [[-1.4, 1], [-1.4, -1], [1.3, 1], [1.3, -1]].forEach(([x, s]) => { box(.24, 1.15, .24, alu, x, 2.1, s * 1.5, bat); box(.36, .12, .36, alu, x, 2.73, s * 1.62, bat); cyl(.07, .1, M('#5b68ad'), x, 2.84, s * 1.62, bat, 'y', 6); });
    // electronics bay
    const pcb = M('#35a868', { cap: '#8fe0b5' }), chip = M('#232a52');
    box(1.15, .07, 4.4, M('#e0b34a', { cap: '#ffe9a8' }), 2.45, 1.75, 0, bat); box(1, .07, 2.1, pcb, 2.45, 1.95, -.95, bat); box(1, .07, 1.7, pcb, 2.4, 2.05, 1.15, bat);
    [[2.2, -1.6], [2.65, -1.5], [2.3, -1], [2.7, -.7], [2.2, -.4]].forEach(([x, z]) => box(.2, .12, .26, chip, x, 2.04, z, bat)); box(.55, .3, .28, chip, 2.5, 2.24, .75, bat); for (let i = 0; i < 6; i++) box(.4, .1, .05, M('#eef1ff'), 2.5, 2.13, 1.1 + i * .11, bat);
    ['#ff5fae', '#ff5fae', '#ff9a3d', '#ff9a3d'].forEach((c, i) => [1, -1].forEach(s => tube([[2.9 - i * .1, 2.05, s * 2], [2.4 - i * .1, 2.35, s * 2.12], [1.7 - i * .08, 2, s * 2.12], [1.3, 1.6, s * 1.95]], .055, M(c), bat)));
  }

  // ---------- inverter: modelled in its own u (long) and v (short) axes ----------
  const inv = model('inverter', -9.9, 3, 0); inv.rotation.y = -Math.PI / 2;
  {
    const M = (c, o) => mat(c, 'inverter', o), shell = M('#434e8c', { cap: '#c3cbf2' }), metal = M('#ccd4f2', { cap: '#eef1ff' }), pcb = M('#2f9d63', { cap: '#8fe0b5' }), pcb2 = M('#3fb877', { cap: '#8fe0b5' });
    const copper = M('#e8925a', { cap: '#ffc79e' }), chip = M('#232a52'), pin = M('#eef1ff'), hv = M('#ff8a2b', { cap: '#ffd166' }), blue = M('#2f63ff', { cap: '#9db6ff' }), bolt = M('#dfe4ff');
    // stepped sheet metal box: main bay, then the distribution bay shifted sideways
    const wall = (w, d, x, z) => { box(w, 1.15, d, shell, x, .57, z, inv); box(w + (w < d ? .12 : 0), .06, d + (w < d ? 0 : .12), shell, x, 1.15, z, inv); };
    box(2.95, .08, 2.2, shell, -.72, .04, 0, inv); box(1.5, .08, 2.3, shell, 1.5, .04, .15, inv);
    wall(.07, 2.2, -2.2, 0); wall(2.95, .07, -.72, -1.1); wall(2.95, .07, -.72, 1.1); wall(.07, .24, .75, 1.2); wall(.07, .16, .75, -1.06); wall(1.5, .07, 1.5, 1.3); wall(1.5, .07, 1.5, -1); wall(.07, 2.3, 2.25, .15);
    [[-2.2, -.9], [-2.2, .1], [-2.2, .9], [-1.2, -1.1], [-.1, -1.1], [-1.5, 1.1], [-.3, 1.1], [1.3, 1.3], [2, 1.3], [1.4, -1], [2.25, -.5], [2.25, .8]].forEach(([u, v]) => cyl(.05, .05, bolt, u, 1.2, v, inv, 'y', 6));
    // capacitors under two boards, four studs on each
    [-1.5, -.1].forEach(u => {
      [-.35, .35].forEach(k => cyl(.3, .62, M('#5b6cd9', { cap: '#ffd166' }), u + k, .42, -.62, inv, 'y', 12));
      box(1.34, .06, .82, pcb, u, .78, -.62, inv); [-.52, -.18, .18, .52].forEach(k => { cyl(.09, .04, bolt, u + k, .83, -.66, inv, 'y', 8); cyl(.045, .24, bolt, u + k, .92, -.66, inv, 'y', 6); });
      box(.12, .05, .16, M('#eef1ff'), u - .1, .83, -.36, inv); [-.16, .16].forEach(k => box(.18, .07, .34, copper, u + .1 + k, .84, -.2, inv));
    });
    [-.9, -.45].forEach(v => { box(.34, .07, .15, copper, -.8, .86, v, inv); box(.34, .07, .15, copper, .72, .86, v, inv); });
    // cold plates, IGBT modules and the boards on top of them
    [-1.42, -.12].forEach((u, i) => {
      box(1.24, .4, .98, metal, u, .3, .22, inv);
      // coolant runs in nested U-shaped channels between the fins
      [.1, .23, .36].forEach(R => { const p = [[.6, -R]]; for (let k = 0; k <= 8; k++) { const a = -Math.PI / 2 - Math.PI * k / 8; p.push([-.2 + Math.cos(a) * R, Math.sin(a) * R]); } p.push([.6, R]); tube(p.map(([a, b]) => [u + a, .34, .22 + b]), .043, M('#fff', { flow: 1 }), inv, false, 6); });
      box(1.06, .2, .66, M('#eef1ff', { cap: '#ff5fae' }), u, .6, .22, inv);
      [-.32, 0, .32].forEach(k => { box(.2, .1, .2, metal, u + k, .62, .63, inv); cyl(.045, .06, bolt, u + k, .7, .64, inv, 'y', 6); }); [-.16, .16].forEach(k => box(.18, .1, .16, metal, u + .1 + k, .62, -.18, inv));
      box(1.2, .05, .56, pcb2, u, .82, .22, inv);
      if (i) { box(1.02, .05, .52, M('#d8344c', { cap: '#ffb0ba' }), u - .02, .94, .2, inv); box(.2, .05, .2, chip, u + .06, .99, .2, inv); box(.14, .05, .22, chip, u - .32, .99, .12, inv); [-.03, .43].forEach(v => box(.8, .05, .04, pin, u, .99, v, inv)); }
      else { [[-.35, .1], [-.1, .3], [.2, .12], [.4, .32]].forEach(([a, v]) => box(.12, .06, .12, chip, u + a, .88, v, inv)); [0, .44].forEach(v => box(.7, .06, .04, pin, u, .88, v, inv)); }
      // current sensors, phase output connector, coolant fittings
      [-.26, .16].forEach(k => { const t = add(new T.TorusGeometry(.13, .055, 6, 10), blue, u + k, .36, .9, inv); t.rotation.y = .25; box(.3, .12, .12, blue, u + k, .14, .9, inv); });
      cyl(.2, .34, hv, u + .05, .62, 1.28, inv, 'z', 10); cyl(.13, .2, M('#ffb978'), u + .05, .62, 1.5, inv, 'z', 10); [-.32, -.48].forEach(k => cyl(.055, .3, bolt, u + k, .5, 1.24, inv, 'z', 6));
    });
    // HV distribution board, with the slot, resistor grid and connectors
    box(.34, .06, 1.95, pcb, .98, .66, .1, inv); box(1.02, .06, 1.35, pcb2, 1.66, .66, -.02, inv); box(.1, .02, 1, chip, 1.1, .7, .1, inv);
    for (let a = 0; a < 5; a++) for (let b = 0; b < 4; b++) box(.09, .05, .1, a + b & 1 ? pin : M('#aab3dc'), 1.42 + a * .12, .71, .12 + b * .13, inv);
    for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) box(.1, .08, .12, M('#ffe9a8'), 1.36 + a * .14, .73, -.4 + b * .2, inv);
    [1.32, 1.86].forEach(u => { box(.22, .1, .26, metal, u, .72, .86, inv); cyl(.06, .12, bolt, u, .82, .86, inv, 'y', 6); box(.16, .16, .22, chip, u, .72, 1.12, inv); }); [-.1, .16].forEach(v => box(.24, .06, .14, copper, 2.08, .72, v, inv));
    box(1.12, .72, .3, hv, 1.55, .62, 1.5, inv); box(.86, .52, .3, M('#ff9f4d'), 1.55, .62, 1.78, inv); cyl(.3, .3, M('#5b68ad'), 1.6, .62, -1.18, inv, 'z', 12); box(.3, .2, .24, chip, 1.6, .74, -.78, inv);
  }

  // ---------- full vehicle harness, front to back, in four quadrants ----------
  // each entry: colour, then the runs as lists of points. +z is the car's right side.
  {
    const loom = model('harness');
    const M = (c, g = 0) => mat(c, 'none', { glow: g }), body = M('#5b68ad'), latch = M('#8b96de'), pins = M('#ffd166'), tag = M('#ffe45c', .5);
    const plugAt = (p, from, k = 1) => { const g = new T.Group(); g.position.set(...p); g.quaternion.setFromUnitVectors(V(1, 0, 0), V(...p).sub(V(...from)).normalize()); loom.add(g); box(.75 * k, .5 * k, .62 * k, body, .2, 0, 0, g); box(.2 * k, .62 * k, .74 * k, latch, 0, 0, 0, g); box(.4 * k, .12 * k, .26 * k, latch, .25, .3 * k, 0, g); box(.1, .3 * k, .42 * k, pins, .58 * k + .04, 0, 0, g); };
    const front = s => [[3.6, 1.5, s * 2.1], [6, 1.5, s * 1.8], [9, 1.7, s * 1.25], [11.4, 1.8, s * .8], [12.4, 1.8, s * .6]];
    const back = s => [[3, 1.5, s * 2.1], [1, 1.5, s * 2.5], [-1.4, 2.4, s * 2.6], [-2.9, 3.9, s * 2.5], [-5.4, 4, s * 2.4], [-8.2, 3.9, s * 2.4], [-10.6, 3.5, s * 2.3]];
    const Q = [
      ['#4fdcf7', [front(1), [[7.4, 1.6, 1.55], [8, 2, 2.8], [8, 2.4, 4]], [[5, 1.5, 1.95], [4.6, 2.8, 1.6], [3.8, 4, 1], [3.1, 4.5, .5]], [[9.6, 1.75, 1.15], [10.2, 2.3, .9], [10.6, 2.9, .7]], [[11, 1.8, .85], [11.8, 1.3, 1.4], [12.6, 1.1, 1.6]]]],
      ['#ff5fae', [front(-1), [[7.4, 1.6, -1.55], [8, 2, -2.8], [8, 2.4, -4]], [[5, 1.5, -1.95], [4.6, 2.6, -1.7], [3.8, 3.7, -1.4], [3.1, 4.1, -1]], [[9.2, 1.7, -1.2], [9.8, 1.3, -.4], [10.4, 1.2, .1]], [[11, 1.8, -.85], [11.8, 1.3, -1.4], [12.6, 1.1, -1.6]]]],
      ['#ffd166', [back(1), [[-8.2, 3.9, 2.4], [-8.9, 3.2, 3.1], [-9, 2.5, 4]], [[-2.9, 3.9, 2.5], [-2.8, 5.2, 2.3], [-2.7, 6.5, 1.9]], [[-1.4, 2.4, 2.6], [-.6, 2.6, 3], [.3, 2.4, 3.4]], [[-9.8, 3.65, 2.33], [-11.2, 4.4, 1.4], [-12.6, 6, 1]]]],
      ['#54c98d', [back(-1), [[-8.2, 3.9, -2.4], [-8.9, 3.2, -3.1], [-9, 2.5, -4]], [[-2.9, 3.9, -2.5], [-2.8, 5, -2.3], [-2.7, 5.9, -2.1]], [[-1.4, 2.4, -2.6], [-.6, 2.6, -3], [.3, 2.4, -3.4]], [[-6.8, 3.95, -2.4], [-7.2, 2.6, -1.6], [-7.6, 1.9, -.9]]]]
    ];
    Q.forEach(([c, runs]) => {
      const main = M(c, .25);
      runs.forEach((p, i) => { tube(p, i ? .17 : .27, main, loom, false, 8); plugAt(p[p.length - 1], p[p.length - 2], i ? 1.15 : 1.45); if (!i) p.slice(1, -1).forEach((q, j) => { if (j % 2 === 0) { box(.62, .6, .08, tag, q[0], q[1] + .6, q[2], loom); } cyl(.36, .34, M('#8b96de'), q[0], q[1], q[2], loom, 'x', 8); }); });
    });
    [1, -1].forEach(s => { box(1.3, .8, .95, body, 3.3, 1.5, s * 2.1, loom); box(.3, .98, 1.12, latch, 3.3, 1.5, s * 2.1, loom); }); // inline connectors
    const link = M('#aab3dc', .2); tube([[11.4, 1.8, .8], [11.9, 1.7, 0], [11.4, 1.8, -.8]], .17, link, loom); tube([[-1.4, 2.4, 2.6], [-1.9, 1.3, 1.6], [-1.9, 1.1, 0], [-1.9, 1.3, -1.6], [-1.4, 2.4, -2.6]], .17, link, loom);
  }

  // six power resistors with their leads and supply, on a plate whose top is at y = .25
  const heaters = (g, hx, hz, hot) => {
    const M = (c, o) => mat(c, 'none', o), alu = M('#ccd4f2'), dark = M('#232a52');
    [-.3, 0, .3].forEach(u => [-.23, .23].forEach(v => {
      const x = u * hx * 2, z = v * hz * 2; box(.9, .34, .56, M('#d9a441', { heat: 1, h: .92, amp: hot, mixw: .75 }), x, .42, z, g); box(1.16, .1, .4, M('#e8c777'), x, .3, z, g);
      [-1, 1].forEach(s => { cyl(.05, .12, dark, x + s * .52, .38, z, g, 'y', 6); rod([x + s * .45, .45, z], [x + s * .62, .45, z], .06, alu, g); });
      tube([[x + .62, .45, z], [x + .72, .75, z + .1], [x + .45, 1.25, z * .6], [x * .5, 1.75, z * .2 - .3], [0, 2, -1.2], [-.2, 1.7, -2.4], [-.2, .9, -3]], .035, M(v > 0 ? '#ff4d5e' : '#39437f', { glow: .4 }), g);
    }));
    box(1.7, .8, .9, M('#5b68ad'), -.2, .1, -3.4, g); box(.8, .3, .05, M('#4fdcf7', { glow: 1 }), -.35, .2, -2.93, g);
  };
  // ---------- cold plate on its own under thermal test ----------
  {
    const g = model('cptest'), M = (c, o) => mat(c, 'none', o), alu = M('#ccd4f2'), dark = M('#232a52'), P = makePlate(), hx = 2.6, hz = 1.53;
    const data = new Uint8Array(P.NX * P.NZ * 4), map = new T.DataTexture(data, P.NZ, P.NX, T.RGBAFormat); map.needsUpdate = true;
    box(hx * 2, .5, hz * 2, M('#ccd4f2', { heat: 3, amp: { value: 1 }, map: { value: map }, rect: [-hx, -hz, hx * 2, hz * 2] }), 0, 0, 0, g);
    box(hx * 2 + .12, .14, hz * 2 + .12, alu, 0, -.3, 0, g);
    const hot = { value: 0 }; heaters(g, hx, hz, hot);
    // water in and out at the same end, with thermocouples on both hoses
    [-1, 1].forEach(s => { const z = s * .72, c = s < 0 ? 0 : 1; cyl(.2, .5, alu, hx + .2, 0, z, g, 'x', 10); tube([[hx + .4, 0, z], [hx + 1.1, 0, z], [hx + 1.7, -.2, z * 1.3], [hx + 2.4, -.7, z * 1.9]], .2, M('#fff', { flow: c ? 3 : 2 }), g, false, 8); box(.2, .2, .2, M('#ffe45c', { glow: 1 }), hx + 1, .28, z, g); tube([[hx + 1, .3, z], [hx + .9, .9, z * .6], [hx - .2, 1.7, -1.2], [.6, 1.5, -2.6], [.3, .5, -3.2]], .03, M('#ffe45c', { glow: 1 }), g); });
    [[-2, .9], [-.8, 0], [.8, 0], [2, -.9]].forEach(([x, z]) => box(.13, .1, .13, M('#eef1ff', { glow: 1 }), x, .3, z, g));
    let peak = .298, clock = 0;
    loops.cptest = (t, dt) => {
      clock = (clock + dt) % 14; const on = clock < 9; P.step(dt * .05, on ? 1 : 0); let m = 0;
      for (let k = 0; k < P.T.length; k++) { const v = P.T[k] / peak; if (v > m) m = v; data[k * 4] = Math.min(255, v * 255); data[k * 4 + 3] = 255; }
      map.needsUpdate = true; hot.value = m; return on ? (m < .93 ? 'Heaters on, plate warming' : 'Steady state') : 'Heaters off, cooling';
    };
    loops.cptest.restart = () => { clock = 0; P.T.fill(0); };
    loops.cptest.settle = () => { P.step(.5, 1); clock = 8; };
  }

  // ---------- offset strip fin die, from the CAD model: 10 mm = 1 unit ----------
  {
    const g = model('findie'), M = (c, o) => mat(c, 'findie', o), S = .6, ROWS = 19, D = 2.1, h = .25, q = h * Math.tan(6 * Math.PI / 180), SLOTS = [-3, -2, -1, 0, 1, 2, 3].map((c, i) => [c, i]), // [position, bar number], pressed from left to right
     
      MID = 2, W = ROWS * S, L = -6.4, R = 5.5;
    const orange = M('#e8a33d', { cap: '#ffc56b' }), steel = M('#aab3dc', { cap: '#eef1ff' }), teal = M('#4fb3b0', { cap: '#9fe6e2' }), cream = [M('#f4d58d', { cap: '#ffe9b5' }), M('#e6bf6a', { cap: '#fbdc97' })], alu = M('#c3cdf0', { cap: '#f4f6ff', glow: .25 });
    const zOf = r => [W / 2 - (r + 1) * S, W / 2 - r * S], off = r => (r % 2 ? 1 : -1) * .125;
    let v = [];
    for (let r = 0; r < ROWS; r++) { const top = [[L, 2.24]]; SLOTS.forEach(([c]) => { const x = c + off(r); top.push([x - .295, 2.24], [x - .245, 1.72], [x + .245, 1.72], [x + .295, 2.24]); }); top.push([R, 2.24]); strip(v, top, top.map(p => [p[0], .6]), zOf(r)[0], zOf(r)[1] - .03); }
    add(solid(v), orange, 0, 0, 0, g);
    [1, -1].forEach(s => { box(R - L, 1.8, 3, orange, (L + R) / 2, 1.5, s * (5.15 + D), g); const w = s > 0 ? .53 : .43; for (let i = 0; i <= 7; i++) { const a = i ? i - 4 + w / 2 : -4, b = i < 7 ? i - 3 - w / 2 : 4; box(b - a, .95, 1.38, orange, (a + b) / 2, 2.85, s * (4.33 + D), g); } });
    box(13.6, .6, 15 + 2 * D, steel, -.45, .3, 0, g);
    const PIN = [[-4.7, 5.9 + D], [4.6, -5.9 - D]]; PIN.forEach(([x, z]) => cyl(.5, 9.4, steel, x, 5.2, z, g, 'y', 14));
    [[-5.5, -2.4], [-5.5, 2.9]].forEach(([x, z]) => cyl(.2, .5, steel, x, 2.4, z, g, 'y', 8));
    // tooth bars, one per wave
    const bars = SLOTS.map(([c]) => {
      const b = new T.Group(); b.position.set(c, MID, 0); g.add(b); box(.94, 1.3, 7.1 + 2 * D, cream[(c + 4) % 2], 0, .95, 0, b);
      [1, -1].forEach(s => box(s > 0 ? .5 : .4, 1.2, 1.9, cream[(c + 4) % 2], 0, 1, s * (4.4 + D), b));
      for (let r = 0; r < ROWS; r++) { const [a, z] = zOf(r), t = [[off(r) - .26, .31], [off(r) - .205, -.235], [off(r) + .205, -.235], [off(r) + .26, .31]]; add(solid(strip([], [[t[0][0], .32], [t[3][0], .32]], [[t[1][0], t[1][1]], [t[2][0], t[2][1]]], a + .03, z - .03)), cream[(c + 4) % 2], 0, 0, 0, b); }
      return b;
    });
    // punch plate on its two guide bearings
    const punch = new T.Group(); g.add(punch); box(12.6, 1.3, 14.4 + 2 * D, teal, -.3, .65, 0, punch); PIN.forEach(([x, z]) => { cyl(.95, .5, steel, x, 1.5, z, punch, 'y', 14); }); cyl(1.7, .9, M('#d9334a', { cap: '#ffb0ba' }), 0, 1.75, 0, punch, 'y', 18); [[-4.7, -4.4 - D], [4.6, 4.4 + D]].forEach(([x, z]) => { cyl(.28, .8, M('#2c3569'), x, 1.7, z, punch, 'y', 10); });
    // forming shoe: pushes one bar down while its spring pad holds the bar before it. Origin on the pressed bar's top
    const shoe = new T.Group(), pad = new T.Group(), red = M('#d9503a', { cap: '#ffb3a1' }), ember = M('#ff9a4d', { cap: '#ffd0a6' }), LONG = 14.2; g.add(shoe); shoe.add(pad);
    [[-2.725, .87, 3.2], [.725, .87, 3.2], [-1.88, .82, 1.3], [-.12, .82, 1.3]].forEach(([x, w, y]) => box(w, y, LONG, red, x, y / 2, 0, shoe)); box(2.58, 1.9, 1, red, -1, 2.25, 6.6 - LONG, shoe);
    box(4.32, .7, LONG, ember, -1, 3.55, 0, shoe); cyl(1.25, 9, steel, -1, 8.4, 0, shoe, 'y', 16);
    box(.86, 1.88, 10.8, ember, -1, .94, 0, pad); box(2.4, .4, 10.8, ember, -1, 2.08, 0, pad);
    const coil = Array.from({ length: 25 }, (_, k) => { const a = k / 24 * Math.PI * 6; return [Math.cos(a) * .36, k / 24, Math.sin(a) * .36]; }), springs = [4.8, 3.7, 2.6].flatMap(z => [-1.6, -.4].map(x => { const k = new T.Group(); k.position.set(x, 0, z); shoe.add(k); tube(coil, .09, M('#eef1ff'), k, false, 5); return k; }));
    // the foil is rebuilt every frame from how deep each wave has been pressed
    const foil = new T.Mesh(new T.BufferGeometry(), alu); foil.frustumCulled = false; g.add(foil);
    const shape = depth => { const out = []; for (let r = 0; r < ROWS; r++) { const top = [[L + .1, h]]; SLOTS.forEach(([c, i]) => { const x = c + off(r), y = h - 2 * h * depth[i], k = q * depth[i], w = .25; top.push([x - w - k, h], [x - w + k + .001, y], [x + w - k - .001, y], [x + w + k, h]); }); top.push([R + .6, h]); strip(out, top, top.map(p => [p[0], p[1] - .07]), zOf(r)[0] + .012, zOf(r)[1] - .012); } foil.geometry.dispose(); foil.geometry = solid(out); };
    const CYCLE = 18, STEP = 1.05; let clock = 0;
    const pose = t0 => {
      // the shoe presses the seven bars one by one from .6 s; then the punch plate drives them all home, the press opens and the fin lifts out
      const n = Math.max(0, Math.min(6, Math.floor((t0 - .6) / STEP))), u = Math.min(1, Math.max(0, (t0 - .6 - n * STEP) / STEP)), up = (n ? E(u, 0, .22) : 1) * (1 - E(u, .45, .85)) * 2.5, away = E(t0, 8, 8.7), t = t0 - 3;
      const down = E(t, 5.2, 7) * (1 - E(t, 8, 9.4)), out = E(t, 9, 10.2), show = E(t, 10.2, 11.4) * (1 - E(t, 14.4, 15)), press = t < 7.6 ? E(t, 6.4, 7) : 1, depth = [];
      bars.forEach((b, i) => {
        const lift = (i < n ? 0 : i > n ? 2.5 : up) + .16 * (1 - press), slide = i < n ? 1 : i > n ? 0 : E(u, .12, .42);
        b.visible = slide > .02; b.position.z = -15 * (1 - slide); b.position.y = MID + (t < 9 ? lift : out * 3.6); depth[i] = i > n ? 0 : t < 9 ? Math.min(1, Math.max(0, 1 - lift / (2 * h))) : 1;
      });
      // the pad hangs .56 below the shoe until it meets the last bar, then the springs squeeze
      const px = n ? SLOTS[n - 1][0] + E(u, .1, .42) : -3, hang = Math.max(-.56, -up); shoe.position.set(px, MID + 1.6 + .16 + up + away * 13, 0); shoe.visible = away < .98; pad.position.y = hang; springs.forEach(k => { k.position.y = 2.28 + hang; k.scale.y = .92 - hang; });
      spots.shoe = () => t0 < 8.1 ? [px + .9, shoe.position.y + 2.2, 5.3] : null; spots.punch = () => t0 > 8.9 ? [3.8, punch.position.y + .7, 5.3] : null; spots.foil = () => foil.position.y + h; spots.bar = () => { const b = bars[Math.min(n, 2)]; return b.visible && [b.position.x, b.position.y + .9, 5]; };
      punch.position.y = 3.62 + (1 - down) * (t < 7.5 ? 13 : 4.2) + (t > 5 && t < 8 ? .16 * (1 - press) * down : 0) + out * .4; punch.visible = t > 5; shape(t > 14.7 ? depth.map(() => 0) : depth); foil.position.y = MID + show * 1.7;
      return t0 < .6 ? 'Flat aluminum sheet' : t0 < 8 ? 'Shoe presses one wave at a time' : t < 8 ? 'Punch plate presses them home' : t < 10.2 ? 'Press opens' : 'Full-length fins, one stamped part';
    };
    loops.findie = (t, dt) => pose(clock = (clock + dt) % CYCLE); loops.findie.restart = () => { clock = 0; }; loops.findie.settle = () => { clock = 15.5; };
  }

  // ---------- Inverter V2 tooling: the same press and foil make any surface, one quick hit each ----------
  {
    const g = model('v2geo'), M = (c, o) => mat(c, 'none', o), alu = M('#c3cdf0', { glow: .1 }), orange = M('#e8a33d'), teal = M('#4fb3b0'), steel = M('#aab3dc');
    box(16.4, .5, 17, steel, 0, -.55, 0, g); [[-7.8, -8.1], [7.8, -8.1], [-7.8, 8.1], [7.8, 8.1]].forEach(([x, z]) => cyl(.3, .3, M('#5b68ad'), x, -.2, z, g, 'y', 8));
    // height of the stamped surface, 0 to 1
    const cl = v => Math.min(1, Math.max(0, v)), fold = x => cl(1.1 - Math.abs(((x % 1) + 1) % 1 - .5) * 4.4);
    const DESIGNS = [(x, z) => fold(x + (Math.floor((z + 9) / .6) % 2 ? .25 : 0)), (x, z) => { const row = Math.round(z / .75), a = x - .5 * (row & 1), u = a - Math.round(a), v = z - row * .75; return Math.sqrt(cl(1 - (u * u + v * v) / .105)); }, x => fold(x), (x, z) => fold(x + .32 * Math.sin(z * 1.75))];
    const SPOT = [[-3.95, -4.1], [3.95, -4.1], [-3.95, 4.1], [3.95, 4.1]], NX = 88, NZ = 70, SX = 6.6, SZ = 7.2;
    const sheets = DESIGNS.map((f, n) => {
      const v = [], P = (i, j) => { const x = (i / NX - .5) * SX, z = (j / NZ - .5) * SZ, edge = Math.abs(x) > 3.05 || Math.abs(z) > 3.4; return [x, edge ? 0 : f(x, z + .001) * .5, z]; };
      for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); v.push(...a, ...d, ...c, ...a, ...c, ...b); }
      const [x, z] = SPOT[n]; box(7.1, .5, 7.7, orange, x, -.05, z, g); const geo = solid(v), nn = geo.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setY(i, nn.getY(i) * .3); // steeper shading, so shallow relief still reads
      return add(geo, alu, x, .24, z, g);
    }), blanks = SPOT.map(([x, z]) => box(SX, .05, SZ, alu, x, .24, z, g));
    const punch = new T.Group(); g.add(punch); box(6.9, 1, 7.5, teal, 0, .5, 0, punch); box(6.3, .16, 6.9, M('#9fe6e2'), 0, -.04, 0, punch); cyl(1.1, .8, M('#d9334a'), 0, 1.35, 0, punch, 'y', 16); cyl(.5, 5, steel, 0, 4, 0, punch, 'y', 12);
    let clock = 0; const STEP = 1.55, hit = n => .75 + n * STEP, NAMES = ['offset strips', 'dimples', 'straight channels', 'wavy channels'];
    loops.v2geo = (t, dt) => {
      clock += dt; const n = Math.min(3, Math.max(0, Math.floor((clock - .75 + .8) / STEP))), prev = SPOT[Math.max(0, n - 1)], to = SPOT[n], move = n ? E(clock, hit(n) - .8, hit(n) - .3) : 1, gone = E(clock, 6.3, 7.2);
      const press = E(clock, hit(n) - .28, hit(n)) * (1 - E(clock, hit(n) + .12, hit(n) + .5)); punch.position.set(prev[0] + (to[0] - prev[0]) * move, .7 + (1 - press) * 2.9 + gone * 14, prev[1] + (to[1] - prev[1]) * move);
      sheets.forEach((s, i) => { const done = clock > hit(i) - .06; s.visible = done; blanks[i].visible = !done; s.scale.y = Math.max(.3, E(clock, hit(i) - .12, hit(i))); s.position.y = .24 + E(clock, 6.7, 7.8) * 1.1; });
      return clock > 6.4 ? 'New design, same press and test' : 'Quick stamp: ' + NAMES[n];
    };
    loops.v2geo.restart = () => { clock = 0; }; loops.v2geo.settle = () => { clock = 9; };
    const after = i => () => clock > hit(i) + .15 ? [SPOT[i][0], sheets[i].position.y + .4, SPOT[i][1]] : null;
    spots.geo = { geo0: after(0), geo1: after(1), geo2: after(2), geo3: after(3) };
  }

  // ---------- Inverter V2 cold plate, from the CAD model: 10 mm = 1 unit. It assembles, turns over and goes on test ----------
  {
    const g = model('v2plate'), M = (c, o) => mat(c, 'none', o), alu = M('#c3cdf0'), alu2 = M('#aab6e0'), fin = M('#dfe6ff', { glow: .15 }), brass = M('#d9b44a'), petg = M('#4f94c4'), P = makePlate(44, 26, { straight: true }), amp = { value: 0 }, hot = { value: 0 };
    const data = new Uint8Array(P.NX * P.NZ * 4), map = new T.DataTexture(data, P.NZ, P.NX, T.RGBAFormat), all = new T.Group(); g.add(all);
    // both halves are the same pressed pan with a flat flange
    const pan = (m, floor) => { const k = new T.Group(); all.add(k); box(11.8, .14, 6.8, floor, 0, .07, 0, k); [1, -1].forEach(s => { box(11.8, .36, .14, m, 0, .2, s * 3.33, k); box(.14, .36, 6.8, m, s * 5.83, .2, 0, k); box(13, .13, .66, m, 0, .33, s * 3.67, k); box(.66, .13, 8, m, s * 6.17, .33, 0, k); }); return k; };
    const floor = M('#aab6e0', { heat: 3, amp, map: { value: map }, rect: [6.5, -4, -13, 8] }); pan(alu2, floor); const lid = pan(alu, alu); lid.rotation.x = Math.PI;
    // one stamping over the whole floor: seven waves across, nineteen offset strips from end to end
    const v = [], h = .25; for (let r = 0; r < 19; r++) { const top = [[-3.23, h]]; for (let c = -3; c <= 3; c++) { const x = c * .93 + (r % 2 ? .125 : -.125); top.push([x - .276, h], [x - .224, -h], [x + .224, -h], [x + .276, h]); } top.push([3.23, h]); strip(v, top, top.map(p => [p[0], p[1] - .06]), -5.7 + r * .6 + .02, -5.1 + r * .6 - .02); }
    const fins = add(solid(v), fin, 0, 0, 0, all); fins.rotation.y = Math.PI / 2;
    // one port at each end: water in at -x, out at +x
    const ports = new T.Group(), elbow = new T.Group(), ENDS = [-1, 1], PX = 4.7; all.add(ports, elbow);
    ENDS.forEach(s => {
      box(2.9, .95, 4.6, brass, s * PX, .47, 0, ports); cyl(1.2, .06, M('#2b3263'), s * PX, .96, 0, ports, 'y', 16);
      box(2.9, .75, 4.6, petg, s * PX, .4, 0, elbow); tube([[PX, .6], [PX, 1.8], [PX + .4, 2.5], [PX + 1.3, 2.7], [PX + 2.8, 2.7]].map(([x, y]) => [s * x, y, 0]), 1.05, petg, elbow, false, 12);
      cyl(.95, 2.4, petg, s * (PX + 3.8), 2.7, 0, elbow, 'x', 12); [3.4, 4.1, 4.7].forEach(x => cyl(1.07, .2, petg, s * (PX + x), 2.7, 0, elbow, 'x', 12)); [-1, 1].forEach(a => [-1, 1].forEach(b => cyl(.26, .3, M('#eef1ff'), s * PX + a * 1.1, .9, b * 1.85, elbow, 'y', 6)));
    });
    // hoses push over the barbs and are clamped; hoses, heaters and supply appear once the plate is on test, with the heat face up
    const test = new T.Group(); g.add(test); ENDS.forEach(s => { const y = -4.46; cyl(1.34, .34, M('#eef1ff'), s * 8.45, y, 0, test, 'x', 14); tube([[7.85, 0], [8.7, 0], [9.7, 0], [10.7, 0], [11.9, -.15], [13.5, -.7], [15.1, -1.6]].map(([x, d]) => [s * x, y + d, 0]), 1.2, M('#fff', { flow: s < 0 ? 2 : 3 }), test, false, 12); });
    const rig = new T.Group(); test.add(rig); rig.scale.setScalar(2.15); heaters(rig, 2.9, 1.75, hot);
    // the IGBT module that replaces the resistors: metal base, white housing, power tabs on both long sides, gate pins
    const igbt = new T.Group(); test.add(igbt); const tab = M('#e8925a'), white = M('#eef1ff'), nickel = M('#aab3dc'), ink = M('#232a52');
    box(10.4, .4, 6.2, nickel, 0, .2, 0, igbt); box(9.6, 1.2, 4.9, white, 0, 1, 0, igbt); box(8, .1, 2.5, M('#cfd7f5'), 0, 1.64, 0, igbt); box(2.6, .06, 1.1, ink, 0, 1.71, 0, igbt);
    [-3.1, 0, 3.1].forEach(x => { box(1.7, .22, 1.3, tab, x, 1.5, 2.75, igbt); cyl(.36, .3, nickel, x, 1.72, 2.8, igbt, 'y', 6); }); [-3.6, -1.3, 1.3, 3.6].forEach(x => { box(1.4, .22, 1.3, tab, x, 1.5, -2.75, igbt); cyl(.32, .3, nickel, x, 1.72, -2.8, igbt, 'y', 6); });
    [-1.75, 1.75].forEach(z => { for (let i = 0; i < 9; i++) if (i % 3) box(.14, .8, .14, ink, (i - 4) * .95, 2, z, igbt); }); [[-4.85, -2.75], [4.85, -2.75], [-4.85, 2.75], [4.85, 2.75]].forEach(([x, z]) => cyl(.27, .3, ink, x, .5, z, igbt, 'y', 6));
    const LIFT = .6, END = 27; let clock = 0; spots.compare = () => clock > 8.6 && clock < 17.6;
    const pose = t => {
      const drop = (o, a, b, home, from) => { const k = E(t, a, b); o.position.y = home + (1 - k) * from; o.visible = k > .01; return k; };
      drop(fins, .5, 1.9, .42, 4); drop(lid, 2.4, 3.6, .8, 4.6); drop(ports, 3.4, 4.4, .8, 4.4); drop(elbow, 4.2, 5.2, 1.76, 4.6);
      const turn = E(t, 5.4, 7), on = E(t, 7, 8); all.rotation.x = turn * Math.PI; all.position.y = LIFT + Math.sin(turn * Math.PI) * 3.6 + turn * .2; test.visible = on > .01; test.position.y = LIFT + .2; const off = E(t, 17.8, 19.6), set = E(t, 19.4, 21.4); rig.position.y = -.5 + (1 - on) * 3.5 + off * 22; rig.visible = off < .99; igbt.position.y = .06 + (1 - set) * 13; igbt.visible = set > .01; amp.value = E(t, 7.2, 8.2);
      return { on, turn };
    };
    const shown = (a, b, at) => () => clock >= a && clock < b ? at() : null;
    spots.v2 = { v2fin: shown(.8, 3.2, () => [1, fins.position.y + LIFT + .3, 1.6]), v2lid: shown(2.6, 5.4, () => [1, lid.position.y + LIFT + .1, -1.6]), v2port: shown(4.5, 5.6, () => [-PX, elbow.position.y + LIFT + 1.2, .6]), v2igbt: shown(21, 99, () => [4.2, 2.4, 1.6]), v2res: shown(8, 17.8, () => [3.7, 1.7, 1.7]), v2psu: shown(8, 17.8, () => [-.3, 1.4, -7]), v2in: shown(8, 99, () => [-10.2, -2.5, .4]), v2out: shown(8, 99, () => [10.2, -2.5, .4]) };
    loops.v2plate = (t, dt) => {
      clock = Math.min(END, clock + dt); pose(clock); const heat = clock > 8.2 && clock < 16; P.step(clock > 8.2 ? dt * .055 : 0, heat ? 1 : 0); let m = 0;
      for (let k = 0; k < P.T.length; k++) { const v = P.T[k] / .29; if (v > m) m = v; data[k * 4] = Math.min(255, v * 255); data[k * 4 + 3] = 255; } map.needsUpdate = true; hot.value = m;
      return clock < 2.6 ? 'Stamped part goes into the pan' : clock < 4.4 ? 'Lid and ports close it' : clock < 5.4 ? 'Inlet and outlet at opposite ends' : clock < 8.2 ? 'Heat face turned up for testing' : heat ? (m < .93 ? 'Heaters on, plate warming' : 'Steady state') : clock < 17.8 ? 'Heaters off, cooling' : clock < 19.6 ? 'Test done, resistors come off' : 'IGBT module goes on the cold plate';
    };
    loops.v2plate.restart = () => { clock = 0; P.T.fill(0); }; loops.v2plate.settle = () => { P.step(.5, 1); clock = 14; };
  }

  // ---------- Thermal R&D: a moulded coolant manifold bolted straight to a refrigerant compressor ----------
  {
    const g = model('thermal'), M = (c, o) => mat(c, 'none', o), cast = M('#c3cbec'), cast2 = M('#9aa4d2'), white = M('#f4f3ea'), white2 = M('#d9d8cc'), black = M('#2b3263'), black2 = M('#1f2550'), bolt = M('#eef1ff');
    box(11, .3, 7.4, M('#4a5596'), .2, -2.15, 0, g); box(10.7, .06, 7.1, M('#6673b8'), .2, -1.98, 0, g);
    // compressor: smooth motor barrel, bolted end cover, and a flat flange cast into its back
    cyl(1.4, 3.6, cast, -.7, -.35, 1.15, g, 'x', 20); cyl(1.62, .28, cast2, -2.55, -.35, 1.15, g, 'x', 20); cyl(1.55, .75, cast, -3.05, -.35, 1.15, g, 'x', 10); cyl(1.15, .5, cast2, -3.6, -.35, 1.15, g, 'x', 10); cyl(.6, .3, cast, -3.95, -.35, 1.15, g, 'x', 12); cyl(1.5, .28, cast2, 1.2, -.35, 1.15, g, 'x', 20); cyl(1.2, .5, cast, 1.55, -.35, 1.15, g, 'x', 16);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + .2; cyl(.12, .5, bolt, -2.5, -.35 + Math.sin(a) * 1.52, 1.15 + Math.cos(a) * 1.52, g, 'x', 6); if (i % 2) cyl(.12, .4, bolt, 1.2, -.35 + Math.sin(a) * 1.42, 1.15 + Math.cos(a) * 1.42, g, 'x', 6); }
    box(4, 1.7, 1.3, cast, -.7, -.1, .3, g); box(4.6, 2.3, .22, cast2, -.7, -.15, -.3, g); [-2.75, -.7, 1.35].forEach(x => [-1.1, .8].forEach(y => cyl(.14, .24, bolt, x, y, -.16, g, 'z', 6))); [-1.6, .2].forEach(x => box(.16, .5, 1.7, cast2, x, .85, .55, g));
    [-2.9, 1.1].forEach(x => { box(.5, .5, 1.6, cast2, x, -1.75, 1.15, g); });
    // the manifold: one long moulded box along the whole back of the compressor
    loft([[-4.1, -1.7, 1.15, 1.15], [-3.8, -1.8, 1.3, 1.25], [4.1, -1.8, 1.3, 1.25], [4.4, -1.7, 1.15, 1.15]], white, at(g, 0, 0, -1.65)); box(8.3, .14, 2.7, white2, .15, .45, -1.65, g); box(8.3, .14, 2.7, white2, .15, -.95, -1.65, g);
    for (let i = 0; i < 9; i++) box(.1, 2.9, 2.62, white2, -3.6 + i * .94, -.25, -1.65, g); box(2.6, .5, 1.7, white, -2.2, 1.45, -1.75, g); box(3, .4, 1.5, white, 1.8, 1.4, -1.75, g);
    // fill caps
    cyl(.5, .3, white2, -2.9, 1.8, -1.75, g, 'y', 14); cyl(.58, .28, M('#e23c50'), -2.9, 2.05, -1.75, g, 'y', 8); cyl(.42, .3, white2, .2, 1.45, -1.4, g, 'y', 14); cyl(.5, .28, M('#ffd23d'), .2, 1.72, -1.4, g, 'y', 8);
    // moulded coolant ports at the end
    [[.85, -1.15], [.15, -1.75], [-.55, -1.15], [-1.25, -1.75]].forEach(([y, z], i) => { const k = at(g, 0, y, z); ring(4.75, .9, .3, .46, white, k); ring(5.18, .16, .3, .54, i % 2 ? M('#4f8cff') : white2, k); cyl(.31, .1, black2, 4.45, 0, 0, k, 'x', 14); });
    // valve actuators along the back edge
    [-3.4, -1.7, -.2, 1.5, 3.2].forEach((x, i) => { cyl(.5, .7, black, x, 1.2 - (i % 2) * .5, -3.05, g, 'z', 14); cyl(.3, .85, black2, x, 1.2 - (i % 2) * .5, -3.05, g, 'z', 8); box(.34, .3, .3, i % 2 ? M('#e23c50') : M('#4f8cff'), x + .1, 1.75 - (i % 2) * .5, -3, g); }); [2.5, 3.5].forEach(x => { cyl(.36, .5, black, x + .3, 1.55, -2.4, g, 'y', 12); });
    loops.thermal = () => ''; // the camera sways slowly instead
  }

  // ---------- Enedym: electric drive skid on steel rails that bolts up under a truck ----------
  {
    const g = model('enedym'), M = (c, o) => mat(c, 'enedym', o), shell = M('#8b96de', { cap: '#c3cbf2' }), steel = M('#ccd4f2', { cap: '#eef1ff' }), copper = M('#e8925a', { cap: '#ff9a3d' }), dark = M('#232a52', { cap: '#161b3d' }), frame = mat('#6f7bb5'), box2 = M('#434e8c', { cap: '#c3cbf2' }), bolt = mat('#eef1ff');
    const drive = (px, pz) => {
      const d = new T.Group(); d.position.set(px, .1, pz); d.scale.setScalar(.62); g.add(d);
      cyl(1.55, 3, shell, 1.2, 0, 0, d, 'x', 20); for (let i = 0; i < 6; i++) add(new T.TorusGeometry(1.56, .1, 6, 20), shell, .1 + i * .44, 0, 0, d).rotation.y = Math.PI / 2;
      cyl(1.3, 2.6, dark, 1.2, 0, 0, d, 'x', 18); cyl(1.18, 2.4, copper, 1.2, 0, 0, d, 'x', 18); cyl(1.28, 1.7, M('#5b8cff', { cap: '#6f86e8' }), 1.2, 0, 0, d, 'x', 18); cyl(.82, 2.6, dark, 1.2, 0, 0, d, 'x', 16); cyl(.74, 1.7, M('#ff5fae', { cap: '#ff5fae' }), 1.2, 0, 0, d, 'x', 16); cyl(.56, 1.75, steel, 1.2, 0, 0, d, 'x', 14); cyl(.2, 5, steel, .6, 0, 0, d, 'x', 10);
      box(1.5, 2.8, 2.5, shell, -1.25, -.35, 0, d); box(1.25, 2.5, 2.2, dark, -1.25, -.35, 0, d); cyl(.5, .6, M('#ffd166', { cap: '#ffd166' }), -1.25, .1, 0, d, 'x', 12); cyl(.9, .5, M('#ffd166', { cap: '#e0b34a' }), -1.25, -.95, 0, d, 'x', 16); cyl(.22, 1.6, steel, -2.2, -.95, 0, d, 'x', 10); cyl(.5, .25, steel, -3, -.95, 0, d, 'x', 12);
      box(2.9, 1, 2.2, box2, 1.2, 2.2, 0, d); box(2.7, .8, 2, dark, 1.2, 2.2, 0, d); box(2.4, .1, 1.7, M('#2f9d63', { cap: '#8fe0b5' }), 1.2, 2.15, 0, d); [.4, 1.2, 2].forEach(x => box(.5, .28, 1.2, M('#eef1ff', { cap: '#ff5fae' }), x, 2.35, 0, d));
      [-.6, 0, .6].forEach(z => tube([[2.6, 2.2, z], [3.2, 2.1, z], [3.3, 1.2, z * .8], [2.6, .7, z * .7]], .13, mat('#ff8a2b'), d));
    };
    [1.55, -1.55].forEach(z => drive(4.6, z));
    // battery pack, cut open to its modules
    box(6.2, 1.9, 5, box2, -4.6, .05, 0, g); box(6, 1.7, 4.8, dark, -4.6, .05, 0, g); [-6.55, -5.25, -3.95, -2.65].forEach(x => [-1.55, 0, 1.55].forEach(z => { box(1.15, 1.35, 1.4, M('#54c98d', { cap: '#ff9a3d' }), x, .05, z, g); box(1.15, .12, 1.4, M('#eef1ff', { cap: '#eef1ff' }), x, .78, z, g); })); [-6.8, -5.4, -3.9, -2.4].forEach(x => box(.18, .1, 5.1, shell, x, 1.03, 0, g));
    // HV distribution box with fuses, and two LV controller boards, bolted to the battery lid
    box(1.7, 1.05, 2.1, mat('#ff8a2b'), -3, 1.62, -.35, g); box(1.5, .08, 1.9, mat('#ffb978'), -3, 2.2, -.35, g); [-.55, 0, .55].forEach(z => cyl(.13, 1, mat('#eef1ff'), -3, 2.32, z - .35, g, 'x', 8));
    [.55, -1.15].forEach(z => { box(1.9, .3, 1.35, mat('#2f9d63'), -5.7, 1.28, z, g); box(1.7, .06, 1.15, mat('#54c98d'), -5.7, 1.46, z, g); box(.5, .14, .5, mat('#232a52'), -5.9, 1.55, z, g); [-.3, 0, .3].forEach(k => box(.16, .06, .16, mat('#ffe45c', 'none', { glow: 1 }), -5.1, 1.52, z + k, g)); box(.3, .3, .9, mat('#232a52'), -4.65, 1.3, z, g); });
    // radiator and fans at the back of the frame
    box(.55, 3, 4.9, mat('#39437f'), -8.75, .35, 0, g); for (let i = 0; i < 17; i++) box(.62, 2.6, .07, mat('#ccd4f2'), -8.75, .35, -2.16 + i * .27, g); [1.75, -1.05].forEach(y => box(.75, .3, 5, mat('#8b96de'), -8.75, y, 0, g));
    [1.15, -1.15].forEach(z => { cyl(1, .22, mat('#232a52'), -9.2, .35, z, g, 'x', 18); cyl(.88, .26, mat('#5b68ad'), -9.2, .35, z, g, 'x', 18); for (let i = 0; i < 5; i++) { const b = box(.3, .72, .24, mat('#aab3dc'), -9.22, .35 + Math.cos(i * 1.257) * .46, z + Math.sin(i * 1.257) * .46, g); b.rotation.x = i * 1.257; } cyl(.2, .36, mat('#ccd4f2'), -9.22, .35, z, g, 'x', 8); });
    // pumps, then coolant along both sides of the battery to the radiator and back
    [.8, -.8].forEach(z => { cyl(.45, .9, mat('#4f8cff'), .1, -.75, z, g, 'x', 12); cyl(.56, .32, mat('#ccd4f2'), -.45, -.75, z, g, 'x', 12); });
    const cool = (p, k) => tube(p, .17, mat('#fff', 'none', { flow: k }), g, false, 7);
    cool([[-8.4, -.9, -2.3], [-7.9, -.7, -2.62], [-7, -.45, -2.66], [-4.5, -.45, -2.66], [-1.8, -.45, -2.66], [-1.1, -.6, -1.9], [-.6, -.75, -.8]], 5);
    cool([[.6, -.75, -.8], [1.8, -.5, -.4], [2.9, 1, 0], [4.2, 1.95, -.6], [5.3, 1.98, -1.4], [6.3, 1.95, -.8], [6.6, 1.95, 0], [6.3, 1.95, .8], [5.3, 1.98, 1.35], [4.2, 1.95, .6], [2.8, 1.1, .5], [1.6, .5, 1.6], [.4, .3, 2.4]], 1);
    cool([[.4, .3, 2.4], [-.8, .5, 2.66], [-1.8, .5, 2.68], [-4.5, .5, 2.68], [-7, .5, 2.68], [-7.9, .9, 2.6], [-8.4, 1.5, 2.3]], 3);
    cool([[.6, -.75, .8], [1.2, -.7, 1.3], [.4, -.5, 1.9], [-.9, -.5, 1.2], [-1.5, -.4, 1]], 2);
    // high voltage cables and the low voltage harness
    const hv = p => tube(p, .13, mat('#ff8a2b'), g); [[-.7, -1.5], [-.1, 1.5]].forEach(([z, d]) => { hv([[-2.15, 1.6, z], [-1, 1.7, z], [1, 1.5, d * .5], [2.8, 1.5, d], [4.4, 1.5, d * 1.05]]); hv([[-2.15, 1.35, z], [-1, 1.4, z], [1, 1.2, d * .6], [2.8, 1.2, d * 1.15], [4.4, 1.3, d * 1.2]]); }); hv([[-3.9, 1.4, .3], [-4.2, 1.3, .3], [-4.3, 1, .3]]);
    const lv = p => tube(p, .08, mat('#4fdcf7', 'none', { glow: .6 }), g); lv([[-4.5, 1.3, .55], [-4.1, 1.25, 1.1], [-2.8, 1.2, 1.2], [-1.4, 1.2, 1.1], [.6, .6, 1], [.3, -.2, .8]]); lv([[-4.5, 1.3, -1.15], [-4, 1.25, -1.8], [-2, 1.2, -2], [1, 1, -2.2], [3.4, 1.2, -2.6], [5, 1.4, -2.3]]); lv([[-2, 1.2, -2], [-.4, .4, -1.6], [.2, -.2, -.8]]); lv([[-6.7, 1.3, -.3], [-7.6, 1.3, -.3], [-8.4, 1.1, -.3]]);
    // steel frame with drop brackets and bolts up into the truck's chassis rails
    [2.95, -2.95].forEach(z => { box(17.6, .55, .4, frame, -1, -1.4, z, g); box(17.6, .1, .7, frame, -1, -1.15, z, g); [-9.4, -2, 7.3].forEach(x => { box(.55, 3.5, .22, frame, x, .4, z * 1.09, g); box(1, .16, .8, frame, x, 2.2, z * 1.09, g); [-.28, .28].forEach(k => { cyl(.1, .7, bolt, x + k, 2.45, z * 1.09, g, 'y', 6); cyl(.2, .14, bolt, x + k, 2.05, z * 1.09, g, 'y', 6); }); }); });
    [-9.3, -7.4, -4.6, -1.7, 2, 4.2, 6.6].forEach(x => box(.4, .4, 5.8, frame, x, -1.4, 0, g));
  }

  // ---------- Tesla: harness glowing inside an original see-through sports car that flips ----------
  {
    const g = model('tesla'), rig = new T.Group(); g.add(rig); const shell = (c, a, b) => { const m = ghost(c, a); m.edge = ghost(c, b); return m; }, skin = shell('#8fb4ff', .07, .5), glass = shell('#eef1ff', .05, .4), tyre = shell('#aab3dc', .12, .5);
    loft([[-6.6, .55, 2, 2.1], [-5.4, .3, 2.45, 2.65], [-2.6, .25, 2.3, 2.6], [1.4, .25, 2, 2.5], [4.6, .3, 1.7, 2.55], [6.3, .4, 1.25, 2.1], [6.9, .5, 1, 1.5]], skin, rig);
    loft([[-5, 2.3, 2.5, 1.7], [-2.8, 2.2, 3.35, 1.65], [-.9, 2.1, 3.5, 1.6], [1, 2, 2.9, 1.65], [2.6, 1.8, 2, 1.7]], glass, rig); box(1, .08, 4.4, skin, -6.5, 2.35, 0, rig);
    [[-4.1, 1], [-4.1, -1], [4.2, 1], [4.2, -1]].forEach(([x, s]) => { cyl(1.05, .7, tyre, x, .95, s * 2.4, rig, 'z', 18); cyl(.62, .74, tyre, x, .95, s * 2.4, rig, 'z', 10); });
    const lit = c => mat(c, 'none', { glow: .7 }), node = lit('#ffd166'), cols = ['#4fdcf7', '#ff5fae', '#54e39a', '#ffd166'].map(lit);
    const run = (p, r, m) => { tube(p, r, m, rig, false, 6); const e = p[p.length - 1]; box(.34, .28, .3, node, ...e, rig); };
    [1, -1].forEach(s => {
      const a = cols[s > 0 ? 0 : 1], b = cols[s > 0 ? 3 : 2];
      run([[.6, .7, s * 1.9], [2.4, .75, s * 1.8], [4.2, 1.2, s * 1.4], [5.8, .95, s * 1.2], [6.3, .85, s * .7]], .14, a); run([[3.2, 1, s * 1.65], [3.9, 1.2, s * 1.9], [4.2, 1, s * 2]], .08, a); run([[4.6, 1.2, s * 1.4], [5.4, 1.2, s * 1.7], [5.9, 1, s * 1.75]], .08, a); run([[1.2, .7, s * 1.9], [1.5, 1.4, s * 1.5], [1.7, 1.8, s * .7]], .1, a);
      run([[.6, .7, s * 1.9], [-1.4, .7, s * 2], [-3, 1.1, s * 1.9], [-5, 1.7, s * 1.5], [-6.2, 1.5, s * 1.1]], .14, b); run([[-3.2, 1.2, s * 1.85], [-3.9, 1.2, s * 1.95], [-4.1, 1, s * 2]], .08, b); run([[-.6, .7, s * 2], [-.7, 1.4, s * 2.3], [-.9, 1.7, s * 2.35]], .08, b); run([[-2.4, 1, s * 1.95], [-2.7, 2.3, s * 1.6], [-1.6, 3.2, s * 1.2], [-.2, 3.2, s * .7]], .07, b);
    });
    tube([[5.8, .95, 1.2], [6.2, .9, 0], [5.8, .95, -1.2]], .1, cols[0], rig); tube([[1.7, 1.8, .7], [1.8, 1.85, 0], [1.7, 1.8, -.7]], .1, cols[1], rig); tube([[-5, 1.7, 1.5], [-5.3, 1.7, 0], [-5, 1.7, -1.5]], .1, cols[3], rig); [[1.9, 1.7, 0], [-5.2, 1.6, 0], [.6, .7, 1.9], [.6, .7, -1.9]].forEach(p => box(.7, .4, .55, lit('#eef1ff'), ...p, rig));
    let clock = 0; const mid = 1.7;
    loops.tesla = (t, dt) => { clock = (clock + dt) % 6; const f = Math.min(1, Math.max(0, (clock - 1.4) / 2.2)), e = f * f * (3 - 2 * f), y = Math.sin(Math.PI * f) * 2.6, a = e * Math.PI * 2, squash = clock < 1.4 && clock > 1 ? -(clock - 1) * .7 : clock > 3.6 && clock < 4.1 ? -Math.sin((clock - 3.6) * 2 * Math.PI) * .28 : 0; rig.rotation.z = a; rig.position.set(Math.sin(a) * mid, mid - Math.cos(a) * mid + y + squash, 0); g.rotation.y = still ? 0 : t * .22; return ''; };
    loops.tesla.restart = () => { clock = 0; }; loops.tesla.settle = () => { clock = 0; };
  }

  // ---------- Christie: projector light engine in section, with the heat it makes ----------
  {
    const g = model('engine'), amp = { value: 0 }, M = (c, o) => mat(c, 'engine', o), hot = (c, h) => M(c, { cap: c, heat: 1, h, amp, mixw: .85 }), X = -1.2, H = 1.35, mirrors = [], o3 = new T.Object3D();
    // glass prism: four wedges that split the light between three DMDs
    const wedges = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([dx, dy]) => { const q = .05, pts = [[dx * q, dy * q], [dx * H + dy * (H - q), dy * H - dx * (H - q)], [dx * H - dy * (H - q), dy * H + dx * (H - q)]]; const w = add(slab(pts, -1.3, 1.3), M('#9fdcff', { cap: '#b9e8ff', heat: 4, amp, mixw: .9, rect: [X, 0, 1, 1] }), X, 0, 0, g); w.userData.d = [dx, dy]; return w; });
    // one DMD stack, built outwards from the prism: window, mirrors, silicon, package, thermal pad, waterblock
    [0, Math.PI / 2, Math.PI].forEach((turn, n) => {
      const k = new T.Group(); k.position.set(X, 0, 0); k.rotation.z = turn; g.add(k);
      const m = new T.InstancedMesh(new T.BoxGeometry(.13, .04, .16), hot('#eef1ff', .95), 50); m.frustumCulled = false; m.position.y = 1.78; k.add(m); mirrors.push(m);
      box(1.5, .2, 1.3, hot('#8b96de', 1), 0, 1.93, 0, k); box(2.1, .24, 1.8, hot('#b9c1e4', .68), 0, 2.15, 0, k); box(1.9, .08, 1.6, hot('#c9a7ff', .42), 0, 2.31, 0, k);
      box(2.3, .85, 2.1, hot('#ccd4f2', .2), 0, 2.78, 0, k); for (let i = 0; i < 4; i++) box(.34, .46, 1.8, M('#fff', { flow: 4 }), -.75 + i * .5, 2.74, 0, k);
      [-1, 1].forEach(s => { box(.62, .1, 2.9, M('#35a868', { cap: '#8fe0b5' }), s * 1.36, 2.15, 0, k); box(3.3, .1, .5, M('#35a868', { cap: '#8fe0b5' }), 0, 2.15, s * 1.2, k); cyl(.08, .9, M('#eef1ff'), s * 1.3, 2.6, -1.15, k, 'y', 6); });
      [-.6, .6].forEach((x, i) => { cyl(.22, .3, mat('#98a2cf'), x, 3.3, -.55, k, 'y', 8); tube([[x, 3.4, -.55], [x, 3.95, -.65], [x, 4, -1.5], [x, 3.2, -2.5], [x * .7, 1.7, -3], [x * .5, .4, -3]], .19, mat('#fff', 'none', { flow: i ? 3 : 2 }), k, false, 7); });
    });
    cyl(1.1, .7, mat('#5b68ad'), X, 0, -3.1, g, 'z', 14); box(2.9, 2.9, .12, mat('#39437f'), X, 0, -1.5, g);
    // lens barrel and its flared mount
    const barrel = M('#39437f', { cap: '#7482d6' }); ring(2.95, 3.7, 1.72, 1.98, barrel, g); [[1.05, .3, 1.98], [4.85, .35, 2.35]].forEach(([x, w, o]) => ring(x, w, 1.55, o, barrel, g)); ring(5.2, .4, 2.05, 2.55, M('#4a5596', { cap: '#8b96de' }), g); [1.9, 3.9].forEach(x => [-.5, .5].forEach(d => ring(x + d, .16, 1.5, 1.74, barrel, g)));
    const lens = [[1.9, .27], [3.9, .22]].map(([x, t]) => { const o = add(new T.SphereGeometry(1.5, 20, 14), M('#9fdcff', { cap: '#b9e8ff', heat: 2, amp, mixw: .9 }), x, 0, 0, g); o.userData.t = t; return o; });
    // screen
    const SX = 8.4; box(.16, 3.6, 3, mat('#434e8c'), SX + .12, 0, 0, g); const halo = box(.05, .3, .3, mat('#ff9a3d', 'none', { glow: 1 }), SX + .01, 0, 0, g), spot = box(.06, .26, .26, mat('#fff6c8', 'none', { glow: 1 }), SX, 0, 0, g);
    // light: red, green and blue from the three DMDs, joining into one beam
    const lit = c => mat(c, 'none', { glow: 1 }), COL = [lit('#ff4d5e'), lit('#54e39a'), lit('#5b8cff')], WHITE = lit('#ffe45c'), UP = V(0, 1, 0), p = V(0, 0, 0), e = V(0, 0, 0), O = [-.55, -.18, .18, .55];
    const seg = m => add(new T.CylinderGeometry(.05, .05, 1, 5), m, 0, 0, 0, g), lay = (o, x0, y0, x1, y1) => { p.set(x0, y0, .02); e.set(x1, y1, .02); o.position.copy(p).add(e).multiplyScalar(.5); e.sub(p); o.scale.set(1, Math.max(.001, e.length()), 1); o.quaternion.setFromUnitVectors(UP, e.normalize()); };
    O.forEach(o => { lay(seg(COL[0]), X + o, 1.72, X + o, o); lay(seg(COL[1]), X - 1.72, o, X, o); lay(seg(COL[2]), X - o, -1.72, X - o, o); lay(seg(WHITE), X, o, X + H, o); });
    const rays = O.map(() => [0, 1, 2, 3].map(() => seg(WHITE)));
    const pose = t => {
      const a = amp.value, focus = SX - 2.3 * a;
      wedges.forEach(w => { const [x, y] = w.userData.d; w.position.set(X + x * .1 * a, y * .1 * a, 0); w.scale.set(1 + .1 * a, 1 + .1 * a, 1 + .06 * a); });
      lens.forEach(o => o.scale.set(o.userData.t * (1 + .55 * a), 1 + .05 * a, 1 + .05 * a));
      O.forEach((o, i) => { const y1 = o * 2.2, y2 = o * 2, ye = y2 * (1 - (SX - 3.9) / (focus - 3.9)), q = rays[i]; lay(q[0], X + H, o, 1.9, y1); lay(q[1], 1.9, y1, 3.9, y2); lay(q[2], 3.9, y2, focus, 0); lay(q[3], focus, 0, SX, ye); q[3].visible = a > .03; });
      const s = 1 + 2 * 1.1 * 2.3 * a / (focus - 3.9) / .3; halo.scale.set(1, s, s); spot.scale.set(1, 1 + a, 1 + a);
      mirrors.forEach((m, n) => { for (let i = 0; i < 10; i++) for (let j = 0; j < 5; j++) { o3.position.set((i - 4.5) * .145, 0, (j - 2) * .2); o3.rotation.z = Math.sin(i * 1.7 + n + Math.floor(t * 1.5) * 2.1 + j) > -.2 ? .3 : -.3; o3.updateMatrix(); m.setMatrixAt(i * 5 + j, o3.matrix); } m.instanceMatrix.needsUpdate = true; });
    };
    let clock = 0; loops.engine = (t, dt) => { clock = (clock + dt) % 15; const warm = clock > 2 && clock < 10.5; amp.value += ((warm ? 1 : 0) - amp.value) * (1 - Math.exp(-dt / 1.7)); pose(t); const a = amp.value; return warm ? (a < .45 ? 'DMDs and glass warming' : a < .93 ? 'Prism and lens expanding' : 'Image out of focus') : a > .1 ? 'Cooling, focus returning' : 'Cold glass, sharp focus'; };
    loops.engine.restart = () => { clock = 0; amp.value = 0; }; loops.engine.settle = () => { amp.value = .75; clock = 6; };
  }

  // ---------- low resolution target and pixel outline ----------
  const cam = new T.PerspectiveCamera(26, 2, 1, 400), rt = new T.WebGLRenderTarget(4, 4, { minFilter: T.NearestFilter, magFilter: T.NearestFilter });
  rt.depthTexture = new T.DepthTexture(4, 4);
  gl.setClearColor('#0a0d26');
  const post = new T.ShaderMaterial({
    depthTest: false, uniforms: { c: { value: rt.texture }, z: { value: rt.depthTexture }, px: { value: new T.Vector2() }, th: { value: 1 }, ink: { value: 1 } },
    vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `varying vec2 u; uniform sampler2D c,z; uniform vec2 px; uniform float th,ink;
      float D(vec2 o){ float d=texture2D(z,u+o*px).r; return 400./(400.-d*399.); }
      void main(){ vec3 k=texture2D(c,u).rgb; float d=D(vec2(0.));
        // compare both neighbours so flat ground seen at a shallow angle is not outlined
        float f=max(D(vec2(1.,0.))+D(vec2(-1.,0.)),D(vec2(0.,1.))+D(vec2(0.,-1.)))-2.*d;
        if(f>th&&d<120.) k=mix(k,k*.28+vec3(.01,.012,.05),ink); gl_FragColor=vec4(k,1.); }`
  });
  const flat = new T.Scene(), ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); add(new T.PlaneGeometry(2, 2), post, 0, 0, 0, flat).frustumCulled = false;
  let aspect = 2;
  const size = () => {
    const w = stage.clientWidth, h = stage.clientHeight; if (!w) return; const px = 2, W = Math.round(w / px), H = Math.round(h / px);
    gl.setPixelRatio(1); gl.setSize(W, H, false); rt.setSize(W, H); post.uniforms.px.value.set(1 / W, 1 / H); aspect = W / H; cam.aspect = aspect; cam.updateProjectionMatrix();
    if (sel) wake();
  };

  // ---------- views ----------
  // yaw/pitch/dist = camera; slice = [start, end, default position 0..1]; hold = fixed cut; heat shows the temperature scale
  // tags = [text, point, side %, height %]
  const VIEWS = {
    inverter: { at: [-9.95, 3.3, .1], yaw: -.95, pitch: .92, dist: 10.4, slice: [1.3, .345, 1], tags: [['Cold plate channels', [-10.12, 3.34, -1.6], 3, 80], ['Capacitors', [-9.28, 3.95, .08], 3, 8], ['HV Distribution board', [-9.7, 3.72, 1.25], 97, 8], ['IGBT module', [-10.4, 3.6, -.12], 97, 80]] },
    cptest: { at: [.7, 0, -.5], yaw: .5, pitch: .78, dist: 15.6, heat: 1, tags: [['Power supply', [-.2, .5, -3.3], 3, 8], ['Six resistors', [-1.56, .6, .7], 3, 80], ['Water in', [4.6, -.5, -1.2], 97, 8], ['Water out', [4.6, -.5, 1.2], 97, 80]] },
    v2geo: { at: [0, .8, 0], yaw: .5, pitch: .82, dist: 36, tags: [['Offset strips', 'geo0', 3, 8], ['Dimples', 'geo1', 97, 8], ['Straight channels', 'geo2', 3, 80], ['Wavy channels', 'geo3', 97, 80]] },
    v2plate: { at: [0, -2.6, 0], yaw: -.42, pitch: .56, dist: 32.5, heat: 1, tags: [['Stamped part', 'v2fin', 3, 8], ['Pressed lid', 'v2lid', 97, 8], ['Bolt-on ports', 'v2port', 3, 80], ['Six resistors', 'v2res', 97, 8], ['IGBT module', 'v2igbt', 97, 8], ['Water in', 'v2in', 3, 8], ['Water out', 'v2out', 97, 56]] },
    battery: { at: [-5.7, 2.1, 0], yaw: -.72, pitch: .62, dist: 15.8, slice: [2.7, -2.2, .31], tags: [['U brackets, bolted down', [-9.3, 1.3, .62], 3, 80], ['Aluminum plate', [-6.4, 3.9, -.6], 3, 8], ['BMS and interface boards', [-3.2, 3.2, -.9], 97, 8], ['Cells, 144s4p', [-4.7, 1.75, 1.15], 97, 80]] },
    harness: { at: [.9, 2.3, 0], yaw: .85, pitch: .6, dist: 39, tags: [['Rear right', [-5.4, 4.1, 2.4], 3, 80], ['Rear left', [-8.2, 4, -2.4], 3, 8], ['Front left', [7, 1.7, -1.6], 97, 8], ['Front right', [6.4, 1.6, 1.75], 97, 80]] },
    findie: { at: [0, 4.3, 1.9], yaw: .34, pitch: .3, dist: 30.5, slice: [9.7, -3, .343], tags: [['Tooth bars', 'bar', 3, 8], ['Offset strip die', [-4.4, 1.5, 5.34], 3, 80], ['Forming shoe', 'shoe', 97, 8], ['Punch plate', 'punch', 97, 8], ['Aluminum sheet', 'foil', 97, 80]] },
    thermal: { at: [.3, -.1, -.4], yaw: .42, pitch: .46, dist: 19, tags: [['Plastic coolant manifold', [-2.6, 1.2, -1.2], 3, 8], ['Compressor', [-2.2, -.2, 2.1], 3, 80], ['Valve actuators', [2.5, 1.7, -2.3], 97, 8], ['Coolant ports', [4.9, -.3, -1.4], 97, 80]] },
    enedym: { at: [-.9, .1, 0], yaw: .5, pitch: .62, dist: 29.5, tags: [['Radiator', [-8.6, 1.6, .6], 3, 8], ['Coolant along the battery', [-5, .5, 2.7], 3, 80], ['HV distribution box', [-2.8, 2.2, -.4], 97, 8], ['Motors and inverters', [5, .6, 1.5], 97, 80]] },
    tesla: { at: [0, 3.1, 0], yaw: .6, pitch: .3, dist: 30, tags: [] },
    engine: { at: [1.35, 0, 0], yaw: -.36, pitch: .24, dist: 23, heat: 1, tags: [['DMD waterblock', [-1.2, 2.75, 0], 3, 8], ['Junction, hottest', [-3.1, -.35, 0], 3, 80], ['Projection lens', [3.9, 1.6, 0], 97, 8], ['Glass prism', [-.35, -.2, 0], 97, 80]] }
  };
  // several scenes joined into one continuous animation: [scene, seconds, what the camera closes in on before the next one]
  const SEQ = {
    v1: [['inverter', 7, { at: [-10.12, 3.3, -1.42], dist: 3.4 }], ['cptest', 14, { at: [0, 0, 0], dist: 9 }]],
    v2: [['findie', 17.6, { at: [0, 4, 1], dist: 8 }], ['v2geo', 9.4, { at: [-3.95, 1, -4.1], dist: 12 }], ['v2plate', 25.5, { at: [0, 0, 0], dist: 14 }]]
  };
  let seq = null, phase = 0, phaseT = 0, heldUntil = 0, closing = 0;
  let shown = false, drag = null, sel = null, last = 0, seen = true, raf = 0, side = 1, slice = 0, sliceTo = 0;
  const now = { at: V(0, 0, 0), yaw: 0, pitch: 0, dist: 20 }, want = { yaw: 0, pitch: 0 };
  const follow = { bar: () => spots.bar(), shoe: () => spots.shoe(), punch: () => spots.punch(), foil: () => [4.6, spots.foil(), 5.3], ...spots.v2, ...spots.geo }; // a label is hidden while its function returns null
  // labels that move with an animation
  const slider = $('slice'), stateBox = $('state'), tagBox = $('tags'), ns = 'http://www.w3.org/2000/svg';
  const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a)), k3 = V(0, 0, 0);

  const tick = t => {
    raf = 0; if (!sel) return;
    const dt = Math.min(.05, (t - last) / 1000 || 0); last = t; time.value += still ? 0 : dt;
    const ease = still ? 1 : 1 - Math.exp(-dt * 4.2), view = VIEWS[sel];
    now.yaw += wrapPi(want.yaw - now.yaw) * ease; now.pitch += (want.pitch - now.pitch) * ease;
    // in a joined animation, close in on the shared part, dissolve, then open out on the next scene
    let zoom = 1; const part = seq && SEQ[seq][phase], fit = Math.max(1, 1.5 / aspect), full = view.dist * fit;
    now.at.set(...view.at); now.dist = full;
    if (part && !still) {
      if (t >= heldUntil) phaseT += dt; const end = part[1]; closing = E(phaseT, end - 1.5, end); const open = phase || phaseT > 40 ? 1 - E(phaseT, 0, 1.6) : 0;
      if (closing) { now.at.lerp(k3.set(...part[2].at), closing); now.dist = full + (part[2].dist * fit - full) * closing; } else if (open) now.dist = full * (1 - .45 * open);
      if (phaseT >= end) { phase = (phase + 1) % SEQ[seq].length; enter(SEQ[seq][phase][0], .3); raf = requestAnimationFrame(tick); return; }
    }
    const yaw = now.yaw + (sel === 'thermal' && !still && !drag ? Math.sin(time.value * .55) * .42 : 0);
    const c = Math.cos(now.pitch) * now.dist; cam.position.set(now.at.x + Math.sin(yaw) * c, now.at.y + Math.sin(now.pitch) * now.dist, now.at.z + Math.cos(yaw) * c); cam.lookAt(now.at);
    if (Math.abs(cam.position.z) > 1.5) side = Math.sign(cam.position.z);
    fade.value = still ? 0 : seq && closing > .75 ? (closing - .75) * 4 : Math.max(0, fade.value - dt * 2.4);
    // cutting planes: the inverter is cut from above, the others from the side facing the camera
    slice += (sliceTo - slice) * (still ? 1 : 1 - Math.exp(-dt * 3)); if (view.slice && document.activeElement !== slider) slider.value = Math.round(slice * 100);
    if (view.slice) {
      const d = view.slice[0] + (view.slice[1] - view.slice[0]) * slice, a = cuts[sel].a.value;
      if (sel === 'inverter') { a.set(0, 1, 0, 3 + d); cuts.inverter.b.value.set(0, 0, -1, .78); } else a.set(0, 0, side, d);
    }
    if (loops[sel] || sel === 'inverter') { const text = loops[sel] ? loops[sel](time.value, still ? 0 : dt) : 'Full inverter, cut open'; if (stateBox.textContent !== text) stateBox.textContent = text; }
    post.uniforms.th.value = now.dist * .012; post.uniforms.ink.value = sel === 'harness' ? .15 : sel === 'tesla' ? 0 : { engine: .5, findie: .55, v2geo: .35, v2plate: .6, enedym: .6 }[sel] ?? 1;
    gl.setRenderTarget(rt); gl.render(scene, cam); gl.setRenderTarget(null); gl.render(flat, ortho);
    if (!shown) { shown = true; document.dispatchEvent(new Event('drawn')); } // main.js hides the loading bar
    $('compare').classList.toggle('on', sel === 'v2plate' && spots.compare());
    const w = stage.clientWidth, h = stage.clientHeight;
    tags.forEach(g => { const at = typeof g.p === 'string' ? follow[g.p]() : g.p; [g.el, g.line, g.dot].forEach(e => { e.style.visibility = at ? '' : 'hidden'; }); if (!at) return; k3.set(...at).project(cam); const x = (k3.x + 1) / 2 * w, y = (1 - k3.y) / 2 * h, r = g.box; g.line.setAttribute('points', `${r.x},${r.y} ${r.x + Math.sign(x - r.x) * 14},${r.y} ${x},${y}`); g.dot.setAttribute('x', x - 3); g.dot.setAttribute('y', y - 3); });
    // stop drawing once nothing moves; models with coolant keep going
    const moving = Math.abs(wrapPi(want.yaw - now.yaw)) + Math.abs(want.pitch - now.pitch) + Math.abs(sliceTo - slice) > .002 || fade.value > 0 || (!still && (loops[sel] || seq || sel === 'enedym'));
    if (seen && !document.hidden && !$('more').open && moving) raf = requestAnimationFrame(tick);
  };
  $('more').addEventListener('close', () => wake());
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };

  // ---------- labels ----------
  let tags = [];
  const label = () => {
    tagBox.replaceChildren(); tags = []; if (!sel) return; const list = VIEWS[sel].tags;
    const svg = tagBox.appendChild(document.createElementNS(ns, 'svg')), W = stage.clientWidth, H = stage.clientHeight;
    list.forEach(([text, p, x, y]) => {
      const low = y > 75 ? 12 : 124; // labels at 50 to 75 sit above the comparison bars
      const s = tagBox.appendChild(document.createElement('span')); s.textContent = text; s.style[x < 50 ? 'left' : 'right'] = '12px'; s.style[y < 50 ? 'top' : 'bottom'] = (y < 50 ? 12 : low) + 'px';
      const line = svg.appendChild(document.createElementNS(ns, 'polyline')), dot = svg.appendChild(document.createElementNS(ns, 'rect')); dot.setAttribute('width', 6); dot.setAttribute('height', 6);
      tags.push({ p, el: s, line, dot, box: { x: x < 50 ? 12 + s.offsetWidth : W - 12 - s.offsetWidth, y: y < 50 ? 12 + s.offsetHeight / 2 : H - low - s.offsetHeight / 2 } });
    });
  };

  // ---------- controls ----------
  // js/main.js decides what is selected and announces it with a "part" event.
  const enter = (id, swing) => {
    sel = id; phaseT = 0; closing = 0; const v = VIEWS[sel]; Object.entries(M3).forEach(([k, g]) => { g.visible = k === sel; });
    now.at.set(...v.at); now.yaw = v.yaw - swing; now.pitch = v.pitch - .1; want.yaw = v.yaw; want.pitch = v.pitch; fade.value = 1; slice = 0; sliceTo = v.slice ? v.slice[2] : 0;
    $('cutter').hidden = !v.slice; $('legend').hidden = !v.heat; stateBox.textContent = ''; const l = loops[sel]; if (l) (still ? l.settle : l.restart)?.(); label();
  };
  document.addEventListener('part', e => {
    const id = e.detail; seq = SEQ[id] ? id : null; phase = seq && still ? SEQ[seq].length - 1 : 0; heldUntil = 0; const first = seq ? SEQ[seq][phase][0] : id; if (!VIEWS[first]) return;
    enter(first, .7); wake();
  });
  const touched = () => { heldUntil = performance.now() + 8000; document.dispatchEvent(new Event('touched')); }; // handling the model holds the current scene for a moment
  slider.oninput = () => { touched(); sliceTo = slice = slider.value / 100; wake(); };
  const tilt = v => Math.min(1.35, Math.max(-.1, v));
  cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, yaw: now.yaw, pitch: now.pitch }; cv.setPointerCapture(e.pointerId); touched(); });
  cv.addEventListener('pointermove', e => { if (!drag) return; want.yaw = drag.yaw - (e.clientX - drag.x) * .008; want.pitch = tilt(drag.pitch + (e.clientY - drag.y) * .006); wake(); });
  ['pointerup', 'pointercancel'].forEach(n => cv.addEventListener(n, () => { drag = null; }));
  cv.addEventListener('keydown', e => { const d = { ArrowLeft: [-.2, 0], ArrowRight: [.2, 0], ArrowUp: [0, .12], ArrowDown: [0, -.12] }[e.key]; if (d) { e.preventDefault(); touched(); want.yaw += d[0]; want.pitch = tilt(want.pitch + d[1]); wake(); } });
  const view = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }); view.observe(cv);
  document.addEventListener('visibilitychange', wake);
  const fit = new ResizeObserver(() => { size(); label(); if (sel) { cancelAnimationFrame(raf); tick(performance.now()); } }); fit.observe(stage); // redraw at once so a resize never shows a blank frame
  size();
})();
