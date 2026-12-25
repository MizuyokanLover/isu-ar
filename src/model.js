// 部品を説明書どおりの位置に組み立てる。
// 座標は x:左右 y:上 z:前。原点は、イスが床に占める長方形の中央。単位は mm。
import * as THREE from '../vendor/three/three.module.js';
import { BOARD, LEG_FROM_FRONT, LEG_WIDTH, SEAT, cutLengths, legOverhang, seatOutline } from './chair.js';
import { createWood } from './wood.js';

const FRONT = (SEAT + BOARD) / 2; // 座板の前の縁の z
const END_SIZE = 60;

// 輪郭を厚みのある板にする。輪郭は [x, y]、厚みは z 方向（0〜thickness）
function slab(points, thickness, bevel) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel,
    bevelThickness: bevel, bevelSegments: 2, steps: 1,
  });
  return g.translate(0, 0, bevel);
}

const box = (w, h, d, bevel = 1) =>
  slab([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], d, bevel).translate(0, 0, -d / 2);

// 木目の向き(grain)に合わせて模様を貼り、切り口には木口の模様を使う
function applyGrain(geometry, grain, [across, along], offset) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const p = g.attributes.position;
  const others = [0, 1, 2].filter((a) => a !== grain);
  const long = [], end = [];
  const v = [0, 1, 2].map(() => new THREE.Vector3());
  const n = new THREE.Vector3(), e = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    v.forEach((q, k) => q.fromBufferAttribute(p, i + k));
    n.subVectors(v[1], v[0]).cross(e.subVectors(v[2], v[0])).normalize();
    const isEnd = Math.abs(n.getComponent(grain)) > 0.75;
    const side = Math.abs(n.getComponent(others[0])) > Math.abs(n.getComponent(others[1])) ? others[1] : others[0];
    (isEnd ? end : long).push(...v.flatMap((q) => [q.x, q.y, q.z,
      ...(isEnd
        ? [q.getComponent(others[0]) / END_SIZE, q.getComponent(others[1]) / END_SIZE]
        : [(q.getComponent(side) + offset[0]) / across, (q.getComponent(grain) + offset[1]) / along])]));
  }
  const all = [...long, ...end];
  const count = all.length / 5;
  const pos = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    pos.set(all.slice(i * 5, i * 5 + 3), i * 3);
    uv.set(all.slice(i * 5 + 3, i * 5 + 5), i * 2);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.addGroup(0, long.length / 5, 0);
  out.addGroup(long.length / 5, end.length / 5, 1);
  out.computeVertexNormals();
  geometry.dispose();
  return out;
}

export function createChair() {
  const wood = createWood();
  const root = new THREE.Group();
  const warning = new THREE.MeshBasicMaterial({ color: 0xe2461f, transparent: true, opacity: 0.88 });
  let marks = [];

  const add = (geometry, kind, grain, offset) => {
    const mesh = new THREE.Mesh(applyGrain(geometry, grain, wood[kind].size, offset), wood[kind].materials);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  };

  function update(design) {
    root.children.forEach((m) => m.geometry.dispose());
    root.clear();
    marks = [];
    const { seatHeight } = design;
    const { frontLeg, backLeg } = cutLengths(design);
    const under = seatHeight - BOARD;
    const at = (d) => FRONT - d;

    // 座板：輪郭 (x, 前からの距離) を水平に寝かせると、前からの距離が奥行きになる
    const seat = slab(seatOutline(design.seat), BOARD, 1.4)
      .rotateX(-Math.PI / 2).translate(0, under, FRONT);
    add(seat, 'pine', 2, [120, 120]);

    const legZ = at(LEG_FROM_FRONT + LEG_WIDTH / 2);
    [-1, 1].forEach((s) => add(
      box(BOARD, frontLeg, LEG_WIDTH).translate(s * (SEAT / 2 - BOARD / 2), frontLeg / 2, legZ),
      'poplar', 1, [s > 0 ? 40 : 150, s > 0 ? 20 : 75]));
    add(box(LEG_WIDTH, backLeg, BOARD).translate(0, backLeg / 2, at(SEAT + BOARD / 2)), 'poplar', 1, [90, 30]);

    // ヌキ。両端のホゾは脚を貫いて、外側から四角く見える
    const railY = under - LEG_WIDTH / 2;
    add(box(SEAT - BOARD * 2, LEG_WIDTH, BOARD, 0.6).translate(0, railY, legZ), 'poplar', 0, [70, 200]);
    add(box(SEAT + 0.6, BOARD, BOARD, 0.2).translate(0, railY, legZ), 'poplar', 0, [70, 200]);
    const railB = SEAT - BOARD;
    add(box(BOARD, LEG_WIDTH - 0.3, railB, 0.6).translate(0, railY, at(BOARD + railB / 2)), 'poplar', 2, [130, 400]);
    add(box(BOARD, BOARD, BOARD + 0.6, 0.2).translate(0, railY, at(SEAT + BOARD / 2)), 'poplar', 2, [130, 400]);

    const over = legOverhang(design.seat);
    if (over) {
      [-1, 1].forEach((s) => {
        const pts = over.outline.map(([x, d]) => new THREE.Vector2(x * s, -at(d)));
        const mesh = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateX(-Math.PI / 2), warning);
        mesh.position.y = frontLeg + 0.6;
        mesh.visible = false;
        marks.push(mesh);
        root.add(mesh);
      });
    }
  }

  return { root, update, highlight: (on) => marks.forEach((m) => { m.visible = on; }) };
}
