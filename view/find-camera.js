// Finds the face camera in a game recording by itself. Only numbers in and out, so it can be tested without a browser.
export const GW = 160, GH = 90;
const FULL = 12;                                       // an edge this clear counts as whole; a clearer one does not make up for gaps
/**
 * The camera in a game recording: a box whose edges stay in the same place, whole and straight, while the game behind them moves.
 * `frames` are RGBA pictures of 160 x 90. Gives { x, y, w, h, sure } in shares of the picture, or null.
 */
export function findCamera(frames) {
  const n = frames.length; if (!n) return null;
  const N = GW * GH, across = new Float32Array(N), down = new Float32Array(N), skin = new Float32Array(N), greys = [], at = (x, y) => y * GW + x;
  for (const f of frames) {
    const grey = new Float32Array(N); greys.push(grey);
    for (let i = 0; i < N; i++) {
      const r = f[i * 4], g = f[i * 4 + 1], b = f[i * 4 + 2]; grey[i] = 0.3 * r + 0.59 * g + 0.11 * b;
      if (r > 70 && r > g && g >= b * 0.85 && r - b > 18 && r - b < 130 && r - g > 8 && r - g < 80) skin[i] += 1 / n;
    }
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { const i = at(x, y); if (x) across[i] += (grey[i] - grey[i - 1]) / n; if (y) down[i] += (grey[i] - grey[i - GW]) / n; }
  }
  // How much each point usually moves. The middle value, so one black moment or one full-screen face in between does not count.
  const middle = a => { a.sort((p, q) => p - q); return a[a.length >> 1]; }, usual = new Float32Array(N); for (let i = 0; i < N; i++) usual[i] = middle(greys.map(g => g[i]));
  // An edge that jumps about cancels itself out over the frames; one that stays remains. Then running sums, so each side is one subtraction.
  const cap = v => Math.min(FULL, Math.abs(v)), colA = new Float32Array(GW * (GH + 1)), rowD = new Float32Array((GW + 1) * GH), table = v => { const s = new Float32Array((GW + 1) * (GH + 1)); for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) s[(y + 1) * (GW + 1) + x + 1] = s[y * (GW + 1) + x + 1] + s[(y + 1) * (GW + 1) + x] - s[y * (GW + 1) + x] + v(at(x, y)); return s; };
  for (let x = 0; x < GW; x++) for (let y = 0; y < GH; y++) colA[(y + 1) * GW + x] = colA[y * GW + x] + cap(across[at(x, y)]);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) rowD[y * (GW + 1) + x + 1] = rowD[y * (GW + 1) + x] + cap(down[at(x, y)]);
  const skins = table(i => skin[i]), moves = table(i => Math.min(30, 1.5 * middle(greys.map(g => Math.abs(g[i] - usual[i])))));
  const upright = (x, y0, y1) => (colA[y1 * GW + x] - colA[y0 * GW + x]) / (y1 - y0), level = (y, x0, x1) => (rowD[y * (GW + 1) + x1] - rowD[y * (GW + 1) + x0]) / (x1 - x0);
  const all = (s, x0, y0, x1, y1) => s[y1 * (GW + 1) + x1] - s[y0 * (GW + 1) + x1] - s[y1 * (GW + 1) + x0] + s[y0 * (GW + 1) + x0], part = (s, x0, y0, x1, y1) => all(s, x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0));
  const everything = all(moves, 0, 0, GW, GH);
  // Only lines that are an edge over the whole height can be a left or a right side, so few boxes are left to look at.
  const lines = new Float32Array(GW + 1), rights = [];
  const search = webcam => { let best = null;
  for (let hh = 14; hh <= 62; hh++) for (let y0 = 0; y0 + hh <= GH; y0++) {
    const y1 = y0 + hh, end = Math.min(y0, GH - y1), least = Math.max(20, Math.ceil(hh * 0.72)), most = Math.min(76, Math.floor(hh * 1.95)); rights.length = 0;
    for (let x = 1; x < GW; x++) { lines[x] = upright(x, y0, y1); if (lines[x] >= 3) rights.push(x); } rights.push(GW); lines[0] = lines[GW] = 0;
    for (let x0 = 0; x0 + least <= GW; x0++) {
      if (x0 && lines[x0] < 3) continue;
      for (const x1 of rights) {
        const w = x1 - x0; if (w < least) continue; if (w > most) break; if (webcam && !webcam(x0, y0, x1, y1)) continue; if (Math.min(x0, GW - x1) > 14 && end > 10) continue;       // a camera sits near an edge
        const sides = []; if (x0 > 0) sides.push(lines[x0]); if (x1 < GW) sides.push(lines[x1]); if (y0 > 0) sides.push(level(y0, x0, x1)); if (y1 < GH) sides.push(level(y1, x0, x1));
        const weak = Math.min(...sides); if (sides.length < 2 || weak < 3) continue;
        const clear = (weak * 0.7 + sides.reduce((p, q) => p + q, 0) / sides.length * 0.3) * (1 + w * hh / 12000) * (w / hh < 1.2 ? 0.85 : 1) * ((x0 < 3 || x1 > GW - 3) && (y0 < 3 || y1 > GH - 3) ? 1.15 : 1); if (best && clear <= best.score) continue;      // cannot win any more, everything below only takes away
        // A person sits still while the game moves, so a box that moves like the rest of the picture has to be far clearer to win.
        const inside = all(moves, x0, y0, x1, y1), still = inside / (w * hh) < (everything - inside) / (N - w * hh) * 0.8 ? 1 : 0.5;
        // Bottom middle is where a game keeps its hotbar. And right outside the camera the game moves: an edge with stillness on both sides is a door or a shelf in the room.
        if (y1 > GH - 8 && y0 > GH / 2 && x0 > GW * 0.15 && x1 < GW * 0.85) continue;
        const out = Math.min(x0 > 3 ? part(moves, x0 - 4, y0, x0 - 1, y1) : 99, x1 < GW - 3 ? part(moves, x1 + 1, y0, x1 + 4, y1) : 99, y0 > 3 ? part(moves, x0, y0 - 4, x1, y0 - 1) : 99, y1 < GH - 3 ? part(moves, x0, y1 + 1, x1, y1 + 4) : 99);
        const around = 0.7 + 0.3 * Math.min(1, out / (everything / N) / 0.6);
        const tone = part(skins, x0, y0, x1, y1), score = still * around * clear * (0.7 + Math.min(0.2, tone) * 1.5);
        if (!best || score > best.score) best = { score, weak, tone, x0, y0, x1, y1 };
      }
    }
  }
  return best; };
  // A person sits still in front of a wall that never moves; a piece of the game changes as much as the rest of it.
  const judge = (best, corner) => {
    const { x0, y0, x1, y1, weak, tone } = best, own = all(moves, x0, y0, x1, y1), size = (x1 - x0) * (y1 - y0), calm = own / size, rest = (everything - own) / (N - size);
    return { x: x0 / GW, y: y0 / GH, w: (x1 - x0) / GW, h: (y1 - y0) / GH, sure: corner ? weak > 7 && tone > 0.08 : weak > 5 && tone > 0.05 && rest > 8 && calm < rest * 0.55, why: { weak: +weak.toFixed(1), tone: +tone.toFixed(2), calm: +calm.toFixed(1), rest: +rest.toFixed(1), corner } };
  };
  const best = search(null); if (!best) return null;
  const first = judge(best, false);
  // An interior shelf or hairline can be sharper than the frame. Prefer a
  // verified enclosing corner with still room between the two borders.
  const enclosing = candidate => {
    const outer = search((l,t,r,b) => (l === 0 || r === GW) && (t === 0 || b === GH) &&
      l <= candidate.x0 && t <= candidate.y0 && r >= candidate.x1 && b >= candidate.y1 &&
      r-l <= GW*.36 && r-l >= (candidate.x1-candidate.x0)*1.12 && b-t >= (candidate.y1-candidate.y0)*1.12 &&
      Math.abs((r-l)/(b-t)-16/9) < .25);
    if (!outer) return null;
    // The added rim itself must be still. A large calm centre can mask moving game edges.
    const area = c => (c.x1-c.x0)*(c.y1-c.y0);
    const motion = c => all(moves,c.x0,c.y0,c.x1,c.y1);
    if (everything>0 && (motion(outer)-motion(candidate))/(area(outer)-area(candidate)) >= everything/N*.55) return null;
    const box=judge(outer,everything===0);
    return box.sure ? box : null;
  };
  if (first.sure) return enclosing(best) ?? first;
  // The game itself can stand still (open water, a tunnel), and then movement says nothing. What is left is how nearly everybody
  // places a webcam: right in a corner, 16 to 9, at most a third of the width, with clear edges and a face in it.
  const placed = search((x0, y0, x1, y1) => (x0 === 0 || x1 === GW) && (y0 === 0 || y1 === GH) && x1 - x0 <= GW * 0.34 && Math.abs((x1 - x0) / (y1 - y0) - 16 / 9) < 0.12);
  const second = placed && judge(placed, true);
  return second?.sure ? enclosing(placed) ?? second : first;
}
