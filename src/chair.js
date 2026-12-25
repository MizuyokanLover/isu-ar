// イスの寸法計算。単位はすべて mm。
// 数字の元は、教材「技術の見方・考え方を育てる椅子 900」の説明書。

export const BOARD = 20; // 板の厚さ
export const LEG_WIDTH = 60; // 脚とヌキの幅
export const SEAT = 220; // 座板の一辺
export const LEG_FROM_FRONT = 20; // 座板の前の縁から前脚まで

// 前脚は長さ900の材料から2本取る。のこぎりの切りしろを見て、1本445までにする。
export const LIMITS = {
  seatHeight: { min: 300, max: 465 },
  back: { min: 0, max: 70 }, // ホゾ穴が加工済みなので、70より長くはできない
};

const B_CUT_SIDE = 80;
const B_KEEP_FRONT = 80;
export const C_RADIUS = 60; // 仮の値。試作品を見て調整する

export const DEFAULT_DESIGN = { seatHeight: 400, back: 70, seat: 'A' };

const clamp = (v, { min, max }) => Math.min(max, Math.max(min, v));

export function normalizeDesign(design) {
  return {
    seatHeight: clamp(Math.round(design.seatHeight), LIMITS.seatHeight),
    back: clamp(Math.round(design.back), LIMITS.back),
    seat: ['A', 'B', 'C'].includes(design.seat) ? design.seat : 'A',
  };
}

// 身長(cm)から、座面の高さの目安(mm)を出す。身長 ÷ 4。
export function recommendedSeatHeight(bodyHeightCm) {
  return Math.round((bodyHeightCm * 10) / 4);
}

export function cutLengths({ seatHeight, back }) {
  return { frontLeg: seatHeight - BOARD, backLeg: seatHeight + back };
}

// 座板の輪郭。x は左右(中央が0)、d は前の縁からの距離。
export function seatOutline(seat) {
  const w = SEAT / 2;
  if (seat === 'B') {
    return [
      [-w, 0], [w, 0], [w, B_KEEP_FRONT],
      [w - B_CUT_SIDE, SEAT], [-w + B_CUT_SIDE, SEAT], [-w, B_KEEP_FRONT],
    ];
  }
  if (seat === 'C') {
    const r = C_RADIUS;
    const steps = 20;
    const arc = (cx, from) =>
      Array.from({ length: steps + 1 }, (_, i) => {
        const a = from + (i / steps) * (Math.PI / 2);
        return [cx + r * Math.cos(a), r + r * Math.sin(a)];
      });
    return [...arc(-w + r, Math.PI), ...arc(w - r, Math.PI * 1.5), [w, SEAT], [-w, SEAT]];
  }
  return [[-w, 0], [w, 0], [w, SEAT], [-w, SEAT]];
}

export function area(points) {
  let sum = 0;
  points.forEach(([x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length];
    sum += x1 * y2 - x2 * y1;
  });
  return Math.abs(sum) / 2;
}

// 四角の座板とくらべて、何%軽くなったか
export function seatLighterPercent(seat) {
  return (1 - area(seatOutline(seat)) / (SEAT * SEAT)) * 100;
}

// 前の縁から d の位置で、座板の横の縁がどれだけ内側にあるか
export function sideInset(seat, d) {
  if (seat !== 'C' || d >= C_RADIUS) return 0;
  return C_RADIUS - Math.sqrt(C_RADIUS ** 2 - (C_RADIUS - d) ** 2);
}

// 右の前脚が座板からはみ出す部分の輪郭。はみ出さなければ null。
export function legOverhang(seat) {
  const start = LEG_FROM_FRONT;
  const end = LEG_FROM_FRONT + LEG_WIDTH;
  const max = Math.min(BOARD, sideInset(seat, start));
  if (max <= 0) return null;
  const w = SEAT / 2;
  const inner = [];
  for (let d = start; d <= end; d += 2) {
    const inset = Math.min(BOARD, sideInset(seat, d));
    inner.push([w - inset, d]);
    if (inset <= 0) break;
  }
  return { max, outline: [[w, start], ...inner.reverse()] };
}
