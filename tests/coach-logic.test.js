const assert = require('assert');
const L = require('../js/coach-logic.js');
const w = (date, routineId='full_a', sets=[{reps:12,band:3}]) => ({ id: date+routineId, date, routineId, startedAt: date+'T07:00', minutes: 25, exercises: [{ id: 'squat', name: 'Squat', sets }] });

// dates: 2026-12-14 is Monday
assert.equal(L.dayOfWeek('2026-12-14'), 1);
assert.equal(L.weekStart('2026-12-20'), '2026-12-14');
assert.equal(L.weekStart('2026-12-14'), '2026-12-14');
assert.equal(L.addDays('2026-12-31', 1), '2027-01-01');

// target with away
assert.equal(L.weekTarget('2026-12-14', 3, []), 3);
assert.equal(L.weekTarget('2026-12-14', 3, ['2026-12-15','2026-12-16']), 2);
assert.equal(L.weekTarget('2026-12-14', 3, L.weekDates('2026-12-14')), 0);

// streak: weeks of Dec 7 and Nov 30 hit (3 each), current week 1 done -> 2
const ws = [w('2026-11-30'), w('2026-12-02'), w('2026-12-04'), w('2026-12-07'), w('2026-12-09'), w('2026-12-11'), w('2026-12-14')];
assert.equal(L.weekStreak('2026-12-16', 3, ws, []), 2);
// current week hit -> 3
assert.equal(L.weekStreak('2026-12-18', 3, ws.concat([w('2026-12-16'), w('2026-12-18')]), []), 3);
// a fully away week in the middle is skipped, not broken
const ws2 = [w('2026-11-23'), w('2026-11-25'), w('2026-11-27'), w('2026-12-07'), w('2026-12-09'), w('2026-12-11')];
const awayWeek = L.weekDates('2026-11-30').map(d => ({date:d, reason:'travel'}));
assert.equal(L.weekStreak('2026-12-16', 3, ws2, awayWeek), 2);
assert.equal(L.weekStreak('2026-12-16', 3, ws2, []), 1);
// partial away week lowers target: week of Nov 30 with 3 away days, 2 workouts -> target round(3*4/7)=2 -> hit
const ws3 = [w('2026-11-30'), w('2026-12-01'), w('2026-12-07'), w('2026-12-09'), w('2026-12-11')];
assert.equal(L.weekStreak('2026-12-16', 3, ws3, ['2026-12-04','2026-12-05','2026-12-06']), 2);
assert.equal(L.weekStreak('2026-12-16', 3, ws3, []), 1);
// two sessions same day count once
assert.equal(L.weekSummary('2026-12-14', 2, [w('2026-12-14'), w('2026-12-14','full_b')], []).hit, false);
assert.equal(L.bestWeekStreak('2026-12-16', 3, ws2, awayWeek), 2);

// gap ignores away days
assert.equal(L.homeDaysSinceLast('2026-12-16', [w('2026-12-10')], []), 5);
assert.equal(L.homeDaysSinceLast('2026-12-16', [w('2026-12-10')], ['2026-12-11','2026-12-12','2026-12-13']), 2);
assert.equal(L.homeDaysSinceLast('2026-12-16', [], []), null);

// PBs
const a = w('2026-12-01', 'full_a', [{reps:12,band:3},{reps:10,band:3}]);
const b = w('2026-12-03', 'full_a', [{reps:8,band:4}]);
assert.deepEqual(L.newBests(b, [a]).map(x => x.band), [4]);
assert.equal(L.newBests(w('2026-12-05','full_a',[{reps:12,band:3}]), [a, b]).length, 0);

// progression
const p = w('2026-12-01', 'full_a', [{reps:15,band:3},{reps:15,band:3}]);
assert.equal(L.progressionTip('squat', [p], [12,15]).band, 4);
assert.equal(L.progressionTip('squat', [a], [12,15]), null);

// rotation
const prof = { trainingDays: [1,3,5], reminderOn: true, reminderTime: '07:30' };
assert.equal(L.nextRoutineId(prof, []), 'full_a');
assert.equal(L.nextRoutineId(prof, [w('2026-12-14','full_a')]), 'full_b');
assert.equal(L.nextRoutineId(prof, [w('2026-12-14','full_a'), w('2026-12-15','quick')]), 'full_b');

// day status: Wed Dec 16 planned
assert.equal(L.dayStatus('2026-12-16', prof, [], []), 'planned');
assert.equal(L.dayStatus('2026-12-16', prof, [w('2026-12-16')], []), 'done');
assert.equal(L.dayStatus('2026-12-16', prof, [], ['2026-12-16']), 'away');
// Thu Dec 17 not planned: rest by default, catch-up only when turned on (0 of 3 done, only Fri left)
assert.equal(L.dayStatus('2026-12-17', prof, [], []), 'rest');
assert.equal(L.dayStatus('2026-12-17', Object.assign({}, prof, { catchUp: true }), [], []), 'catchup');
// Thu with Mon+Wed done -> Fri covers it -> rest
assert.equal(L.dayStatus('2026-12-17', Object.assign({}, prof, { catchUp: true }), [w('2026-12-14'), w('2026-12-16')], []), 'rest');

// reminder
assert.ok(L.reminderDue('2026-12-16', 7*60+28, prof, [], [], 5));
assert.equal(L.reminderDue('2026-12-16', 7*60+31, prof, [], [], 5), null);
assert.equal(L.reminderDue('2026-12-16', 7*60+28, prof, [w('2026-12-16')], [], 5), null);
assert.equal(L.reminderDue('2026-12-16', 7*60+28, prof, [], ['2026-12-16'], 5), null);
assert.equal(L.reminderDue('2026-12-16', 7*60+28, { ...prof, reminderOn: false }, [], [], 5), null);
console.log('all logic tests passed');
