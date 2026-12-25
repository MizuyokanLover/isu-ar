// 木の質感を、画像ファイルを使わずに計算で描く。
import * as THREE from '../vendor/three/three.module.js';

const hash = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const ease = (t) => t * t * (3 - 2 * t);
function noise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), u = ease(x - xi), v = ease(y - yi);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const smooth = (a, b, x) => ease(Math.min(1, Math.max(0, (x - a) / (b - a))));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// 年輪。ゆっくり濃くなり、急に薄くなる針葉樹らしい縞
const ring = (phase) => {
  const p = phase - Math.floor(phase);
  return smooth(0.35, 0.88, p) * (1 - smooth(0.9, 1, p));
};

function paint(widthPx, heightPx, widthMm, lengthMm, pixel) {
  const color = document.createElement('canvas');
  const relief = document.createElement('canvas');
  color.width = relief.width = widthPx;
  color.height = relief.height = heightPx;
  const cc = color.getContext('2d'), rc = relief.getContext('2d');
  const ci = cc.createImageData(widthPx, heightPx), ri = rc.createImageData(widthPx, heightPx);
  for (let y = 0; y < heightPx; y++) for (let x = 0; x < widthPx; x++) {
    const { rgb, h } = pixel((x / widthPx) * widthMm, (y / heightPx) * lengthMm);
    const i = (y * widthPx + x) * 4;
    ci.data.set([rgb[0], rgb[1], rgb[2], 255], i);
    ri.data.set([h * 255, h * 255, h * 255, 255], i);
  }
  cc.putImageData(ci, 0, 0);
  rc.putImageData(ri, 0, 0);
  const texture = (canvas) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  const map = texture(color);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bumpMap: texture(relief) };
}

// パイン集成材：細い板を貼り合わせた模様
function pine() {
  const edges = [0, 38, 79, 117, 160, 201, 240];
  return paint(960, 960, 240, 240, (c, l) => {
    let k = 0;
    while (c >= edges[k + 1]) k++;
    const joint = 50 + hash(k, 1, 5) * 150;
    const piece = k * 2 + (l > joint ? 1 : 0);
    const s = 100 + piece;
    const local = c - (edges[k] + edges[k + 1]) / 2;
    const heart = (hash(piece, 2, 5) - 0.5) * 50;
    const flat = hash(piece, 3, 5) > 0.4;
    const wave = (noise(c * 0.03, l * 0.009, s) - 0.5) * 9 + (noise(c * 0.09, l * 0.03, s) - 0.5) * 1.6;
    const r = flat
      ? Math.hypot((local - heart * 0.4 + wave) * 0.8, 9 + (l - joint * 0.6) * 0.075) * 0.42
      : (local + heart + wave) * 0.32;
    const late = ring(r + 40);
    const fibre = noise(c * 7, l * 0.12, s) - 0.5;
    const cloud = noise(c * 0.05, l * 0.02, s + 9) - 0.5;
    let rgb = mix([226, 199, 156], [172, 122, 74], late * 0.68);
    const tone = (hash(piece, 4, 5) - 0.5) * 22 + fibre * 20 + cloud * 16;
    rgb = [rgb[0] + tone, rgb[1] + tone * 1.05, rgb[2] + tone * 1.2];
    let h = 0.6 + late * 0.12 + fibre * 0.3;
    const knot = Math.hypot(c - 139, (l - 78) * 0.8);
    if (knot < 9) {
      const t = 1 - smooth(3.2, 8, knot + (noise(c * 0.5, l * 0.5, 3) - 0.5) * 2);
      rgb = mix(rgb, mix([150, 92, 48], [116, 66, 34], ring(knot * 0.6)), t * 0.85);
    }
    const seam = Math.min(c - edges[k], edges[k + 1] - c, Math.abs(l - joint));
    if (seam < 0.35) { rgb = mix(rgb, [150, 108, 62], 0.45); h = 0.35; }
    return { rgb, h };
  });
}

// イエローポプラ：色が淡く、木目がおとなしい広葉樹
function poplar() {
  return paint(512, 1536, 200, 600, (c, l) => {
    const wave = (noise(c * 0.02, l * 0.004, 21) - 0.5) * 22 + (noise(c * 0.08, l * 0.012, 22) - 0.5) * 3;
    const late = ring((c + wave) * 0.13);
    const fibre = noise(c * 6, l * 0.08, 23) - 0.5;
    const streak = smooth(0.62, 0.85, noise(c * 0.045, l * 0.0025, 24));
    let rgb = mix([214, 200, 168], [178, 158, 120], late * 0.5);
    rgb = mix(rgb, [176, 170, 134], streak * 0.5);
    const tone = fibre * 20;
    return { rgb: rgb.map((v) => v + tone), h: 0.6 + fibre * 0.3 };
  });
}

// 木口（年輪が見える切り口）
function endGrain(light, dark) {
  return paint(256, 256, 60, 60, (c, l) => {
    const r = Math.hypot(c - 22, l + 34) + (noise(c * 0.1, l * 0.1, 31) - 0.5) * 2;
    const fibre = noise(c * 4, l * 4, 32) - 0.5;
    return { rgb: mix(light, dark, ring(r * 0.36) * 0.6).map((v) => v + fibre * 18), h: 0.55 + fibre * 0.4 };
  });
}

export function createWood() {
  const material = (maps, roughness) =>
    new THREE.MeshStandardMaterial({ ...maps, bumpScale: 0.6, roughness, metalness: 0, envMapIntensity: 0.6 });
  return {
    pine: { size: [240, 240], materials: [material(pine(), 0.62), material(endGrain([204, 170, 122], [150, 104, 62]), 0.8)] },
    poplar: { size: [200, 600], materials: [material(poplar(), 0.66), material(endGrain([194, 178, 142], [156, 138, 102]), 0.82)] },
  };
}
