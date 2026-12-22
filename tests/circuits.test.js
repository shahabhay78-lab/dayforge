const assert = require('assert');
const L = require('../js/coach-logic.js');
const D = require('../js/workout-data.js');
const Art = require('../js/exercise-art.js');
const w = (date, routineId) => ({ id: date + routineId, date, routineId, minutes: 20, exercises: [] });

// Up to 4 days: band workouts only.
assert.deepEqual(L.rotationFor({ cardioDay: false, trainingDays: [1, 3, 5] }), ['full']);
assert.deepEqual(L.rotationFor({ cardioDay: false, trainingDays: [1, 2, 4, 5] }), ['upper', 'lower', 'upper', 'lower']);
assert.equal(L.circuitsPerWeek({ cardioDay: false, trainingDays: [1, 2, 4, 5] }), 0);
// 5, 6, 7 days: 1, 2, 3 circuit days.
assert.equal(L.circuitsPerWeek({ cardioDay: false, trainingDays: [1, 2, 3, 4, 5] }), 1);
assert.equal(L.circuitsPerWeek({ cardioDay: false, trainingDays: [1, 2, 3, 4, 5, 6] }), 2);
assert.equal(L.circuitsPerWeek({ cardioDay: false, trainingDays: [0, 1, 2, 3, 4, 5, 6] }), 3);
// Can be turned off.
assert.equal(L.circuitsPerWeek({ cardioDay: false, trainingDays: [1, 2, 3, 4, 5, 6], circuits: false }), 0);

const walk = (prof, n) => {
  let hist = []; const order = [];
  for (let i = 0; i < n; i++) {
    const next = L.nextRoutineId(prof, hist);
    order.push(next);
    hist = hist.concat([w('2026-12-' + String(1 + i).padStart(2, '0'), next)]);
  }
  return order;
};

// 6-day plan: slot order repeats. Circuits rotate; full-body days keep the
// same two workouts (A and B) for the whole block so the lifts can progress.
const order = walk({ cardioDay: false, trainingDays: [1, 2, 3, 4, 5, 6] }, 12);
// Never two full body days in a row: a circuit sits between them.
assert.deepEqual(order, ['upper', 'lower', 'circuit_a', 'full_a', 'circuit_b', 'full_b',
                         'upper', 'lower', 'circuit_c', 'full_a', 'hiit_upper', 'full_b']);
// The next block moves the window on: C and A.
assert.deepEqual(L.blockWindow(['full_a', 'full_b', 'full_c'], 1, 'full'), ['full_c', 'full_a']);
assert.deepEqual(L.blockWindow(['gym_push', 'gym_pull', 'gym_push_b', 'gym_pull_b'], 1, 'upper'), ['gym_push_b', 'gym_pull_b']);
assert.deepEqual(L.blockWindow(['circuit_a', 'circuit_b', 'circuit_c'], 1, 'circuit'), ['circuit_a', 'circuit_b', 'circuit_c']);

// 7-day plan follows its slots every week.
const seven = { cardioDay: false, trainingDays: [0, 1, 2, 3, 4, 5, 6] };
const rot7 = L.rotationFor(seven);
const order7 = walk(seven, 14);
order7.forEach((id, i) => assert.equal(L.familyOf(id), rot7[i % 7], i + ': ' + id));
// Each circuit variant comes up in two weeks.
['circuit_a', 'circuit_b', 'circuit_c'].forEach(c => assert.ok(order7.includes(c), c));

// Every routine exercise exists; circuits are all timed bodyweight moves.
D.ROUTINES.forEach(r => r.exercises.forEach(id => assert.ok(D.getExercise(id), 'missing exercise ' + id)));
['circuit_a', 'circuit_b', 'circuit_c'].forEach(id => {
  const r = D.getRoutine(id);
  assert.equal(r.type, 'circuit');
  r.exercises.forEach(x => assert.ok(D.isBodyweight(x), x + ' should need no band'));
});
// Counted moves are reps, holds and cardio are seconds.
['pushup', 'bw_squat', 'bw_lunge', 'burpee', 'jump_squat', 'wide_pushup', 'star_jump'].forEach(x => {
  assert.equal(D.unitOf(x), 'reps', x);
  assert.ok(D.targetReps(x, 'new') > 0 && D.targetReps(x, 'regular') >= D.targetReps(x, 'new'), x);
});
// Circuits are self-paced: cardio moves are counted in reps too; only holds are in seconds.
['jumping_jack', 'high_knees', 'butt_kicks', 'mountain_climber_bw', 'flutter_kick', 'plank_jack'].forEach(x => {
  assert.equal(D.unitOf(x), 'reps', x);
  assert.ok(D.targetReps(x, 'new') > 0 && D.targetReps(x, 'regular') >= D.targetReps(x, 'new'), x);
});
['plank', 'side_plank', 'wall_sit', 'hollow_hold'].forEach(x => {
  assert.equal(D.unitOf(x), 'sec', x);
  assert.ok(D.holdSecs(x, 'new') > 0 && D.holdSecs(x, 'regular') >= D.holdSecs(x, 'new'), x);
});
// Every move in a circuit has a reps target or a hold target.
D.ROUTINES.filter(r => r.type === 'circuit').forEach(r => r.exercises.forEach(x =>
  assert.ok(D.isTimed(x) ? D.holdSecs(x, 'returning') > 0 : D.targetReps(x, 'returning') > 0, r.id + ' ' + x)));
// Old jumping jacks logged in seconds don't show as a reps hint.
const oldJ = { date: '2026-12-10', routineId: 'circuit_a', exercises: [{ id: 'jumping_jack', unit: 'sec', sets: [{ reps: 35 }] }] };
assert.equal(L.lastSetsFor('jumping_jack', [oldJ], '2026-12-18', D.unitOf), null);
assert.equal(D.unitOf('squat'), 'reps');
// Old push-ups logged in seconds don't count as a rep best.
const oldSec = { date: '2026-12-01', routineId: 'circuit_a', exercises: [{ id: 'pushup', unit: 'sec', sets: [{ reps: 40 }] }] };
const newRep = { date: '2026-12-10', routineId: 'circuit_a', exercises: [{ id: 'pushup', sets: [{ reps: 12 }] }] };
assert.equal(L.personalBests([oldSec], D.unitOf).pushup, undefined);
assert.ok(L.personalBests([oldSec, newRep], D.unitOf).pushup);
assert.equal(L.lastSetsFor('pushup', [oldSec], '2026-12-15', D.unitOf), null);
assert.equal(D.circuitFor('regular').work, 40);
assert.equal(D.circuitFor('nope').work, 35);

// Timed sets count as seconds, not reps.
const t = L.totals([{ minutes: 20, exercises: [
  { id: 'plank', unit: 'sec', sets: [{ reps: 40 }] },
  { id: 'squat', sets: [{ reps: 12, band: 3 }] }] }]);
assert.equal(t.reps, 12);
assert.equal(t.seconds, 40);
assert.equal(t.sets, 2);

// Every exercise has a picture, and every frame and in-between pose has finite points.
D.EXERCISES.forEach(e => {
  assert.ok(Art.has(e.id), 'no picture for ' + e.id);
  for (let ms = 0; ms < Art.frameCount(e.id) * 1000; ms += 125) {
    const s = Art.svgFor(e.id, ms);
    assert.ok(s.length > 100 && !/NaN|undefined/.test(s), 'bad picture for ' + e.id + ' at ' + ms);
  }
  assert.ok(Art.svg(e.id).startsWith('<svg'));
});

console.log('all circuit and picture tests passed');

// ---- Tomorrow's plan ----
const sixP = { cardioDay: false, trainingDays: [1, 2, 3, 4, 5, 6], setupDone: true };
const legs = { date: '2026-12-16', routineId: 'lower', exercises: [
  { id: 'squat', sets: [{ reps: 12, band: 3 }] }, { id: 'rdl', sets: [{ reps: 12, band: 3 }] }] };
let plan = L.planTomorrow('2026-12-16', sixP, [w('2026-12-15', 'upper'), legs], [], D);
assert.equal(plan.date, '2026-12-17');
assert.equal(plan.kind, 'train');
assert.ok(D.getRoutine(plan.routineId), plan.routineId);
assert.ok(plan.reason.length > 10);
// A legs-heavy custom workout today steers tomorrow away from legs.
const custom = { date: '2026-12-16', exercises: [
  { id: 'squat', sets: [{ reps: 12, band: 3 }] }, { id: 'bw_lunge', sets: [{ reps: 12 }] }, { id: 'sumo_squat', sets: [{ reps: 12, band: 2 }] }] };
plan = L.planTomorrow('2026-12-16', sixP, [w('2026-12-15', 'upper'), custom], [], D);
assert.notEqual(plan.routineId, 'lower');
// Away tomorrow.
plan = L.planTomorrow('2026-12-16', sixP, [legs], ['2026-12-17'], D);
assert.equal(plan.kind, 'away');
// Rest day tomorrow on a 3-day plan (Mon, Wed, Fri): Thursday is rest.
plan = L.planTomorrow('2026-12-16', { cardioDay: false, trainingDays: [1, 3, 5], setupDone: true }, [legs], [], D);
assert.ok(plan.kind === 'rest' || plan.kind === 'catchup', plan.kind);
// planDue only inside its window.
assert.ok(L.planDue('2026-12-16', 18 * 60 + 58, sixP, [legs], [], 5, D));
assert.equal(L.planDue('2026-12-16', 19 * 60 + 2, sixP, [legs], [], 5, D), null);
console.log('plan tests passed');
