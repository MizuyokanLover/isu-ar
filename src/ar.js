// カメラの映像からマーカーを探し、イスを置く位置を決める。
// 映像はこの画面の中だけで処理する。保存も送信もしない。
import * as THREE from '../vendor/three/three.module.js';
import { MARKER_SIZE, createDetector } from './detect.js';
import { calibrateFov, estimatePose, focalFromFov, fovFromFocal } from './pose.js';

const DETECT_WIDTH = 960;
const LOST_AFTER = 500; // この時間(ms)見失ったら、イスを消す
const VIEWS_NEEDED = 24;
const DEFAULT_FOV = 65;

// 画角はカメラの性質で、個人の情報ではない。次に使うときのために端末の中へ残す
const fovKey = (label) => `isu-ar.fov.${label}`;
const loadFov = (label) => {
  try { const v = Number(localStorage.getItem(fovKey(label))); return v >= 40 && v <= 100 ? v : null; } catch { return null; }
};
const saveFov = (label, fov) => { try { localStorage.setItem(fovKey(label), fov.toFixed(2)); } catch { /* 残せなくても使える */ } };

export async function startAr({ video, AR, say, deviceId }) {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotFoundError');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      width: { ideal: 1280 }, height: { ideal: 720 },
      ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }),
    },
  });
  const track = stream.getVideoTracks()[0];
  try {
    video.srcObject = stream;
    await video.play();
  } catch (error) {
    track.stop();
    throw error;
  }
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').map((d) => d.deviceId);

  const width = video.videoWidth, height = video.videoHeight;
  const w = Math.min(DETECT_WIDTH, width), h = Math.round((height * w) / width);
  const work = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = work.getContext('2d', { willReadFrequently: true });
  const detect = createDetector(AR);
  const camera = new THREE.PerspectiveCamera(50, width / height, 20, 20000);
  const center = { cx: (w - 1) / 2, cy: (h - 1) / 2 };

  let fov = loadFov(track.label);
  let calibrated = fov !== null;
  let intrinsics;
  const setFov = (value) => {
    fov = value;
    intrinsics = { f: focalFromFov(w, fov), ...center };
    camera.fov = fovFromFocal(h, intrinsics.f);
    camera.updateProjectionMatrix();
  };
  setFov(fov ?? DEFAULT_FOV);

  let raw = null, seenAt = -Infinity, lastTime = -1, lastCorners = null;
  let views = null; // カメラの調整中は、集めた四隅の配列
  let note = '', noteUntil = 0;
  const position = new THREE.Vector3(), rotation = new THREE.Quaternion();
  let placed = false;
  let cost = 0, nextLook = 0, looks = 0, hits = 0;

  const flash = (text) => { note = text; noteUntil = performance.now() + 5000; };

  function look(now) {
    const begin = performance.now();
    ctx.drawImage(video, 0, 0, w, h);
    const corners = detect(ctx.getImageData(0, 0, w, h));
    if (corners) {
      const pose = estimatePose(corners, MARKER_SIZE, intrinsics, now - seenAt < LOST_AFTER ? raw : null);
      if (pose) { follow(pose, now); raw = pose; seenAt = now; }
      if (views) collect(corners);
    }
    lastCorners = corners;
    looks++;
    if (corners) hits++;
    // 遅い機種でも画面が固まらないように、かかった時間と同じだけ休む
    const spent = performance.now() - begin;
    cost = cost ? cost * 0.9 + spent * 0.1 : spent;
    nextLook = begin + spent * 2;
  }

  // 手ぶれで揺れないように、少しの動きはなめらかに、大きな動きはすぐに追いかける
  function follow({ R, t }, now) {
    const m = new THREE.Matrix4().set(
      R[0][0], R[0][2], -R[0][1], 0,
      -R[1][0], -R[1][2], R[1][1], 0,
      -R[2][0], -R[2][2], R[2][1], 0,
      0, 0, 0, 1);
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    const p = new THREE.Vector3(t[0], -t[1], -t[2]);
    if (!placed || now - seenAt > LOST_AFTER) { position.copy(p); rotation.copy(q); placed = true; return; }
    const move = p.distanceTo(position) / p.length() + q.angleTo(rotation);
    const a = Math.min(1, 0.18 + move * 14);
    position.lerp(p, a);
    rotation.slerp(q, a);
  }

  const gap = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));

  function collect(corners) {
    const steady = lastCorners && gap(corners, lastCorners) < 3; // 動いてぶれた映像は使わない
    if (!steady || !views.every((v) => gap(v, corners) > w * 0.035)) return;
    views.push(corners);
    if (views.length < VIEWS_NEEDED) return;
    const result = calibrateFov(views, MARKER_SIZE, { width: w, ...center });
    views = null;
    if (result.spread > 4 || result.fov < 42 || result.fov > 98) {
      flash('うまく調整できませんでした。マーカーを平らに置いて、もう一度「カメラの調整」を押してください。');
      return;
    }
    setFov(result.fov);
    calibrated = true;
    saveFov(track.label, result.fov);
    flash('カメラの調整ができました。');
  }

  const session = {
    width, height, camera, devices, deviceId: track.getSettings().deviceId, onEnd: null,
    calibrate() { views = views ? null : []; noteUntil = 0; },
    // 先生が動作を確かめるための数字（?info を付けて開いたときだけ表示）
    info: () => ({
      カメラ: `${width}×${height}`,
      認識にかかる時間: `${cost.toFixed(0)}ms`,
      認識できた割合: looks ? `${Math.round((hits / looks) * 100)}%` : '-',
      画角: `${fov.toFixed(1)}度${calibrated ? '（調整ずみ）' : '（未調整）'}`,
      マーカーまで: placed ? `${Math.round(position.length() / 10)}cm` : '-',
    }),
    update(anchor) {
      const now = performance.now();
      if (video.readyState >= 2 && video.currentTime !== lastTime && now >= nextLook) { lastTime = video.currentTime; look(now); }
      const visible = placed && now - seenAt < LOST_AFTER;
      anchor.visible = visible;
      anchor.position.copy(position);
      anchor.quaternion.copy(rotation);
      if (views) say(`調整中：マーカーを大きく映したまま、ななめから向きを変えて、ゆっくり一周してください（${views.length} / ${VIEWS_NEEDED}）`);
      else if (now < noteUntil) say(note);
      else if (!visible) say('マーカーを床に置いて、全体が映るようにカメラを向けてください');
      else say(calibrated ? '' : 'はじめに一度「カメラの調整」をすると、大きさが正確になります');
    },
    stop() {
      track.onended = null;
      stream.getTracks().forEach((tr) => tr.stop());
      video.srcObject = null;
    },
  };
  track.onended = () => session.onEnd?.();
  return session;
}
