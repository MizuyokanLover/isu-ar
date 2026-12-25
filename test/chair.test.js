import test from 'node:test';
import assert from 'node:assert/strict';
import * as chair from '../src/chair.js';

test('説明書の例：身長160cmなら座面400、前脚380、後ろ脚470', () => {
  assert.equal(chair.recommendedSeatHeight(160), 400);
  assert.deepEqual(chair.cutLengths({ seatHeight: 400, back: 70 }), { frontLeg: 380, backLeg: 470 });
});

test('選べる範囲なら、必ず材料から切り出せる', () => {
  const d = chair.normalizeDesign({ seatHeight: 9999, back: 9999, seat: 'Z' });
  const { frontLeg, backLeg } = chair.cutLengths(d);
  assert.ok(frontLeg < 450);
  assert.ok(backLeg <= 540);
  assert.equal(d.back, 70);
  assert.equal(d.seat, 'A');
});

test('座板の面積：Bは三角形2つ分、Cは丸めた角の分だけ減る', () => {
  assert.equal(chair.seatLighterPercent('A'), 0);
  assert.equal(chair.area(chair.seatOutline('B')), 220 * 220 - 80 * 140);
  const c = 220 * 220 - 2 * 60 * 60 * (1 - Math.PI / 4);
  assert.ok(Math.abs(chair.area(chair.seatOutline("C")) - c) < 10);
});

test('前脚がはみ出すのはCだけで、最大約15mm', () => {
  assert.equal(chair.legOverhang('A'), null);
  assert.equal(chair.legOverhang('B'), null);
  assert.ok(Math.abs(chair.legOverhang('C').max - 15.3) < 0.1);
});
