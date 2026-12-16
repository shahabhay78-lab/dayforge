const assert = require('assert');
const L = require('../js/coach-logic.js');
const D = require('../js/workout-data.js');
const Art = require('../js/exercise-art.js');
const w = (date, routineId) => ({ id: date + routineId, date, routineId, minutes: 20, exercises: [] });

// Up to 4 days: band workouts only.
assert.deepEqual(L.rotationFor({ trainingDays: [1, 3, 5] }), ['full_a', 'full_b']);
assert.equal(L.circuitsPerWeek({ trainingDays: [1, 2, 4, 5] }), 0);
// 5, 6, 7 days: 1, 2, 3 circuit days.
assert.equal(L.circuitsPerWeek({ trainingDays: [1, 2, 3, 4, 5] }), 1);
assert.equal(L.circuitsPerWeek({ trainingDays: [1, 2, 3, 4, 5, 6] }), 2);
assert.equal(L.circuitsPerWeek({ trainingDays: [0, 1, 2, 3, 4, 5, 6] }), 3);
// Can be turned off.
assert.equal(L.circuitsPerWeek({ trainingDays: [1, 2, 3, 4, 5, 6], circuits: false }), 0);

// 6-day plan order.
const six = { trainingDays: [1, 2, 3, 4, 5, 6] };
const order = [];
let hist = [];
for (let i = 0; i < 12; i++) {
  const next = L.nextRoutineId(six, hist);
  order.push(next);
  hist = hist.concat([w('2026-12-' + String(1 + i).padStart(2, '0'), next)]);
}
assert.deepEqual(order.slice(0, 6), ['upper', 'lower', 'circuit_a', 'full_a', 'full_b', 'circuit_b']);
assert.deepEqual(order.slice(6), order.slice(0, 6));

// 7-day plan has circuit_a twice and still walks the whole list in order.
const seven = { trainingDays: [0, 1, 2, 3, 4, 5, 6] };
const rot7 = L.rotationFor(seven);
hist = [];
const order7 = [];
for (let i = 0; i < 14; i++) {
  const next = L.nextRoutineId(seven, hist);
  order7.push(next);
  hist = hist.concat([w('2026-12-' + String(1 + i).padStart(2, '0'), next)]);
}
assert.deepEqual(order7.slice(0, 7), rot7);
assert.deepEqual(order7.slice(7), rot7);

// Every routine exercise exists; circuits are all timed bodyweight moves.
D.ROUTINES.forEach(r => r.exercises.forEach(id => assert.ok(D.getExercise(id), 'missing exercise ' + id)));
['circuit_a', 'circuit_b'].forEach(id => {
  const r = D.getRoutine(id);
  assert.equal(r.type, 'circuit');
  r.exercises.forEach(x => assert.ok(D.isTimed(x), x + ' should be timed'));
});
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
