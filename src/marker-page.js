import { DICTIONARY, MARKER_ID, MARKER_SIZE } from './detect.js';

const code = new window.AR.Dictionary(DICTIONARY).codeList[MARKER_ID];
const cell = MARKER_SIZE / 8;
const left = (210 - MARKER_SIZE) / 2, top = 28;
const rect = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;

let svg = `<text x="105" y="17">イスの後ろ</text>${rect(left, top, MARKER_SIZE, MARKER_SIZE, '#000')}`;
[...code].forEach((bit, i) => {
  if (bit === '1') svg += rect(left + ((i % 6) + 1) * cell, top + (Math.floor(i / 6) + 1) * cell, cell + 0.12, cell + 0.12, '#fff');
});
const y = top + MARKER_SIZE;
svg += `<text x="105" y="${y + 14}">イスの前（すわる人の足がくる側）</text>`;
svg += `<path d="M55 ${y + 36}H155M55 ${y + 31}V${y + 41}M155 ${y + 31}V${y + 41}" stroke="#000" stroke-width=".3" fill="none"/>`;
for (let i = 1; i < 10; i++) svg += `<path d="M${55 + i * 10} ${y + 33.5}V${y + 38.5}" stroke="#000" stroke-width=".2"/>`;
svg += `<text x="105" y="${y + 50}">定規で測って、ちょうど10cmなら正しい大きさです</text>`;
svg += `<text x="105" y="${y + 59}">10cmでなければ、倍率100%で印刷し直してください</text>`;
document.getElementById('sheet').innerHTML = svg;
document.getElementById('print').addEventListener('click', () => window.print());
