import test from 'node:test';
import assert from 'node:assert/strict';
import { createDetector, MARKER_SIZE } from '../src/detect.js';
import { calibrateFov, estimatePose, focalFromFov, project } from '../src/pose.js';
import { AR, viewPose, photo, apparentHeight } from './helpers.js';

const W = 960, H = 540;
const cam = (fov) => ({ f: focalFromFov(W, fov), cx: (W - 1) / 2, cy: (H - 1) / 2 });
const views = [];
for (const distance of [900, 1400, 2000])
  for (const pitch of [30, 45, 60])
    for (const yaw of [10, 80, 200]) views.push({ distance, pitch, yaw });

test('偽の写真からイスの高さ400mmを、誤差3%以内で再現できる', () => {
  const detect = createDetector(AR);
  let worst = 0;
  for (const v of views) {
    const truth = viewPose(v);
    const corners = detect(photo(truth, cam(65), W, H, { noise: 6, seed: 7 }));
    assert.ok(corners, `見つからない: ${JSON.stringify(v)}`);
    const est = estimatePose(corners, MARKER_SIZE, cam(65));
    const h = apparentHeight(400, truth, cam(65), est, cam(65), project);
    worst = Math.max(worst, Math.abs(h - 400));
    if (process.env.SHOW) console.log(JSON.stringify(v), 'z', est.t[2].toFixed(0), '高さ', h.toFixed(1), 'err', est.error.toFixed(3));
  }
  console.log(`最大のずれ ${worst.toFixed(1)}mm`);
  assert.ok(worst < 12);
});

test('カメラの画角の思い込みが違うときの影響', () => {
  for (const real of [55, 60, 70, 75]) {
    let worst = 0;
    for (const v of views) {
      const truth = viewPose(v);
      const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]]
        .map(([x, y]) => project(truth, [x * MARKER_SIZE / 2, y * MARKER_SIZE / 2, 0], cam(real)));
      const est = estimatePose(c, MARKER_SIZE, cam(65));
      const h = apparentHeight(400, truth, cam(real), est, cam(65), project);
      if (Math.abs(h - 400) > Math.abs(worst)) worst = h - 400;
    }
    console.log(`本当の画角 ${real}度を65度とみなす → 最大 ${worst.toFixed(0)}mm`);
  }
});

test('マーカーを24方向から映すと、カメラの画角を2度以内で測れる', () => {
  const detect = createDetector(AR);
  for (const real of [55, 65, 78]) {
    const seen = [];
    for (let i = 0; i < 24; i++) {
      const v = {
        distance: 550 + (i % 4) * 130, pitch: 28 + (i % 5) * 7, yaw: i * 47,
        offset: [((i % 3) - 1) * 90, ((i % 2) - 0.5) * 60],
      };
      const corners = detect(photo(viewPose(v), cam(real), W, H, { noise: 6, seed: i + 1 }));
      if (corners) seen.push(corners);
    }
    const t = performance.now();
    const { fov, spread } = calibrateFov(seen, MARKER_SIZE, { width: W, cx: (W - 1) / 2, cy: (H - 1) / 2 });
    console.log(`本当 ${real}度 → 測定 ${fov.toFixed(1)}度 (ばらつき ${spread.toFixed(1)}, ${seen.length}枚, ${(performance.now() - t).toFixed(0)}ms)`);
    assert.ok(Math.abs(fov - real) < 2);
  }
});
