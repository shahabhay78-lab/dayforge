// Short weeks: missed or away days, and the days left planned as a smaller week.
const assert = require('assert');
const L = require('../js/coach-logic.js');
const D = require('../js/workout-data.js');
const w = (date, routineId) => ({ date, routineId, name: (D.getRoutine(routineId) || {}).name, exercises: [{ id: 'squat', sets: [{ reps: 12 }] }] });

const six = { goal: 'tone', level: 'regular', trainingDays: [1, 2, 3, 4, 5, 6], strength: 'band', setupDone: true, bands: [2, 3, 4] };
assert.deepStrictEqual(L.rotationFor(six), ['upper', 'circuit', 'lower', 'circuit', 'full', 'cardio']);
// Last week, Mon to Fri: upper, circuit, lower, circuit, full. Saturday away.
const last = [w('2026-12-14', 'upper'), w('2026-12-15', 'circuit_a'), w('2026-12-16', 'lower'), w('2026-12-17', 'circuit_b'), w('2026-12-18', 'full_a')];
// This week: Monday missed, Tuesday done, Saturday away.
const hist = last.concat([w('2026-12-22', 'full_b')]);
const away = ['2026-12-26'];

const sw = L.shortWeek(six, hist, '2026-12-23', away);
assert.ok(sw, 'short week found');
assert.strictEqual(sw.n, 4);                       // Tue done + Wed, Thu, Fri left
assert.deepStrictEqual(sw.small, L.rotationFor(Object.assign({}, six, { trainingDays: [1, 2, 3, 4] })));
assert.ok(!sw.slots.includes('cardio'), 'no cardio day in a 4-day week');
assert.ok(!sw.slots.includes('full'), 'full body already done this week');
assert.ok(sw.dropped.includes('cardio'));

const plan = L.planTomorrow('2026-12-22', six, hist, away, D);
assert.notStrictEqual(L.familyOf(plan.routineId), 'cardio', 'tomorrow is not cardio: ' + plan.routineId);
assert.match(plan.reason, /4 training days this week instead of 6/);
assert.match(plan.reason, /cardio day waits until next week/);
assert.strictEqual(L.suggestRoutine('2026-12-22', six, hist, D, away), plan.routineId);

// Over the rest of the week, every slot of the 4-day plan gets done once.
let h = hist.slice();
const got = [];
['2026-12-23', '2026-12-24', '2026-12-25'].forEach(d => {
  const id = L.pickRoutine(d, six, h, D, away).id;
  got.push(L.familyOf(id));
  h = h.concat([w(d, id)]);
});
assert.deepStrictEqual(got.slice().sort(), sw.slots.slice().sort(), 'rest of week: ' + got.join(','));

// A full week stays the normal 6-day order (cardio after full body).
const normal = [w('2026-12-14', 'upper'), w('2026-12-15', 'circuit_a'), w('2026-12-16', 'lower'), w('2026-12-17', 'circuit_b'), w('2026-12-18', 'full_a')];
assert.strictEqual(L.shortWeek(six, normal, '2026-12-19', []), null);
assert.strictEqual(L.familyOf(L.nextRoutineId(six, normal, '2026-12-19', [])), 'cardio');

// Nothing done yet on a Monday: a normal week.
assert.strictEqual(L.shortWeek(six, last, '2026-12-21', []), null);

console.log('short week tests ok');
