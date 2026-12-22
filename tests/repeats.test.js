// No move two days running. Simulates weeks of daily training across goals,
// days per week, kit, missed days and away days, logging exactly the moves
// the app would show, and counts any move (or a version of it) that comes
// back the next day.
const assert = require('assert');
const L = require('../js/coach-logic.js');
const D = require('../js/workout-data.js');

// A repeat: the same move or its easier version, or another version of a big
// lift (squat, lunge, hinge, push-up, press, row, pulldown).
const keys = id => {
  const k = [id];
  if (D.EASIER[id]) k.push(D.EASIER[id]);
  if (D.LOW_IMPACT[id]) k.push(D.LOW_IMPACT[id]);
  return k;
};
const bigKey = id => D.isCompound(id) ? 'p:' + D.patternOf(id) : null;
const goals = ['tone', 'strength', 'active'];
const kits = ['band', 'gym', 'mix'];
const dayss = [[1, 3, 5], [1, 2, 4, 5], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6], [0, 1, 2, 3, 4, 5, 6]];
let checked = 0;
const repeats = [];

goals.forEach(goal => kits.forEach(strength => dayss.forEach(trainingDays => [0, 1].forEach(variant => {
  const profile = { goal, level: 'regular', trainingDays, strength, setupDone: true, bands: [2, 3, 4], cardioDay: true };
  const away = variant ? ['2026-11-07', '2026-11-21', '2026-11-22'] : [];
  const ws = [];
  for (let i = 0; i < 42; i++) {
    const date = L.addDays('2026-11-02', i);               // a Monday
    if (away.includes(date)) continue;
    if (!trainingDays.includes(L.dayOfWeek(date))) continue;
    if (variant && i % 9 === 4) continue;                  // a missed day now and then
    const id = L.suggestRoutine(date, profile, ws, D, away);
    const r = D.getRoutine(id);
    const prog = L.programFor(profile, ws, D, { today: date });
    let moves = r.type === 'cardio' ? [] : L.freshMoves(L.programMoves(r, prog, D), date, ws, D, prog);
    const prev = ws.filter(w => w.date === L.addDays(date, -1));
    if (prev.length) {
      checked++;
      const seen = new Set(), big = new Set();
      prev.forEach(w => w.exercises.forEach(e => { keys(e.id).forEach(k => seen.add(k)); const b = D.patternOf(e.id); if (b) big.add('p:' + b); }));
      moves.forEach(m => { if (seen.has(m) || (bigKey(m) && big.has(bigKey(m)))) repeats.push(`${goal}/${strength}/${trainingDays.length}d ${date} ${r.id}: ${m}`); });
    }
    if (r.type === 'cardio') moves = [L.cardioPick(r.id === 'cardio_gym' ? 'gym' : 'home', prog, ws, D)];
    ws.push({ date, routineId: id, name: r.name, feel: 'good', exercises: moves.map(m => ({ id: m, sets: [{ reps: 10, kg: 10 }] })) });
    if (ws.length > 1) {
      const a = ws[ws.length - 2], b = ws[ws.length - 1];
      if (L.addDays(a.date, 1) === b.date && L.familyOf(a.routineId) === 'cardio' && L.familyOf(b.routineId) === 'cardio') repeats.push(`${goal}/${strength}/${trainingDays.length}d ${date}: cardio two days running`);
    }
  }
}))));

if (repeats.length) console.log(repeats.slice(0, 30).join('\n'));
assert.ok(checked > 500, 'checked ' + checked);
assert.strictEqual(repeats.length, 0, repeats.length + ' moves repeated the next day out of ' + checked + ' back-to-back days');
console.log('no-repeat tests ok (' + checked + ' back-to-back days)');
