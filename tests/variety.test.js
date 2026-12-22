// Tomorrow's plan and the suggested workout avoid repeating the last two days.
const assert = require('assert');
const D = require('../js/workout-data.js');
const L = require('../js/coach-logic.js');

const every = { goal: 'tone', level: 'new', strength: 'bands', trainingDays: [0, 1, 2, 3, 4, 5, 6], setupDone: true };
const prog = L.programFor(every, [], D);
function wk(date, rid) {
  const r = D.getRoutine(rid);
  return { date, routineId: rid, name: r.name, exercises: L.programMoves(r, prog, D).map(id => ({ id, sets: [{ reps: 10 }] })) };
}
function shared(a, b) {
  const x = L.programMoves(D.getRoutine(a), prog, D), y = L.programMoves(D.getRoutine(b), prog, D);
  return x.filter(id => y.includes(id)).length;
}

// Foundation circuits A and B no longer share moves.
assert.strictEqual(shared('circuit_a', 'circuit_b'), 0, 'circuit A and B share moves in Foundation');
assert.ok(L.programMoves(D.getRoutine('circuit_b'), prog, D).includes('wall_sit'));

// A routine whose moves were done yesterday is swapped for a fresher one.
{
  const hist = [wk('2026-12-17', 'circuit_a')];
  // Same moves again: score must flag it.
  assert.ok(L.moveShare('circuit_a', hist, D, prog) >= 0.99);
  assert.ok(L.moveShare('full_b', hist, D, prog) < 0.34);
}

// Picks never land on the exact routine done in the last two days when another option exists.
{
  const days = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'];
  const hist = [];
  days.forEach(d => {
    const id = L.pickRoutine(d, every, hist, D).id;
    const recent = hist.filter(w => w.date >= L.addDays(d, -2)).map(w => w.routineId);
    assert.ok(!recent.includes(id), `${d}: ${id} repeats ${recent.join(',')}`);
    hist.push(wk(d, id));
  });
}

// Yesterday's full body with nothing today: tomorrow isn't the same moves.
{
  const hist = [wk('2026-12-17', 'full_a')];
  const t = L.planTomorrow('2026-12-18', every, hist, [], D);
  assert.ok(L.moveShare(t.routineId, hist, D, prog) < 0.34, 'tomorrow repeats yesterday: ' + t.routineId);
}

// Forced repeat: a plan where the rotation would hand back yesterday's moves gets swapped, with a reason.
{
  const only = { goal: 'tone', level: 'new', strength: 'bands', trainingDays: [0, 1, 2, 3, 4, 5, 6], setupDone: true };
  const hist = [wk('2026-12-16', 'circuit_a'), wk('2026-12-17', 'circuit_a')];
  const pick = L.pickRoutine('2026-12-18', only, hist, D);
  assert.notStrictEqual(pick.id, 'circuit_a');
}

// Home's suggestion and tomorrow's plan agree once today is done.
{
  const hist = [wk('2026-12-17', 'full_a'), wk('2026-12-18', 'circuit_a')];
  const t = L.planTomorrow('2026-12-18', every, hist, [], D);
  assert.strictEqual(L.suggestRoutine('2026-12-18', every, hist, D), t.routineId);
}

// Band, bodyweight and weighted versions of a move count as the same move.
{
  const W = (date, rid, name, ids) => ({ date, routineId: rid, name, exercises: ids.map(id => ({ id, sets: [{ reps: 12 }] })) });
  const six = { goal: 'tone', level: 'new', strength: 'bands', trainingDays: [1, 2, 3, 4, 5, 6], setupDone: true };
  const hist = [
    W('2026-12-16', 'upper', 'Upper body', ['triceps_ext', 'lat_pulldown', 'biceps_curl', 'pushup', 'bw_squat', 'plank']),
    W('2026-12-17', 'lower', 'Lower body & core', ['squat', 'rdl', 'reverse_lunge', 'bw_glute_bridge', 'mountain_climber', 'pushup']),
    wk('2026-12-18', 'circuit_a'),
  ];
  assert.strictEqual(L.nextRoutineId(six, hist), 'full_a');
  const t = L.planTomorrow('2026-12-18', six, hist, [], D);
  assert.strictEqual(L.suggestRoutine('2026-12-18', six, hist, D), t.routineId);
  // Whatever the routine, no move (or version of a big lift) from today's
  // circuit comes back tomorrow: repeated moves are swapped one by one.
  const sp = L.programFor(six, hist, D);
  const moves = L.freshMoves(L.programMoves(D.getRoutine(t.routineId), sp, D), '2026-12-19', hist, D, sp);
  const today = hist[2].exercises.map(e => e.id);
  const big = id => D.isCompound(id) ? D.patternOf(id) : null;
  moves.forEach(m => {
    assert.ok(!today.includes(m), 'repeats today\'s ' + m);
    assert.ok(!big(m) || !today.some(x => D.patternOf(x) === big(m)), 'repeats a version of today\'s ' + m);
  });
}

console.log('variety tests passed');
