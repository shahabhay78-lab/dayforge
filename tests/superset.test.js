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
