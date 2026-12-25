import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { RoomEnvironment } from '../vendor/three/RoomEnvironment.js';
import * as chair from './chair.js';
import { createChair } from './model.js';
import { startAr } from './ar.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage'), canvas = $('view');

// ---- 設計（この画面を閉じると消える。保存も送信もしない） ----
let design = { ...chair.DEFAULT_DESIGN };
let accepted = false; // Cの問いに「このまま進む」と答えたか

const SEATS = { A: '四角', B: '後ろ斜め', C: '前が丸い' };
for (const [key, name] of Object.entries(SEATS)) {
  const points = chair.seatOutline(key).map(([x, d]) => `${(x + 110).toFixed(1)},${(220 - d).toFixed(1)}`).join(' ');
  const label = document.createElement('label');
  label.innerHTML = `<input type="radio" name="seat" value="${key}"><svg viewBox="-6 -6 232 232" aria-hidden="true"><polygon points="${points}"/></svg><span>${name}</span>`;
  $('seats').append(label);
}

// ---- 3D ----
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const anchor = new THREE.Group(); // ARではマーカーの位置へ動かす
scene.add(anchor);
const model = createChair();
anchor.add(model.root);

const sun = new THREE.DirectionalLight(0xfff6ea, 1.75);
sun.position.set(-450, 1100, 520);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -420, right: 420, top: 520, bottom: -420, near: 200, far: 2200 });
sun.shadow.normalBias = 0.6;
sun.shadow.radius = 7;
anchor.add(sun, sun.target);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.2 }));
floor.receiveShadow = true;
anchor.add(floor);

const camera = new THREE.PerspectiveCamera(32, 1, 20, 8000);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enablePan: false, minDistance: 350, maxDistance: 2600, maxPolarAngle: Math.PI * 0.495 });
controls.addEventListener('change', () => { dirty = true; });

let dirty = true;
let ar = null;

const VIEWS = { corner: [0.62, 0.62, 1], top: [0, 1, 0.001], front: [0, 0.12, 1], side: [1, 0.12, 0] };
function look(name) {
  const middle = (design.seatHeight + design.back) / 2;
  controls.target.set(0, name === 'top' ? design.seatHeight : middle, 0);
  const distance = (name === 'top' ? 620 : 1250) * Math.max(1, 1 / camera.aspect);
  camera.position.copy(controls.target).addScaledVector(new THREE.Vector3(...VIEWS[name]).normalize(), distance);
  controls.update();
  dirty = true;
}

function layout() {
  const w = stage.clientWidth, h = stage.clientHeight;
  let rect = { left: 0, top: 0, width: w, height: h };
  if (ar) {
    const s = Math.min(w / ar.width, h / ar.height);
    rect = { width: ar.width * s, height: ar.height * s };
    rect.left = (w - rect.width) / 2;
    rect.top = (h - rect.height) / 2;
  }
  for (const el of [canvas, $('video')]) {
    for (const k of ['left', 'top', 'width', 'height']) el.style[k] = `${rect[k]}px`;
  }
  renderer.setSize(rect.width, rect.height, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  dirty = true;
}
new ResizeObserver(layout).observe(stage);

renderer.setAnimationLoop(() => {
  if (ar) {
    ar.update(anchor);
    renderer.render(scene, ar.camera);
  } else if (dirty) {
    dirty = false;
    renderer.render(scene, camera);
  }
});

// ---- 画面とのつなぎ ----
function show() {
  design = chair.normalizeDesign(design);
  for (const key of ['seatHeight', 'back']) {
    $(key).value = design[key];
    if (document.activeElement !== $(`${key}Number`)) $(`${key}Number`).value = design[key];
  }
  document.querySelector(`[name=seat][value=${design.seat}]`).checked = true;
  const { frontLeg, backLeg } = chair.cutLengths(design);
  $('frontLeg').textContent = `${frontLeg} mm`;
  $('backLeg').textContent = `${backLeg} mm`;
  const lighter = chair.seatLighterPercent(design.seat);
  $('seatNote').textContent = lighter ? `四角の座板より、約${Math.round(lighter)}%軽くなります。` : '材料のままの大きさ（220mm × 220mm）です。';
  const asking = !!chair.legOverhang(design.seat) && !accepted;
  $('question').hidden = !asking;
  model.update(design);
  model.highlight(asking);
  dirty = true;
}
const change = (part) => { design = { ...design, ...part }; show(); };

for (const key of ['seatHeight', 'back']) {
  const { min, max } = chair.LIMITS[key];
  const number = $(`${key}Number`);
  Object.assign($(key), { min, max });
  Object.assign(number, { min, max });
  $(key).addEventListener('input', (e) => change({ [key]: Number(e.target.value) }));
  number.addEventListener('input', () => {
    const v = Number(number.value);
    if (number.value !== '' && v >= min && v <= max) change({ [key]: v });
  });
  // 範囲の外の数字は、入力を終えたときに一番近い値へ直す
  number.addEventListener('change', () => {
    if (number.value !== '') change({ [key]: Number(number.value) });
    number.value = design[key];
  });
}
$('seats').addEventListener('change', (e) => { accepted = false;
  change({ seat: e.target.value });
  if (!$('question').hidden) $('question').scrollIntoView({ block: 'center' });
});
$('keep').addEventListener('click', () => { accepted = true; show(); });
$('rethink').addEventListener('click', () => document.querySelector('[name=seat]:checked').focus());
$('useGuide').addEventListener('click', () => {
  const cm = Number($('body').value);
  if (!(cm >= 110 && cm <= 200)) {
    $('guideNote').textContent = '身長を、110〜200cmの数字で入れてください。';
    return;
  }
  const guide = chair.recommendedSeatHeight(cm);
  change({ seatHeight: guide });
  $('guideNote').textContent = design.seatHeight === guide
    ? `${cm}cm ÷ 4 = ${guide}mm。ここから自分に合わせて調整しましょう。`
    : `目安は${guide}mmですが、材料の長さから${design.seatHeight}mmまでにしています。`;
});
$('views').addEventListener('click', (e) => e.target.dataset.view && look(e.target.dataset.view));

// ---- AR ----
const say = (text) => { $('message').hidden = !text; if ($('message').textContent !== text) $('message').textContent = text; };

function closeAr(text = '') {
  ar?.stop();
  ar = null;
  stage.classList.remove('ar');
  $('video').hidden = $('cameraTools').hidden = true;
  $('views').hidden = false;
  $('toggleAr').textContent = '実物大で置いてみる';
  anchor.visible = true;
  anchor.matrixAutoUpdate = true;
  anchor.position.set(0, 0, 0);
  anchor.quaternion.identity();
  anchor.scale.set(1, 1, 1);
  controls.enabled = true;
  say(text);
  layout();
}

async function openAr(deviceId) {
  $('toggleAr').disabled = true;
  say('カメラを準備しています…');
  try {
    ar?.stop();
    ar = null;
    ar = await startAr({ video: $('video'), AR: window.AR, say, deviceId });
    ar.onEnd = () => closeAr('カメラが止まりました。もう一度「実物大で置いてみる」を押してください。');
    stage.classList.add('ar');
    $('video').hidden = $('cameraTools').hidden = false;
    $('views').hidden = true;
    $('switchCamera').hidden = ar.devices.length < 2;
    $('toggleAr').textContent = '3Dの画面にもどる';
    controls.enabled = false;
    layout();
  } catch (error) {
    console.error(error);
    closeAr({
      NotAllowedError: 'カメラの使用が許可されていません。アドレスバーのカメラの印から許可してください。',
      NotFoundError: 'カメラが見つかりません。',
      NotReadableError: 'ほかのアプリがカメラを使っています。閉じてから、もう一度押してください。',
    }[error.name] ?? 'カメラを使えませんでした。先生に知らせてください。');
  } finally {
    $('toggleAr').disabled = false;
  }
}
$('toggleAr').addEventListener('click', () => (ar ? closeAr() : openAr()));
$('switchCamera').addEventListener('click', () => {
  const i = ar.devices.indexOf(ar.deviceId);
  openAr(ar.devices[(i + 1) % ar.devices.length]);
});
$('calibrate').addEventListener('click', () => ar?.calibrate());

show();
layout();
look('corner');

if (new URLSearchParams(location.search).has('info')) {
  let frames = 0;
  const count = () => { frames++; requestAnimationFrame(count); };
  count();
  $('info').hidden = false;
  setInterval(() => {
    const items = { 画面の更新: `${frames}回/秒`, ...(ar ? ar.info() : { カメラ: '停止中' }) };
    frames = 0;
    $('info').textContent = Object.entries(items).map(([k, v]) => `${k}：${v}`).join('\n');
  }, 1000);
}
