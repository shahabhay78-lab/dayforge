// Training program: phases by level, sets and reps by goal, easier moves.
const assert = require('assert');
const L = require('../js/coach-logic.js');
const D = require('../js/workout-data.js');

const logged = n => Array.from({ length: n }, (_, i) => ({
  date: '2026-11-' + String(i + 1).padStart(2, '0'), routineId: 'full_a',
  exercises: [{ id: 'squat', sets: [{ reps: 10, band: 3 }] }],
}));

// Beginners start at Foundation and move on after 8 and 20 workouts.
let p = L.programFor({ level: 'new', goal: 'strength' }, [], D);
assert.strictEqual(p.phase, 'foundation');
assert.strictEqual(p.sets, 2);
assert.deepStrictEqual(p.next, { phase: 'build', left: 8, at: 8 });
assert.strictEqual(L.programFor({ level: 'new', goal: 'strength' }, logged(8), D).phase, 'build');
assert.strictEqual(L.programFor({ level: 'new', goal: 'strength' }, logged(20), D).phase, 'perform');
// Getting back into it moves on faster; already training starts at Perform.
assert.strictEqual(L.programFor({ level: 'returning', goal: 'tone' }, logged(4), D).phase, 'build');
assert.strictEqual(L.programFor({ level: 'regular', goal: 'tone' }, [], D).phase, 'perform');
// An empty workout doesn't count.
assert.strictEqual(L.trainedCount([{ exercises: [{ id: 'squat', sets: [{ reps: '' }] }] }]), 0);

// Goals set different numbers in the same phase.
const strong = L.programFor({ level: 'regular', goal: 'strength' }, [], D);
const tone = L.programFor({ level: 'regular', goal: 'tone' }, [], D);
assert.deepStrictEqual(strong.reps, [6, 10]);
assert.strictEqual(strong.sets, 4);
assert.deepStrictEqual(tone.reps, [15, 20]);
assert.ok(tone.rest < strong.rest);

// Foundation swaps in easier versions and keeps at most 5 moves.
const found = L.programFor({ level: 'new', goal: 'tone' }, [], D);
const circ = L.programMoves(D.getRoutine('circuit_b'), found, D);
assert.ok(!circ.includes('burpee') && !circ.includes('jump_squat') && !circ.includes('wide_pushup'));
assert.ok(circ.includes('bw_squat') && circ.includes('mountain_climber_bw'));
assert.ok(circ.length <= 5);
const gymB = L.programMoves(D.getRoutine('gym_legs_b'), found, D);
assert.ok(!gymB.includes('bb_squat') && gymB.includes('goblet_squat'));
// No move appears twice after swapping.
D.ROUTINES.forEach(r => { const m = L.programMoves(r, found, D); assert.strictEqual(new Set(m).size, m.length, r.id); });
// Perform keeps the routine as written.
assert.deepStrictEqual(L.programMoves(D.getRoutine('gym_push_b'), strong, D), D.getRoutine('gym_push_b').exercises);
// Quick 10 keeps its own 2 sets.
assert.strictEqual(L.programSets(D.getRoutine('quick'), strong, 0), 2);
// Main lifts get 4 sets for strength, the rest 3.
assert.strictEqual(L.programSets(D.getRoutine('gym_push'), strong, 0), 4);
assert.strictEqual(L.programSets(D.getRoutine('gym_push'), strong, 4), 3);

// The goal shapes the week.
const days3 = [1, 3, 5], days5 = [1, 2, 3, 4, 5];
assert.deepStrictEqual(L.rotationFor({ goal: 'tone', trainingDays: days3 }), ['full', 'circuit', 'full']);
assert.deepStrictEqual(L.rotationFor({ goal: 'tone', trainingDays: days3, circuits: false }), ['full', 'full', 'full']);
assert.strictEqual(L.circuitsPerWeek({ goal: 'strength', trainingDays: days5 }), 0);
assert.strictEqual(L.circuitsPerWeek({ goal: 'tone', trainingDays: days5 }), 2);
assert.deepStrictEqual(L.rotationFor({ goal: 'active', trainingDays: days5 }), ['upper', 'lower', 'circuit', 'full', 'full']);
console.log('program tests passed');
