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
