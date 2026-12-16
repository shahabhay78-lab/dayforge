// Two-player mode: fair scoring, away days, weeks won since pairing.
const assert = require('assert');
const Module = require('module');
const orig = Module._load;
Module._load = function (req, ...a) { if (req === 'firebase-admin') return { apps: [] }; return orig.call(this, req, ...a); };
const L = require('../js/coach-logic.js');
const { buildBoard } = require('../api/partner.js');

const w = (date, routineId = 'full_a') => ({ date, routineId, exercises: [] });
const today = '2026-12-16'; // Wednesday; week starts Mon 14 Dec

// Different goals compete fairly: 2 of 6 (33%) loses to 2 of 3 (67%).
let c = L.duoCompare(today, { goal: 6, workouts: [w('2026-12-14'), w('2026-12-15')], away: [] },
                            { goal: 3, workouts: [w('2026-12-14'), w('2026-12-16')], away: [] }, 4);
assert.equal(c.me.done, 2); assert.equal(c.me.target, 6);
assert.equal(c.partner.target, 3);
assert.equal(c.leader, 'partner');

// Away days lower your own target: 4 away days turn a 6-day goal into 3, so 3 workouts is a hit.
const away = ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'].map(date => ({ date, reason: 'travel' }));
c = L.duoCompare(today, { goal: 6, workouts: [w('2026-12-14'), w('2026-12-15'), w('2026-12-16')], away },
                        { goal: 3, workouts: [w('2026-12-14')], away: [] }, 4);
assert.equal(c.me.target, 3); assert.ok(c.me.hit); assert.equal(c.leader, 'me');

// Both at 0 is a tie, not a win for anyone.
c = L.duoCompare(today, { goal: 3, workouts: [], away: [] }, { goal: 4, workouts: [], away: [] }, 4);
assert.equal(c.leader, 'tie');

// Weeks won count only weeks since pairing.
const lastWeek = ['2026-12-07', '2026-12-08', '2026-12-09'].map(d => w(d));
const twoWeeksAgo = ['2026-11-30', '2026-12-01', '2026-12-02'].map(d => w(d));
const me = { goal: 3, workouts: [...twoWeeksAgo, ...lastWeek], away: [] };
const her = { goal: 3, workouts: [w('2026-12-07')], away: [] };
c = L.duoCompare(today, me, her, 8, '2026-12-07');
assert.equal(c.tally.weeks, 1); assert.equal(c.tally.me, 1); assert.equal(c.tally.partner, 0);
c = L.duoCompare(today, me, her, 8, '2026-11-30');
assert.equal(c.tally.weeks, 2); assert.equal(c.tally.me, 2);

// The server board shares a summary only: no sets, weights or notes.
const doc = (name, coach, items) => ({
  df_app_state: JSON.stringify({ name, timezone: 'Asia/Kolkata' }),
  df_coach: JSON.stringify({ setupDone: true, trainingDays: coach }),
  'df_workouts_2026-12': JSON.stringify({ items }),
});
const heavy = { date: '2026-12-16', routineId: 'lower', notes: 'secret', exercises: [{ id: 'squat', sets: [{ reps: 12, band: 3 }] }] };
const b = buildBoard(doc('Abhay', [1, 3, 5], [w('2026-12-14')]), doc('Priya', [1, 2, 3, 4], [w('2026-12-14'), heavy]),
                     new Date('2026-12-16T10:00:00Z'), '2026-12-14');
assert.equal(b.paired, true);
assert.equal(b.partner.name, 'Priya');
assert.equal(b.partner.done, 2); assert.equal(b.partner.target, 4);
assert.equal(b.partner.doneToday, true);
assert.equal(b.partner.last.name.length > 0, true);
const json = JSON.stringify(b);
assert.ok(!json.includes('secret') && !json.includes('"sets"') && !json.includes('band'), json);
assert.equal(b.leader, 'partner'); // 2/4 = 50% vs 1/3 = 33%

// Steps: today's total, goal days and average over the days logged this week (up to today).
const st = L.stepsWeek('2026-12-14', '2026-12-16', [
  { date: '2026-12-13', steps: 20000 }, { date: '2026-12-14', steps: 12000 },
  { date: '2026-12-15', steps: 6000 }, { date: '2026-12-16', steps: 10000 }, { date: '2026-12-17', steps: 30000 }], 10000);
assert.equal(st.today, 10000); assert.equal(st.daysHit, 2); assert.equal(st.avg, 9333); assert.equal(st.total, 28000);
assert.equal(L.stepsWeek('2026-12-14', '2026-12-16', [], undefined).goal, 10000);
const withSteps = (d, items, goal) => ({ ...d, df_steps: JSON.stringify({ items }), df_coach: JSON.stringify({ ...JSON.parse(d.df_coach), stepGoal: goal }) });
const b2 = buildBoard(withSteps(doc('Abhay', [1, 3, 5], []), [{ date: '2026-12-16', steps: 7500 }], 10000),
                      withSteps(doc('Priya', [1, 3, 5], []), [{ date: '2026-12-16', steps: 8000 }], 8000),
                      new Date('2026-12-16T10:00:00Z'), '2026-12-14');
assert.equal(b2.steps.me.today, 7500); assert.equal(b2.steps.me.daysHit, 0);
assert.equal(b2.steps.partner.today, 8000); assert.equal(b2.steps.partner.daysHit, 1); assert.equal(b2.steps.partner.goal, 8000);
console.log('duo tests passed');
