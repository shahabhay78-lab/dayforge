// Supersets: opposite muscles only, and only when the body is ready.
const assert = require('assert');
const L = require('../js/coach-logic.js');
const D = require('../js/workout-data.js');

const many = n => Array.from({ length: n }, (_, i) => ({ date: L.addDays('2026-10-01', i * 2), routineId: 'gym_push', feel: 'good', exercises: [{ id: 'db_bench_press', sets: [{ reps: 10, kg: 12 }] }] }));
const prof = { goal: 'tone', level: 'returning', trainingDays: [1, 3, 5], strength: 'gym' };
const ids = ['db_bench_press', 'db_row', 'db_curl', 'cable_pushdown', 'db_lateral_raise'];

// Foundation for someone getting back into it: none yet.
const p0 = L.programFor(prof, [], D, {});
assert.strictEqual(p0.phase, 'foundation');
assert.strictEqual(L.supersetPlan(ids, p0, D, prof).pairs.length, 0);
assert.strictEqual(L.supersetPlan(ids, p0, D, prof).why, 'foundation');

// Build phase: chest with back, biceps with triceps, each pair side by side.
const ws = many(6);
const p1 = L.programFor(prof, ws, D, {});
assert.notStrictEqual(p1.phase, 'foundation');
const plan = L.supersetPlan(ids, p1, D, prof);
assert.deepStrictEqual(plan.pairs, [['db_bench_press', 'db_row'], ['db_curl', 'cable_pushdown']]);
assert.deepStrictEqual(plan.groups.slice(0, 4), ['A', 'A', 'B', 'B']);
plan.pairs.forEach(([a, b]) => assert.notStrictEqual(D.detailOf(a), D.detailOf(b), 'never the same muscle'));

// Strength goal: the first two lifts stay straight sets.
const ps = L.programFor(Object.assign({}, prof, { goal: 'strength' }), ws, D, {});
const sp = L.supersetPlan(ids, ps, D, Object.assign({}, prof, { goal: 'strength' }));
sp.pairs.forEach(pair => pair.forEach(id => assert.ok(ids.indexOf(id) >= 2, 'main lift in a superset: ' + id)));

// Never after a Tough session, on care days, when switched off, or with barbells.
const tough = ws.slice(); tough[tough.length - 1] = Object.assign({}, tough[tough.length - 1], { feel: 'tough' });
assert.strictEqual(L.supersetPlan(ids, L.programFor(prof, tough, D, {}), D, prof).why, 'tough');
const old = Object.assign({}, prof, { age: 70 });
assert.strictEqual(L.supersetPlan(ids, L.programFor(old, ws, D, {}), D, old).why, 'care');
const off = Object.assign({}, prof, { supersets: false });
assert.strictEqual(L.supersetPlan(ids, p1, D, off).pairs.length, 0);
const bb = L.supersetPlan(['bb_bench_press', 'bb_row', 'db_curl', 'cable_pushdown'], p1, D, prof);
bb.pairs.forEach(pair => pair.forEach(id => assert.ok(D.getExercise(id).equip !== 'barbell')));

// Regular trainees get them from the start.
const reg = Object.assign({}, prof, { level: 'regular' });
assert.ok(L.supersetPlan(ids, L.programFor(reg, [], D, {}), D, reg).pairs.length > 0);

console.log('superset tests ok');

// Drop sets: one isolation or machine move, never for care, 55+, Tough, barbells.
{
  const gp = { goal: 'tone', level: 'regular', trainingDays: [1, 3, 5], strength: 'gym', bands: [2, 3, 4] };
  const pg = L.programFor(gp, [], D, {});
  const push = L.programMoves(D.getRoutine('gym_push'), pg, D);
  const d = L.dropPick(push, push.map(() => null), pg, D, gp);
  assert.ok(d.id && d.kind === 'kg' && !D.isCompound(d.id), 'push drop: ' + d.id);
  assert.notStrictEqual(D.getExercise(d.id).equip, 'barbell');
  const legs = L.programMoves(D.getRoutine('gym_legs_a'), pg, D);
  const lplan = L.supersetPlan(legs, pg, D, gp);
  assert.strictEqual(L.dropPick(lplan.order, lplan.groups, pg, D, gp).id, 'leg_press', 'machines are fine for a big lift');
  assert.strictEqual(L.dropPick(push, null, pg, D, Object.assign({}, gp, { age: 58 })).id, null);
  assert.strictEqual(L.dropPick(push, null, pg, D, Object.assign({}, gp, { dropSets: false })).id, null);
  assert.strictEqual(L.dropPick(push, null, L.programFor(Object.assign({}, gp, { health: { answered: true, flags: ['heart'] } }), [], D, {}), D, gp).id, null);
  const newbie = Object.assign({}, gp, { level: 'new' });
  assert.strictEqual(L.dropPick(push, null, L.programFor(newbie, [], D, {}), D, newbie).why, 'foundation');
  // In a superset, a move never also gets a drop set.
  const groups = push.map((_, i) => i >= push.length - 2 ? 'A' : null);
  const d2 = L.dropPick(push, groups, pg, D, gp);
  assert.ok(!d2.id || push.indexOf(d2.id) < push.length - 2);
  // About 25% off, rounded to a real weight.
  assert.strictEqual(L.dropKg(12, 'dumbbell'), 9);
  assert.strictEqual(L.dropKg(30, 'cable'), 22.5);
  assert.strictEqual(L.dropKg(4, 'dumbbell'), 3);
  assert.strictEqual(L.dropBand(4, [2, 3, 4]), 3);
  assert.strictEqual(L.dropBand(2, [2, 3]), null);
  // Leg days get a calf superset.
  const lp = L.supersetPlan(legs, pg, D, gp);
  assert.ok(lp.pairs.some(pr => pr.includes('db_calf_raise')));
  console.log('drop set tests ok');
}
