// 映像の中のマーカーの四隅から、カメラとマーカーの位置関係を求める。
// カメラ座標は x:右 y:下 z:奥。マーカー座標は x:右 y:紙の上側 z:紙から手前。

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];
const scale = (a, s) => a.map((v) => v * s);
const norm = (a) => Math.hypot(...a);
const unit = (a) => scale(a, 1 / norm(a));

// 行列は 3x3 の行ごとの配列
const mul = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
const apply = (A, v) => A.map((r) => dot(r, v));

export function rotationFromVector(v) {
  const a = norm(v);
  if (a < 1e-12) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const [x, y, z] = scale(v, 1 / a);
  const c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  return [
    [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
    [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
    [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
  ];
}

export function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-14) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

export const markerCorners = (size) => {
  const h = size / 2;
  return [[-h, h, 0], [h, h, 0], [h, -h, 0], [-h, -h, 0]];
};

export function project(pose, point, cam) {
  const p = apply(pose.R, point);
  const z = p[2] + pose.t[2];
  return [cam.cx + (cam.f * (p[0] + pose.t[0])) / z, cam.cy + (cam.f * (p[1] + pose.t[1])) / z];
}

function residuals(pose, object, image, cam) {
  return object.flatMap((o, i) => {
    const [u, v] = project(pose, o, cam);
    return [u - image[i][0], v - image[i][1]];
  });
}

const rms = (r) => Math.sqrt(r.reduce((s, v) => s + v * v, 0) / (r.length / 2));

function nudge(pose, d) {
  return {
    R: mul(rotationFromVector(d.slice(0, 3)), pose.R),
    t: pose.t.map((v, i) => v + d[i + 3]),
  };
}

function refine(pose, object, image, cam) {
  let r = residuals(pose, object, image, cam);
  let cost = dot2(r);
  let lambda = 1e-3;
  const steps = [1e-6, 1e-6, 1e-6, 1e-3, 1e-3, 1e-3];
  for (let it = 0; it < 30; it++) {
    const J = steps.map((h, k) => {
      const d = [0, 0, 0, 0, 0, 0];
      d[k] = h;
      return residuals(nudge(pose, d), object, image, cam).map((v, i) => (v - r[i]) / h);
    });
    const A = J.map((a) => J.map((b) => a.reduce((s, v, i) => s + v * b[i], 0)));
    const g = J.map((a) => -a.reduce((s, v, i) => s + v * r[i], 0));
    let improved = false;
    for (let tries = 0; tries < 6 && !improved; tries++) {
      const d = solveLinear(A.map((row, i) => row.map((v, j) => (i === j ? v * (1 + lambda) + 1e-12 : v))), g);
      if (!d) return { pose, error: rms(r) };
      const next = nudge(pose, d);
      const nr = residuals(next, object, image, cam);
      const nc = dot2(nr);
      if (nc < cost && next.t[2] > 0) {
        improved = cost - nc > 1e-10;
        pose = next; r = nr; cost = nc; lambda *= 0.3;
        if (!improved) return { pose, error: rms(r) };
      } else lambda *= 10;
    }
    if (!improved) break;
  }
  return { pose, error: rms(r) };
}
const dot2 = (r) => r.reduce((s, v) => s + v * v, 0);

function initialPose(object, image, cam) {
  const A = [], b = [];
  object.forEach(([X, Y], i) => {
    const x = (image[i][0] - cam.cx) / cam.f;
    const y = (image[i][1] - cam.cy) / cam.f;
    A.push([X, Y, 1, 0, 0, 0, -x * X, -x * Y]); b.push(x);
    A.push([0, 0, 0, X, Y, 1, -y * X, -y * Y]); b.push(y);
  });
  const h = solveLinear(A, b);
  if (!h) return null;
  const h1 = [h[0], h[3], h[6]], h2 = [h[1], h[4], h[7]], h3 = [h[2], h[5], 1];
  const s = 2 / (norm(h1) + norm(h2));
  const r1 = unit(h1);
  const r2 = unit(h2.map((v, i) => v - r1[i] * dot(h2, r1)));
  const r3 = cross(r1, r2);
  return { R: [0, 1, 2].map((i) => [r1[i], r2[i], r3[i]]), t: scale(h3, s) };
}

// 四角形1つからは、裏返しに近い「もう一つの答え」も出やすい。両方を試して選ぶ。
function flipped(pose) {
  const n = apply(pose.R, [0, 0, 1]);
  const d = unit(pose.t);
  const m = d.map((v, i) => 2 * dot(n, d) * v - n[i]);
  const axis = cross(n, m);
  const s = norm(axis);
  if (s < 1e-6) return pose;
  return { R: mul(rotationFromVector(scale(axis, Math.atan2(s, dot(n, m)) / s)), pose.R), t: pose.t };
}

const angleBetween = (a, b) => {
  let trace = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) trace += a[i][j] * b[i][j];
  return Math.acos(Math.min(1, Math.max(-1, (trace - 1) / 2)));
};

export function estimatePose(image, size, cam, previous = null) {
  const object = markerCorners(size);
  const start = initialPose(object, image, cam);
  if (!start || start.t.some((v) => !Number.isFinite(v))) return null;
  const a = refine(start, object, image, cam);
  const b = refine(flipped(a.pose), object, image, cam);
  let [best, other] = a.error <= b.error ? [a, b] : [b, a];
  // 2つの答えが同じくらい合うときは、直前の姿勢に近いほうを採用する
  if (previous && other.error < best.error * 2 + 0.15 &&
      angleBetween(other.pose.R, previous.R) + 0.05 < angleBetween(best.pose.R, previous.R)) {
    best = other;
  }
  return { ...best.pose, error: best.error };
}

export const focalFromFov = (width, fovDeg) => width / 2 / Math.tan((fovDeg * Math.PI) / 360);

export const fovFromFocal = (width, f) => (Math.atan(width / 2 / f) * 360) / Math.PI;

// いろいろな角度から見た四隅をもとに、全体が一番ぴったり合う画角(度)を探す。
// 戻り値の spread は、データを半分ずつに分けて求めた画角の差。大きいほど当てにならない。
export function calibrateFov(views, size, { width, cx, cy }) {
  const cost = (set, fov) => {
    const cam = { f: focalFromFov(width, fov), cx, cy };
    return set.reduce((s, v) => s + Math.min(4, estimatePose(v, size, cam)?.error ?? 4) ** 2, 0);
  };
  const search = (set) => {
    let best = 65, bestCost = Infinity;
    for (let fov = 40; fov <= 100; fov += 3) {
      const c = cost(set, fov);
      if (c < bestCost) { bestCost = c; best = fov; }
    }
    for (let step = 1; step > 0.05; step /= 2) {
      for (const fov of [best - step, best + step, best - 2 * step, best + 2 * step]) {
        const c = cost(set, fov);
        if (c < bestCost) { bestCost = c; best = fov; }
      }
    }
    return best;
  };
  const half = (k) => search(views.filter((_, i) => i % 2 === k));
  return { fov: search(views), spread: Math.abs(half(0) - half(1)) };
}
