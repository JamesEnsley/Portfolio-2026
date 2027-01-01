// Cold plate surface temperature for the thermal test animation.
// Control volumes: NX x NZ cells of a thin plate (one temperature through the thickness), plus the water beside each cell.
// Transient 2D conduction, heat in under six resistors (positive into the plate), convection to water that follows
// one U-shaped pass (Inverter V1) or runs straight from end to end (o.straight, Inverter V2), mixed across its width. Constant properties; radiation, natural convection and edge losses neglected.
// Everything is scaled (water in = 0, total heat = 1), so it shows the shape of the gradient, not measured temperatures.
function makePlate(NX = 44, NZ = 26, o = {}) {
  const G = 0.05, H = o.h ?? 14, C = o.c ?? 9;     // sheet conductance, total plate-to-water conductance, water capacity rate
  const N = NX * NZ, T = new Float64Array(N), q = new Float64Array(N), h = H / N, half = NZ / 2;
  const Kx = G * (NX / 1.7) / (NZ / 1), Kz = G * (NZ / 1) / (NX / 1.7); // conduction between cells on a 1.7 : 1 plate
  let cells = 0;
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const x = (i + .5) / NX, z = (j + .5) / NZ, on = [.2, .5, .8].some(c => Math.abs(x - c) < .09) && [.27, .73].some(c => Math.abs(z - c) < .13);
    if (on) { q[i * NZ + j] = 1; cells++; }
  }
  for (let k = 0; k < N; k++) q[k] /= cells;
  const cap = 1 / N, dtMax = .2 * cap / (2 * Kx + 2 * Kz + h) * 2; // stays under the explicit stability limit
  const next = new Float64Array(N), legs = o.straight ? [[false, 0, NZ]] : [[false, 0, half], [true, half, NZ]]; // [runs back, first and last row of cells]
  let out = { in: 0, water: 0, stored: 0 };
  const step = (dt, power) => {
    const n = Math.max(1, Math.ceil(dt / dtMax)), d = dt / n;
    for (let s = 0; s < n; s++) {
      let Tw = 0, taken = 0, stored = 0;
      for (const [back, j0, j1] of legs) for (let a = 0; a < NX; a++) {
        const i = back ? a : NX - 1 - a; let Q = 0;
        for (let j = j0; j < j1; j++) {
          const k = i * NZ + j, t = T[k]; let f = q[k] * power - h * (t - Tw); Q += h * (t - Tw);
          if (i) f += Kx * (T[k - NZ] - t); if (i < NX - 1) f += Kx * (T[k + NZ] - t); if (j) f += Kz * (T[k - 1] - t); if (j < NZ - 1) f += Kz * (T[k + 1] - t);
          next[k] = t + d * f / cap; stored += f;
        }
        Tw += Q / C; taken += Q;
      }
      T.set(next); out = { in: power, water: taken, stored, Tout: Tw };
    }
    return out;
  };
  return { T, NX, NZ, step };
}
if (typeof module !== 'undefined') module.exports = makePlate;
