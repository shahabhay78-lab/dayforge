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
assert.ok(circ.includes('wall_sit') && circ.includes('step_jack'));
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
assert.strictEqual(L.circuitsPerWeek({ goal: 'tone', trainingDays: days5 }), 1);
assert.deepStrictEqual(L.rotationFor({ goal: 'tone', trainingDays: days5 }), ['upper', 'circuit', 'lower', 'full', 'cardio']);
assert.strictEqual(L.circuitsPerWeek({ goal: 'tone', trainingDays: days5, cardioDay: false }), 2);
assert.deepStrictEqual(L.rotationFor({ goal: 'active', trainingDays: days5 }), ['upper', 'lower', 'circuit', 'full', 'full']);

// How it felt changes the next workout.
const felt = (...feels) => logged(feels.length).map((w, i) => Object.assign(w, { feel: feels[i] }));
const reg = { level: 'regular', goal: 'tone' };
const base = L.programFor(reg, felt('good'), D);
assert.deepStrictEqual(base.reps, [15, 20]);
assert.strictEqual(base.notes.length, 0);
const tough1 = L.programFor(reg, felt('good', 'tough'), D);
assert.deepStrictEqual(tough1.reps, [13, 18]);
assert.strictEqual(tough1.rest, base.rest + 15);
assert.strictEqual(tough1.circuitLevel, 'returning');
assert.ok(!tough1.easier);
const tough2 = L.programFor(reg, felt('tough', 'tough'), D);
assert.ok(tough2.easier);
assert.strictEqual(tough2.sets, base.sets - 1);
assert.ok(L.programMoves(D.getRoutine('circuit_b'), tough2, D).includes('step_jack'));
const easy1 = L.programFor(reg, felt('tough', 'easy'), D);
assert.deepStrictEqual(easy1.reps, [17, 22]);
assert.strictEqual(easy1.feelStreak, 1);
assert.strictEqual(easy1.sets, base.sets);
const easy2 = L.programFor(reg, felt('easy', 'easy'), D);
assert.strictEqual(easy2.sets, base.sets + 1);
// The data itself is never changed.
assert.deepStrictEqual(D.PRESCRIPTION.tone.perform.reps, [15, 20]);
// A workout that was opened but not done doesn't count as a feel.
assert.strictEqual(L.lastFeel(felt('tough').concat([{ date: '2026-12-01', feel: 'easy', exercises: [] }])).feel, 'tough');

// Body: jump-free from BMI 30 or age 55, easier from BMI 35 or age 65.
assert.strictEqual(L.bodyCare({ height: 175 }, 75).care, null);
assert.strictEqual(L.bodyCare({ height: 170 }, 90).care, 'low');      // BMI 31.1
assert.strictEqual(L.bodyCare({ height: 165 }, 100).care, 'gentle');  // BMI 36.7
assert.strictEqual(L.bodyCare({ age: 58 }, null).care, 'low');
assert.strictEqual(L.bodyCare({ age: 70 }, null).care, 'gentle');
assert.strictEqual(L.bodyCare({}, 120).care, null);                   // no height, no guess
const heavy = L.programFor({ level: 'regular', goal: 'tone', height: 170 }, [], D, { weight: 90 });
assert.ok(heavy.lowImpact);
assert.strictEqual(heavy.circuitLevel, 'returning');
const movesB = L.programMoves(D.getRoutine('circuit_b'), heavy, D);
['high_knees', 'jump_squat', 'burpee', 'skater'].forEach(id => assert.ok(!movesB.includes(id), id));
assert.deepStrictEqual(movesB.slice(0, 4), ['power_march', 'bw_squat', 'step_jack', 'lateral_lunge']);
const quick = L.programMoves(D.getRoutine('hiit_quick'), heavy, D);
assert.strictEqual(new Set(quick).size, quick.length);
const veryHeavy = L.programFor({ level: 'regular', goal: 'tone', height: 165 }, felt('easy', 'easy'), D, { weight: 100 });
assert.strictEqual(veryHeavy.circuitLevel, 'new');   // easy sessions don't override the cap
assert.ok(veryHeavy.easier);
assert.strictEqual(veryHeavy.hintShift, 0);
assert.ok(L.programMoves(D.getRoutine('upper_a') || D.ROUTINES[0], veryHeavy, D).length > 0);
// New moves exist with targets.
['step_jack', 'power_march'].forEach(id => assert.ok(D.getExercise(id) && D.targetReps(id, 'new') > 0, id));
console.log('program tests passed');
