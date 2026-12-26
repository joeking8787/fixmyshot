// Fix My Shot: a 3D basketball jump shot, rebuilt for any line, body shape, jump and arc.
// One screen with three views, chosen by the address: the shot (no hash), #edit, and #pos-<n> for a frozen key position.
// The motion and the ball flight come from basketball/shot.js; this file draws them and builds the panel.
import { Stage, THREE } from './lib/stage.js';
import { Clock } from './lib/timeline.js';
import { PlaybackBar } from './lib/playback.js';
import { SpecScene, sanitizeSpec } from './lib/specplayer.js';
import { PARTS } from './lib/figure.js';
import { renderRows, renderPositions, renderBlocks, renderSources } from './lib/panel.js';
import { buildShot, cleanOptions, fitBody, SHOTS, ARCS, LIMITS, DEFAULTS, BODY_LIMITS, PART_LENGTH } from './basketball/shot.js';

const $ = s => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };
const icon = d => `<svg class="i" viewBox="0 0 24 24"><path d="${d}"/></svg>`;

// ---------- stage, clock, playback bar ----------
const stageHost = $('#stageHost');
const stage = new Stage(stageHost, { label: '3D view of the player. Drag to orbit, scroll or pinch to zoom.', onDemand: !navigator.webdriver });
const spec = new SpecScene(stage), clock = new Clock();
const bar = new PlaybackBar($('#barSlot'), clock, { format: (t, m) => (m ? (m.short || m.label) + ' · ' : '') + `${t.toFixed(2)}s` });
window.__shot = { spec, clock, stage, bar, THREE }; // for tests
const S = { shot: cleanOptions(store.get('fixmyshot.shot', null)), ptab: 'setup' };
let posedT = -1, curCam = null, route = '', entered = false;
stage.onFrame(dt => {
  clock.tick(dt); const t = clock.t, moved = t !== posedT; if (!moved || !stage.visible || !SHOT) return;
  if (bodyStanding()) spec.stand(); else spec.update(t);
  if (bones) poseBones(); stage.invalidate(); posedT = t;
});

// ---------- cameras ----------
const CAM_LABEL = { best: 'Best angle', side: 'Left side', right: 'Right side', front: 'Front', behind: 'Behind', overhead: 'Overhead' };
function camRow() {
  const host = $('#simCams'), btns = Object.keys(CAM_LABEL).map(n => { const b = el('button', null, CAM_LABEL[n]); b.type = 'button'; b.onclick = () => { curCam = n; stage.goTo(n); host._sync(); }; return [n, b]; });
  host.replaceChildren(...btns.map(x => x[1])); host._sync = () => btns.forEach(([n, b]) => b.setAttribute('aria-pressed', String(curCam === n))); host._sync();
}
function cutTo(cam) { // a camera name, or a close-up {pos, target}
  if (!cam) return;
  if (typeof cam === 'string') { if (stage.presets[cam]) { curCam = cam; stage.goTo(cam); } }
  else { stage.presets._cut = { label: 'Close-up', pos: cam.pos, target: cam.target }; curCam = null; stage.goTo('_cut'); }
  $('#simCams')._sync();
}

// ---------- views ----------
function go(r) { if (location.hash.slice(1) !== r) location.hash = r; else render(); }
window.addEventListener('hashchange', () => render());
$('#backBtn').onclick = () => go('');
document.addEventListener('keydown', e => { if (e.key === 'Escape' && route && !e.target.closest('textarea,input')) go(''); });
function render() {
  ensureShot();
  const r = location.hash.slice(1), pos = /^pos-(\d+)$/.exec(r), n = pos && SHOT.panel.positions[+pos[1] - 1] ? +pos[1] - 1 : null, edit = r === 'edit';
  route = edit ? 'edit' : n != null ? r : ''; $('#backBtn').hidden = !route;
  if (spec.spec !== SPEC) spec.load(SPEC);
  clock.setRange(0, SPEC.duration); bar.setWarp(spec.warp());
  bar.setMarks(SHOT.panel.positions.map(p => ({ t: p.t, label: p.name, kind: 'major', note: p.note, key: spec.keyMoment(p.t) })));
  camRow(); showArcs(false); showBones(false); posedT = -1;
  if (!entered) { // first time in, or a new shot: play from the top at real speed. Tabs and positions keep the clock where it is.
    entered = true; S.ptab = 'setup'; curCam = 'best'; stage.goTo(curCam, { instant: true }); $('#simCams')._sync();
    if (!route) { clock.seek(0); clock.setSpeed(1); clock.play(); }
  }
  if (edit) { shotTab = 'shot'; clock.pause(); clock.seek(SHOT.result.relT); showArcs(true); curCam = 'right'; stage.goTo('right'); $('#simCams')._sync(); renderShotEdit(); } // frozen at the release, side-on, with the whole flight drawn
  else if (n != null) { const p = SHOT.panel.positions[n]; clock.pause(); clock.seek(p.t); cutTo(p.cam); renderPosition(n); }
  else renderPanel();
}
function chip(label, sub, pressed, onClick, opts = {}) {
  const b = el('button', 'chip'); b.type = 'button'; b.textContent = label;
  if (sub) b.append(el('small', null, sub));
  b.setAttribute('aria-pressed', String(!!pressed)); b.onclick = onClick;
  if (opts.disabled) { b.disabled = true; b.title = opts.title || ''; }
  else if (opts.title) b.title = opts.title;
  return b;
}
function renderPanel() {
  const s = SPEC, panel = SHOT.panel;
  const p = $('#simPanel'); p.textContent = '';
  const head = el('div'); head.append(el('span', 'eyebrow', s.sport), el('h2', null, s.title));
  p.append(shotHead(head));
  const tabs = el('div', 'tabs'); tabs.setAttribute('role', 'tablist');
  const body = el('div'); body.id = 'ptabBody';
  const list = [['setup', 'Setup'], ['positions', 'Positions'], ...(panel.detail ? [['detail', panel.detail.label || 'Detail']] : [])];
  if (!list.some(([k]) => k === S.ptab)) S.ptab = 'setup';
  list.forEach(([k, lab]) => {
    const b = el('button', null, lab); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(S.ptab === k));
    b.onclick = () => { S.ptab = k; renderPanel(); $('#simPanel').scrollTop = 0; }; tabs.append(b);
  });
  p.append(tabs, body);
  if (S.ptab === 'setup') {
    if (s.summary) body.append(el('p', null, s.summary));
    if (panel.setup && panel.setup.length) body.append(renderRows(panel.setup));
    if (panel.sources && panel.sources.length) body.append(renderSources(panel.sources));
    else if (s.sources.length) body.append(el('p', 'note', 'Based on: ' + s.sources.join('; ')));
    if (panel.assumptions) body.append(el('p', 'note', panel.assumptions));
    body.append(el('p', 'note', !shotIsStandard() ? 'Built from the hand-checked 15 ft shot: the ball flight is solved again for your settings and the body is refitted to it.' : 'Hand-checked against the sources above.'));
    body.style.cssText = 'display:flex;flex-direction:column;gap:12px';
  } else if (S.ptab === 'positions') {
    body.append(renderPositions(SHOT.panel.positions, i => go(`pos-${i + 1}`)));
    body.append(el('p', 'note', 'Open a position to freeze it and see the numbers. Shift + arrow keys also jump between positions.'));
  } else if (S.ptab === 'detail') {
    renderBlocks(body, panel.detail.blocks, { seek: (t, cam) => { clock.pause(); clock.seek(t); cutTo(cam); } });
  }
}
function renderPosition(i) {
  const ps = SHOT.panel.positions, m = ps[i], s = SPEC;
  const p = $('#simPanel'); p.textContent = ''; p.scrollTop = 0;
  const head = el('div'); head.append(el('span', 'eyebrow', s.title), el('h2', null, `${i + 1}. ${m.name}`)); p.append(head);
  if (m.note) p.append(el('p', null, m.note));
  if (m.measures && m.measures.length) p.append(renderRows(m.measures.map(([k, v]) => ({ k, v }))));
  const row = el('div', 'btnrow');
  const prev = el('button', 'btn'); prev.type = 'button'; prev.innerHTML = icon('M15 18l-6-6 6-6') + 'Previous'; prev.disabled = i <= 0; prev.onclick = () => go(`pos-${i}`);
  const next = el('button', 'btn'); next.type = 'button'; next.innerHTML = 'Next' + icon('M9 6l6 6-6 6'); next.disabled = i >= ps.length - 1; next.onclick = () => go(`pos-${i + 2}`);
  const play = el('button', 'btn cta'); play.type = 'button'; play.textContent = 'Play from here'; play.onclick = () => { clock.setSpeed(0.25); clock.play(); };
  row.append(prev, next, play); p.append(row);
  p.append(el('p', 'kbd', 'Back returns to the full motion. Drag the 3D view to see this position from any side.'));
}

// ---------- the shot switch and the edit panel ----------
let SHOT = null, SPEC = null; const STANDARD = {}; // SHOT: the shot on screen, SPEC: its motion as the player reads it; STANDARD: the same line shot by the 1.85 m player, for comparison
const shotIsStandard = (o = S.shot) => Object.keys(DEFAULTS).every(q => q === 'shot' || o[q] === DEFAULTS[q]);
const standardShot = shot => STANDARD[shot] || (STANDARD[shot] = buildShot({ ...DEFAULTS, shot }));
const metres = cm => (cm / 100).toFixed(2) + ' m', feet = cm => { const n = Math.round(cm / 2.54); return `${Math.floor(n / 12)} ft ${n % 12} in`; };
/** Build the shot for the current settings, if it is not the one already on screen. */
function ensureShot() {
  const key = JSON.stringify(S.shot); if (SHOT && SHOT.key === key) return false;
  const b = shotIsStandard() ? standardShot(S.shot.shot) : buildShot(S.shot);
  SHOT = { ...b, key }; SPEC = sanitizeSpec(b.spec);
  spec.root.traverse(m => { if (m.geometry) m.geometry.dispose(); }); // the scene about to be replaced: free its shapes, a slider rebuilds it many times
  return true;
}
/** The whole flight drawn in the air while editing: yellow for this shot, blue for the 1.85 m player. */
let arcs = null;
function showArcs(on) {
  if (arcs) { arcs.traverse(m => { if (m.geometry) { m.geometry.dispose(); m.material.dispose(); } }); arcs.removeFromParent(); arcs = null; }
  if (!on) return;
  arcs = new THREE.Group();
  const draw = (pts, color, r, opacity) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q))), 80, r, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity })); arcs.add(m); };
  if (!shotIsStandard()) draw(standardShot(S.shot.shot).flight, 0x2f6fe0, 0.014, 0.85);
  draw(SHOT.flight, 0xffc21a, 0.02, 0.95);
  spec.root.add(arcs); stage.invalidate();
}
function setShot(change) { S.shot = cleanOptions({ ...S.shot, ...change }); store.set('fixmyshot.shot', S.shot); }
const shotChips = onPick => { const box = el('div', 'shotpick'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Shot'); for (const q in SHOTS) box.append(chip(SHOTS[q].name, SHOTS[q].sub, S.shot.shot === q, () => onPick(q))); return box; };
/** The heading of the shot's panel: an edit button, the player's size, and a switch between the three lines. */
function shotHead(head) {
  const wrap = el('div', 'shothead'), row = el('div', 'headedit'), edit = el('a', 'editbtn');
  edit.href = '#edit'; edit.title = 'Edit the shot'; edit.setAttribute('aria-label', 'Edit the shot');
  edit.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
  head.append(el('p', 'note', `Player ${metres(S.shot.height)} (${feet(S.shot.height)}), ${S.shot.body ? 'own proportions, ' : ''}jumping ${S.shot.jump} cm${S.shot.arc === 45 ? '' : `, ${ARCS[S.shot.arc].name.toLowerCase()} arc`}`));
  row.append(head, edit);
  wrap.append(row, shotChips(q => { if (q === S.shot.shot) return; setShot({ shot: q }); entered = false; const tab = S.ptab; render(); if (tab !== S.ptab) { S.ptab = tab; renderPanel(); } }));
  return wrap;
}
let shotTimer = 0, shotTab = 'shot', bodyPart = null;
// ---- the skeleton, drawn through the body while its parts are being set ----
let bones = null;
const BONE_LIST = [['trunk', 'pelvis', 'neck'], ['shoulders', 'shoulderL', 'shoulderR'], ...['L', 'R'].flatMap(q => [['upper', 'shoulder' + q, 'elbow' + q], ['fore', 'elbow' + q, 'wrist' + q], ['hand', 'wrist' + q, null], ['thigh', 'hip' + q, 'knee' + q], ['shin', 'knee' + q, 'ankle' + q]])];
function showBones(on) {
  if (bones) { bones.traverse(m => { if (m.geometry) { m.geometry.dispose(); m.material.dispose(); } }); bones.removeFromParent(); bones = null; }
  if (!on) return;
  bones = new THREE.Group(); const over = color => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true });
  for (const [part, a, b] of BONE_LIST) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 1, 10), over(0xffffff)), dot = new THREE.Mesh(new THREE.SphereGeometry(0.02, 14, 10), over(0x4fd534)); rod.renderOrder = 20; dot.renderOrder = 21;
    rod.userData = { part, a, b, dot }; bones.add(rod, dot);
  }
  spec.root.add(bones); posedT = -1; stage.invalidate();
}
function poseBones() {
  const j = spec.fig.j, P = new THREE.Vector3(), Q = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (const r of bones.children) {
    const u = r.userData; if (!u.part) continue;
    j[u.a].getWorldPosition(P); if (u.b) j[u.b].getWorldPosition(Q); else { Q.set(0, -0.1, 0); j[u.a].localToWorld(Q); }
    const on = u.part === bodyPart; r.material.color.set(on ? 0xffc21a : 0xffffff); r.position.copy(P).add(Q).multiplyScalar(0.5); r.scale.set(on ? 2 : 1, P.distanceTo(Q), on ? 2 : 1); r.quaternion.setFromUnitVectors(up, Q.clone().sub(P).normalize());
    u.dot.position.copy(P);
  }
}
/** In the Body tab the player stands still, arms a little out, until something is played or scrubbed. */
const bodyStanding = () => route === 'edit' && shotTab === 'body' && !clock.running && Math.abs(clock.t - SHOT.result.relT) < 1e-6;
function bodyCam(instant) { const r = SPEC.keyframes[0].root, narrow = stage.camera.aspect < 0.8 ? 1.25 : 1; curCam = null; stage.goTo({ pos: [r[0] + 1.1, 1.35, r[2] + 3.7 * narrow], target: [r[0], 1.02, r[2]] }, { instant }); $('#simCams')._sync && $('#simCams')._sync(); }
function renderShotEdit() {
  const p = $('#simPanel'), body = shotTab === 'body'; p.textContent = ''; p.scrollTop = 0; clearTimeout(shotTimer); bodyPart = null;
  const head = el('div'); head.append(el('span', 'eyebrow', 'Basketball'), el('h2', null, 'Edit the shot')); p.append(head);
  const tabs = el('div', 'tabs'); tabs.setAttribute('role', 'tablist');
  [['shot', 'Shot'], ['body', 'Body']].forEach(([q, name]) => { const b = el('button', null, name); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(shotTab === q)); b.onclick = () => { if (shotTimer) { clearTimeout(shotTimer); ensureShotNow(); } shotTab = q; view(false); renderShotEdit(); }; tabs.append(b); });
  p.append(tabs);
  const out = el('div', 'shotout');
  const view = instant => { // the Shot tab freezes the release side-on with the whole flight drawn; the Body tab shows the player standing, with the skeleton
    const b = shotTab === 'body'; clock.pause(); clock.seek(SHOT.result.relT); posedT = -1; showArcs(!b); showBones(b);
    if (b) bodyCam(instant); else { curCam = 'right'; stage.goTo('right', { instant }); $('#simCams')._sync(); }
  };
  const rebuild = moveCam => { // otherwise the view stays where the viewer left it
    if (!ensureShot()) return;
    const s = SPEC, at = { pos: stage.camera.position.toArray(), target: stage.controls.target.toArray() };
    spec.load(s); clock.setRange(0, s.duration); bar.setMarks(SHOT.panel.positions.map(q => ({ t: q.t, label: q.name, kind: 'major', note: q.note, key: spec.keyMoment(q.t) })));
    clock.pause(); clock.seek(SHOT.result.relT); posedT = -1; showArcs(shotTab !== 'body'); showBones(shotTab === 'body');
    if (moveCam) view(false); else stage.goTo(at, { instant: true });
    renderShotNumbers(out);
  };
  const ensureShotNow = () => rebuild();
  const later = () => { clearTimeout(shotTimer); shotTimer = setTimeout(() => { shotTimer = 0; if (route === 'edit') rebuild(); }, 90); };
  const group = (title, note) => { const g = el('div', 'group shotgroup'), h = el('div', 'gh'); h.append(el('h3', null, title)); g.append(h); if (note) g.note = el('p', 'note', note); p.append(g); return g; };
  const pick = (box, i) => [...box.children].forEach((b, n) => b.setAttribute('aria-pressed', String(n === i)));
  const slider = (title, { lo, hi, step = 1, get, set, read, note, buttons = true, part }) => {
    const g = group(title, note), val = el('output', 'gval'), inp = el('input', 'shotrange');
    Object.assign(inp, { type: 'range', min: lo(), max: hi(), step }); inp.setAttribute('aria-label', title);
    const paint = () => { inp.min = lo(); inp.max = hi(); inp.value = get(); const v = +inp.value; inp.style.setProperty('--p', (v - lo()) / (hi() - lo()) * 100 + '%'); val.textContent = read(get()); inp.setAttribute('aria-valuetext', read(get())); };
    const apply = v => { set(v); painters.forEach(f => f()); later(); };
    const light = on => { if (!part) return; bodyPart = on ? part : null; posedT = -1; stage.invalidate(); };
    inp.oninput = () => { light(true); apply(+inp.value); }; inp.addEventListener('keydown', e => e.stopPropagation()); // arrow keys move the slider, not the playback
    if (part) { g.onpointerenter = () => light(true); g.onpointerleave = () => light(false); inp.onfocus = () => light(true); inp.onblur = () => light(false); }
    const stepBtn = (d, label) => { const b = el('button', 'stepbtn', d < 0 ? '\u2212' : '+'); b.type = 'button'; b.setAttribute('aria-label', label); b.onclick = () => apply(Math.min(hi(), Math.max(lo(), +inp.value + d))); return b; };
    const row = el('div', 'rangerow'); if (buttons) row.append(stepBtn(-1, `${title}: 1 cm less`), inp, stepBtn(1, `${title}: 1 cm more`)); else row.append(inp);
    g.firstChild.append(val); g.append(row); if (g.note) g.append(g.note); painters.push(paint); paint(); return g;
  };
  const painters = [];
  const plain = key => ({ lo: () => LIMITS[key][0], hi: () => LIMITS[key][1], get: () => S.shot[key], set: v => setShot({ [key]: v }) });
  if (!body) {
    const gs = group('Shot'), sb = shotChips(q => { setShot({ shot: q }); pick(sb, Object.keys(SHOTS).indexOf(q)); rebuild(true); }); gs.append(sb);
    slider('Player height', { ...plain('height'), read: v => `${metres(v)} · ${feet(v)}`, note: 'In shoes. The ball and the rim stay full size.' });
    slider('Jump', { ...plain('jump'), read: v => `${v} cm`, note: 'Expert shooters rise about 26 cm.' });
    const ga = group('Arc'), ab = el('div', 'shotpick'); ab.setAttribute('role', 'group'); ab.setAttribute('aria-label', 'Arc');
    Object.keys(ARCS).forEach((q, i) => ab.append(chip(ARCS[q].name, ARCS[q].sub, S.shot.arc === +q, () => { setShot({ arc: +q }); pick(ab, i); rebuild(); }))); ga.append(ab);
    p.append(out);
  } else {
    const photo = el('button', 'btn'); photo.type = 'button'; photo.innerHTML = icon('M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z') + 'Measure from a photo';
    photo.onclick = () => import('./basketball/photo.js').then(m => m.openPhoto({ height: S.shot.height, onApply: r => { setShot(r); rebuild(); renderShotEdit(); } }), () => { photo.textContent = 'Could not load. Try again.'; });
    p.append(photo);
    slider('Height', { ...plain('height'), read: v => `${metres(v)} · ${feet(v)}` });
    const unit = q => PART_LENGTH[q] * S.shot.height / 1.85, cm = v => v.toFixed(1) + ' cm'; // cm of this part on a player this tall with standard proportions
    const mult = q => (S.shot.body && S.shot.body[q]) || 1, all = () => Object.fromEntries(PARTS.map(q => [q, mult(q)]));
    for (const [q, name] of [['shoulders', 'Shoulder width'], ['upper', 'Upper arm'], ['fore', 'Forearm'], ['hand', 'Hand'], ['trunk', 'Trunk'], ['thigh', 'Thigh'], ['shin', 'Shin']]) {
      const [a, b] = q === 'trunk' ? [0.8, 1.25] : q === 'shoulders' ? [0.8, 1.2] : BODY_LIMITS;
      const g = slider(name, { lo: () => +(unit(q) * a).toFixed(1), hi: () => +(unit(q) * b).toFixed(1), step: 0.1, get: () => unit(q) * mult(q), read: cm, buttons: false, part: q, set: v => setShot({ body: fitBody({ ...all(), [q]: v / unit(q) }, q) }) });
      g.classList.add('bodypart');
    }
    p.append(el('p', 'note', 'Height stays fixed, so longer legs mean a shorter trunk. Hand is wrist to middle fingertip; shoulders are joint to joint.'), out);
  }
  renderShotNumbers(out);
  const act = el('div', 'setup-actions row'), reset = el('button', 'btn', 'Reset'), watch = el('button', 'btn cta'); reset.type = watch.type = 'button';
  watch.innerHTML = icon('M8 5.5v13l11-6.5z') + 'Watch the shot';
  reset.onclick = () => { setShot(body ? { height: DEFAULTS.height, body: null } : { ...DEFAULTS, shot: S.shot.shot, body: S.shot.body }); rebuild(); renderShotEdit(); };
  watch.onclick = () => { clearTimeout(shotTimer); entered = false; go(''); };
  act.append(reset, watch); p.append(act);
}
function renderShotNumbers(out) {
  const a = SHOT.result, std = shotIsStandard(), b = standardShot(S.shot.shot).result; out.textContent = '';
  out.append(el('h3', null, 'What this shot needs'));
  const f = (n, d, u) => n.toFixed(d) + u, t = el('div', 'cmp' + (std ? ' one' : ''));
  const row = (cls, ...cells) => { const r = el('div', cls); cells.forEach((c, i) => r.append(el(i === 1 ? 'b' : 'span', null, c))); t.append(r); };
  if (!std) row('head', '', 'This player', '1.85 m player');
  [['Release height', 'release', 2, ' m'], ['Release speed', 'speed', 1, ' m/s'], ['Launch angle', 'angle', 0, '°'], ['Top of the arc', 'apex', 2, ' m'], ['Time in the air', 'flight', 2, ' s'], ['Average push on the ball', 'push', 0, ' N'], ['Knee at its deepest', 'knee', 0, '°'], ['Elbow at the set point', 'elbow', 0, '°']]
    .forEach(([n, q, d, u]) => row('', n, f(a[q], d, u), ...(std ? [] : [f(b[q], d, u)])));
  out.append(t);
  if (!std) {
    const dh = Math.round((a.release - b.release) * 100), dp = Math.round((a.push / b.push - 1) * 100);
    out.append(el('p', 'note', `The ball leaves ${dh ? `${Math.abs(dh)} cm ${dh < 0 ? 'lower' : 'higher'}` : 'at the same height'} and needs ${dp ? `${Math.abs(dp)}% ${dp > 0 ? 'more' : 'less'}` : 'the same'} push. Yellow is this shot; blue is the 1.85 m player's.`));
  }
  out.append(el('p', 'note', 'This is what the shot needs, not whether a player is strong enough to make it. Uses a size 7 ball.'));
}

// Credits: the notices and license texts sit beside the page and are shown in place.
$('#creditsMore').onclick = async () => {
  const b = $('#creditsMore'), pre = $('#creditsText'), files = ['LICENSE', 'THIRD_PARTY_NOTICES.md', 'lib/vendor/THREE-LICENSE.txt', 'lib/vendor/MEDIAPIPE-NOTICE.txt', 'lib/vendor/MEDIAPIPE-LICENSE.txt']; b.disabled = true;
  const texts = await Promise.all(files.map(f => fetch(f).then(r => r.ok ? r.text() : Promise.reject()).catch(() => '(this file could not be loaded)')));
  pre.textContent = texts.map((t, i) => `===== ${files[i]} =====\n\n${t.trim()}`).join('\n\n\n'); pre.hidden = false; b.hidden = true;
};

render(); stage.resize(); stage.show();
delete document.documentElement.dataset.boot;
