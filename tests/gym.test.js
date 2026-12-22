// Gym, HIIT & core, variations and weigh-ins.
const assert = require('assert');
const L = require('../js/coach-logic.js');
const D = require('../js/workout-data.js');
const Art = require('../js/exercise-art.js');
const w = (date, routineId, exercises) => ({ id: date + routineId, date, routineId, minutes: 30, exercises: exercises || [] });
const walk = (prof, n) => {
  let hist = []; const order = [];
  for (let i = 0; i < n; i++) {
    const next = L.nextRoutineId(prof, hist);
    order.push(next);
    hist = hist.concat([w('2026-11-' + String(1 + i).padStart(2, '0'), next)]);
  }
  return order;
};

// Every routine has a style, and every move in it exists with a picture.
D.ROUTINES.forEach(r => {
  assert.ok(D.STYLES[D.routineStyle(r)], r.id + ' style');
  r.exercises.forEach(id => { assert.ok(D.getExercise(id), r.id + ': ' + id); assert.ok(Art.has(id), 'art ' + id); });
});
// Each style has workouts, and HIIT has a quick one for short days.
['band', 'gym', 'hiit'].forEach(s => assert.ok(D.ROUTINES.some(r => D.routineStyle(r) === s), s));
assert.ok(D.ROUTINES.some(r => D.routineStyle(r) === 'hiit' && r.minutes <= 15));

// Each main muscle has at least 3 gym moves to choose from, and triceps more.
['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs'].forEach(m => {
  const n = D.EXERCISES.filter(e => D.styleOf(e.id) === 'gym' && D.detailOf(e.id) === m).length;
  assert.ok(n >= 3, m + ' has ' + n);
});
// Variations of a dumbbell triceps move: other triceps moves, gym first.
const v = D.variationsOf('db_kickback');
assert.ok(v.length >= 4);
assert.ok(v.every(id => D.detailOf(id) === 'triceps'));
assert.ok(!v.includes('db_kickback'));
assert.equal(D.styleOf(v[0]), 'gym');
assert.ok(D.isWeights('db_curl') && !D.isWeights('band_curl' in {} ? 'x' : 'squat'));

// Gym plan: 4 days without circuits is upper/lower twice, so push and pull
// days take turns with the two leg days.
const gym4 = walk({ trainingDays: [1, 2, 4, 5], strength: 'gym' }, 8);
assert.deepEqual(gym4, ['gym_push', 'gym_legs_a', 'gym_pull', 'gym_legs_b', 'gym_push', 'gym_legs_a', 'gym_pull', 'gym_legs_b']);
// Tone up with 4 days has one upper day a week, so it's a balanced upper day.
const tone4 = walk({ goal: 'tone', trainingDays: [1, 2, 4, 5], strength: 'gym' }, 8).filter(id => L.familyOf(id) === 'upper');
assert.ok(tone4.length && tone4.every(id => /gym_upper_/.test(id)), tone4.join(','));
// With two upper days a week (5-day strength), push and pull days take turns.
const gym5 = walk({ goal: 'strength', trainingDays: [1, 2, 3, 4, 5], strength: 'gym' }, 5);
assert.deepEqual(gym5.filter(id => L.familyOf(id) === 'upper').sort(), ['gym_pull', 'gym_push']);
// Gym plan with 6 days keeps a HIIT circuit and makes the other one a gym cardio day.
const gym6 = walk({ trainingDays: [1, 2, 3, 4, 5, 6], strength: 'gym' }, 6);
assert.equal(gym6.filter(id => L.familyOf(id) === 'circuit').length, 1);
assert.deepEqual(gym6.filter(id => L.familyOf(id) === 'cardio'), ['cardio_gym']);
assert.ok(gym6.filter(id => !['circuit', 'cardio'].includes(L.familyOf(id))).every(L.isGymRoutine));
// Mix: each slot alternates bands and gym.
const mix = walk({ trainingDays: [1, 2, 4, 5], strength: 'mix' }, 8);
assert.deepEqual(mix.slice(0, 4).map(L.isGymRoutine), [false, false, true, true]);
assert.deepEqual(mix.slice(4).map(L.isGymRoutine), [false, false, true, true]);
// Old band users see the same plan as before.
assert.equal(L.nextRoutineId({ trainingDays: [1, 3, 5] }, []), 'full_a');

// Weights: heavier kg is a personal best; the tip adds a little weight.
const s = (kg, reps) => ({ kg, reps });
const a = w('2026-12-01', 'gym_push', [{ id: 'db_bench_press', name: 'DB bench', sets: [s(12, 10), s(12, 10)] }]);
const b = w('2026-12-04', 'gym_push', [{ id: 'db_bench_press', name: 'DB bench', sets: [s(14, 8)] }]);
assert.equal(L.personalBests([a, b]).db_bench_press.kg, 14);
assert.equal(L.newBests(b, [a]).length, 1);
const top = w('2026-12-06', 'gym_push', [{ id: 'db_bench_press', name: 'DB bench', sets: [s(14, 12), s(14, 12)] }]);
const tip = L.progressionTip('db_bench_press', [a, b, top], [8, 12]);
assert.equal(tip.kind, 'kg'); assert.equal(tip.kg, 16.5);
assert.equal(L.progressionTip('db_bench_press', [a, b], [8, 12]), null);
assert.equal(L.progressionTip('db_curl', [w('2026-12-01', 'x', [{ id: 'db_curl', sets: [s(6, 12)] }])], [8, 12]).kg, 7);

// Weigh-ins: 75 kg now, goal 70 kg.
const items = [{ date: '2026-12-01', kg: 75 }, { date: '2026-12-03', kg: 74.6 }, { date: '2026-12-09', kg: 74 }, { date: '2026-12-10', kg: 73.8 }];
const ws = L.weightSummary(items, 70, '2026-12-16');
assert.equal(ws.current, 73.8); assert.equal(ws.start, 75); assert.equal(ws.toGo, 3.8);
assert.equal(ws.direction, 'lose'); assert.equal(ws.pct, 24); assert.equal(ws.reached, false);
assert.equal(ws.weekly.length, 8); assert.equal(ws.weighInDue, false);
assert.equal(ws.weekChange, -0.9);
assert.equal(L.weightSummary(items, 70, '2026-12-17').weighInDue, true);
assert.equal(L.weightSummary([], 70, '2026-12-16').weighInDue, true);
assert.equal(L.weightSummary([{ date: '2026-12-01', kg: 69.5 }, { date: '2026-11-01', kg: 75 }], 70, '2026-12-02').reached, true);

console.log('gym, variation and weigh-in tests passed');

// Push test: what the plan notice does tonight.
{
  const Module = require('module');
  const orig = Module._load;
  Module._load = function (req, ...a) { if (req === 'firebase-admin') return { apps: [] }; return orig.call(this, req, ...a); };
  const { planStatus } = require('../api/push-test.js');
  Module._load = orig;
  const j = JSON.stringify;
  const now = new Date('2026-12-16T14:30:00Z'); // Wed 8 PM IST
  const six = { df_app_state: j({ timezone: 'Asia/Kolkata' }), df_coach: j({ setupDone: true, trainingDays: [1, 2, 3, 4, 5, 6], planTime: '19:30' }) };
  const a = planStatus(six, now, ['tomorrow-plan']);
  assert.equal(a.today, '2026-12-16'); assert.equal(a.tomorrow, 'train'); assert.equal(a.sentToday, true); assert.equal(a.planTime, '19:30');
  const b = planStatus({ df_app_state: j({ timezone: 'Asia/Kolkata' }), df_coach: j({ setupDone: true, trainingDays: [1, 3], catchUp: true }) }, now, []);
  assert.equal(b.tomorrow, 'catchup'); assert.equal(b.sentToday, false); // catch-up on: behind on the week, so Thursday is a catch-up day
  console.log('push test status passed');
}
