// Health check and sore areas.
const assert = require('assert');
const L = require('../js/coach-logic.js');
const D = require('../js/workout-data.js');

// Every swap points at a real move of the same kind, and following swaps for
// all areas together ends on a move that loads none of them.
const all = Object.keys(D.SORE_AREAS);
Object.keys(D.JOINT_SWAPS).forEach(a => Object.entries(D.JOINT_SWAPS[a]).forEach(([from, to]) => {
  assert.ok(D.getExercise(from), 'swap from ' + from);
  assert.ok(D.getExercise(to), 'swap to ' + to);
  assert.strictEqual(D.styleOf(from), D.styleOf(to), `${a}: ${from} -> ${to} keeps its kit`);
  const end = D.safeMove(from, all);
  all.forEach(x => assert.ok(!D.loads(end, x), `${from} -> ${end} still loads ${x}`));
}));

const base = { goal: 'tone', level: 'regular', trainingDays: [1, 3, 5], strength: 'gym' };
const legs = D.getRoutine('gym_legs') || D.ROUTINES.find(r => r.style === 'gym' && r.exercises.some(id => D.patternOf(id) === 'squat'));

// No health answers: plan unchanged.
const p0 = L.programFor(base, [], D, {});
assert.strictEqual(p0.healthHold, false);
assert.deepStrictEqual(p0.sore, []);

// Sore knees: no squats or lunges, and jump-free.
const pk = L.programFor(Object.assign({}, base, { sore: ['knees'] }), [], D, {});
assert.ok(pk.lowImpact);
const kMoves = L.programMoves(legs, pk, D);
kMoves.forEach(id => assert.ok(!D.loads(id, 'knees'), 'knees: ' + id));
assert.ok(pk.notes.some(n => /knees/.test(n)));

// A yes on a health question: easy and jump-free until cleared.
const ph = L.programFor(Object.assign({}, base, { health: { answered: true, flags: ['heart'] } }), [], D, {});
assert.ok(ph.healthHold && ph.easier && ph.lowImpact);
assert.strictEqual(ph.circuitLevel, 'new');
assert.ok(ph.rest > p0.rest);
const pc = L.programFor(Object.assign({}, base, { health: { answered: true, flags: ['heart'], cleared: true } }), [], D, {});
assert.strictEqual(pc.healthHold, false);
// The joint question alone doesn't hold training back.
const pj = L.programFor(Object.assign({}, base, { health: { answered: true, flags: ['joint'] } }), [], D, {});
assert.strictEqual(pj.healthHold, false);

// Warm-ups skip moves that load a sore area, and jumps when asked.
const warm = L.prepFor('warm', ['squat', 'band_pushup', 'bent_row'], D, { avoid: ['knees', 'wrists', 'jump'] });
warm.forEach(m => {
  const pm = D.getExercise(m.id);
  assert.ok(!(pm.stress || []).some(x => ['knees', 'wrists', 'jump'].includes(x)), 'warm-up ' + m.id);
});
assert.ok(warm.length >= 4);

// Rests grow with the body you bring, up to 45s extra.
const r = prof => L.programFor(Object.assign({}, base, prof), [], D, {});
const reg = r({});
assert.strictEqual(reg.restExtra, 0);
const nw = r({ level: 'new' });
assert.strictEqual(nw.restExtra, 15);
assert.strictEqual(r({ age: 60 }).restExtra, 15);
assert.strictEqual(r({ age: 70 }).restExtra, 30);
assert.strictEqual(r({ level: 'new', age: 70 }).restExtra, 45);
assert.strictEqual(r({ health: { answered: true, flags: ['meds'] } }).restExtra, 30);
assert.ok(r({ age: 70 }).notes.some(n => /longer because of your age/.test(n)));
const heavy = L.programFor(Object.assign({}, base, { height: 165 }), [], D, { weight: 95 });
assert.ok(heavy.restExtra >= 15 && /body weight/.test(heavy.notes.join(' ')));

console.log('safety tests ok');
