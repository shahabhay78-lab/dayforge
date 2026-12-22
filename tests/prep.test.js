// Warm-up and cool-down picks.
const assert = require('assert');
const D = require('../js/workout-data.js');
const L = require('../js/coach-logic.js');
const A = require('../js/exercise-art.js');

D.PREP.forEach(m => {
  assert.ok(A.has(m.id), 'picture for ' + m.id);
  assert.ok(D.getExercise(m.id), 'lookup for ' + m.id);
  assert.ok(D.isTimed(m.id), m.id + ' is timed');
  assert.ok(!D.EXERCISES.includes(m), m.id + ' stays out of the exercise list');
});

const ids = r => D.getRoutine(r).exercises;
const pick = (phase, r) => L.prepFor(phase, ids(r), D).map(x => x.id);

D.ROUTINES.forEach(r => {
  const w = L.prepFor('warm', r.exercises, D), c = L.prepFor('cool', r.exercises, D);
  assert.equal(w.length, 5, r.id + ' warm-up length');
  assert.equal(c.length, 5, r.id + ' cool-down length');
  assert.equal(w[0].id, 'march', r.id + ' starts with a march');
  assert.ok(w.every(x => D.getExercise(x.id).phase === 'warm'));
  assert.ok(c.every(x => D.getExercise(x.id).phase === 'cool'));
  assert.equal(new Set(c.map(x => x.id)).size, 5);
  const ws = L.prepSeconds(w), cs = L.prepSeconds(c);
  assert.ok(ws >= 150 && ws <= 240, r.id + ' warm-up ' + ws);
  assert.ok(cs >= 130 && cs <= 300, r.id + ' cool-down ' + cs); // 30s a side (ACSM 10 to 30s)
});

// Matches the day: push day stretches chest and triceps, leg day stretches legs.
assert.ok(pick('cool', 'gym_push').includes('chest_opener'));
assert.ok(pick('cool', 'gym_push').includes('triceps_stretch'));
assert.ok(pick('cool', 'gym_legs_a').includes('quad_stretch'));
assert.ok(!pick('cool', 'gym_legs_a').includes('triceps_stretch'));
assert.ok(pick('warm', 'gym_legs_a').includes('leg_swings'));
assert.ok(pick('warm', 'gym_push').includes('arm_circles'));
assert.ok(pick('cool', 'core_blast').includes('cobra'));

// Standing stretches before floor ones; nothing to go on gives a general set.
const order = L.prepFor('cool', ids('gym_legs_a'), D).map(x => x.id);
assert.ok(order.indexOf('quad_stretch') < order.indexOf('figure_four'));
assert.equal(L.prepFor('warm', [], D).length, 5);

console.log('warm-up and cool-down tests passed');
