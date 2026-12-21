// Coach engine: training blocks, lighter weeks, stalls, rest by move,
// weekly sets per muscle and body cut-offs.
const assert = require('assert');
const D = require('../js/workout-data.js');
const L = require('../js/coach-logic.js');
const lift = (date, id, reps, load, feel) => ({ date, feel, routineId: 'full_a',
  exercises: [{ id, sets: reps.map(r => Object.assign({ reps: r }, D.isWeights(id) ? { kg: load } : { band: load })) }] });

// Blocks: weeks count from the first trained week; week 5 is lighter.
const weekly = n => Array.from({ length: n }, (_, i) => lift(L.addDays('2026-11-02', 7 * i), 'squat', [12, 12], 3));
let b = L.blockInfo('2026-11-02', weekly(1));
assert.deepStrictEqual([b.block, b.week, b.lighter], [0, 1, false]);
b = L.blockInfo('2026-11-30', weekly(4));            // 5th week
assert.deepStrictEqual([b.block, b.week, b.lighter, b.why], [0, 5, true, 'planned']);
b = L.blockInfo('2026-12-07', weekly(4));            // a rest week on the lighter week counts
assert.deepStrictEqual([b.block, b.week, b.lighter], [1, 1, false]);
// A week off in the middle of a block doesn't move it on.
const gap = [lift('2026-11-02', 'squat', [12], 3), lift('2026-11-16', 'squat', [12], 3)];
assert.strictEqual(L.blockInfo('2026-11-23', gap).week, 3);
// No history: block 1, week 1.
assert.deepStrictEqual([L.blockInfo('2026-12-01', []).block, L.blockInfo('2026-12-01', []).week], [0, 1]);

// Two Tough ratings in a row bring a lighter week forward, for 7 days.
const toughs = weekly(2).concat([lift('2026-11-17', 'squat', [10], 3, 'tough'), lift('2026-11-18', 'squat', [10], 3, 'tough')]);
b = L.blockInfo('2026-11-20', toughs);
assert.deepStrictEqual([b.lighter, b.why], [true, 'tough']);
assert.strictEqual(L.blockInfo('2026-11-26', toughs).lighter, false);
// Reps dropping on 2 lifts within a week also does.
const fall = [
  { date: '2026-11-10', exercises: [{ id: 'db_row', sets: [{ reps: 12, kg: 10 }] }, { id: 'db_bench_press', sets: [{ reps: 12, kg: 10 }] }] },
  { date: '2026-11-17', exercises: [{ id: 'db_row', sets: [{ reps: 9, kg: 10 }] }, { id: 'db_bench_press', sets: [{ reps: 8, kg: 10 }] }] },
];
assert.strictEqual(L.blockInfo('2026-11-18', fall).why, 'falling');

// In a lighter week: half the sets, a note, and loads hold.
const reg = { level: 'regular', goal: 'strength', trainingDays: [1, 3, 5], strength: 'gym' };
const lightP = L.programFor(reg, weekly(4), D, { today: '2026-11-30' });
assert.ok(lightP.lighter); assert.strictEqual(lightP.sets, 2);
assert.ok(/Lighter week/.test(lightP.notes[0]));
assert.strictEqual(L.progressionTip('db_curl', [lift('2026-11-28', 'db_curl', [12, 12], 8)], [8, 12], 5, { lighter: true }).kind, 'hold');
const normalP = L.programFor(reg, weekly(2), D, { today: '2026-11-16' });
assert.ok(!normalP.lighter); assert.strictEqual(normalP.sets, 4);

// Stall: same weight and no more reps for 3 sessions -> about 10% lighter.
const stall = [lift('2026-12-01', 'db_bench_press', [9, 8], 20), lift('2026-12-04', 'db_bench_press', [9, 8], 20), lift('2026-12-08', 'db_bench_press', [9, 7], 20)];
const tip = L.progressionTip('db_bench_press', stall, [8, 12]);
assert.ok(tip.stall); assert.strictEqual(tip.kg, 18); assert.strictEqual(tip.dir, 'down');
// Not a stall when reps went up.
const moving = [lift('2026-12-01', 'db_bench_press', [8, 8], 20), lift('2026-12-04', 'db_bench_press', [9, 8], 20), lift('2026-12-08', 'db_bench_press', [10, 9], 20)];
assert.strictEqual(L.progressionTip('db_bench_press', moving, [8, 12]), null);
// Band stall: one band lighter.
const bandStall = [lift('2026-12-01', 'squat', [10, 10], 4), lift('2026-12-03', 'squat', [10, 9], 4), lift('2026-12-05', 'squat', [10, 9], 4)];
assert.strictEqual(L.progressionTip('squat', bandStall, [12, 15], 5).band, 3);
// Heavy lower-body lifts go up 5 kg; light ones by 1 kg.
assert.strictEqual(L.progressionTip('bb_squat', [lift('2026-12-01', 'bb_squat', [10, 10], 60)], [6, 10], 5, { legs: true }).kg, 65);
assert.strictEqual(L.nextKgStep(6), 1);
// Bodyweight: top reps on every set suggests the harder version.
const bw = L.bodyweightTip('incline_pushup', [lift('2026-12-01', 'incline_pushup', [15, 15], 0)], 15, 'pushup', 'Push-up');
assert.strictEqual(bw.id, 'pushup');

// Rest by move: big lifts get longer.
const pr = L.programFor({ level: 'regular', goal: 'strength' }, [], D);
assert.strictEqual(L.restFor('bb_squat', pr, D), 150);
assert.strictEqual(L.restFor('db_curl', pr, D), 90);
const tn = L.programFor({ level: 'regular', goal: 'tone' }, [], D);
assert.strictEqual(L.restFor('squat', tn, D), 90); assert.strictEqual(L.restFor('lateral_raise', tn, D), 60);

// Weekly sets per muscle reach the phase target, and back keeps up with chest.
const plans = [
  { goal: 'tone', level: 'new', trainingDays: [1, 2, 3, 4, 5, 6], strength: 'band' },
  { goal: 'tone', level: 'new', trainingDays: [1, 3, 5], strength: 'band' },
  { goal: 'strength', level: 'regular', trainingDays: [1, 2, 4, 5], strength: 'gym' },
  { goal: 'tone', level: 'regular', trainingDays: [1, 2, 3, 4, 5, 6], strength: 'band' },
];
plans.forEach(pf => {
  const p = L.programFor(pf, [], D);
  const v = p.volume;
  ['chest', 'back', 'legs'].forEach(m => assert.ok(v.sets[m] >= v.target - 1 || v.bonus[m] === (p.phase === 'foundation' ? 1 : 2), JSON.stringify([pf, v])));
  assert.ok(v.sets.back >= 0.8 * v.sets.chest - 1, 'balance ' + JSON.stringify([pf, v.sets]));
  // Sets per move never pass 4.
  D.ROUTINES.forEach(r => L.programMoves(r, p, D).forEach((id, i) => assert.ok(L.programSets(r, p, i, id, D) <= 4)));
});

// Body cut-offs: Asian Indian by default, global when chosen.
assert.strictEqual(L.bodyCare({ height: 170 }, 80).care, 'low');                       // BMI 27.7
assert.strictEqual(L.bodyCare({ height: 170, bodyStd: 'global' }, 80).care, null);
assert.strictEqual(L.bodyCare({ height: 170 }, 70).category, 'over');                  // BMI 24.2
assert.strictEqual(L.bodyCare({ height: 170, bodyStd: 'global' }, 70).category, 'normal');
assert.strictEqual(L.bodyCare({ waist: 92, sex: 'm' }, null).waistRisk, true);
assert.strictEqual(L.bodyCare({ waist: 92, sex: 'm', bodyStd: 'global' }, null).waistRisk, false);
assert.strictEqual(L.bodyCare({ waist: 82, sex: 'f' }, null).waistRisk, true);
assert.strictEqual(L.bodyCare({ waist: 82 }, null).waistRisk, null);                   // no sex, no guess

// Main lifts stay the same through a block: a 3-day plan alternates A and B.
const three = { goal: 'tone', level: 'regular', trainingDays: [1, 3, 5], circuits: false, cardioDay: false };
let hist = []; const order = [];
for (let i = 0; i < 6; i++) {
  const d = L.addDays('2026-11-02', [0, 2, 4, 7, 9, 11][i]);
  const id = L.pickRoutine(d, three, hist, D).id;
  order.push(id); hist = hist.concat([lift(d, 'squat', [12], 3)].map(x => Object.assign(x, { routineId: id })));
}
assert.ok(!order.includes('full_c'), order.join());
console.log('engine tests ok');

// Level: people getting back into it get full versions in Foundation; new people get easier ones.
const fNew = L.programFor({ level: 'new', goal: 'tone' }, [], D), fBack = L.programFor({ level: 'returning', goal: 'tone' }, [], D);
assert.ok(L.programMoves(D.getRoutine('circuit_a'), fNew, D).includes('incline_pushup'));
assert.ok(L.programMoves(D.getRoutine('circuit_a'), fBack, D).includes('pushup'));
// Tough sessions count half toward moving on: 8 workouts, 4 of them Tough = 6.
const mixed = Array.from({ length: 8 }, (_, i) => lift(L.addDays('2026-11-02', i), 'squat', [12], 3, i % 2 ? 'tough' : 'good'));
assert.strictEqual(L.programFor({ level: 'new', goal: 'tone' }, mixed, D).phase, 'foundation');
assert.strictEqual(L.programFor({ level: 'new', goal: 'tone' }, mixed.map(x => Object.assign({}, x, { feel: 'good' })), D).phase, 'build');
console.log('goal and level tests ok');
