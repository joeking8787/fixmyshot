// The shot must fit any body the sliders allow: hands on the ball, feet planted, and the ball through the rim.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.document = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true }) }) }; // textures are never drawn here
const { buildShot, fitBody, cleanOptions } = await import('../basketball/shot.js');

let seed = 7; const rnd = (a, b) => { seed = seed * 16807 % 2147483647; return a + (b - a) * seed / 2147483647; };
const fits = (r, name) => {
  const c = r.check, mm = v => Math.round(v * 1000);
  assert.ok(c.handR < 0.015, `${name}: shooting hand ${mm(c.handR)} mm off the ball`);
  assert.ok(c.handL < 0.025, `${name}: guide hand ${mm(c.handL)} mm off the ball`);
  assert.ok(c.foot < 0.01, `${name}: planted foot moved ${mm(c.foot)} mm`);
  assert.ok(c.head > 0.04, `${name}: ball ${mm(c.head)} mm from the head`);
};
test('the standard player makes all three shots', () => {
  for (const shot of ['mid', 'fiba', 'nba']) { const r = buildShot({ shot, check: true }); fits(r, shot); assert.ok(Math.abs(r.result.entry - 45) < 0.5); }
});
test('a taller player needs less speed', () => {
  const v = [140, 170, 200].map(height => buildShot({ shot: 'fiba', height }).result.speed); assert.ok(v[0] > v[1] && v[1] > v[2]);
});
test('60 random bodies fit the shot', () => {
  for (let i = 0; i < 60; i++) {
    const o = { shot: ['mid', 'fiba', 'nba'][i % 3], height: rnd(130, 225), jump: rnd(12, 40), arc: [40, 45, 50][i % 3], body: { upper: rnd(.85, 1.2), fore: rnd(.85, 1.2), hand: rnd(.85, 1.2), thigh: rnd(.85, 1.2), shin: rnd(.85, 1.2), shoulders: rnd(.85, 1.15) } };
    fits(buildShot({ ...o, check: true }), JSON.stringify(cleanOptions(o)));
  }
});
test('body parts always add up to the height', () => {
  const b = fitBody({ thigh: 1.15, shin: 1.05 }); assert.ok(Math.abs(0.45 * b.thigh + 0.44 * b.shin + 0.56 * b.trunk - 1.45) < 0.002);
});
