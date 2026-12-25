// 位置が分かっている「偽の写真」を作る。
import { createRequire } from 'node:module';
import { rotationFromVector } from '../src/pose.js';
import { DICTIONARY, MARKER_ID, MARKER_SIZE } from '../src/detect.js';

export const { AR } = createRequire(import.meta.url)('../vendor/js-aruco2/aruco.js');
const code = new AR.Dictionary(DICTIONARY).codeList[MARKER_ID];

const mul = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));

// 床に置いたマーカーを、distance 離れて、見下ろす角度 pitch 度、横回り yaw 度で見る
export function viewPose({ distance, pitch, yaw, offset = [0, 0] }) {
  const rad = Math.PI / 180;
  const tilt = rotationFromVector([(90 + pitch) * rad, 0, 0]);
  return { R: mul(tilt, rotationFromVector([0, 0, yaw * rad])), t: [offset[0], offset[1], distance] };
}

function paper(x, y) {
  const cell = MARKER_SIZE / 8;
  const u = Math.floor((x + MARKER_SIZE / 2) / cell), v = Math.floor((MARKER_SIZE / 2 - y) / cell);
  if (Math.abs(x) > 105 || Math.abs(y) > 148) return 120; // 床
  if (u < 0 || v < 0 || u > 7 || v > 7) return 225;
  if (u === 0 || v === 0 || u === 7 || v === 7) return 35;
  return code[(v - 1) * 6 + (u - 1)] === '1' ? 225 : 35;
}

export function photo(pose, cam, width, height, { noise = 0, seed = 1 } = {}) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const data = new Uint8ClampedArray(width * height * 4);
  const { R, t } = pose;
  const n = [R[0][2], R[1][2], R[2][2]];
  const nt = n[0] * t[0] + n[1] * t[1] + n[2] * t[2];
  const S = 4;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const d = [(x + (i + 0.5) / S - 0.5 - cam.cx) / cam.f, (y + (j + 0.5) / S - 0.5 - cam.cy) / cam.f, 1];
      const k = nt / (n[0] * d[0] + n[1] * d[1] + n[2]);
      const p = [d[0] * k - t[0], d[1] * k - t[1], k - t[2]];
      sum += k > 0 ? paper(
        R[0][0] * p[0] + R[1][0] * p[1] + R[2][0] * p[2],
        R[0][1] * p[0] + R[1][1] * p[1] + R[2][1] * p[2],
      ) : 120;
    }
    const v = sum / (S * S) + (rand() + rand() + rand() - 1.5) * noise * 2;
    data.set([v, v, v, 255], (y * width + x) * 4);
  }
  return { width, height, data };
}

// 高さ h の点が、画面では実物の何mmの高さに見えるか
export function apparentHeight(h, truth, trueCam, est, cam, project) {
  const target = project(truth, [0, 0, h], trueCam);
  const base = project(truth, [0, 0, 0], trueCam);
  const drawn = project(est, [0, 0, h], cam);
  const len = (p) => Math.hypot(p[0] - base[0], p[1] - base[1]);
  return (h * len(drawn)) / len(target);
}
