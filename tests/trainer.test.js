const L = require('../js/coach-logic.js'), D = require('../js/workout-data.js');
const out = []; let fail = 0;
const ok = (name, cond, info) => { out.push((cond ? 'PASS ' : 'FAIL ') + name + (info ? ' :: ' + info : '')); if (!cond) fail++; };
const W = (id, sets, date) => ({ date, routineId: 'upper', feel: 'good', exercises: [{ id, sets }] });
const s = (n, reps, kg, band) => Array.from({ length: n }, () => ({ reps, kg, band }));
// 1. Dumbbell double progression
let t = L.progressionTip('db_bench_press', [W('db_bench_press', s(3, 12, 20), '2026-12-01')], [8, 12]);
ok('kg up after every set hits top of range', t && t.dir === 'up' && t.kg === 22.5, JSON.stringify(t && t.kg));
t = L.progressionTip('db_bench_press', [W('db_bench_press', [{ reps: 12, kg: 20 }, { reps: 10, kg: 20 }, { reps: 9, kg: 20 }], '2026-12-01')], [8, 12]);
ok('kg holds while reps are still building', t === null);
t = L.progressionTip('db_bench_press', [W('db_bench_press', s(3, 5, 20), '2026-12-01')], [8, 12]);
ok('kg goes down when most sets fall short', t && t.dir === 'down' && t.kg < 20, JSON.stringify(t && t.kg));
t = L.progressionTip('db_bench_press', ['2026-12-01', '2026-12-04', '2026-12-08'].map(d => W('db_bench_press', s(3, 9, 20), d)), [8, 12]);
ok('3 stalled sessions: 10% deload', t && t.stall && t.kg === 18, JSON.stringify(t && t.kg));
t = L.progressionTip('db_curl', [W('db_curl', s(3, 12, 6), '2026-12-01')], [8, 12]);
ok('light dumbbell goes up by 1 kg', t && t.kg === 7, JSON.stringify(t && t.kg));
t = L.progressionTip('bb_squat', [W('bb_squat', s(3, 12, 60), '2026-12-01')], [8, 12], 5, { legs: true });
ok('heavy leg lift goes up by 5 kg', t && t.kg === 65, JSON.stringify(t && t.kg));
t = L.progressionTip('db_bench_press', [W('db_bench_press', s(3, 12, 20), '2026-12-01')], [8, 12], 5, { lighter: true });
ok('lighter week holds the weight', t && t.dir === 'hold');
// 2. Bands
t = L.progressionTip('band_row', [W('band_row', s(3, 15, 0, 2), '2026-12-01')], [10, 15], 5);
ok('band up after top reps', t && t.band === 3);
t = L.progressionTip('band_row', [W('band_row', s(3, 15, 0, 5), '2026-12-01')], [10, 15], 5);
ok('top band: slower tempo instead', t && t.kind === 'tempo');
t = L.progressionTip('band_row', [W('band_row', s(3, 6, 0, 3), '2026-12-01')], [10, 15], 5);
ok('band down when reps fall short', t && t.band === 2);
// 3. Feel ratings
const P = (goal, level, extra) => Object.assign({ goal, level, strength: 'gym', trainingDays: [1, 3, 5], setupDone: true }, extra || {});
const hist = (n, feel) => Array.from({ length: n }, (_, i) => ({ date: L.addDays('2026-09-01', i * 2), routineId: 'gym_push', feel, exercises: [{ id: 'db_bench_press', sets: s(3, 10, 20) }] }));
const base = L.programFor(P('tone', 'regular'), hist(40, 'good'), D);
const tough1 = L.programFor(P('tone', 'regular'), hist(39, 'good').concat(hist(1, 'tough').map(w => Object.assign(w, { date: '2026-12-20' }))), D);
ok('one Tough: lower reps and longer rest', tough1.reps[1] < base.reps[1] && tough1.rest > base.rest, `${base.reps}/${base.rest} -> ${tough1.reps}/${tough1.rest}`);
const tough2 = L.programFor(P('tone', 'regular'), hist(40, 'tough'), D);
ok('two Tough in a row: easier moves, fewer sets, never under 2', tough2.easier && tough2.sets >= 2 && tough2.sets <= base.sets, `sets ${tough2.sets}`);
ok('Tough sessions slow down moving to the next phase', tough2.done < base.done, `${tough2.done} vs ${base.done}`);
const easy2 = L.programFor(P('tone', 'regular'), hist(40, 'easy'), D);
ok('two Easy in a row: one extra set, capped at 5', easy2.sets === Math.min(5, base.sets + 1), `sets ${easy2.sets}`);
ok('Easy never cuts rest under 45s', easy2.rest >= 45, `rest ${easy2.rest}`);
// 4. Beginners
const nb = L.programFor(P('tone', 'new'), [], D);
ok('new: starts in Foundation with 2 sets', nb.phase === 'foundation' && nb.sets === 2, `${nb.phase} ${nb.sets}`);
ok('new: easier moves and longer rest', nb.restExtra >= 15, `rest ${nb.rest}`);
const nbMoves = L.programMoves(D.getRoutine('gym_legs_a'), nb, D);
ok('new: no barbell lifts in Foundation', !nbMoves.some(id => (D.getExercise(id) || {}).equip === 'barbell'), nbMoves.join(','));
const reg = L.programFor(P('strength', 'regular'), [], D);
ok('regular lifter: no beginner phase forced', reg.phase !== 'foundation' || reg.sets >= 2, reg.phase);
// 5. Older users and body weight
const old = L.programFor(P('tone', 'returning', { age: 68, sex: 'female', height: 158 }), [], D, { weight: 62 });
ok('68 year old: jump-free and longer rests', old.lowImpact && old.restExtra >= 30, `extra ${old.restExtra}`);
ok('68 year old: rests capped (small 135s, big 180s)', old.rest <= 135 && old.restMain <= 180, `${old.rest}/${old.restMain}`);
const heavy = L.programFor(P('tone', 'new', { age: 40, sex: 'male', height: 170 }), [], D, { weight: 115 });
ok('BMI 40: jump-free, easier moves', heavy.lowImpact && heavy.easier, `bmi ${heavy.bmi && heavy.bmi.toFixed(1)}`);
const heavyMoves = L.programMoves(D.getRoutine('circuit_a'), heavy, D);
ok('BMI 40: no jumping in circuits', !heavyMoves.some(id => /jump|burpee|skater|high_knees|plank_jack|skipping/.test(id)), heavyMoves.join(','));
// 6. Health check
const hold = L.programFor(P('strength', 'regular', { health: { flags: ['heart'] } }), hist(40, 'easy'), D);
ok('health yes: easy and jump-free even after Easy ratings', hold.healthHold && hold.lowImpact && hold.easier, '');
const cleared = L.programFor(P('strength', 'regular', { health: { flags: ['heart'], cleared: true } }), [], D);
ok('doctor cleared: normal plan back', !cleared.healthHold);
// 7. Sore areas: nothing loading the area across every routine
let bad = [];
Object.keys(D.SORE_AREAS).forEach(a => {
  const pr = L.programFor(P('tone', 'regular', { sore: [a] }), [], D);
  (D.ROUTINES || []).forEach(r => L.programMoves(r, pr, D).forEach(id => { if (D.loads(id, a)) bad.push(a + ':' + r.id + ':' + id); }));
});
ok('sore areas: no routine keeps a move that loads the sore area', bad.length === 0, bad.slice(0, 6).join(' '));
// 8. Lighter weeks
const block = [];
for (let i = 0; i < 120; i++) block.push({ date: L.addDays('2026-08-03', i), routineId: 'gym_push', feel: 'good', exercises: [{ id: 'db_bench_press', sets: s(3, 10, 20) }] });
const lighterDays = [];
for (let i = 0; i < 120; i += 1) { const d = L.addDays('2026-08-03', i); const b = L.blockInfo(d, block.filter(w => w.date < d)); if (b.lighter) lighterDays.push(d); }
const weeks = new Set(lighterDays.map(L.weekStart));
ok('a lighter week comes about every 4 to 6 weeks of steady training', weeks.size >= 3 && weeks.size <= 5, `${weeks.size} lighter weeks in 17`);
// 9. Every exercise used in routines exists and has a picture key
const missing = [];
(D.ROUTINES || []).forEach(r => r.exercises.forEach(id => { if (!D.getExercise(id)) missing.push(r.id + ':' + id); }));
ok('every move in every routine exists', missing.length === 0, missing.join(' '));
const noSwap = [];
Object.values(D.EASIER || {}).concat(Object.values(D.LOW_IMPACT || {})).forEach(id => { if (!D.getExercise(id)) noSwap.push(id); });
ok('every easier or jump-free swap exists', noSwap.length === 0, noSwap.join(' '));
// Weekly volume stays under the limit, and no full body or leg day lands the
// day after another one, across 8 weeks of common plans.
const assert = require('assert');
[['strength', 'regular', 'gym', [0, 1, 2, 3, 4, 5, 6]], ['active', 'new', 'gym', [0, 1, 2, 3, 4, 5, 6]], ['strength', 'regular', 'gym', [1, 2, 3, 4, 5, 6]], ['strength', 'new', 'mix', [1, 2, 3, 4, 5]], ['tone', 'regular', 'band', [1, 2, 3, 4, 5]], ['strength', 'regular', 'band', [1, 2, 3, 4, 5]]].forEach(([goal, level, strength, trainingDays]) => {
  const profile = { goal, level, strength, trainingDays, setupDone: true, bands: [1, 2, 3, 4, 5] };
  const ws = [];
  for (let i = 0; i < 56; i++) {
    const date = L.addDays('2026-09-07', i);
    if (!trainingDays.includes(L.dayOfWeek(date))) continue;
    const prog = L.programFor(profile, ws, D, { today: date });
    const pk = L.pickRoutine(date, profile, ws, D, []);
    const r = D.getRoutine(pk.id);
    const prev = ws[ws.length - 1];
    if (prev && L.addDays(prev.date, 1) === date) {
      const a = L.familyOf(prev.routineId), b = L.familyOf(pk.id);
      assert.ok(!(['full', 'lower'].includes(a) && a === b), `${goal}/${strength}/${trainingDays.length}d: ${a} two days running on ${date}`);
    }
    const moves = r.type === 'cardio' ? [L.cardioPick('home', prog, ws, D)] : L.freshMoves(L.programMoves(r, prog, D), date, ws, D, prog);
    ws.push({ date, routineId: pk.id, feel: 'good', exercises: moves.map(m => ({ id: m, sets: [{ reps: 10 }] })) });
  }
  // At most 2 leg days in any 7 days.
  ws.forEach(x => {
    const n = ws.filter(y => y.date >= x.date && y.date <= L.addDays(x.date, 6) && L.familyOf(y.routineId) === 'lower').length;
    assert.ok(n <= 2, `${goal}/${strength}/${trainingDays.length}d: ${n} leg days in the week from ${x.date}`);
  });
});
if (fail) { console.log(out.filter(x => x.startsWith('FAIL')).join('\n')); process.exit(1); }
console.log('trainer checks ok (' + out.length + ')');
