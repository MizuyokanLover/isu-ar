// マーカーを見つけ、四隅の位置を1画素より細かく求める。

export const MARKER_SIZE = 170; // 黒い四角の一辺(mm)。marker.html の印刷と同じ値
export const MARKER_ID = 7;
export const DICTIONARY = 'ARUCO_MIP_36h12';
const CELLS = 8; // 黒い枠を含めたマス目の数

export function createDetector(AR) {
  const detector = new AR.Detector({ dictionaryName: DICTIONARY, maxHammingDistance: 4 });
  return (image) => {
    const found = detector.detect(image)
      .filter((m) => m.id === MARKER_ID)
      .sort((a, b) => a.hammingDistance - b.hammingDistance)[0];
    if (!found) return null;
    const { data, width, height } = detector.grey;
    return refineCorners(data, width, height, found.corners.map((c) => [c.x, c.y]));
  };
}

export function refineCorners(gray, width, height, corners) {
  const sample = (x, y) => {
    if (x < 0 || y < 0 || x >= width - 1 || y >= height - 1) return null;
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, i = yi * width + xi;
    return (gray[i] * (1 - fx) + gray[i + 1] * fx) * (1 - fy) +
      (gray[i + width] * (1 - fx) + gray[i + width + 1] * fx) * fy;
  };
  const cx = corners.reduce((s, c) => s + c[0], 0) / 4;
  const cy = corners.reduce((s, c) => s + c[1], 0) / 4;
  const lines = corners.map((a, i) => {
    const b = corners[(i + 1) % 4];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let nx = (b[1] - a[1]) / len, ny = -(b[0] - a[0]) / len;
    if (nx * (a[0] - cx) + ny * (a[1] - cy) < 0) { nx = -nx; ny = -ny; }
    const mid = Math.abs(nx * (a[0] - cx) + ny * (a[1] - cy));
    const reach = Math.max(1.5, Math.min(4, (mid * 2 / CELLS) * 0.6));
    const points = [];
    for (let k = 0; k <= 20; k++) {
      const u = 0.08 + (0.84 * k) / 20;
      const px = a[0] + (b[0] - a[0]) * u, py = a[1] + (b[1] - a[1]) * u;
      const g = [];
      for (let s = -reach; s <= reach + 1e-9; s += 0.25) {
        const out = sample(px + nx * (s + 0.5), py + ny * (s + 0.5));
        const inn = sample(px + nx * (s - 0.5), py + ny * (s - 0.5));
        g.push(out === null || inn === null ? 0 : Math.max(0, out - inn));
      }
      // 明るさの変わり方の重心を、縁の位置とみなす
      const peak = Math.max(...g);
      if (peak < 12) continue;
      const at = g.indexOf(peak);
      let sum = 0, pos = 0;
      for (let j = Math.max(0, at - 5); j <= Math.min(g.length - 1, at + 5); j++) {
        const w = g[j] > peak * 0.3 ? g[j] : 0;
        sum += w; pos += w * (-reach + j * 0.25);
      }
      points.push([px + nx * (pos / sum), py + ny * (pos / sum)]);
    }
    return fitLine(points);
  });
  if (lines.some((l) => !l)) return corners;
  const refined = corners.map((_, i) => intersect(lines[(i + 3) % 4], lines[i]));
  const ok = refined.every((p, i) => p && Math.hypot(p[0] - corners[i][0], p[1] - corners[i][1]) < 8);
  return ok ? refined : corners;
}

function fitLine(points) {
  let use = points;
  let line = null;
  for (let round = 0; round < 3; round++) {
    if (use.length < 6) return null;
    const mx = use.reduce((s, p) => s + p[0], 0) / use.length;
    const my = use.reduce((s, p) => s + p[1], 0) / use.length;
    let xx = 0, xy = 0, yy = 0;
    use.forEach(([x, y]) => { xx += (x - mx) ** 2; xy += (x - mx) * (y - my); yy += (y - my) ** 2; });
    const a = 0.5 * Math.atan2(2 * xy, xx - yy);
    line = { nx: -Math.sin(a), ny: Math.cos(a) };
    line.c = line.nx * mx + line.ny * my;
    const dist = ([x, y]) => Math.abs(line.nx * x + line.ny * y - line.c);
    const sorted = use.map(dist).sort((p, q) => p - q);
    const limit = Math.max(0.15, sorted[Math.floor(sorted.length / 2)] * 3);
    use = use.filter((p) => dist(p) <= limit);
  }
  return line;
}

function intersect(p, q) {
  const det = p.nx * q.ny - p.ny * q.nx;
  if (Math.abs(det) < 1e-6) return null;
  return [(p.c * q.ny - p.ny * q.c) / det, (p.nx * q.c - p.c * q.nx) / det];
}
