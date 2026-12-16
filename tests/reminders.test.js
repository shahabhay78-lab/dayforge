const assert = require('assert');
const Module = require('module');
const orig = Module._load;
Module._load = function (req, ...a) { if (req === 'firebase-admin') return { apps: [] }; return orig.call(this, req, ...a); };
const { buildReminder } = require('../api/send-due-notifications.js');
// Wed 16 Dec 2026, 07:28 IST = 01:58 UTC
const now = new Date('2026-12-16T01:58:00Z');
const base = {
  df_app_state: JSON.stringify({ notificationsOn: true, fcmToken: 'tok', timezone: 'Asia/Kolkata', name: 'Abhay' }),
  df_coach: JSON.stringify({ setupDone: true, trainingDays: [1,3,5], reminderOn: true, reminderTime: '07:30' }),
};
let r = buildReminder(base, now);
assert.equal(r.skip, undefined, JSON.stringify(r));
assert.ok(r.title.includes('Full body A'), r.title);
console.log(r.title, '|', r.body);
r = buildReminder({ ...base, df_away: JSON.stringify({ items: [{ date: '2026-12-16', reason: 'travel' }] }) }, now);
assert.equal(r.skip, 'not-due');
r = buildReminder({ ...base, 'df_workouts_2026-12': JSON.stringify({ items: [{ date: '2026-12-16', routineId: 'full_a' }] }) }, now);
assert.equal(r.skip, 'not-due');
r = buildReminder({ ...base, 'df_workouts_2026-12': JSON.stringify({ items: [{ date: '2026-12-14', routineId: 'full_a' }] }) }, now);
assert.ok(r.title.includes('Full body B')); assert.ok(r.body.startsWith('1 of 3'));
r = buildReminder(base, new Date('2026-12-16T02:10:00Z'));
assert.equal(r.skip, 'not-due');
r = buildReminder({ df_app_state: base.df_app_state }, now);
assert.equal(r.skip, 'coach-not-set-up');
console.log('api tests passed');

// ---- Evening "tomorrow's plan" notice ----
const { buildPlanNotice } = require('../api/send-due-notifications.js');
// Wed 16 Dec 2026, 18:58 IST = 13:28 UTC (the poll just before 19:00, the default plan time).
const eve = new Date('2026-12-16T13:28:00Z');
const legsDay = { date: '2026-12-16', routineId: 'lower', exercises: [
  { id: 'squat', sets: [{ reps: 12, band: 3 }] }, { id: 'rdl', sets: [{ reps: 12, band: 3 }] },
  { id: 'reverse_lunge', sets: [{ reps: 10, band: 3 }] }] };
const sixDays = JSON.stringify({ setupDone: true, trainingDays: [1, 2, 3, 4, 5, 6], reminderOn: true, reminderTime: '07:30' });
let pn = buildPlanNotice({ ...base, df_coach: sixDays, 'df_workouts_2026-12': JSON.stringify({ items: [legsDay] }) }, eve);
assert.equal(pn.skip, undefined, JSON.stringify(pn));
assert.ok(pn.title.startsWith('🗓️ Tomorrow:'), pn.title);
assert.ok(/About \d+ min/.test(pn.body), pn.body);
console.log(pn.title, '|', pn.body);
// Only in its 5-minute window.
assert.equal(buildPlanNotice({ ...base, df_coach: sixDays }, new Date('2026-12-16T13:32:00Z')).skip, 'plan-not-due');
// Switched off in Settings.
assert.equal(buildPlanNotice({ ...base, df_coach: JSON.stringify({ ...JSON.parse(sixDays), planOn: false }) }, eve).skip, 'plan-not-due');
// Away tomorrow: no plan notice.
assert.equal(buildPlanNotice({ ...base, df_coach: sixDays, df_away: JSON.stringify({ items: [{ date: '2026-12-17', reason: 'travel' }] }) }, eve).skip, 'plan-not-due');
// A custom time.
pn = buildPlanNotice({ ...base, df_coach: JSON.stringify({ ...JSON.parse(sixDays), planTime: '21:30' }) }, new Date('2026-12-16T15:57:00Z'));
assert.equal(pn.skip, undefined);
console.log('plan notice tests passed');
