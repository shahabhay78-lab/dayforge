// Cardio, goal-weight planning, first-week target, rest days and load suggestions.
const assert = require('assert');
const D = require('../js/workout-data.js');
const L = require('../js/coach-logic.js');

// Cardio moves exist for gym and home, logged in minutes, with jump-free options.
assert.ok(D.cardioOptions('gym').includes('treadmill_walk'));
assert.ok(D.cardioOptions('home').includes('brisk_walk'));
assert.ok(!D.cardioOptions('home', true).includes('jog') && !D.cardioOptions('gym', true).includes('treadmill_run'));
assert.strictEqual(D.unitOf('bike'), 'min');
assert.strictEqual(D.styleOf('rower'), 'cardio');

// A 6-day fat-loss week has one cardio day; turning it off brings back the circuit.
const six = { goal: 'tone', level: 'new', strength: 'bands', trainingDays: [1, 2, 3, 4, 5, 6] };
assert.deepStrictEqual(L.rotationFor(six), ['upper', 'circuit', 'lower', 'circuit', 'full', 'cardio']);
assert.ok(!L.rotationFor(Object.assign({}, six, { cardioDay: false })).includes('cardio'));
assert.ok(!L.rotationFor({ goal: 'tone', trainingDays: [1, 3, 5] }).includes('cardio'));
assert.strictEqual(L.pickForSlot('cardio', [], six), 'cardio_home');
assert.strictEqual(L.pickForSlot('cardio', [], Object.assign({}, six, { strength: 'gym' })), 'cardio_gym');

// Goal weight shapes the minutes, with level, feel and body care.
const plan = (profile, opts, workouts) => L.programFor(profile, workouts || [], D, opts).cardio;
// Planned by the week: 150 minutes (225 with 3+ kg to lose, after Foundation).
// The cardio day and circuits count first; the finisher fills the gap.
const lose5 = plan(six, { weight: 75, goalKg: 70 });
assert.strictEqual(lose5.aim, 'lose'); assert.strictEqual(lose5.target, 150);
assert.strictEqual(lose5.planned, 60); assert.strictEqual(lose5.finisher, 10); assert.strictEqual(lose5.session, 20);
assert.ok(/5 kg/.test(lose5.why) && /steps a day/.test(lose5.why));
assert.strictEqual(plan(six, { weight: 60, goalKg: 66 }).finisher, 0);            // gaining: no finisher
const perf = plan(Object.assign({}, six, { level: 'regular' }), { weight: 75, goalKg: 70 });
assert.strictEqual(perf.target, 225); assert.strictEqual(perf.finisher, 20);       // Perform: up to 20
const tough = [{ date: '2026-12-10', feel: 'tough', exercises: [{ id: 'squat', sets: [{ reps: 10 }] }] }];
assert.strictEqual(plan(six, { weight: 75, goalKg: 70 }, tough).finisher, 5);
const easy = [{ date: '2026-12-10', feel: 'easy', exercises: [{ id: 'squat', sets: [{ reps: 10 }] }] }];
assert.strictEqual(plan(six, { weight: 75, goalKg: 70 }, easy).finisher, 15);
// Steps count: 10,000 a day covers the week, so no finisher.
const days7 = n => Array.from({ length: 7 }, (_, i) => ({ date: L.addDays('2026-12-19', -i), steps: n }));
const walker = plan(six, { weight: 75, goalKg: 70, steps: days7(10000), today: '2026-12-19' });
assert.strictEqual(walker.stepMinutes, 50); assert.strictEqual(walker.finisher, 0);
assert.ok(/no finisher/.test(walker.why));
const some = plan(six, { weight: 75, goalKg: 70, steps: days7(6000), today: '2026-12-19' });
assert.strictEqual(some.finisher, 10); assert.strictEqual(some.stepsNeeded, 0);
assert.strictEqual(lose5.stepsNeeded, 6000);
// Flat weigh-ins: a food check, not more cardio. Fast loss: eat a bit more.
const flat = [{ date: '2026-11-28', kg: 75 }, { date: '2026-12-05', kg: 74.9 }, { date: '2026-12-12', kg: 75 }, { date: '2026-12-19', kg: 74.9 }];
const st = plan(six, { weight: 74.9, goalKg: 70, weights: flat, today: '2026-12-19' });
assert.ok(st.stalled && /food/.test(st.foodNote)); assert.strictEqual(st.finisher, 10);
const quick = [{ date: '2026-12-05', kg: 80 }, { date: '2026-12-12', kg: 78.5 }, { date: '2026-12-19', kg: 77 }];
const fq = plan(six, { weight: 77, goalKg: 70, weights: quick, today: '2026-12-19' });
assert.ok(fq.fast && /protein/.test(fq.foodNote));
// Joint care: jump-free picks.
const p = L.programFor(Object.assign({}, six, { height: 170, age: 40 }), [], D, { weight: 95, goalKg: 80 });
assert.ok(p.cardio.lowImpact);
assert.ok(['brisk_walk', 'cycling', 'stair_climb', 'home_march'].includes(L.cardioPick('home', p, [], D)));
// Picks rotate: the option done longest ago comes next.
const did = [{ date: '2026-12-18', exercises: [{ id: 'brisk_walk', unit: 'min', sets: [{ reps: 20 }] }] }];
assert.notStrictEqual(L.cardioPick('home', L.programFor(six, [], D), did, D), 'brisk_walk');

// Cardio minutes count as time worked.
assert.strictEqual(L.totals(did).seconds, 1200);

// The first week counts from the first workout; rest days stay rest.
const w = d => ({ date: d, routineId: 'full_a', exercises: [{ id: 'squat', sets: [{ reps: 10 }] }] });
const hist = [w('2026-12-16'), w('2026-12-17'), w('2026-12-18')];
const away = [{ date: '2026-12-19' }];
const wk = L.weekSummary('2026-12-14', 6, hist, away);
assert.strictEqual(wk.target, 3); assert.ok(wk.hit);
assert.strictEqual(L.dayStatus('2026-12-20', six, hist, away), 'rest');
// Later weeks count in full.
assert.strictEqual(L.weekSummary('2026-12-21', 6, hist, []).target, 6);

// Loads: up after every set hits the top, down when most sets fall short.
const lift = (kg, reps) => [{ date: '2026-12-18', exercises: [{ id: 'db_curl', sets: reps.map(r => ({ reps: r, kg })) }] }];
assert.strictEqual(L.progressionTip('db_curl', lift(10, [15, 15]), [12, 15]).kg, 12.5);
const down = L.progressionTip('db_curl', lift(10, [8, 7, 12]), [12, 15]);
assert.strictEqual(down.dir, 'down'); assert.strictEqual(down.kg, 9);
const bands = [{ date: '2026-12-18', exercises: [{ id: 'squat', sets: [{ reps: 6, band: 3 }, { reps: 7, band: 3 }] }] }];
assert.deepStrictEqual([L.progressionTip('squat', bands, [12, 15], 5).dir, L.progressionTip('squat', bands, [12, 15], 5).band], ['down', 2]);

console.log('cardio and goal-weight tests passed');

// One-time offer demo goes only to the owner's account, only on Dec 20-21.
{
  const Module = require('module');
  const orig = Module._load;
  Module._load = function (req, ...a) { if (req === 'firebase-admin') return { apps: [] }; return orig.call(this, req, ...a); };
  const { buildOfferDemo } = require('../api/send-due-notifications.js');
  Module._load = orig;
  const st = name => ({ df_app_state: JSON.stringify({ name, timezone: 'Asia/Kolkata', fcmToken: 'tok' }) });
  const now = new Date('2026-12-20T08:40:00Z');
  const a = buildOfferDemo(st('Abhay'), now);
  assert.strictEqual(a.token, 'tok'); assert.ok(/25% off/.test(a.title)); assert.strictEqual(a.offerBanner, '2026-12-31');
  assert.strictEqual(buildOfferDemo(st('Priya'), now).skip, 'not-demo-account');
  assert.strictEqual(buildOfferDemo(st('Abhay'), new Date('2026-12-23T08:00:00Z')).skip, 'demo-over');
}
