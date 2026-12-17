// Builds system-diagram.svg, then prints the PDF and a PNG preview with Chrome.
// Run from this folder:  node render.mjs
// The SVG is the editable source; it uses live text (Arial, Palatino Linotype).
import {writeFileSync, existsSync, rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {dirname, join} from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const NAME = 'system-diagram';
const W = 1600, H = 820;            // Drawing units. The page is 2400 x 1230 pt.
const out = [];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// ---- primitives -------------------------------------------------------------
function box(x, y, w, h, title, subs = [], cls = '') {
  const cx = x + w / 2;
  let ty = y + (h - (20 + subs.length * 16 + (subs.length ? 4 : 0))) / 2 + 15;
  out.push(`<rect class="box ${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/>`);
  out.push(`<text class="title ${cls}" x="${cx}" y="${ty}">${esc(title)}</text>`);
  ty += 22;
  for (const s of subs) { out.push(`<text class="sub" x="${cx}" y="${ty}">${esc(s)}</text>`); ty += 16; }
}
function arrow(points, cls = '') {
  const d = points.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ');
  const head = cls.includes('amber') ? 'headAmber' : cls.includes('dash') ? 'headGrey' : 'head';
  out.push(`<path class="line ${cls}" d="${d}" marker-end="url(#${head})"/>`);
}
const label = (x, y, text, cls = '') => out.push(`<text class="edge ${cls}" x="${x}" y="${y}">${esc(text)}</text>`);
const rule = (y, x1 = 40, x2 = 1560) => out.push(`<line class="rule" x1="${x1}" y1="${y}" x2="${x2}" y2="${y}"/>`);
const head = (x1, x2, text) => out.push(`<text class="group" x="${(x1 + x2) / 2}" y="82">${esc(text)}</text>`);
function row(n, y, a, b = '') {
  out.push(`<text class="rownum" x="40" y="${y + 12}">${n}</text>`);
  out.push(`<text class="rowname" x="68" y="${b ? y - 3 : y + 6}">${esc(a)}</text>`);
  if (b) out.push(`<text class="rowname" x="68" y="${y + 16}">${esc(b)}</text>`);
}

// ---- layout -----------------------------------------------------------------
const BH = 80, R = [110, 220, 330, 450], mid = i => R[i] + BH / 2;
const PERF = 185, PW = 140, CAP = 355, CW = 120, BR = 520, BRW = 170;
const PYA = 790, AW = 160, PYB = 975, BW = 145, EOS = 1250, EW = 130, RIG = 1420, RW = 140, GATE = 1162;

// The two programs on the laptop.
out.push(`<rect class="inset" x="${BR - 15}" y="96" width="${BRW + 30}" height="450" rx="8"/>`);
out.push(`<rect class="inset" x="${PYA - 15}" y="96" width="${PYB + BW + 30 - PYA}" height="450" rx="8"/>`);
head(PERF, PERF + PW, 'Performer');
head(CAP, CAP + CW, 'Capture');
head(BR, BR + BRW, 'Browser page');
head(PYA, PYB + BW, 'Python bridge · same laptop');
head(EOS, EOS + EW, 'Lighting console');
head(RIG, RIG + RW, 'Movement Lab rig');

row(1, mid(0), 'Speech', 'to look');
row(2, mid(1), 'Gesture', 'to look');
row(3, mid(2), 'Hand distance', 'to fill');
row(4, mid(3), 'Feedback', 'and safety');

// Lane 1 · speech
box(PERF, R[0], PW, BH, 'Spoken phrase', ['five phrases']);
box(CAP, R[0], CW, BH, 'Microphone');
box(BR, R[0], BRW, BH, 'Audio capture', ['16 kHz']);
box(PYA, R[0], AW, BH, 'Speech recognition', ['Vosk, offline']);
arrow([[PERF + PW, mid(0)], [CAP, mid(0)]]);
arrow([[CAP + CW, mid(0)], [BR, mid(0)]]);
arrow([[BR + BRW, mid(0)], [PYA, mid(0)]]);
arrow([[PYA + AW, mid(0)], [PYB, mid(0)]]);

// Lane 2 · gesture
box(PERF, R[1], PW, BH, 'Held gesture', ['palm · fist · fire · ankh']);
box(CAP, R[1], CW, R[2] + BH - R[1], 'Camera');
box(BR, R[1], BRW, BH, 'Gesture hold', ['MediaPipe, 0.6–0.7 s hold']);
arrow([[PERF + PW, mid(1)], [CAP, mid(1)]]);
arrow([[CAP + CW, mid(1)], [BR, mid(1)]]);
arrow([[BR + BRW, mid(1)], [PYB, mid(1)]]);

// Lane 3 · hand distance
box(PERF, R[2], PW, BH, 'Two hands', ['distance apart']);
box(BR, R[2], BRW, BH, 'Hand spacing', ['MediaPipe, palm to palm']);
arrow([[PERF + PW, mid(2)], [CAP, mid(2)]]);
arrow([[CAP + CW, mid(2)], [BR, mid(2)]]);
arrow([[BR + BRW, mid(2)], [PYB, mid(2)]]);

const GX = (BR + BRW + PYA) / 2;
label(GX, 82, 'local HTTP', 'c');
label(GX, mid(0) - 9, 'audio', 'c');
label(GX, mid(1) - 9, 'gesture', 'c');
label(GX, mid(2) - 9, 'distance', 'c');

// What each input becomes.
box(PYB, R[0], BW, R[1] + BH - R[0], 'Look', ['level and colour', 'for every light,', '2 s between cues']);
out.push(`<rect class="box" x="${PYB}" y="${R[2]}" width="${BW}" height="${BH}" rx="6"/>`);
out.push(`<text class="title" x="${PYB + BW / 2}" y="${R[2] + 24}">Fill</text>`);
out.push(`<text class="sub" x="${PYB + BW / 2}" y="${R[2] + 42}">5 steps, back wall</text>`);
out.push(`<text class="sub" x="${PYB + BW / 2}" y="${R[2] + 57}">to performer</text>`);
['on', 'on', 'half', 'off', 'off'].forEach((s, i) => out.push(`<circle class="lamp ${s}" cx="${PYB + BW / 2 - 32 + i * 16}" cy="${R[2] + 69}" r="4.5"/>`));

// Console and rig.
const TALL = R[2] + BH - R[0], LOOKY = (R[0] + R[1] + BH) / 2;
box(EOS, R[0], EW, TALL, 'ETC Eos');
box(RIG, R[0], RW, TALL, '18 lights', ['RGBW zoom pars,', 'two rows of nine']);
arrow([[PYB + BW, LOOKY], [EOS, LOOKY]]);
arrow([[PYB + BW, mid(2)], [EOS, mid(2)]]);
arrow([[EOS + EW, R[0] + TALL / 2], [RIG, R[0] + TALL / 2]]);
label(1212, LOOKY - 10, 'OSC', 'c strong');
label(1212, LOOKY + 19, 'TCP 3032', 'c');

// Lane 4 · feedback and safety
box(BR, R[3], BRW, BH, 'Performer’s screen', ['status text, step dots,', '3D stage preview']);
arrow([[PYA - 15, mid(3)], [BR + BRW, mid(3)]], 'dash');
label(GX, mid(3) - 9, 'state', 'c');
arrow([[BR, mid(3)], [PERF + PW / 2, mid(3)], [PERF + PW / 2, R[2] + BH]], 'dash');
out.push(`<rect class="box amberbox" x="${PYA}" y="${R[3]}" width="${PYB + BW - PYA}" height="${BH}" rx="6"/>`);
const SCX = (PYA + PYB + BW) / 2;
out.push(`<text class="title amber" x="${SCX}" y="${R[3] + 26}">Safety layer</text>`);
out.push(`<text class="sub" x="${SCX}" y="${R[3] + 47}">one controlling tab, Go live gate, rehearsal-only mode</text>`);
out.push(`<text class="sub" x="${SCX}" y="${R[3] + 63}">pause on lost heartbeat (1.5 s)</text>`);
arrow([[PYB + BW, mid(3)], [GATE, mid(3)], [GATE, LOOKY + 1]], 'amber');
label(GATE + 10, mid(3) - 10, 'pauses output', 'amber');

rule(572);

// ---- bottom band: key and stage --------------------------------------------
const KY = 622;
out.push(`<line class="line" x1="${PERF}" y1="${KY}" x2="${PERF + 36}" y2="${KY}" marker-end="url(#head)"/>`);
label(PERF + 50, KY + 4, 'signal');
out.push(`<line class="line dash" x1="${PERF}" y1="${KY + 26}" x2="${PERF + 36}" y2="${KY + 26}" marker-end="url(#headGrey)"/>`);
label(PERF + 50, KY + 30, 'feedback');
out.push(`<line class="line amber" x1="${PERF}" y1="${KY + 52}" x2="${PERF + 36}" y2="${KY + 52}" marker-end="url(#headAmber)"/>`);
label(PERF + 50, KY + 56, 'safety');
label(PERF, KY + 96, 'Rows 2 and 3 are separate camera modes.');
label(PERF, KY + 112, 'Speech runs with either.');

const IX = 760, IY = 592, IW = 800, IH = 162;
out.push(`<rect class="inset" x="${IX}" y="${IY}" width="${IW}" height="${IH}" rx="8"/>`);
out.push(`<text class="zone" style="text-anchor:start" x="${IX + 18}" y="${IY + 28}">Stage plan</text>`);
const px = pair => IX + 296 + (pair - 1) * 54, NY = IY + 50, SYY = IY + 94, AISLE = (NY + SYY) / 2;
const camX = px(2), wallX = px(9) + 32;
out.push(`<path class="view" d="M${camX + 10} ${AISLE} L${wallX} ${NY - 14} V${SYY + 14}z"/>`);
out.push(`<line class="wall" x1="${wallX}" y1="${NY - 18}" x2="${wallX}" y2="${SYY + 18}"/>`);
for (let pair = 1; pair <= 9; pair++) {
  for (const [channel, y] of [[2 * pair - 1, NY], [2 * pair, SYY]]) {
    const state = channel === 6 ? 'on' : pair >= 5 ? 'back' : 'off';
    out.push(`<circle class="lamp ${state}" cx="${px(pair)}" cy="${y}" r="7"/>`);
    out.push(`<text class="num" x="${px(pair)}" y="${y === NY ? y - 13 : y + 22}">${channel}</text>`);
  }
}
const ring = (x, y, r = 12) => `<circle class="ring" cx="${x}" cy="${y}" r="${r}"/>`;
const cam = (x, y) => `<rect class="cam" x="${x - 9}" y="${y - 6}" width="13" height="12" rx="2"/><path class="camfill" d="M${x + 4} ${y} l7 -4.5 v9z"/>`;
out.push(ring(px(3), SYY), cam(camX, AISLE));
out.push(`<text class="tiny" x="${wallX - 8}" y="${IY + 20}" style="text-anchor:end">back wall</text>`);
out.push(`<text class="tiny" x="${px(1) - 9}" y="${IY + 20}">audience</text>`);
const ZY = IY + 130;
const zone = (a, b, text) => {
  const x1 = px(a) - 14, x2 = px(b) + 14;
  out.push(`<path class="bracket" d="M${x1} ${ZY - 6} V${ZY} H${x2} V${ZY - 6}"/>`);
  out.push(`<text class="zone" x="${(x1 + x2) / 2}" y="${ZY + 18}">${text}</text>`);
};
zone(1, 3, 'Clear zone'); zone(4, 4, 'Gap'); zone(5, 9, 'Backdrop');
const NX = IX + 18;
out.push(ring(NX + 8, IY + 52, 7), `<circle class="lamp on" cx="${NX + 8}" cy="${IY + 52}" r="4"/>`);
out.push(`<text class="tiny" x="${NX + 26}" y="${IY + 56}">performer, under light 6</text>`);
out.push(cam(NX + 9, IY + 74));
out.push(`<text class="tiny" x="${NX + 26}" y="${IY + 78}">camera, near light 4</text>`);
[['Clear zone', 'performer light only'], ['Gap', 'dark'], ['Backdrop', 'looks and fill']]
  .forEach(([a, b], i) => out.push(`<text class="tiny" x="${NX}" y="${IY + 108 + i * 17}"><tspan class="notehead">${a}</tspan>  ${b}</text>`));

// ---- caption ----------------------------------------------------------------
rule(770);
out.push(`<text class="caption" x="40" y="790"><tspan class="captionhead">Figure 1.</tspan> System overview. The browser tracks gestures and hand spacing with MediaPipe; the Python bridge recognises speech with Vosk. A held gesture or a spoken phrase calls one of nine looks;</text>`);
out.push(`<text class="caption" x="40" y="808">hand spacing sets how many of five light steps are on. The bridge sends each change to the ETC Eos console over OSC.</text>`);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<title>Gesture Tracking Light system diagram</title>
<defs>
<marker id="head" markerWidth="12" markerHeight="10" refX="11.5" refY="5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L12 5 L0 10z" fill="#e6e7e9"/></marker>
<marker id="headGrey" markerWidth="12" markerHeight="10" refX="11.5" refY="5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L12 5 L0 10z" fill="#8b9098"/></marker>
<marker id="headAmber" markerWidth="12" markerHeight="10" refX="11.5" refY="5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L12 5 L0 10z" fill="#e0b25a"/></marker>
<style>
text{font-family:Arial,Helvetica,sans-serif;fill:#f2f3f4}
.box{fill:#14171c;stroke:#e6e7e9;stroke-width:1.3}
.amberbox{stroke:#e0b25a;stroke-dasharray:5 4}
.title{font-size:16.5px;text-anchor:middle}
.sub{font-size:12px;text-anchor:middle;fill:#a9adb5}
.amber{fill:#e0b25a}
.line{fill:none;stroke:#e6e7e9;stroke-width:1.3}
.line.dash{stroke:#8b9098;stroke-dasharray:5 4}
.line.amber{stroke:#e0b25a;stroke-dasharray:5 4;fill:none}
.edge{font-size:12px;fill:#a9adb5}
.edge.c{text-anchor:middle}
.edge.strong{fill:#f2f3f4}
.edge.amber{fill:#e0b25a}
.rule{stroke:#24272c;stroke-width:1}
.group{font-size:13px;text-anchor:middle;fill:#a9adb5}
.bracket{fill:none;stroke:#5a5f67;stroke-width:1}
.rownum{font-size:34px;fill:#4a4e55}
.rowname{font-size:15px}
.inset{fill:none;stroke:#5a5f67;stroke-width:1;stroke-dasharray:2 3}
.lamp{stroke:#8b9098;stroke-width:1;fill:#0d0f12}
.lamp.on{fill:#f2f3f4;stroke:#f2f3f4}
.lamp.half{fill:#7d8188;stroke:#a9adb5}
.lamp.back{fill:#c9ccd1;fill-opacity:.55;stroke:#c9ccd1}
.ring{fill:none;stroke:#f2f3f4;stroke-width:1.3}
.view{fill:#f2f3f4;fill-opacity:.06;stroke:none}
.wall{stroke:#a9adb5;stroke-width:2.5}
.cam{fill:#0d0f12;stroke:#f2f3f4;stroke-width:1.2}
.camfill{fill:#f2f3f4}
.num{font-size:10px;text-anchor:middle;fill:#6f747c}
.tiny{font-size:12px;fill:#a9adb5;white-space:pre}
.notehead{fill:#f2f3f4}
.zone{font-size:13.5px;text-anchor:middle;fill:#f2f3f4}
.caption{font-family:'Palatino Linotype',Palatino,'Book Antiqua',serif;font-size:13.5px;fill:#c9ccd1}
.captionhead{font-weight:bold;fill:#f2f3f4}
</style>
</defs>
<rect width="${W}" height="${H}" fill="#0d0f12"/>
${out.join('\n')}
</svg>
`;
writeFileSync(join(here, NAME + '.svg'), svg, 'utf8');

// ---- print ------------------------------------------------------------------
const html = `<!doctype html><meta charset="utf-8"><title>Gesture Tracking Light system diagram</title><style>@page{size:2400pt 1230pt;margin:0}html,body{margin:0;background:#0d0f12}svg{display:block;width:3200px;height:1640px}</style>${svg}`;
const page = join(here, '.print.html');
writeFileSync(page, html, 'utf8');
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
if (!chrome) throw Error('Chrome or Edge is needed to print the PDF.');
const url = pathToFileURL(page).href;
const common = ['--headless=new', '--disable-gpu', '--hide-scrollbars'];
execFileSync(chrome, [...common, '--no-pdf-header-footer', `--print-to-pdf=${join(here, NAME + '.pdf')}`, url], {stdio: 'ignore'});
execFileSync(chrome, [...common, '--window-size=3200,1640', `--screenshot=${join(here, NAME + '.png')}`, url], {stdio: 'ignore'});
rmSync(page);
console.log('Wrote', NAME + '.svg, .pdf and .png');
