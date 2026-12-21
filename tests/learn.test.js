// Learning from each person's own logs.
const assert = require('assert');
const C = require('../js/coach-learn.js');
const L = require('../js/coach-logic.js');
const w = (date, extra) => Object.assign({ date, routineId: 'full_a', exercises: [{ id: 'squat', sets: [{ reps: 12 }] }] }, extra || {});

// Days: Saturdays planned 6 times, trained once; Sundays trained 3 times unplanned.
const prof = { trainingDays: [1, 3, 6], reminderOn: true, reminderTime: '07:00' };
const hist = [];
for (let i = 0; i < 6; i++) {
  const mon = L.addDays('2026-11-02', 7 * i);
  hist.push(w(mon), w(L.addDays(mon, 2)));
  if (i === 0) hist.push(w(L.addDays(mon, 5)));
  if (i >= 3) hist.push(w(L.addDays(mon, 6)));
}
const rel = C.dayReliability('2026-12-14', prof, hist, []);
assert.strictEqual(rel[6].planned, 6); assert.strictEqual(rel[6].done, 1);
assert.strictEqual(rel[0].extra, 3);
let r = C.insights({ profile: prof, workouts: hist, away: [], today: '2026-12-14' });
const day = r.insights.find(x => x.id === 'day');
assert.ok(day && /Saturdays happen 1 of 6/.test(day.text) && /Sunday/.test(day.text), JSON.stringify(r.insights));
assert.deepStrictEqual([day.action.from, day.action.to], [6, 0]);
// Away days don't count as misses.
const away = []; for (let i = 0; i < 6; i++) away.push({ date: L.addDays('2026-11-07', 7 * i) });
assert.ok(!C.insights({ profile: prof, workouts: hist, away, today: '2026-12-14' }).insights.some(x => x.id === 'day'));
// One miss isn't read as "never": the prior keeps it near the middle.
const one = C.dayReliability('2026-11-09', { trainingDays: [6] }, [w('2026-11-02')], []);
assert.ok(one[6].rate > 0.45);

// Start time: workouts start around 7 PM, reminder at 7 AM.
const t = (date, hh) => new Date(date + 'T' + hh + ':00').toISOString();
const evening = ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-07', '2026-12-09'].map((d, i) => w(d, { startedAt: t(d, ['19:05', '19:20', '18:50', '19:10', '19:30'][i]) }));
const u = C.usualStart(evening);
assert.strictEqual(u.median, 19 * 60 + 10);
r = C.insights({ profile: prof, workouts: evening, today: '2026-12-10' });
const tm = r.insights.find(x => x.id === 'time');
assert.ok(tm && tm.action.time === '18:45', JSON.stringify(tm));
// Too few workouts: nothing guessed.
assert.strictEqual(C.usualStart(evening.slice(0, 3)), null);

// Strength trend from logged weights.
const bench = (date, kg, reps) => ({ date, exercises: [{ id: 'db_bench_press', name: 'Dumbbell bench press', sets: [{ reps, kg }] }] });
const lifts = [bench('2026-11-02', 20, 8), bench('2026-11-09', 20, 10), bench('2026-11-16', 22.5, 8), bench('2026-11-23', 22.5, 10)];
const tr = C.liftTrends(lifts);
assert.strictEqual(tr.length, 1); assert.ok(tr[0].perWeek > 0.5 && tr[0].perWeek < 2, JSON.stringify(tr));
// Sets of more than 12 reps don't count (estimates are unreliable there).
assert.strictEqual(C.liftTrends([bench('2026-11-02', 5, 20), bench('2026-11-09', 5, 20), bench('2026-11-16', 5, 20), bench('2026-11-23', 5, 20)]).length, 0);
// Fewer than 4 sessions: no trend.
assert.strictEqual(C.liftTrends(lifts.slice(0, 3)).length, 0);

// Weight trend and goal date.
const kg = [{ date: '2026-11-16', kg: 77 }, { date: '2026-11-23', kg: 76.5 }, { date: '2026-11-30', kg: 76 }, { date: '2026-12-07', kg: 75.5 }];
const wt = C.weightTrend(kg, 70, '2026-12-07');
assert.strictEqual(wt.perWeek, -0.5); assert.strictEqual(wt.weeks, 11);
r = C.insights({ profile: {}, workouts: [], weights: kg, goalKg: 70, today: '2026-12-07' });
assert.ok(r.insights.find(x => x.id === 'goal' && /0.5 kg a week/.test(x.text)));
assert.strictEqual(r.learning, 6);

// Tough after back-to-back days.
const fl = [];
['2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06', '2026-11-09', '2026-11-10', '2026-11-12', '2026-11-13', '2026-11-16', '2026-11-17'].forEach((d, i) =>
  fl.push(w(d, { feel: i % 2 ? 'tough' : 'good' })));
const tf = C.toughAfterBackToBack(fl);
assert.strictEqual(tf.backToBack, 1); assert.strictEqual(tf.afterRest, 0);
console.log('learning tests ok');
