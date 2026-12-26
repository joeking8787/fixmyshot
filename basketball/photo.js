// Measure a player's proportions from one front-on photo. The photo is opened, tracked and measured in this page: it is never
// uploaded or stored. Joints are found by the same pose model as the video tools, then every dot can be dragged into place.
// With the player's real height, the distance from the top of the head to the soles gives the scale.
import { PART_LENGTH, fitBody } from './shot.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const NAMES = { head: 'Top of the head', floor: 'Soles', shoulder: 'shoulder', elbow: 'elbow', wrist: 'wrist', tip: 'middle fingertip', hip: 'hip', knee: 'knee', ankle: 'ankle' };
const PAIRS = ['shoulder', 'elbow', 'wrist', 'tip', 'hip', 'knee', 'ankle'];
export const PART_NAMES = { shoulders: 'Shoulder width', upper: 'Upper arm', fore: 'Forearm', hand: 'Hand', trunk: 'Trunk', thigh: 'Thigh', shin: 'Shin' };
const BONES = [['shoulderL', 'shoulderR'], ...['L', 'R'].flatMap(s => [['shoulder' + s, 'elbow' + s], ['elbow' + s, 'wrist' + s], ['wrist' + s, 'tip' + s], ['shoulder' + s, 'hip' + s], ['hip' + s, 'knee' + s], ['knee' + s, 'ankle' + s]]), ['hipL', 'hipR']];
const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mix = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];

/** Where the dots start if no body is found: a standing figure in the middle of the picture. The person's left is on the right of the photo. */
export function defaultDots(w, h) {
  const H = h * 0.84, cx = w / 2, y0 = h * 0.08, at = (x, y) => [cx + x * H, y0 + y * H], out = { head: at(0, 0), floor: at(0, 1) };
  const half = { shoulder: [0.1, 0.18], elbow: [0.18, 0.34], wrist: [0.25, 0.46], tip: [0.29, 0.56], hip: [0.05, 0.48], knee: [0.065, 0.72], ankle: [0.075, 0.955] };
  for (const n of PAIRS) { out[n + 'L'] = at(half[n][0], half[n][1]); out[n + 'R'] = at(-half[n][0], half[n][1]); }
  return out;
}
/** Pose landmarks (33 normalised points) to dots in picture pixels. */
export function dotsFromLandmarks(lms, w, h) {
  const p = i => [lms[i].x * w, lms[i].y * h], mid = (a, b) => mix(p(a), p(b), 0.5), o = {};
  const ids = { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 };
  for (const n in ids) { o[n + 'L'] = p(ids[n]); o[n + 'R'] = p(ids[n] + 1); }
  for (const [s, i] of [['L', 15], ['R', 16]]) { const k = mix(p(i + 2), p(i + 4), 0.5); o['tip' + s] = mix(p(i), k, 2); } // the model stops at the knuckles, about half way along the hand
  const ear = mid(7, 8), sh = mid(11, 12); o.head = [ear[0], ear[1] - (sh[1] - ear[1]) * 0.52];  // no crown landmark: about half an ear-to-shoulder above the ears
  const foot = Math.max(p(29)[1], p(30)[1], p(31)[1], p(32)[1]), tall = foot - o.head[1]; o.floor = [mid(27, 28)[0], Math.min(h - 1, foot + tall * 0.015)]; // the model marks the foot, not the bottom of the sole
  return o;
}
/** Dots to body parts. Returns lengths in cm for a player of this height, the multipliers the simulator uses, and things worth checking. */
export function measure(dots, heightCm) {
  const H = Math.abs(dots.floor[1] - dots.head[1]) || 1, cm = px => px / H * heightCm, seg = { upper: ['shoulder', 'elbow'], fore: ['elbow', 'wrist'], hand: ['wrist', 'tip'], thigh: ['hip', 'knee'], shin: ['knee', 'ankle'] };
  const len = { shoulders: cm(D(dots.shoulderL, dots.shoulderR)) }, warn = [];
  for (const q in seg) {
    const [a, b] = seg[q], l = cm(D(dots[a + 'L'], dots[b + 'L'])), r = cm(D(dots[a + 'R'], dots[b + 'R'])); len[q] = (l + r) / 2;
    if (q !== 'hand' && Math.abs(l - r) > 0.1 * len[q]) warn.push(`Left and right ${PART_NAMES[q].toLowerCase()} differ by ${Math.abs(l - r).toFixed(0)} cm. Check the dots, or the body may be turned.`);
  }
  const bend = (a, b, c) => { const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]]; return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1)))) * 180 / Math.PI; };
  for (const [s, n] of [['L', 'left'], ['R', 'right']]) {
    if (bend(dots['shoulder' + s], dots['elbow' + s], dots['wrist' + s]) < 155) warn.push(`The ${n} arm looks bent, so its lengths may read short.`);
    if (bend(dots['hip' + s], dots['knee' + s], dots['ankle' + s]) < 160) warn.push(`The ${n} leg looks bent, so its lengths may read short.`);
  }
  const raw = {}; for (const q in len) raw[q] = len[q] / (PART_LENGTH[q] * 100 * heightCm / 185);
  const body = fitBody(raw), used = {}; for (const q in PART_LENGTH) used[q] = ((body && body[q]) || 1) * PART_LENGTH[q] * 100 * heightCm / 185;
  for (const q in len) if (Math.abs(used[q] - len[q]) > 0.02 * len[q] + 0.3) warn.push(`${PART_NAMES[q]} measured ${len[q].toFixed(1)} cm, outside the range the simulator can use. ${used[q].toFixed(1)} cm will be used.`);
  return { len, used, body, warn };
}

const CSS = `
.photodlg{position:fixed;inset:0;margin:auto;width:min(1080px,calc(100vw - 32px));height:min(860px,calc(100dvh - 32px));max-width:none;max-height:none;padding:0;border:1px solid var(--hair-2);border-radius:22px;background:var(--card);color:var(--ink);overflow:hidden}
.photodlg::backdrop{background:rgba(0,0,0,.7)}
.photodlg .pd{display:grid;grid-template-columns:minmax(0,1fr) 340px;height:100%}
.pdstage{position:relative;background:#0B0C0B;min-height:0;display:grid;place-items:center;overflow:hidden}
.pdpic{position:relative;touch-action:none;user-select:none;-webkit-user-select:none}
.pdpic img{display:block;width:100%;height:100%;pointer-events:none}
.pdpic svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.pdpic line{stroke:#4FD534;stroke-width:2;stroke-opacity:.85;vector-effect:non-scaling-stroke}
.pdpic line.lvl{stroke:#F2B44C;stroke-dasharray:6 5}
.pddot{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;padding:0;border:0;background:none;cursor:grab;touch-action:none}
.pddot::after{content:"";position:absolute;left:14px;top:14px;width:12px;height:12px;border-radius:50%;border:2px solid #fff;background:rgba(79,213,52,.75);box-shadow:0 0 0 1.5px rgba(0,0,0,.6)}
.pddot.lvl::after{background:rgba(242,180,76,.9)}
.pddot:focus-visible{outline:none}
.pddot:focus-visible::after,.pddot.on::after{background:#fff;box-shadow:0 0 0 3px #4FD534}
.pddot.on{cursor:grabbing}
.pdloupe{position:absolute;top:12px;width:132px;height:132px;border-radius:50%;border:2px solid #fff;box-shadow:0 6px 20px rgba(0,0,0,.6);pointer-events:none;background:#000}
.pdside{display:flex;flex-direction:column;gap:14px;padding:20px;overflow:auto;min-height:0;border-left:1px solid var(--hair)}
.pdside>*{flex:none}
.pdside h2{font-size:20px}
.pdside [role=status]:empty{display:none}
.pdside .tips{padding-left:18px;color:var(--ink);font-size:14.5px;line-height:1.45}
.pdhead{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
.pdclose{flex:none;width:44px;height:44px;margin:-10px -10px 0 0;border:0;border-radius:50%;background:none;color:var(--ink);font-size:24px;cursor:pointer}
.pdclose:hover{background:var(--card-2)}
.pdheight{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:15px}
.pdheight input{width:5.2em;height:44px;padding:0 10px;font:600 16px/1 var(--f-body);text-align:right;color:var(--ink);background:var(--field);border:1px solid var(--hair-2);border-radius:12px}
.pdrows{border:1px solid var(--hair);border-radius:14px;overflow:hidden;font-variant-numeric:tabular-nums}
.pdrows div{display:flex;justify-content:space-between;padding:8px 14px;font-size:14.5px;border-top:1px solid var(--hair)}
.pdrows div:first-child{border-top:0}
.pdrows span{color:var(--muted)}
.pdwarn{margin:0;padding:10px 12px 10px 28px;border-radius:12px;background:var(--warn-soft);font-size:13.5px;line-height:1.4;display:grid;gap:4px}
.pdact{display:grid;gap:8px;margin-top:auto}
.pdact .btn{width:100%;min-height:46px}
.pdempty{padding:24px;display:grid;gap:14px;justify-items:center;text-align:center;color:var(--muted);max-width:26em}
@media (max-width:760px){.photodlg{width:100vw;height:100dvh;border:0;border-radius:0}.photodlg .pd{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,58%) minmax(0,1fr)}.photodlg.empty .pd{grid-template-rows:auto minmax(0,1fr)}.pdside{border-left:0;border-top:1px solid var(--hair);padding:16px}}
`;
let styled = false, model = null;
async function findBody(canvas, onStatus) {
  if (!model) model = (async () => { const { loadPoseModel } = await import('../lib/pose.js'); return loadPoseModel(onStatus); })().catch(e => { model = null; throw e; });
  const lm = await model; onStatus('Finding the joints…'); await new Promise(r => setTimeout(r, 30));
  // the model places points correctly only in a square picture, so the photo is centred on one and the points are mapped back
  const { width: w, height: h } = canvas, n = Math.max(w, h), sq = el('canvas'), x0 = (n - w) / 2, y0 = (n - h) / 2; sq.width = sq.height = n; const c = sq.getContext('2d'); c.fillStyle = '#808080'; c.fillRect(0, 0, n, n); c.drawImage(canvas, x0, y0);
  const r = lm.detect(sq), l = r && r.landmarks && r.landmarks[0]; return l ? l.map(p => ({ x: (p.x * n - x0) / w, y: (p.y * n - y0) / h })) : null;
}

/** Open the measuring window. onApply({ body, height }) is called when the viewer accepts the measurements. */
export function openPhoto({ height, onApply }) {
  if (!styled) { const st = el('style'); st.textContent = CSS; document.head.append(st); styled = true; }
  const dlg = el('dialog', 'photodlg empty'), pd = el('div', 'pd'), stage = el('div', 'pdstage'), side = el('div', 'pdside'); dlg.setAttribute('aria-label', 'Measure from a photo'); pd.append(stage, side); dlg.append(pd); document.body.append(dlg);
  let img = null, url = null, dots = null, W = 0, H = 0, run = 0, scale = 1;
  const close = () => { run++; if (url) URL.revokeObjectURL(url); ro.disconnect(); dlg.close(); dlg.remove(); };
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); }); dlg.addEventListener('keydown', e => e.stopPropagation());
  // ---- side panel
  const head = el('div', 'pdhead'), x = el('button', 'pdclose', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.onclick = close; head.append(el('h2', null, 'Measure from a photo'), x);
  const status = el('p', 'note'); status.setAttribute('role', 'status');
  const hrow = el('label', 'pdheight'), hin = el('input'); hin.type = 'number'; hin.inputMode = 'numeric'; hin.min = 130; hin.max = 225; hin.value = height; hin.setAttribute('aria-label', 'Real height in centimetres'); hrow.append(el('span', null, 'Real height (cm)'), hin);
  const tips = el('ul', 'tips'); ['Stand front-on with arms straight, held a little out from the body.', 'Phone at waist height, at least 4 m away, zoomed in if needed.', 'Fitted clothes, whole body in the picture, one person only.'].forEach(t => tips.append(el('li', null, t)));
  const rows = el('div', 'pdrows'), warn = el('ul', 'pdwarn'), act = el('div', 'pdact'), use = el('button', 'btn cta', 'Use these measurements'), pick = el('label', 'btn filebtn'), file = el('input'), pickText = el('span', null, 'Choose a photo');
  use.type = 'button'; file.type = 'file'; file.accept = 'image/*'; pick.append(pickText, file); act.append(use, pick);
  side.append(head, status, hrow, tips, rows, warn, act, el('p', 'note', 'The photo stays on this device and is not saved.'));
  // ---- picture
  const pic = el('div', 'pdpic'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), loupe = el('canvas', 'pdloupe'); loupe.width = loupe.height = 264; loupe.hidden = true;
  const empty = el('div', 'pdempty'); empty.append(el('p', null, 'Choose a front-on photo. The joints are found for you, then you drag any dot that is off.')); stage.append(empty);
  const btns = {}, lines = [];
  const heightNow = () => Math.min(225, Math.max(130, Math.round(+hin.value) || height));
  function layout() { if (!img) return; const r = stage.getBoundingClientRect(); scale = Math.min((r.width - 24) / W, (r.height - 24) / H); pic.style.width = W * scale + 'px'; pic.style.height = H * scale + 'px'; paint(); }
  function paint() {
    if (!dots) return;
    for (const n in btns) { btns[n].style.left = dots[n][0] / W * 100 + '%'; btns[n].style.top = dots[n][1] / H * 100 + '%'; }
    lines.forEach(([l, a, b]) => { const p = typeof a === 'string' ? dots[a] : a(), q = typeof b === 'string' ? dots[b] : b(); l.setAttribute('x1', p[0]); l.setAttribute('y1', p[1]); l.setAttribute('x2', q[0]); l.setAttribute('y2', q[1]); });
    const m = measure(dots, heightNow()); rows.textContent = '';
    for (const q of Object.keys(PART_NAMES)) { const d = el('div'); d.append(el('span', null, PART_NAMES[q]), el('b', null, `${m.used[q].toFixed(1)} cm`)); rows.append(d); }
    warn.textContent = ''; m.warn.slice(0, 4).forEach(t => warn.append(el('li', null, t))); warn.hidden = !m.warn.length;
  }
  function zoom(n) { // a magnifier in the far corner, so a finger never hides the joint
    const c = loupe.getContext('2d'), p = dots[n], span = Math.max(W, H) * 0.11; c.fillStyle = '#000'; c.fillRect(0, 0, 264, 264); c.drawImage(img, p[0] - span / 2, p[1] - span / 2, span, span, 0, 0, 264, 264);
    c.strokeStyle = '#4FD534'; c.lineWidth = 3; c.beginPath(); c.moveTo(132, 92); c.lineTo(132, 172); c.moveTo(92, 132); c.lineTo(172, 132); c.stroke();
    const left = p[0] / W > 0.5; loupe.style.left = left ? '12px' : 'auto'; loupe.style.right = left ? 'auto' : '12px'; loupe.hidden = false;
  }
  function build() {
    pic.textContent = ''; svg.textContent = ''; lines.length = 0; for (const n in btns) delete btns[n]; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('aria-hidden', 'true'); pic.append(img, svg);
    const line = (a, b, cls) => { const l = document.createElementNS('http://www.w3.org/2000/svg', 'line'); if (cls) l.setAttribute('class', cls); svg.append(l); lines.push([l, a, b]); };
    BONES.forEach(([a, b]) => line(a, b)); for (const n of ['head', 'floor']) line(() => [0, dots[n][1]], () => [W, dots[n][1]], 'lvl');
    for (const n of Object.keys(dots)) {
      const b = el('button', 'pddot' + (n === 'head' || n === 'floor' ? ' lvl' : '')), s = n.slice(-1), base = NAMES[n] ? n : n.slice(0, -1); b.type = 'button';
      const name = NAMES[n] || `${s === 'L' ? 'Left' : 'Right'} ${NAMES[base]}`; b.title = name; b.setAttribute('aria-label', name + '. Drag, or use the arrow keys, to move it.');
      const move = (px, py) => { dots[n] = [Math.min(W, Math.max(0, px)), Math.min(H, Math.max(0, py))]; paint(); zoom(n); };
      let grab = null;
      b.onpointerdown = e => { e.preventDefault(); b.focus({ preventScroll: true }); b.setPointerCapture(e.pointerId); b.classList.add('on'); grab = [e.clientX, e.clientY, ...dots[n]]; zoom(n); }; // moves by how far the finger moves, so touching a dot never shifts it
      b.onpointermove = e => { if (grab) move(grab[2] + (e.clientX - grab[0]) / scale, grab[3] + (e.clientY - grab[1]) / scale); };
      b.onpointerup = b.onpointercancel = () => { grab = null; b.classList.remove('on'); loupe.hidden = true; };
      b.onkeydown = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); const k = (e.shiftKey ? 10 : 1) / scale; move(dots[n][0] + d[0] * k, dots[n][1] + d[1] * k); };
      b.onblur = () => { if (!grab) loupe.hidden = true; };
      btns[n] = b; pic.append(b);
    }
    stage.textContent = ''; stage.append(pic, loupe); layout();
  }
  const show = ready => { dlg.classList.toggle('empty', !ready); rows.hidden = use.hidden = !ready; tips.hidden = ready; pickText.textContent = ready ? 'Choose another photo' : 'Choose a photo'; pick.classList.toggle('cta', !ready); if (!ready) warn.hidden = true; };
  show(false);
  file.onchange = async () => {
    const f = file.files[0]; file.value = ''; if (!f) return; const me = ++run; status.textContent = 'Opening the photo…';
    const u = URL.createObjectURL(f), im = new Image(); im.alt = 'The photo being measured'; im.src = u;
    try { await im.decode(); } catch { URL.revokeObjectURL(u); if (me === run) status.textContent = 'That file could not be opened as a photo. Try a JPEG or PNG.'; return; }
    if (me !== run) { URL.revokeObjectURL(u); return; }
    if (url) URL.revokeObjectURL(url); url = u;
    const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), cv = el('canvas'); W = cv.width = Math.round(im.naturalWidth * k); H = cv.height = Math.round(im.naturalHeight * k); cv.getContext('2d').drawImage(im, 0, 0, W, H); // turned the right way up and made a workable size
    img = cv; img.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none'; img.setAttribute('role', 'img'); img.setAttribute('aria-label', 'The photo being measured');
    dots = defaultDots(W, H); show(true); build(); use.disabled = true;
    let found = null, failed = false; try { found = await findBody(cv, t => { if (me === run) status.textContent = t; }); } catch (e) { console.warn('photo pose', e); failed = true; }
    if (me !== run) return;
    if (found) { dots = dotsFromLandmarks(found, W, H); paint(); }
    status.textContent = found ? 'Check every dot. Drag any that is off its joint, and set the two yellow lines to the top of the head and the soles.' : failed ? 'The joints could not be found automatically. Drag each dot onto its joint, and set the two yellow lines to the top of the head and the soles.' : 'No person was found. Drag each dot onto its joint, or try a clearer photo.';
    use.disabled = false;
  };
  hin.oninput = paint; use.onclick = () => { const h = heightNow(), m = measure(dots, h); close(); onApply({ body: m.body, height: h }); };
  const ro = new ResizeObserver(layout); ro.observe(stage); dlg.showModal();
}
