// The jump shot, built on demand for any shot, body height, jump and arc: buildShot({ shot, height, jump, arc }) gives the
// sim (keyframes, ball flight, key moments) and its side panel.
//
// Adapted from dev/premier/jump-shot.mjs in the Sportifacts 3D source (MIT, Dickson Tsai). With the default options it
// rebuilds the published 15 ft shot key for key. The shot is described in task space: where the pelvis is (a real jump:
// push, ballistic flight, landing), where the feet stand, the path of the ball and how each hand sits on it. lib/bake.js
// turns that into joint angles.
//
// What height changes: every body length (legs, trunk, arms, hands, stance, squat depth, release height). What it does not:
// the ball, the rim, gravity and, unless you change it, how high the player jumps. The ball flight is then solved again.
//
// Frame: the hoop is toward +Z. The shooter is right-handed, feet turned a little to the left.
import { bakePose, handOnBall, trunkPoints, playback, finishBake, angle, resetBake, setBakeBody, HAND, FOOT_PIVOT } from '../lib/bake.js';
import { PARTS, DIMS, legFix } from '../lib/figure.js';
import { pchip } from '../lib/timeline.js';
import { jumpShotPanel, ref } from './panel.js';

/** How tall the figure is at scale 1, soles to the top of the hair, standing straight. */
export const FIGURE_HEIGHT = 1.85;
export const LIMITS = { height: [130, 225], jump: [12, 40] };
export const DEFAULTS = { shot: 'mid', height: 185, jump: 26, arc: 45, body: null };
// ---------- body shape ----------
// Each part is a multiplier on the standard figure's proportions. Height is the master: the trunk takes up whatever the legs leave.
export const BODY_LIMITS = [0.8, 1.25], TRUNK_LIMITS = [0.75, 1.3];
const LEGS0 = DIMS.thigh + DIMS.shin, TRUNK0 = DIMS.spineY + DIMS.chestY + DIMS.neckY;
/** Length of each part in metres on the standard 1.85 m figure. The hand is wrist to middle fingertip; shoulders are joint to joint. */
export const PART_LENGTH = { trunk: TRUNK0, shoulders: 2 * DIMS.shX, upper: DIMS.upper, fore: DIMS.fore, hand: 0.108 * 1.85, thigh: DIMS.thigh, shin: DIMS.shin };
/** A body whose parts add up to the height. `keep`: 'trunk' when the trunk was the part changed (the legs give way), otherwise the trunk gives way. */
export function fitBody(raw, keep) {
  if (!raw || typeof raw !== 'object') return null;
  const lim = (v, [a, b]) => Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : 1, b = {}; for (const q of PARTS) b[q] = lim(raw[q] ?? 1, q === 'trunk' ? TRUNK_LIMITS : q === 'shoulders' ? [0.8, 1.2] : BODY_LIMITS);
  const legs = () => DIMS.thigh * b.thigh + DIMS.shin * b.shin, stretch = f => { b.thigh = lim(b.thigh * f, BODY_LIMITS); b.shin = lim(b.shin * f, BODY_LIMITS); };
  if (keep === 'trunk') { stretch((LEGS0 + TRUNK0 - TRUNK0 * b.trunk) / legs()); }
  b.trunk = lim((LEGS0 + TRUNK0 - legs()) / TRUNK0, TRUNK_LIMITS);
  for (let i = 0; i < 4; i++) stretch((LEGS0 + TRUNK0 - TRUNK0 * b.trunk) / legs());
  for (const q of PARTS) b[q] = Math.round(b[q] * 1e4) / 1e4;
  return PARTS.every(q => Math.abs(b[q] - 1) < 0.002) ? null : b;
}
// dist: rim centre to the shooter, for the words and the long-range timing; arc: radius of the line the toes stay behind
export const SHOTS = {
  mid: { name: 'Mid-range', sub: '15 ft', court: 'nba', dist: 4.6 },
  fiba: { name: 'FIBA three', sub: '6.75 m', court: 'fiba', dist: 6.75, arc: 6.75 },
  nba: { name: 'NBA three', sub: '7.24 m', court: 'nba', dist: 7.24, arc: 7.239 }
};
export const ARCS = { 40: { name: 'Flat', sub: '40° entry' }, 45: { name: 'Ideal', sub: '45° entry' }, 50: { name: 'High', sub: '50° entry' } };
// base: rim centre to baseline, len: half court, ft: free-throw line from the baseline, lane and side: half widths, c3: corner three from the middle
const COURTS = {
  nba: { base: 1.6, len: 14.326, ft: 5.791, lane: 2.438, side: 7.62, c3: 6.706, r3: 7.239, circle: 1.829, nocharge: 1.219 },
  fiba: { base: 1.575, len: 14, ft: 5.8, lane: 2.45, side: 7.5, c3: 6.6, r3: 6.75, circle: 1.8, nocharge: 1.25 }
};
const RIM_Y = 3.048, RIM_Z = 4.191; // rim centre: 10 ft high, 13 ft 9 in in front of the NBA free-throw line (z = 0)

/** Options from anywhere (storage, a slider) made safe. */
export function cleanOptions(raw) {
  const o = { ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) }, lim = (v, [a, b], d) => Number.isFinite(+v) ? Math.round(Math.min(b, Math.max(a, +v))) : d;
  return { shot: Object.hasOwn(SHOTS, o.shot) ? o.shot : 'mid', height: lim(o.height, LIMITS.height, 185), jump: lim(o.jump, LIMITS.jump, 26), arc: Object.hasOwn(ARCS, o.arc) ? +o.arc : 45, body: fitBody(o.body) };
}

const D2R = Math.PI / 180, R2D = 180 / Math.PI, G = 9.81;
const R = 0.119;                               // size 7 ball: 29.5 in around
const r3 = v => +v.toFixed(3);
const tr = pts => pchip(pts.map(p => p[0]), pts.map(p => p[1]));
const tr3 = pts => { const f = [1, 2, 3].map(i => pchip(pts.map(p => p[0]), pts.map(p => p[i]))); return t => f.map(g => g(t)); };
const smooth = s => s * s * (3 - 2 * s), clamp01 = s => Math.min(1, Math.max(0, s));
const herm = (s, p0, p1, m0, m1) => (2 * s ** 3 - 3 * s ** 2 + 1) * p0 + (s ** 3 - 2 * s ** 2 + s) * m0 + (-2 * s ** 3 + 3 * s ** 2) * p1 + (s ** 3 - s ** 2) * m1;

/** Build the shot. options: see DEFAULTS. */
export function buildShot(options) {
  const o = { ...cleanOptions(options), check: options && options.check };
  const line = SHOTS[o.shot], k = o.height / 100 / FIGURE_HEIGHT, HOOP = [0, RIM_Y, RIM_Z];
  const d = setBakeBody(k, o.body), fix = legFix(d), m = q => (o.body && o.body[q]) || 1;
  // how this body compares with the standard one: legs, standing hip height, both arm bones, and the whole arm to the fingertips
  const legR = (d.thigh + d.shin) / LEGS0, hipR = (d.thigh + d.shin + 0.115) / (LEGS0 + 0.115), armR = (d.upper + d.fore) / 0.6, reachR = (d.upper + d.fore + 0.09 * m('hand')) / 0.69;
  // From long range the ball leaves earlier in the jump: the body is still rising about 0.6 m/s faster at release than from
  // 4.6 m, which is 0.06 s earlier (Okazaki & Rodacki 2012, Table 2). The arms keep their timing; the legs fire later under them.
  const far = Math.min(1.1, Math.max(0, (line.dist - 4.6) / 1.8)), late = 0.06 * far;
  const V_TO = o.jump === 26 ? 2.25 : Math.sqrt(2 * G * o.jump / 100), VZ = 0.25 + 0.085 * far;
  const T = { dip0: 0.30, ballLow: 0.47, low: 0.60, to: r3(0.84 + late), set: 0.89, off: 0.92, rel: 0.97 };
const END = 3.0, YAW = 15, RX = (d.shX - 0.09) * k, STANCE = 0.15 * k;
  // where the ankles are: a step behind the free-throw line, or with the front toe just behind the three-point line
  const ZA = line.arc ? RIM_Z - line.arc - 0.06 - 0.205 * k * Math.cos(YAW * D2R) - STANCE * Math.sin(YAW * D2R) : -0.55;


// ---------- pelvis: a real jump ----------
// Take-off speed 2.25 m/s (Okazaki & Rodacki 2012, 4.6 m shots) gives a 0.26 m rise and 0.46 s in the air.
const stand = y => (hipR * (y + 0.055) - fix) * k; // hip heights follow the length of the legs
const Y_READY = stand(0.92), Y_LOW = stand(0.79 - 0.1 * (V_TO / 2.25 - 1)), Y_TO = stand(1.0), Y_LAND = stand(0.985), Y_ABS = stand(0.855), Y_END = stand(0.93), ABS = 0.18; // a bigger jump starts from a deeper bend
  T.low = r3(T.to - Math.min(0.29, 0.24 * ((Y_TO - Y_LOW) / 0.21) / (V_TO / 2.25))); // push time: how long the legs need to reach take-off speed over that distance
const TAU = (V_TO + Math.sqrt(V_TO ** 2 + 2 * G * (Y_TO - Y_LAND))) / G, LAND = T.to + TAU, V_LAND = V_TO - G * TAU;
// "Sweep and sway": in the air the feet swing forward under the hips while the shoulders ease back
const sweep = tr([[0, 0], [0.28, 0.16 * k], [0.55, 0.26 * k], [1, 0.20 * k]]), STEP = VZ * TAU + sweep(1);
function pelvisY(t) {
  if (t <= T.dip0) return Y_READY;
  if (t <= T.low) return Y_READY + (Y_LOW - Y_READY) * smooth((t - T.dip0) / (T.low - T.dip0));
  if (t <= T.to) { const d = T.to - T.low; return herm((t - T.low) / d, Y_LOW, Y_TO, 0, V_TO * d); }
  if (t <= LAND) { const u = t - T.to; return Y_TO + V_TO * u - 0.5 * G * u * u; }
  if (t <= LAND + ABS) return herm((t - LAND) / ABS, Y_LAND, Y_ABS, V_LAND * ABS, 0);
  return Y_ABS + (Y_END - Y_ABS) * smooth(clamp01((t - LAND - ABS) / 0.6));
}
function pelvisZ(t) {
  const zR = ZA + 0.05 * k, zL = ZA + 0.03 * k, zT = ZA + 0.12 * k, zD = zT + VZ * TAU;
  if (t <= T.dip0) return zR;
  if (t <= T.low) return zR + (zL - zR) * smooth((t - T.dip0) / (T.low - T.dip0));
  if (t <= T.to) { const d = T.to - T.low; return herm((t - T.low) / d, zL, zT, 0, VZ * d); }
  if (t <= LAND) return zT + VZ * (t - T.to);
  return herm(clamp01((t - LAND) / 0.35), zD, zD + 0.04 * k, VZ * 0.35, 0);
}
const root = t => [RX, pelvisY(t), pelvisZ(t)];
const rigY = t => pelvisY(t) + fix * k;

// ---------- trunk ----------
const pelvisFlex = tr([[0, 10], [0.30, 10], [T.low, 20], [T.to, 5], [0.97, -8], [1.06, -11], [LAND, -4], [LAND + 0.18, 10], [2.0, 5], [END, 4]]);
const chestFlex = tr([[0, 4], [T.low, 8], [T.to, 0], [0.97, -4], [LAND, -2], [LAND + 0.2, 4], [END, 2]]);
const chestTwist = tr([[0, 0], [T.low, 0], [T.to, 4], [0.97, 8], [1.2, 6], [1.7, 0], [END, 0]]);
const chestSide = tr([[0, 0], [T.to - 0.14, 0], [T.to, -2], [0.97, -5], [LAND, -3], [1.7, 0], [END, 0]]);
const trunk = t => ({ pelvis: [pelvisFlex(t), 0, 0], spine: [0, 0, 0], chest: [chestFlex(t), chestTwist(t), chestSide(t)] });

// ---------- feet ----------
const cy = Math.cos(YAW * D2R), sy = Math.sin(YAW * D2R);
const SPOT = { L: [RX + STANCE * cy, ZA - STANCE * sy], R: [RX - STANCE * cy, ZA + STANCE * sy] };
const HEEL_TO = 0.11 * k, HEEL_LAND = 0.10 * k, SOLE = 0.2 * k, RISE0 = r3(T.low + 0.04), SETTLE = 0.12, RAMP = 0.06; // RAMP: the player blends a plant in and out over 0.06 s   // heel lift in metres, as in the player's `plants`
const airPitch = tr([[0, Math.asin(HEEL_TO / SOLE) * R2D], [0.12, 50], [TAU - 0.12, 46], [TAU, Math.asin(HEEL_LAND / SOLE) * R2D]]);
const legV = tr([[0, 0.868], [0.4, 0.874], [0.8, 0.870], [1, 0.86]]);
function foot(sd, t) {
  const p = SPOT[sd];
  if (t <= T.to) { const u = clamp01((t - RISE0) / (T.to - RISE0)); return { pos: p, y: 0, yaw: YAW, pitch: Math.asin(HEEL_TO * u * u / SOLE) * R2D }; }
  if (t < LAND) { // in the air: legs hang under the hips, toes down, feet sweeping forward
    const u = t - T.to, s = u / TAU;
    const pitch = airPitch(u), pr = pitch * D2R, lift = k * (0.075 * Math.cos(pr) + FOOT_PIVOT * Math.sin(pr)), fwd = k * (FOOT_PIVOT * (1 - Math.cos(pr)) + 0.075 * Math.sin(pr)), pos = [p[0], p[1] + pelvisZ(t) - pelvisZ(T.to) + sweep(s)];
    let y = rigY(t) - k * (0.04 + legV(s) * legR) - lift; // hip-to-ankle drop: legs stay long in the air
    // never ask the leg for more than its length: with the feet swept forward the ankle has to ride a little higher
    const hip = trunkPoints(poseBase(t))['hip' + sd], h = Math.hypot(pos[0] + Math.sin(YAW * D2R) * fwd - hip[0], pos[1] + Math.cos(YAW * D2R) * fwd - hip[2]);
    y = Math.max(0, y, hip[1] - Math.sqrt((0.878 * legR * k) ** 2 - h * h) - lift); // and never below the floor: just after takeoff and just before landing the hips are still too low for a long leg
    return { pos, y, yaw: YAW, pitch };
  }
  const u = clamp01((t - LAND - RAMP) / SETTLE); // toes first, then the heels come down
  return { pos: [p[0], p[1] + STEP], y: 0, yaw: YAW, pitch: Math.asin(HEEL_LAND * (1 - u * u) / SOLE) * R2D };
}
const plants = ['L', 'R'].flatMap(sd => [
  { foot: sd, pos: SPOT[sd], from: 0, to: RISE0, yaw: YAW, heel: 0 },
  // the plant lets go just before the toes leave and takes hold just after they land, so it never tugs on a foot in the air
  { foot: sd, pos: SPOT[sd], from: RISE0, to: T.to - RAMP, yaw: YAW, heel: 0, heelTo: HEEL_TO * ((T.to - RAMP - RISE0) / (T.to - RISE0)) ** 2 },
  { foot: sd, pos: [SPOT[sd][0], SPOT[sd][1] + STEP], from: LAND + RAMP, to: LAND + RAMP + SETTLE, yaw: YAW, heel: HEEL_LAND, heelTo: 0 },
  { foot: sd, pos: [SPOT[sd][0], SPOT[sd][1] + STEP], from: LAND + RAMP + SETTLE, to: END, yaw: YAW, heel: 0 }
].map(p => ({ ...p, pos: p.pos.map(v => +v.toFixed(3)), from: +p.from.toFixed(3), to: +p.to.toFixed(3), ...(p.heelTo != null ? { heelTo: +p.heelTo.toFixed(4) } : {}) })));

// ---------- ball flight: gravity, drag and backspin lift ----------
const BALL_M = 0.62, RHO = 1.2, AREA = Math.PI * R * R, CD = 0.5, CL = 0.15, SPIN_HZ = 2.5;
const KD = 0.5 * RHO * CD * AREA / BALL_M, KL = 0.5 * RHO * CL * AREA / BALL_M;
const ENTRY = o.arc, DEEP = 0.05;                 // Noah Basketball: 45 degree entry, 11 in past the front of the rim (2 in past centre)
function fly(p0, speed, ang, { until = 'rim', dt = 0.001 } = {}) {
  const tx = HOOP[0] - p0[0], tz = HOOP[2] + DEEP - p0[2], D = Math.hypot(tx, tz), hx = tx / D, hz = tz / D;
  let s = 0, y = p0[1], vs = speed * Math.cos(ang), vy = speed * Math.sin(ang), t = 0, apex = y; const pts = [{ t: 0, s, y }];
  let rim = null, bounces = 0, next = 0.04;
  while (t < 3) {
    const v = Math.hypot(vs, vy); let as = -KD * v * vs - KL * v * vy, ay = -G - KD * v * vy + KL * v * vs;
    if (rim && y > HOOP[1] - 0.42 && y < HOOP[1]) { as += -324 * (s - D + DEEP - 0.02) - 36 * vs; ay -= 2.5 * vy; } // the net gathers the ball toward its middle and slows it: it drops almost straight down out of the cords
    vs += as * dt; vy += ay * dt; s += vs * dt; y += vy * dt; t += dt; apex = Math.max(apex, y);
    if (!rim && vy < 0 && y <= HOOP[1]) { rim = { t, s, entry: Math.atan2(-vy, vs) * R2D, speed: v }; if (until === 'rim') return { rim, D, apex }; pts.push({ t, s, y }); }
    if (y < R && vy < 0) { y = R; vy = -vy * 0.85; vs *= 0.75; bounces++; pts.push({ t, s, y }); next = t + 0.04; }
    else if (t >= next) { pts.push({ t, s, y }); next += 0.04; }
  }
  return { rim, D, apex, pts: pts.map(k => ({ t: k.t, pos: [p0[0] + hx * k.s, k.y, p0[2] + hz * k.s] })) };
}
function solveShot(p0) {
  const speedFor = ang => { let lo = 4, hi = 18; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2, f = fly(p0, m, ang); if (!f.rim || f.rim.s < f.D) lo = m; else hi = m; } return (lo + hi) / 2; };
  let lo = 35 * D2R, hi = 70 * D2R;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (fly(p0, speedFor(m), m).rim.entry < ENTRY) lo = m; else hi = m; }
  const ang = (lo + hi) / 2, speed = speedFor(ang); return { ang, speed, ...fly(p0, speed, ang, { until: 'end', dt: 0.0005 }) };
}

// ---------- ball in the hands: one motion from the dip to the release ----------
// body lengths scale with the player; the ball does not, so its radius is kept out of the scaling
  const REL = [-0.055 * k, rigY(T.rel) + (1.06 + 0.50 * (m('trunk') - 1) + 0.56 * (reachR - 1)) * k + 0.11, pelvisZ(T.rel) + 0.31 * reachR * k + 0.05], LOW0 = 0.90 * hipR * k;
  let BALL_LOW = LOW0, tuck = 0; // both may be adjusted below to suit the body
const shot = solveShot(REL);
const V0 = [(HOOP[0] - REL[0]) / shot.D * shot.speed * Math.cos(shot.ang), shot.speed * Math.sin(shot.ang), (HOOP[2] + DEEP - REL[2]) / shot.D * shot.speed * Math.cos(shot.ang)];
// height: integrate a speed profile that never slows down, ending at the launch speed
const makeBallY = () => {
  const prof = a => pchip([T.ballLow, 0.52, 0.57, 0.62, 0.67, 0.72, 0.77, 0.82, 0.87, 0.92, T.rel], [0, 1.2, 2.3, a - 0.4, a - 0.1, a, a, a + 0.05, a + 0.3, (a + 0.3 + V0[1]) / 2 - 0.25, V0[1]]);
  const N = 500, dt = (T.rel - T.ballLow) / N, table = a => { const f = prof(a), ys = [BALL_LOW]; for (let i = 0; i < N; i++) ys.push(ys[i] + 0.5 * (f(T.ballLow + i * dt) + f(T.ballLow + (i + 1) * dt)) * dt); return ys; };
  let lo = 0.2, hi = 8; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (table(m)[N] < REL[1]) lo = m; else hi = m; }
  const ys = table((lo + hi) / 2), y0 = rigY(0) + 0.20 * m('trunk') * k, down = tr([[0, y0], [T.dip0, y0], [T.dip0 + 0.06, y0 - 0.04 * k], [T.ballLow - 0.04, BALL_LOW + 0.025 * k], [T.ballLow, BALL_LOW]]);
  return t => { if (t <= T.ballLow) return down(t); const x = Math.min(N, (t - T.ballLow) / dt), i = Math.min(N - 1, Math.floor(x)); return ys[i] + (ys[i + 1] - ys[i]) * (x - i); };
};
let ballY = makeBallY();
// forward of the shooting shoulder: the ball rises a forearm's length in front of the chest and face, then comes in over the forehead
const fwd = tr([[0, 0.26], [0.30, 0.26], [0.47, 0.25], [0.60, 0.30], [0.70, 0.36], [0.78, 0.33], [0.84, 0.25], [T.set, 0.21]]);
const tuckAt = tr([[0, 0], [0.47, 0], [0.58, 1], [0.70, 1], [0.80, 0], [1, 0]]); // where the ball is held further out when a folded arm needs the room
const relZ = t => trunkPoints({ root: root(t), yaw: YAW, trunk: trunk(t) }).shoulderR[2] - pelvisZ(t) + R + (fwd(t) - R) * armR * k + tuck * tuckAt(t);
const ballZ = t => { if (t <= T.set) return pelvisZ(t) + relZ(t); const d = T.rel - T.set, e = 1e-3, m0 = (pelvisZ(T.set) + relZ(T.set) - pelvisZ(T.set - e) - relZ(T.set - e)) / e; return herm((t - T.set) / d, pelvisZ(T.set) + relZ(T.set), REL[2], m0 * d, V0[2] * d); };
const ballX = tr([[0, -0.04 * k], [0.47, -0.03 * k], [0.70, -0.06 * k], [0.84, -0.07 * k], [T.rel, REL[0]]]); // beside the face, not in front of it: the shooter sees the rim past the ball
const ballAt = t => [ballX(t), ballY(t), ballZ(t)];

// ---------- hands ----------
// Shooting hand: which way the palm faces (toward the ball) and where the fingers point. It starts on the back-right
// of the ball, turns under it on the way up until the wrist is laid back at the set point, then snaps through.
const palmR = tr3([[0, 0.7, -0.45, 0.55], [0.30, 0.7, -0.45, 0.55], [0.47, 0.92, -0.35, -0.15], [0.60, 0.5, -0.4, 0.76], [0.70, 0.3, 0.45, 0.84], [0.78, 0.18, 0.62, 0.76], [0.84, 0.1, 0.80, 0.59], [T.set, 0.05, 0.95, 0.3], [T.off, 0.03, 0.92, 0.38], [0.945, 0, 0.42, 0.91], [T.rel, 0, -0.34, 0.94]]);
const fingR = tr3([[0, 0, 0.75, 0.66], [0.30, 0, 0.75, 0.66], [0.47, 0.12, -0.5, 0.86], [0.60, -0.1, 0.72, 0.68], [0.70, 0, 0.88, -0.47], [0.78, 0, 0.77, -0.63], [0.84, 0, 0.59, -0.80], [T.set, 0, 0.3, -0.95], [T.off, 0, 0.38, -0.92], [0.945, 0, 0.91, -0.42], [T.rel, 0, 0.94, 0.34]]);
const roll = tr([[0, 0], [0.90, 0], [0.935, 0.5], [T.rel, 1]]);
const frameR = (g, l) => { const c = Math.cos(g * D2R), s = Math.sin(g * D2R), cl = Math.cos(l * D2R), sl = Math.sin(l * D2R); return { fingers: [-s * sl, c, -s * cl], palm: [c * sl, s, c * cl] }; };
const poleR = tr3([[0, -0.6, -0.5, -0.6], [0.47, -0.7, -0.3, -0.6], [0.62, -0.7, -0.6, -0.2], [0.72, -0.55, -0.7, 0.3], [0.80, -0.4, -0.6, 0.8], [T.set, -0.28, -0.45, 1], [T.rel, -0.15, -0.6, 1], [1.5, -0.2, -0.6, 0.9], [2.4, -0.3, -0.2, -1]]);
// Guide hand: flat on the left side of the ball, fingers up, and it does not push
const palmL = tr3([[0, -1, 0.05, 0.35], [0.47, -1, -0.15, 0.25], [0.70, -1, 0.1, 0.35], [T.set, -1, 0.3, 0.45], [T.off, -1, 0.3, 0.45]]);
const fingL = tr3([[0, 0, 0.8, 0.6], [0.47, 0, -0.3, 1], [0.62, 0, 0.4, 1], [0.72, 0, 1, 0.3], [0.84, 0, 1, -0.25], [T.set, 0, 1, -0.4], [T.off, 0, 1, -0.4]]);
const poleL = tr3([[0, 0.6, -0.6, -0.5], [0.47, 0.7, -0.4, -0.5], [0.70, 0.6, -0.7, -0.1], [T.set, 0.7, -0.6, 0.3], [1.5, 0.7, -0.6, 0.3], [2.4, 0.3, -0.2, -1]]);

const onBall = {
  R: t => ({ ...handOnBall({ ball: ballAt(t), r: R, fingers: fingR(t), palm: palmR(t), roll: roll(t) }), pole: poleR(t) }),
  L: t => ({ ...handOnBall({ ball: ballAt(t), r: R, fingers: fingL(t), palm: palmL(t) }), pole: poleL(t) })
};
const poseBase = t => ({ t, root: root(t), yaw: YAW, trunk: trunk(t) });
const sub = (a, b) => a.map((v, i) => v - b[i]), add = (a, b) => a.map((v, i) => v + b[i]);
// Fit the carry to the body: a short arm cannot take the ball down to the hips, so the dip stops where both hands still reach;
// and on a short trunk or long forearm the ball is held a little further out, so the elbow is never folded flat.
const shoulderAt = t => { const q = trunkPoints(poseBase(t)); return { L: q.shoulderL, R: q.shoulderR }; };
const wristGap = (sd, t, sh) => Math.hypot(...sub(onBall[sd](t).wrist, sh[sd]));
{
  const full = (d.upper + d.fore) * k * 0.995, dips = [0.41, 0.42, 0.44, 0.47, 0.5].map(t => [t, shoulderAt(t)]);
  while (BALL_LOW < LOW0 + 0.35 * k && dips.some(([t, sh]) => ['L', 'R'].some(sd => wristGap(sd, t, sh) > full))) { BALL_LOW += 0.01 * k; ballY = makeBallY(); }
  const folds = [0.56, 0.59, 0.62, 0.65, 0.68, 0.71, 0.74].map(t => [t, shoulderAt(t)]);
  while (tuck < 0.2 * k && folds.some(([t, sh]) => wristGap('R', t, sh) < 0.216 * k * armR)) tuck += 0.01 * k;
}
// After the hand leaves the ball its wrist is placed relative to the shoulder, starting from where it left
function freeHand(sd, tOff, keys) {
  const h0 = onBall[sd](tOff), s0 = trunkPoints(poseBase(tOff))['shoulder' + sd];
  const ks = [{ t: tOff, off: sub(h0.wrist, s0), fingers: h0.fingers, palm: h0.palm }, ...keys(sub(h0.wrist, s0), h0)];
  const off = tr3(ks.map(k => [k.t, ...k.off])), fi = tr3(ks.map(k => [k.t, ...k.fingers])), pa = tr3(ks.map(k => [k.t, ...k.palm]));
  const cap = o => { const l = Math.hypot(...o); return l > 0.588 * armR * k ? o.map(v => v * 0.588 * armR * k / l) : o; };
  return t => ({ wrist: add(trunkPoints(poseBase(t))['shoulder' + sd], cap(off(t))), fingers: fi(t), palm: pa(t), pole: (sd === 'R' ? poleR : poleL)(t) });
}
const by = a => a.map(v => v * k * armR);
const goose = frameR(-100, 0), reach = (len, elev, x) => [x * k, k * armR * len * Math.sin(elev * D2R), k * armR * len * Math.cos(elev * D2R)];
const freeR = freeHand('R', T.rel, () => [
  { t: T.rel + 0.05, off: reach(0.592, 61, 0.03), ...frameR(-95, 0) }, { t: T.rel + 0.09, off: reach(0.592, 61, 0.03), ...goose }, { t: 1.2, off: reach(0.592, 61, 0.03), ...goose }, // hold the follow-through
  { t: 1.5, off: reach(0.588, 57, 0.03), ...goose }, { t: 1.72, off: reach(0.47, 22, 0.02), fingers: [0, -0.2, 0.98], palm: [0.3, -0.93, -0.2] }, { t: 1.95, off: by([0, -0.25, 0.30]), fingers: [0, -0.5, 0.85], palm: [0.5, -0.6, -0.4] }, { t: 2.4, off: by([-0.03, -0.53, 0.08]), fingers: [0, -1, 0.1], palm: [1, 0, 0] }, { t: END, off: by([-0.03, -0.53, 0.08]), fingers: [0, -1, 0.1], palm: [1, 0, 0] }]);
const freeL = freeHand('L', T.off, (o, h) => [
  { t: T.rel + 0.05, off: add(o, by([0.03, 0, 0])), fingers: h.fingers, palm: h.palm }, { t: 1.5, off: add(o, by([0.03, -0.03, 0.02])), fingers: h.fingers, palm: h.palm },
  { t: 1.95, off: by([0.02, -0.25, 0.30]), fingers: [0, -0.5, 0.85], palm: [-0.5, -0.6, -0.4] }, { t: 2.4, off: by([0.03, -0.53, 0.08]), fingers: [0, -1, 0.1], palm: [-1, 0, 0] }, { t: END, off: by([0.03, -0.53, 0.08]), fingers: [0, -1, 0.1], palm: [-1, 0, 0] }]);
const hand = { R: t => t <= T.rel ? onBall.R(t) : freeR(t), L: t => t <= T.off ? onBall.L(t) : freeL(t) };

// ---------- bake ----------
const TIMES = [...(o.body ? [0.33, 0.39, 0.445, 0.495, 0.54, 0.58, 0.62, 0.66, 0.70, 0.74, 0.78, 0.82] : []), 0, 0.15, 0.30, 0.36, 0.42, 0.47, 0.52, 0.56, 0.60, 0.64, 0.68, 0.72, 0.76, 0.80, 0.84, 0.865, 0.89, 0.91, 0.93, 0.95, 0.97, 0.99, 1.01, 1.035, 1.06, 1.10, 1.16, 1.22, 1.27, LAND, LAND + 0.04, LAND + 0.09, LAND + 0.14, LAND + 0.2, 1.6, 1.75, 1.95, 2.15, 2.4, END]
  .concat(T.low, T.to, RISE0).filter((t, i, a) => i === a.indexOf(t) && !(t > 1.06 && t < 1.7 && [LAND, LAND + 0.04, LAND + 0.09, LAND + 0.14, LAND + 0.2].some(q => q !== t && Math.abs(q - t) < 0.018) && ![LAND, LAND + 0.04, LAND + 0.09, LAND + 0.14, LAND + 0.2].includes(t))).sort((a, b) => a - b);
resetBake();
const keyframes = [], warns = [];
let walked = 0; // between keys the motion is walked in small steps, so no joint angle jumps to another reading of the same rotation
const poseAt = t => bakePose({ ...poseBase(t), look: HOOP, feet: { L: foot('L', t), R: foot('R', t) }, hands: { L: hand.L(t), R: hand.R(t) } });
for (const t of TIMES) {
  for (let u = walked + 0.01; u < t - 0.004 && u < 1.1; u += 0.01) poseAt(u);
  walked = t;
  const { key, warn } = poseAt(t);
  keyframes.push(key); warns.push(...warn);
}
finishBake(keyframes); // the plain angles, for reading; the player blends the exact rotations
const ballKeys = [...TIMES.filter(t => t < T.rel).map(t => ({ t: r3(t), pos: ballAt(t).map(r3) })), ...shot.pts.filter(k => T.rel + k.t <= END).map(k => ({ t: r3(T.rel + k.t), pos: k.pos.map(r3) }))];

// ---------- court ----------
const arc = (cx, cz, rad, a0, a1, n) => Array.from({ length: n }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * D2R, b = (a0 + (a1 - a0) * (i + 1) / n) * D2R; return { from: [cx + rad * Math.sin(a), cz - rad * Math.cos(a)], to: [cx + rad * Math.sin(b), cz - rad * Math.cos(b)] }; });
const { base, len: LEN, ft, lane: LANE, side: SIDE, c3: C3, r3: R3, circle, nocharge } = COURTS[line.court], BASE = HOOP[2] + base, FT = BASE - ft;
  const a3 = Math.asin(C3 / R3) * R2D; // where the three-point arc meets the corner straights
const lines = [
  { from: [-SIDE, BASE], to: [SIDE, BASE] }, { from: [-SIDE, BASE], to: [-SIDE, BASE - LEN] }, { from: [SIDE, BASE], to: [SIDE, BASE - LEN] }, { from: [-SIDE, BASE - LEN], to: [SIDE, BASE - LEN] },
  { from: [-LANE, BASE], to: [-LANE, FT] }, { from: [LANE, BASE], to: [LANE, FT] }, { from: [-LANE, FT], to: [LANE, FT] },
  ...arc(0, FT, circle, -90, 90, 16),
  { from: [-C3, BASE], to: [-C3, HOOP[2] - R3 * Math.cos(a3 * D2R)] }, { from: [C3, BASE], to: [C3, HOOP[2] - R3 * Math.cos(a3 * D2R)] },
  ...arc(0, HOOP[2], R3, -a3, a3, 36),
  ...arc(0, HOOP[2], nocharge, -90, 90, 12)
].map(l => ({ from: l.from.map(r3), to: l.to.map(r3) }));


// ---------- the spec ----------
const f1 = (v, n = 1) => v.toFixed(n), APEX_T = T.rel + shot.pts.reduce((m, q) => q.pos[1] > m.pos[1] ? q : m).t, RIM_T = T.rel + shot.rim.t;
const three = !!line.arc, rise = Math.round(V_TO * V_TO / (2 * G) * 100), std = o.jump === 26;
const spec = {
  title: three ? `${line.name}-pointer: one motion` : 'Basketball jump shot: one motion', sport: 'Basketball',
  summary: three
    ? `A right-hander's catch-and-shoot three from just behind the ${line.name.split(' ')[0]} line, ${f1(line.dist, 2)} m from the middle of the rim. It is the same one-motion shot as the 15-footer, let go earlier in the jump so more of the legs' speed goes into the ball. The ball flies on real physics to a ${o.arc} degree swish.`
    : `A right-hander's catch-and-shoot jumper from 15 feet. The ball never stops between the dip and the release: the legs start it, the arm finishes it, and it leaves the fingertips on the way up. The timing and joint angles follow motion studies of jump shots, and the ball flies on real physics to a ${o.arc} degree swish.`,
  duration: END,
  environment: { surface: 'wood', lines, fixtures: [{ type: 'hoop', pos: HOOP }] },
  figure: { shirt: '#1d428a', pants: '#f4f4f0', cap: false, shorts: true, sleeveless: true, scale: k, body: o.body },
  keyframes, plants,
  ball: { radius: R, color: '#c8641e', seams: true, spin: { rate: SPIN_HZ, from: r3(T.rel - 0.03) }, trailFrom: T.rel, keys: ballKeys },
  moments: [
    { t: 0, label: 'Ready', note: 'Ball in the shot pocket, knees soft, eyes already on the rim. The feet are hip width and turned about 15 degrees to the left, which lines the shooting hip, elbow and ball up with the basket.' },
    { t: T.ballLow, label: 'Dip', note: 'The ball drops to hip height as the knees bend. The dip is what puts the ball and the legs in rhythm: it starts back up just before the legs do, so leg drive flows straight into the shot.' },
    { t: T.low, label: 'Load', note: std ? 'Deepest knee bend, about 110 degrees at the knee, close to the 104 to 110 degrees measured in made jump shots (Cabarkapa et al. 2022 ' + ref('cabarkapa') + '). The ball is already rising: in a one-motion shot it never waits for the legs.' : `Deepest knee bend, set by the jump you chose: a ${o.jump > 26 ? 'bigger jump starts from a deeper' : 'smaller jump needs a shallower'} bend. The ball is already rising: in a one-motion shot it never waits for the legs.` },
    { t: 0.76, label: 'Lift', note: 'The ball rides up a forearm\'s length in front of the chest and face while the legs extend. The shooting hand turns under the ball and the guide hand stays flat on its side.' },
    { t: T.to, label: 'Takeoff', note: std ? `The toes leave the floor at ${f1(V_TO, 2)} m/s, ${three ? 'about what players reach from every range' : 'the take-off speed measured for mid-range jump shots'} (Okazaki & Rodacki 2012 ${ref('okazaki')}). That is a ${rise} cm rise and ${f1(TAU, 2)} s in the air: ${three ? 'a three does not need a bigger jump, it needs an earlier release.' : 'a jump shot is a rhythm jump, not a maximum jump.'}` : `The toes leave the floor at ${f1(V_TO, 2)} m/s: the ${rise} cm rise you chose, with ${f1(TAU, 2)} s in the air. Expert shooters measured about 2.25 m/s, a 26 cm rise ${ref('okazaki')}.` },
    { t: T.set, label: 'Set point', note: `Ball above the shooting eye, wrist laid back, elbow under the ball and pointing at the rim. ${late ? 'The toes are only just leaving the floor' : 'The feet are just off the floor'} and the ball is still moving up: there is no pause here.` },
    { t: T.rel, label: 'Release', key: true, note: `Off the fingertips ${f1(T.rel - T.to, 2)} s after takeoff, on the way up, ${f1(REL[1], 2)} m above the floor. The ball leaves at ${f1(shot.speed)} m/s and ${Math.round(shot.ang * R2D)} degrees with about ${SPIN_HZ} turns of backspin a second. ${three ? `From long range players let go earlier, while the body is still rising fast ${ref('okazaki')}.` : `The elbow is not locked yet: a study measured about 135 degrees at release ${ref('okazaki')}.`}` },
    { t: T.rel + 0.09, label: 'Follow-through', note: 'The wrist snaps through to a gooseneck and the arm finishes high. The guide hand came off first and did not push, so it stays up beside the shot. Shoulders sway back a little as the feet sweep forward.' },
    { t: LAND, label: 'Landing', note: `Toes first, then heels, about ${Math.round(STEP * 100)} cm ahead of where the feet left. Landing forward keeps the body's momentum going toward the rim instead of fading away from it.` },
    { t: APEX_T, label: 'Top of the arc', note: `${f1(shot.apex, 2)} m at the peak. A higher arc opens the rim up, but it needs more speed and magnifies distance errors, so good shooters settle on a medium arc.` },
    { t: RIM_T, label: 'Swish', note: `${f1(shot.rim.t, 2)} s of flight. The ball drops in at ${Math.round(shot.rim.entry)} degrees, ${Math.round(DEEP * 100)} cm past the centre of the rim. Shot-tracking data on millions of shots puts the best make rate at a 45 degree entry, 11 inches past the front of the rim ${ref('noah')}.` }
  ].map(m => ({ ...m, t: r3(m.t) })).sort((a, b) => a.t - b.t),
  camera: three ? { target: [-0.1, 2.0, 0.4], distance: 13.5, view: 'right', best: [-8.2, 2.1, -6.6] } : { target: [-0.1, 1.8, 1.6], distance: 10.5, view: 'right', best: [-5.7, 1.9, -4.0] },
  sources: [
    'Okazaki & Rodacki 2012, J Sports Sci Med 11(2): jump shot kinematics at 2.8, 4.6 and 6.4 m',
    'Cabarkapa et al. 2022, Biomechanics 2(3): joint angles and entry angle of made and missed jump shots',
    'Tran & Silverberg 2008, J Sports Sci 26: release conditions and backspin for the free throw',
    'Noah Basketball 45/11: best make rate at a 45 degree entry, 11 in past the front of the rim',
    `Ball flight: gravity, air drag (Cd 0.5) and backspin lift on a 0.62 kg, 29.5 in ball; ${line.court === 'fiba' ? 'FIBA' : 'NBA'} court and rim sizes`
  ]
};

// ---------- the side panel: numbers measured from the finished motion and flight ----------
const pb = playback(spec);
// Where a shot at this speed and launch angle crosses the rim's height: how far past the middle of the rim (+) or short of it (-), and how steeply
const flyRim = (speed, ang) => { const f = fly(REL, speed, ang, { dt: 0.002 }); return f.rim ? { past: f.rim.s - f.D + DEEP, entry: f.rim.entry } : null; };
const panel = jumpShotPanel({ spec, pb, angle, T, LAND, TAU, V_TO, STEP, YAW, STANCE, REL, HOOP, DEEP, R, SPIN_HZ, shot, flyRim, line, opts: o, k });

/** Fit checks used in testing: how far each hand sits from the ball, planted feet from their spots, and the ball from the head. */
if (o.check) {
  const f = pb.at, W = { handR: 0, handL: 0, foot: 0, head: 9, below: 9, warns };
  for (let t = 0; t <= END; t += 0.005) {
    const q = f(t);
    if (t <= 0.90) W.handR = Math.max(W.handR, Math.abs(q.palmR.distanceTo(q.ball) - R - HAND.half * k * m('hand'))); if (t <= T.off - 0.01) W.handL = Math.max(W.handL, Math.abs(q.palmL.distanceTo(q.ball) - R - HAND.half * k * m('hand')));
    if (t <= RISE0) for (const sd of ['L', 'R']) W.foot = Math.max(W.foot, Math.hypot(q['ankle' + sd].x - SPOT[sd][0], q['ankle' + sd].z - SPOT[sd][1]), Math.abs(q['ankle' + sd].y - 0.075 * k));
    if (t < T.rel + 0.1) W.head = Math.min(W.head, q.head.distanceTo(q.ball) - R - 0.112 * k);
    W.below = Math.min(W.below, q.toeR.y, q.toeL.y, q.heelR.y, q.heelL.y);
  }
  W.elbowRel = angle(pb.at(T.rel).shoulderR, pb.at(T.rel).elbowR, pb.at(T.rel).wristR); W.T = T; W.toe = Math.max(...['L', 'R'].map(s => pb.at(0)['toe' + s].z)); W.keys = [keyframes.length, ballKeys.length, lines.length]; W.finger = pb.at(T.rel).tipR.distanceTo(pb.at(T.rel).ball) - R;
  o.check = W;
}

// the finished flight as a line to draw, and the numbers the edit panel shows
const at3 = (t, a, b, c) => { const q = pb.at(t); return angle(q[a], q[b], q[c]); };
const lowV = 0, path = Math.hypot(REL[1] - BALL_LOW, REL[2] - ballZ(T.ballLow)), work = 0.5 * BALL_M * (shot.speed ** 2 - lowV) + BALL_M * G * (REL[1] - BALL_LOW);
const result = { speed: shot.speed, angle: shot.ang * R2D, entry: shot.rim.entry, release: REL[1], apex: shot.apex, flight: shot.rim.t, distance: Math.hypot(HOOP[0] - REL[0], HOOP[2] - REL[2]), push: work / path, path, takeoff: V_TO, relT: T.rel, knee: at3(T.low, 'hipR', 'kneeR', 'ankleR'), elbow: at3(T.set, 'shoulderR', 'elbowR', 'wristR') };
return { spec, panel, result, flight: shot.pts.filter(q => q.t <= shot.rim.t + 1e-6).map(q => q.pos), check: o.check };
}
