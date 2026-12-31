/* ============================================
   coach-logic.js — Pure workout-coach logic: weeks, goals,
   streaks with away days, personal bests, progression tips,
   next routine and reminder decisions.

   No DOM and no storage, so the same file runs in the browser
   (window.CoachLogic) and in the push backend
   (api/send-due-notifications.js requires it).

   Dates are local calendar strings 'YYYY-MM-DD'. Weeks run
   Monday to Sunday.
   ============================================ */

(function (root) {

  const DAY_MS = 86400000;

  // ---- Date helpers (string in, string out; UTC maths avoids DST gaps) ----
  function toUTC(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  }
  function fromUTC(ms) {
    const d = new Date(ms);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }
  function addDays(dateStr, n)     { return fromUTC(toUTC(dateStr) + n * DAY_MS); }
  function dayOfWeek(dateStr)      { return new Date(toUTC(dateStr)).getUTCDay(); } // 0 = Sunday
  function weekStart(dateStr)      { return addDays(dateStr, -((dayOfWeek(dateStr) + 6) % 7)); }
  function daysBetween(a, b)       { return Math.round((toUTC(b) - toUTC(a)) / DAY_MS); } // b - a
  function weekDates(startStr)     { return Array.from({ length: 7 }, (_, i) => addDays(startStr, i)); }
  function monthKey(dateStr)       { return dateStr.slice(0, 7); }

  // ---- Indexes ----
  function awaySet(away) {
    if (away instanceof Set) return away;
    return new Set((away || []).map(a => (typeof a === 'string' ? a : a.date)));
  }
  function countByDate(workouts) {
    const map = {};
    (workouts || []).forEach(w => { map[w.date] = (map[w.date] || 0) + 1; });
    return map;
  }
  function sortedWorkouts(workouts) {
    return (workouts || []).slice().sort((a, b) =>
      a.date === b.date ? String(a.startedAt || '').localeCompare(String(b.startedAt || '')) : a.date.localeCompare(b.date));
  }

  // ---- Weekly goal, adjusted for away days ----
  // A week with 2 away days and a goal of 3 needs round(3 × 5/7) = 2.
  // A week that is fully away needs 0 and neither extends nor breaks the streak.
  function firstTrainedDate(workouts) {
    let first = null;
    (workouts || []).forEach(w => {
      if (w && w.date && (!first || w.date < first)) first = w.date;
    });
    return first;
  }
  function weekTarget(startStr, goal, away) {
    const set = away instanceof Set ? away : awaySet(away);
    const homeDays = weekDates(startStr).filter(d => !set.has(d)).length;
    if (homeDays === 7) return goal;
    return Math.max(0, Math.round(goal * homeDays / 7));
  }

  function weekSummary(startStr, goal, workouts, away) {
    let set      = away instanceof Set ? away : awaySet(away);
    // The week someone started only counts from their first workout.
    const first = firstTrainedDate(workouts);
    if (first && first > startStr && first <= addDays(startStr, 6)) {
      set = new Set(set);
      weekDates(startStr).filter(d => d < first).forEach(d => set.add(d));
    }
    const counts = countByDate(workouts);
    const dates  = weekDates(startStr);
    const done   = dates.reduce((n, d) => n + (counts[d] || 0), 0);
    const daysWorked = dates.filter(d => counts[d]).length;
    const awayDays   = dates.filter(d => set.has(d) && (!first || d >= first)).length;
    const target     = weekTarget(startStr, goal, set);
    return { start: startStr, done, daysWorked, awayDays, target, hit: target > 0 && daysWorked >= target };
  }

  // Weekly streak: consecutive weeks where the (away-adjusted) goal was met.
  // Counted in training days, so two sessions on one day count once.
  // Fully-away weeks are skipped. The current week only adds to the streak
  // once its goal is met; an unfinished current week never breaks it.
  function weekStreak(today, goal, workouts, away) {
    const set = awaySet(away);
    const sorted = sortedWorkouts(workouts);
    if (!sorted.length) return 0;
    const firstWeek = weekStart(sorted[0].date);
    const thisWeek  = weekStart(today);

    let streak = 0;
    const current = weekSummary(thisWeek, goal, sorted, set);
    if (current.hit) streak++;

    for (let wk = addDays(thisWeek, -7), i = 0; wk >= firstWeek && i < 520; wk = addDays(wk, -7), i++) {
      const s = weekSummary(wk, goal, sorted, set);
      if (s.target === 0) continue;   // whole week away: paused
      if (s.hit) streak++;
      else break;
    }
    return streak;
  }

  function bestWeekStreak(today, goal, workouts, away) {
    const set = awaySet(away);
    const sorted = sortedWorkouts(workouts);
    if (!sorted.length) return 0;
    let best = 0, run = 0;
    const thisWeek = weekStart(today);
    for (let wk = weekStart(sorted[0].date), i = 0; wk <= thisWeek && i < 520; wk = addDays(wk, 7), i++) {
      const s = weekSummary(wk, goal, sorted, set);
      if (s.target === 0) continue;
      if (s.hit) { run++; best = Math.max(best, run); }
      else if (wk !== thisWeek) run = 0;   // current week can't break a run yet
    }
    return best;
  }

  // Home days (not away) since the last workout, not counting today.
  // Last workout yesterday = 0, two days ago = 1, and so on.
  function homeDaysSinceLast(today, workouts, away) {
    const set = awaySet(away);
    const sorted = sortedWorkouts(workouts).filter(w => w.date <= today);
    if (!sorted.length) return null;
    const last = sorted[sorted.length - 1].date;
    let n = 0;
    for (let d = addDays(last, 1); d < today; d = addDays(d, 1)) if (!set.has(d)) n++;
    return n;
  }

  // ---- Personal bests ----
  // Best = heaviest weight (kg) or band used, then most reps in one set on it.
  function better(a, b) { // is a better than b?
    if (!b) return true;
    if ((a.kg || 0) !== (b.kg || 0)) return (a.kg || 0) > (b.kg || 0);
    if (a.band !== b.band) return a.band > b.band;
    return a.reps > b.reps;
  }
  // unitOf(id) (optional) gives the move's current unit; logs in another unit
  // (an older version timed push-ups in seconds) are left out.
  function unitMatches(ex, unitOf) { return !unitOf || (ex.unit || 'reps') === unitOf(ex.id); }
  function personalBests(workouts, unitOf) {
    const bests = {};
    sortedWorkouts(workouts).forEach(w => (w.exercises || []).forEach(ex => (ex.sets || []).forEach(s => {
      if (!(s.reps > 0) || !unitMatches(ex, unitOf)) return;
      const cand = { band: Number(s.band) || 0, kg: Number(s.kg) || 0, reps: Number(s.reps), date: w.date, name: ex.name, unit: ex.unit || 'reps' };
      if (better(cand, bests[ex.id])) bests[ex.id] = cand;
    })));
    return bests;
  }
  // Exercises in `workout` that beat the bests from `previous` workouts.
  function newBests(workout, previous, unitOf) {
    const before = personalBests(previous, unitOf);
    const after  = personalBests([workout], unitOf);
    return Object.entries(after)
      .filter(([id, b]) => before[id] && better(b, before[id]))
      .map(([id, b]) => ({ id, name: b.name, band: b.band, kg: b.kg, reps: b.reps, unit: b.unit, prev: before[id] }));
  }

  // ---- Last time / progression ----
  function lastSetsFor(exerciseId, workouts, beforeDate, unitOf) {
    const sorted = sortedWorkouts(workouts).filter(w => !beforeDate || w.date <= beforeDate);
    for (let i = sorted.length - 1; i >= 0; i--) {
      const ex = (sorted[i].exercises || []).find(e => e.id === exerciseId && unitMatches(e, unitOf));
      if (ex && ex.sets && ex.sets.some(s => s.reps > 0)) return { date: sorted[i].date, sets: ex.sets.filter(s => s.reps > 0) };
    }
    return null;
  }
  // The last `n` sessions of one move (oldest first), with logged sets.
  function lastSessionsFor(exerciseId, workouts, n) {
    const out = [];
    const sorted = sortedWorkouts(workouts);
    for (let i = sorted.length - 1; i >= 0 && out.length < n; i--) {
      const ex = (sorted[i].exercises || []).find(e => e.id === exerciseId);
      if (ex && ex.sets && ex.sets.some(s => s.reps > 0)) out.unshift({ date: sorted[i].date, sets: ex.sets.filter(s => s.reps > 0) });
    }
    return out;
  }
  // Heaviest load in a session (kg, or band level) and the best reps at it.
  function topOf(sets) {
    const kg = Math.max(0, ...sets.map(s => Number(s.kg) || 0));
    const load = kg > 0 ? kg : Math.max(0, ...sets.map(s => Number(s.band) || 0));
    const at = sets.filter(s => (kg > 0 ? Number(s.kg) || 0 : Number(s.band) || 0) === load);
    return { kg: kg > 0, load, reps: Math.max(0, ...at.map(s => Number(s.reps) || 0)) };
  }
  // Double progression, like a trainer runs it: stay on a weight until every
  // set reaches the top of the rep range, then add a little. Most sets short:
  // go back down. Same weight and no more reps for 3 sessions: a stall, so
  // drop about 10% and build back up. In a lighter week: hold the weight.
  // opts: { lighter, legs } (legs: lower-body move, bigger kg steps).
  function progressionTip(exerciseId, workouts, repRange, maxBand, opts) {
    const o = opts || {};
    const last = lastSetsFor(exerciseId, workouts);
    if (!last) return null;
    if (o.lighter) return { kind: 'hold', dir: 'hold', text: 'Lighter week: same weight as last time, fewer sets, and leave 2 to 3 reps in the tank.' };
    const top  = repRange[1];
    // Dumbbells and barbells: add a little weight once every set hits the top.
    const kg = Math.max(...last.sets.map(s => Number(s.kg) || 0));
    const low = repRange[0];
    // Most sets short of the bottom of the range: too heavy, go back down.
    const short = sets => sets.length >= 2 && sets.filter(s => s.reps < low - 1).length * 2 > sets.length;
    // Stall: the last 3 sessions at the same load with no more reps.
    const three = lastSessionsFor(exerciseId, workouts, 3).map(x => topOf(x.sets));
    const stalled = three.length === 3 && three.every(t => t.load === three[0].load && t.load > 0)
      && three[2].reps <= three[0].reps && three[2].reps < top;
    if (kg > 0) {
      const onKg = last.sets.filter(s => (Number(s.kg) || 0) === kg);
      const step = nextKgStep(kg, o.legs);
      if (stalled && kg > step) {
        const back = roundKg(kg * 0.9, kg);
        return { kind: 'kg', dir: 'down', stall: true, kg: back, text: 'Same weight and reps for 3 sessions. Drop to ' + back + ' kg (about 10% lighter) and build back up. Most people pass their old best within 2 to 3 weeks.' };
      }
      if (short(onKg) && kg > step) {
        const back = Math.round((kg - nextKgStep(kg - 0.01, o.legs)) * 10) / 10;
        return { kind: 'kg', dir: 'down', kg: back, text: 'Most sets fell short of ' + low + ' reps at ' + kg + ' kg last time. Try ' + back + ' kg and own the reps.' };
      }
      if (!onKg.every(s => s.reps >= top)) return null;
      const next = Math.round((kg + step) * 10) / 10;
      return { kind: 'kg', dir: 'up', kg: next, text: 'You hit ' + top + '+ reps on every set at ' + kg + ' kg last time. Try ' + next + ' kg and start again at ' + low + ' reps.' };
    }
    const band = Math.max(...last.sets.map(s => Number(s.band) || 0));
    const onBand = last.sets.filter(s => (Number(s.band) || 0) === band);
    if (stalled && band > 1) return { kind: 'band', dir: 'down', stall: true, band: band - 1, text: 'Same band and reps for 3 sessions. Go one band lighter, slow the lowering to 3 seconds, and build back up.' };
    if (band > 1 && short(onBand)) return { kind: 'band', dir: 'down', band: band - 1, text: 'Most sets fell short of ' + low + ' reps last time. Try one band lighter and own the reps.' };
    if (onBand.length && onBand.every(s => s.reps >= top)) {
      if (band < (maxBand || 5)) return { kind: 'band', dir: 'up', band: band + 1, text: 'You hit ' + top + '+ reps on every set last time. Try the next band up and start again at ' + low + ' reps.' };
      return { kind: 'tempo', text: 'Top band and top reps last time. Slow the lowering to 3 seconds to make it harder.' };
    }
    return null;
  }
  // Bodyweight moves: add reps until every set reaches `top`, then the
  // harder version (if there is one).
  function bodyweightTip(exerciseId, workouts, top, harderId, harderName, opts) {
    if (opts && opts.lighter) return null;
    const last = lastSetsFor(exerciseId, workouts);
    if (!last || !top || !harderId || last.sets.length < 2) return null;
    if (!last.sets.every(s => Number(s.reps) >= top)) return null;
    return { kind: 'harder', dir: 'up', id: harderId, text: 'You hit ' + top + '+ reps on every set last time. Ready for ' + harderName + '? Swap it in with ⇄.' };
  }
  function roundKg(x, from) {
    const step = from < 10 ? 0.5 : from < 40 ? 1 : 2.5;
    return Math.max(step, Math.round(x / step) * step);
  }
  // Smaller steps on light weights; bigger on heavy lower-body lifts.
  function nextKgStep(kg, legs) { return legs && kg >= 40 ? 5 : kg < 10 ? 1 : 2.5; }

  // ---- Plan: which routine is next ----
  // The rotation is a list of slots. A slot is either one routine ('upper')
  // or a family ('full', 'circuit') whose variants A, B and C take turns:
  // a family slot picks the variant done longest ago, so moves keep changing.
  // Up to 4 days a week every session is a strength workout (bands, gym or
  // both, from profile.strength). From 5 days on, the extra days become
  // no-equipment HIIT circuits (unless turned off).
  const CIRCUITS = ['circuit_a', 'circuit_b', 'circuit_c', 'hiit_upper'];
  const BAND_FAMILIES = { upper: ['upper'], lower: ['lower'], full: ['full_a', 'full_b', 'full_c'], circuit: CIRCUITS, cardio: ['cardio_home'] };
  const GYM_FAMILIES = {
    upper: ['gym_push', 'gym_pull', 'gym_push_b', 'gym_pull_b'],
    upper1: ['gym_upper_a', 'gym_upper_b'],
    lower: ['gym_legs_a', 'gym_legs_b'],
    full: ['gym_full_a', 'gym_full_b'],
    circuit: CIRCUITS,
    cardio: ['cardio_gym'],
  };
  const FAMILIES = { full: BAND_FAMILIES.full.concat(GYM_FAMILIES.full), circuit: CIRCUITS };
  const SLOT_OF = {};
  [BAND_FAMILIES, GYM_FAMILIES].forEach(f => Object.keys(f).forEach(slot => f[slot].forEach(id => { SLOT_OF[id] = slot === 'upper1' ? 'upper' : slot; })));
  function familyOf(id) {
    if (!id) return null;
    if (SLOT_OF[id]) return SLOT_OF[id];
    if (id.indexOf('full_') === 0) return 'full';
    if (id.indexOf('circuit_') === 0) return 'circuit';
    return id;
  }
  function isGymRoutine(id) { return !!id && id.indexOf('gym_') === 0; }
  // 'band' (default), 'gym' or 'mix'.
  function strengthOf(profile) {
    const s = profile && profile.strength;
    return s === 'gym' || s === 'mix' ? s : 'band';
  }
  // The goal shapes the week: fat loss gets circuits from 3 days a week,
  // strength keeps nearly every day for lifting, staying fit sits between.
  const ROTATIONS = {
    tone: {
      3: ['full', 'circuit', 'full'],
      4: ['upper', 'circuit', 'lower', 'full'],
      5: ['upper', 'circuit', 'lower', 'full', 'circuit'],
      6: ['upper', 'circuit', 'lower', 'circuit', 'full', 'circuit'],
      // Seven days: a second upper day in place of a second full body, so
      // legs get two hard days, not three.
      7: ['upper', 'circuit', 'lower', 'circuit', 'full', 'circuit', 'upper'],
    },
    strength: {
      // Four days: the classic upper/lower split, so no muscle is trained
      // hard two days running.
      4: ['upper', 'lower', 'upper', 'lower'],
      // Five days: full body first, so it follows the rest days and never
      // lands the day after a leg day.
      5: ['full', 'upper', 'lower', 'upper', 'lower'],
      // Six and seven days: full body sits next to an easier day (circuit or
      // cardio) so it never lands the day after a leg day or the day before
      // an upper day.
      6: ['upper', 'lower', 'upper', 'lower', 'circuit', 'full'],
      7: ['upper', 'lower', 'circuit', 'full', 'circuit', 'upper', 'lower'],
    },
  };
  // With two or more circuits in the week, the last one becomes a steady
  // cardio day (walk, run, bike, treadmill), unless turned off.
  function rotationFor(profile) {
    const rot = baseRotation(profile);
    if (profile.cardioDay === false || rot.filter(x => x === 'circuit').length < 2) return rot;
    rot[rot.lastIndexOf('circuit')] = 'cardio';
    return rot;
  }
  function baseRotation(profile) {
    const days = (profile.trainingDays || []).length || 3;
    const circuits = profile.circuits !== false;
    const byGoal = ROTATIONS[profile.goal];
    const pick = byGoal && byGoal[Math.min(days, 7)];
    if (pick) return circuits ? pick.slice() : pick.map(x => x === 'circuit' ? 'full' : x);
    if (days >= 7 && circuits) return ['upper', 'circuit', 'lower', 'circuit', 'full', 'circuit', 'full'];
    // Never two full body days in a row: an easier day sits between them.
    if (days === 6 && circuits) return ['upper', 'lower', 'circuit', 'full', 'circuit', 'full'];
    if (days === 5 && circuits) return ['full', 'upper', 'lower', 'circuit', 'full'];
    // Four days without circuits: upper/lower twice, so no muscle is
    // trained hard two days running.
    return days >= 4 ? ['upper', 'lower', 'upper', 'lower'] : ['full'];
  }

  // ---- Training program: phase, sets, reps and moves ----
  // Workouts that count toward the program: any with at least one logged set.
  function trainedCount(workouts) {
    return (workouts || []).filter(w => (w.exercises || []).some(e => (e.sets || []).some(s => Number(s.reps) > 0))).length;
  }
  function progressCount(workouts) {
    return (workouts || []).filter(w => (w.exercises || []).some(e => (e.sets || []).some(s => Number(s.reps) > 0)))
      .reduce((n, w) => n + (w.feel === 'tough' ? 0.5 : 1), 0);
  }
  // Where someone is in their program. `data` is WorkoutData.
  // `opts.weight` is their latest weigh-in in kg, if any.
  function programFor(profile, workouts, data, opts) {
    const level = data.PHASE_AFTER[profile.level] ? profile.level : 'returning';
    const goal = data.PRESCRIPTION[profile.goal] ? profile.goal : 'tone';
    const after = data.PHASE_AFTER[level];
    // Moving on is earned: a workout rated Tough counts as half, so someone
    // who finds the sessions hard stays in a phase longer.
    const n = Math.floor(progressCount(workouts));
    let phase = 'perform', next = null;
    if (n < after.foundation) { phase = 'foundation'; next = { phase: 'build', left: after.foundation - n, at: after.foundation }; }
    else if (n < after.build) { phase = 'build'; next = { phase: 'perform', left: after.build - n, at: after.build }; }
    const start = phase === 'foundation' ? 0 : phase === 'build' ? after.foundation : after.build;
    const base = data.PRESCRIPTION[goal][phase];
    const out = Object.assign({ phase, goal, level, done: n, start, next, circuitLevel: data.PHASES[phase].circuit, moves: data.PHASES[phase].moves }, base);
    out.reps = base.reps.slice();
    out.restMain = base.restMain || base.rest;
    out.notes = [];
    out.hintShift = 0;
    out.easier = false;
    out.lowImpact = false;

    // How the last workouts felt: lighter after a tough one, harder after an easy one.
    const f = lastFeel(workouts);
    out.feel = f.feel; out.feelStreak = f.streak;
    const steps = ['new', 'returning', 'regular'];
    let ci = steps.indexOf(out.circuitLevel);
    if (f.feel === 'tough') {
      out.reps = [Math.max(5, out.reps[0] - 2), Math.max(6, out.reps[1] - 2)];
      out.accessorySets = Math.max(2, out.accessorySets - 1);
      out.rest += 15;
      out.restMain += 15;
      out.hintShift = -1;
      ci = Math.max(0, ci - 1);
      if (f.streak >= 2) {
        out.easier = true;
        out.sets = Math.max(2, out.sets - 1);
        out.notes.push('Your last two sessions felt tough, so today uses easier versions and fewer sets.');
      } else out.notes.push('Last session felt tough, so today is a little lighter with more rest.');
    } else if (f.feel === 'easy') {
      out.reps = [out.reps[0] + 2, out.reps[1] + 2];
      out.rest = Math.max(45, out.rest - 10);
      out.hintShift = 1;
      ci = Math.min(2, ci + 1);
      if (f.streak >= 2) {
        out.sets = Math.min(5, out.sets + 1);
        out.notes.push('Your last two sessions felt easy, so you get an extra set on the main moves.');
      } else out.notes.push('Last session felt easy, so aim for a few more reps with less rest.');
    }

    // Body: jump-free moves for anyone carrying extra weight or 55+,
    // and easier moves with more rest when that needs more care.
    const b = bodyCare(profile, opts && opts.weight);
    out.bmi = b.bmi; out.care = b.care;
    if (b.care) {
      out.lowImpact = true;
      ci = Math.min(ci, b.care === 'gentle' ? 0 : 1);
      if (b.care === 'gentle') {
        out.easier = true;
        out.hintShift = Math.min(out.hintShift, 0);
        out.notes.push('Jump-free, easier moves with longer rest to protect your joints. We build up from here.');
      } else out.notes.push('Jump-free moves to go easy on your knees and ankles.');
    }
    // Health check: a yes keeps moves easy and jump-free until a doctor
    // clears training. Sore areas swap the moves that load them.
    const hq = (profile && profile.health) || {};
    const flags = (hq.flags || []).filter(x => x !== 'joint');
    out.healthFlags = (hq.flags || []).slice();
    out.healthHold = !!(flags.length && !hq.cleared);
    if (out.healthHold) {
      out.lowImpact = true;
      out.easier = true;
      out.hintShift = Math.min(out.hintShift, 0);
      ci = 0;
      out.notes.push('Easy, jump-free moves for now because of your health check. Once a doctor says you can train harder, turn on "A doctor says I can exercise" in Settings, You.');
    }
    const areas = data.SORE_AREAS || {};
    out.sore = ((profile && profile.sore) || []).filter(a => areas[a]);
    if (out.sore.includes('knees')) out.lowImpact = true;
    if (out.sore.length) {
      const names = out.sore.map(a => areas[a].name.toLowerCase());
      out.notes.push('Moves that load your ' + joinNames(names) + ' are swapped for safer ones.');
    }
    // Longer rests for the body you bring: new to training (first phase),
    // 55+ or carrying extra weight, more again from 65+ or a higher BMI, and
    // at least 30s more after a yes on the health check. Capped so a session
    // doesn't drag: up to 45s extra, 2 min 15s on small moves, 3 min on big lifts.
    let extra = (b.care === 'gentle' ? 30 : b.care === 'low' ? 15 : 0) + (level === 'new' && phase === 'foundation' ? 15 : 0);
    if (out.healthHold) extra = Math.max(extra, 30);
    extra = Math.min(45, extra);
    out.restExtra = extra;
    if (extra) {
      out.rest = Math.min(135, out.rest + extra);
      out.restMain = Math.min(180, out.restMain + extra);
      const why = [level === 'new' && phase === 'foundation' ? 'being new to training' : null,
        b.care ? (b.age && b.age >= 55 ? 'your age' : 'your body weight') : null,
        out.healthHold ? 'your health check' : null].filter(Boolean);
      out.notes.push(`Rests are ${extra}s longer because of ${joinNames(why)}.`);
    }
    out.circuitLevel = steps[ci];
    out.bodyStd = b.std; out.bmiCategory = b.category; out.waist = b.waist; out.waistRisk = b.waistRisk;

    // Training block and lighter weeks (only when today's date is known).
    const o = opts || {};
    const blk = o.today ? blockInfo(o.today, workouts) : null;
    out.block = blk;
    // Weekly sets per muscle, topped up where a muscle falls short.
    out.setBonus = {};
    if (data.detailOf && data.getRoutine) {
      const vol = weeklyVolume(profile, out, data, blk ? blk.block : 0);
      out.volume = vol;
      out.setBonus = vol.bonus;
    }
    if (blk && blk.lighter) {
      const f = (data.BLOCK && data.BLOCK.lighterSets) || 0.5;
      out.lighter = true;
      out.sets = Math.max(1, Math.ceil(out.sets * f));
      out.accessorySets = Math.max(1, Math.ceil(out.accessorySets * f));
      out.setBonus = {};
      out.hintShift = Math.min(out.hintShift, 0);
      out.notes = out.notes.filter(n => !/extra set/.test(n));
      out.notes.unshift(blk.why === 'planned'
        ? `Lighter week, the last of block ${blk.block + 1}: half the sets at the same weights so your body catches up. Block ${blk.block + 2} starts next week.`
        : blk.why === 'tough'
          ? 'Two tough sessions in a row, so this week is lighter: half the sets at the same weights.'
          : 'Your reps dropped on several lifts this week, so this week is lighter: half the sets at the same weights.');
    }
    out.cardio = cardioPlan(out, profile, o);
    return out;
  }
  // Cardio, planned by the week. WHO and ACSM advise 150 to 300 minutes a
  // week of moderate cardio; about 225 or more helps meaningful weight loss.
  // The week's cardio day, circuits and daily steps count first; the
  // finisher after strength days fills what's left, up to 10 minutes in
  // Foundation, 15 in Build and 20 in Perform. Weigh-ins are checked for the
  // rate of loss: a stall or a very fast drop is usually about food.
  function stepMinutes(steps, today, C) {
    if (!Array.isArray(steps) || !today) return { perDay: 0, days: 0 };
    const from = addDays(today, -7);
    const logged = steps.filter(x => x && x.date > from && x.date <= today && Number(x.steps) > 0);
    if (logged.length < 3) return { perDay: 0, days: logged.length };
    const avg = logged.reduce((n, x) => n + Number(x.steps), 0) / logged.length;
    return { perDay: Math.min(90, Math.max(0, Math.round((avg - C.stepsBase) / C.stepsPerMin))), days: logged.length, avg: Math.round(avg) };
  }
  function weightRate(weights, today) {
    if (!Array.isArray(weights) || !today) return null;
    const from = addDays(today, -28);
    const list = weights.filter(w => w && w.date >= from && w.date <= today && Number(w.kg) > 0).sort((a, b) => a.date < b.date ? -1 : 1);
    if (list.length < 3) return null;
    const days = daysBetween(list[0].date, list[list.length - 1].date);
    if (days < 14) return null;
    const first = Number(list[0].kg), last = Number(list[list.length - 1].kg);
    return Math.round((first - last) / first * 100 / (days / 7) * 100) / 100; // % of body weight lost per week
  }
  function cardioPlan(prog, profile, opts) {
    const C = { health: 150, lose: 225, gain: 60, stepsBase: 5000, stepsPerMin: 100 };
    const now = Number(opts.weight) || null, goalKg = Number(opts.goalKg) || null;
    let aim = 'none', gap = 0;
    if (now && goalKg) {
      gap = Math.round((now - goalKg) * 10) / 10;
      aim = gap > 0.5 ? 'lose' : gap < -0.5 ? 'gain' : 'keep';
    }
    let target = aim === 'lose' ? (gap >= 3 ? C.lose : C.health) : aim === 'gain' ? C.gain : C.health;
    if (prog.phase === 'foundation') target = Math.min(target, C.health);
    if (prog.waistRisk && target < C.health) target = C.health;
    const rot = rotationFor(profile);
    const strengthDays = rot.filter(x => x !== 'circuit' && x !== 'cardio').length;
    const circuits = rot.filter(x => x === 'circuit').length;
    const cardioDays = rot.filter(x => x === 'cardio').length;
    let session = { foundation: 20, build: 30, perform: 40 }[prog.phase] || 20;
    if (aim === 'gain') session = Math.min(session, 20);
    if (prog.feel === 'tough') session = Math.max(15, session - 10);
    else if (prog.feel === 'easy' && aim !== 'gain') session = Math.min(50, session + 5);
    if (prog.care === 'gentle' || prog.healthHold) session = Math.min(session, 30);
    const st = stepMinutes(opts.steps, opts.today, C);
    const planned = cardioDays * session + circuits * 20 + st.perDay * 7;
    const left = Math.max(0, target - planned);
    const cap = { foundation: 10, build: 15, perform: 20 }[prog.phase] || 10;
    let finisher = aim === 'gain' || !strengthDays ? 0 : Math.min(cap, Math.ceil(left / strengthDays / 5) * 5);
    if (profile.goal === 'strength' && aim !== 'lose') finisher = Math.min(finisher, 5);
    if (prog.feel === 'tough' && finisher) finisher = Math.max(5, finisher - 5);
    else if (prog.feel === 'easy' && finisher) finisher = Math.min(cap + 5, finisher + 5);
    if (prog.care === 'gentle') finisher = Math.min(finisher, 15);
    if (prog.healthHold) finisher = Math.min(finisher, 10);
    const week = planned + finisher * strengthDays;
    const short = Math.max(0, target - week);
    // Steps that would cover the rest, as a daily number (rounded to 500).
    const stepsNeeded = short > 0 ? Math.ceil((C.stepsBase + (st.perDay + short / 7) * C.stepsPerMin) / 500) * 500 : 0;
    const parts = [];
    if (cardioDays) parts.push(`a ${session}-minute cardio day`);
    if (circuits) parts.push(`${circuits} circuit${circuits > 1 ? 's' : ''}`);
    if (st.perDay) parts.push(`your steps (about ${st.perDay} minutes of walking a day)`);
    let why = aim === 'lose' ? `${gap} kg to your goal, so the aim is ${target} minutes of cardio a week.`
      : aim === 'gain' ? 'You want to gain weight, so cardio stays light and strength comes first.'
      : `The aim is ${target} minutes of cardio a week for your heart and health.`;
    if (aim !== 'gain') {
      if (parts.length) why += ` ${parts.join(', ').replace(/^./, c => c.toUpperCase())} cover about ${planned}.`;
      if (finisher) why += ` Strength days end with ${finisher} minutes to close the gap.`;
      else if (!short) why += ' That already covers it, so no finisher is needed.';
      if (short && stepsNeeded) why += ` Walking about ${stepsNeeded.toLocaleString('en-IN')} steps a day covers the rest.`;
    }
    // Rate of loss from weigh-ins over the last 2 to 4 weeks.
    const rate = aim === 'lose' ? weightRate(opts.weights, opts.today) : null;
    const stalled = rate != null && rate < 0.25;
    const fast = rate != null && rate > 1;
    const foodNote = stalled ? 'Your weight has barely moved for 2 weeks or more. That is usually about food, not exercise: check portions and aim for protein at every meal before adding more cardio.'
      : fast ? 'You are losing more than 1% of your body weight a week. Eat a little more, mostly protein, so you keep your muscle. Your weights stay where they are.'
      : '';
    return { finisher, session, aim, gap, target, planned, week, stepsNeeded, stepMinutes: st.perDay, rate, stalled, fast, foodNote, lowImpact: !!prog.lowImpact, why };
  }
  // Which cardio move to do: the option done longest ago, at the gym or at
  // home, and jump-free when the body needs it.
  function cardioPick(where, prog, workouts, data) {
    const sore = (prog && prog.sore) || [];
    const all = data.cardioOptions(where, prog && prog.lowImpact);
    const safe = all.filter(id => !sore.some(a => data.loads && data.loads(id, a)));
    const opts = safe.length ? safe : all;
    const lastDone = {};
    sortedWorkouts(workouts).forEach(w => (w.exercises || []).forEach(e => { if (opts.includes(e.id)) lastDone[e.id] = w.date; }));
    return opts.slice().sort((a, b) => (lastDone[a] || '') < (lastDone[b] || '') ? -1 : (lastDone[a] || '') > (lastDone[b] || '') ? 1 : 0)[0] || opts[0];
  }
  // The feel of the last trained workout, and whether the one before matched it.
  function lastFeel(workouts) {
    const done = sortedWorkouts(workouts).filter(w => (w.exercises || []).some(e => (e.sets || []).some(s => Number(s.reps) > 0)));
    const a = done[done.length - 1], b = done[done.length - 2];
    const feel = a && (a.feel === 'tough' || a.feel === 'easy') ? a.feel : null;
    return { feel, streak: feel ? (b && b.feel === feel ? 2 : 1) : 0 };
  }
  // BMI from height (cm) and weight (kg), judged by Asian Indian cut-offs
  // (default) or global WHO ones (profile.bodyStd 'global'). 'low' means
  // jump-free moves: BMI 27.5+ (Asian) or 30+ (global), or age 55+.
  // 'gentle' adds easier moves and more rest: BMI 32.5+ / 35+, or age 65+.
  // Waist size (cm) with sex flags belly fat: 90/80 cm (Asian), 102/88.
  function bodyCare(profile, weight) {
    const std = profile && profile.bodyStd === 'global' ? 'global' : 'asian';
    const S = std === 'global' ? { over: 25, obese: 30, low: 30, gentle: 35, waist: { m: 102, f: 88 } }
      : { over: 23, obese: 25, low: 27.5, gentle: 32.5, waist: { m: 90, f: 80 } };
    const h = Number(profile && profile.height), w = Number(weight), a = Number(profile && profile.age);
    const bmi = h >= 120 && h <= 230 && w >= 30 && w <= 300 ? Math.round(w / Math.pow(h / 100, 2) * 10) / 10 : null;
    const age = a >= 13 && a <= 100 ? a : null;
    let care = null;
    if ((bmi && bmi >= S.gentle) || (age && age >= 65)) care = 'gentle';
    else if ((bmi && bmi >= S.low) || (age && age >= 55)) care = 'low';
    const category = bmi == null ? null : bmi < 18.5 ? 'under' : bmi < S.over ? 'normal' : bmi < S.obese ? 'over' : 'obese';
    const wc = Number(profile && profile.waist);
    const waist = wc >= 50 && wc <= 200 ? wc : null;
    const sex = profile && (profile.sex === 'f' || profile.sex === 'm') ? profile.sex : null;
    const waistRisk = waist && sex ? waist >= S.waist[sex] : null;
    return { bmi, age, care, category, waist, waistRisk, waistLimit: sex ? S.waist[sex] : null, std };
  }
  // The moves for a routine in someone's current phase: easier versions in
  // Foundation (or after tough sessions), jump-free versions when the body
  // needs it, and fewer moves until Perform. A routine with its own set
  // count (Quick 10) keeps its length.
  function programMoves(routine, prog, data) {
    if (!routine) return [];
    // Easier versions in Foundation only for people new to training; people
    // getting back into it already know the moves, so they get full versions
    // with fewer sets.
    const easier = (prog.phase === 'foundation' && prog.level === 'new') || prog.easier;
    const out = [];
    routine.exercises.forEach(id => {
      let e = id;
      if (prog.lowImpact && data.LOW_IMPACT) e = data.LOW_IMPACT[e] || e;
      if (easier) e = (routine.easier && routine.easier[id]) || data.EASIER[e] || e;
      if (prog.sore && prog.sore.length && data.safeMove) e = data.safeMove(e, prog.sore);
      if (!out.includes(e)) out.push(e);
    });
    let ids = out;
    if (!routine.sets && ids.length > prog.moves) ids = ids.slice(0, prog.moves);
    // Keep a strength session to about an hour of lifting: longer rests (age,
    // care, health check) trim the last single-muscle moves first, never
    // below 4 moves.
    if (!routine.sets && routine.type !== 'circuit' && routine.type !== 'cardio' && prog.rest) {
      const est = list => list.reduce((t, id, i) => {
        const sets = i < 2 ? prog.sets : Math.min(prog.sets, prog.accessorySets || prog.sets);
        const rest = data.isCompound && data.isCompound(id) && prog.restMain ? prog.restMain : prog.rest;
        return t + sets * 40 + (sets - 1) * rest + 60;
      }, 0);
      // The whole session, cardio finisher included, stays near an hour
      // (50 minutes on care days or with a health-check yes).
      const fin = (prog.cardio && prog.cardio.finisher) || 0;
      const cap = Math.max(30, (prog.care || prog.healthHold ? 50 : 65) - fin) * 60;
      while (ids.length > 4 && est(ids) > cap) {
        let k = -1;
        for (let i = ids.length - 1; i >= 2; i--) if (!(data.isCompound && data.isCompound(ids[i]))) { k = i; break; }
        if (k < 0) k = ids.length - 1;
        ids = ids.slice(0, k).concat(ids.slice(k + 1));
      }
    }
    return ids;
  }
  // No move two days running: a move (or another version of it) done the day
  // before, or earlier the same day, is swapped for another move for the same
  // muscle with the same kit and unit, not done recently and sparing any
  // sore areas. Kept when nothing else fits. Cardio days are left alone.
  function freshMoves(ids, date, workouts, data, prog) {
    if (!ids || !ids.length || !date || !data || !data.variationsOf) return ids || [];
    const prev = addDays(date, -1);
    const seenKeys = new Set(), seenIds = new Set(), seenMuscles = new Set(), muscleHits = {};
    trainedIn(sortedWorkouts(workouts).filter(w => w.date === prev || w.date === date)).forEach(w => (w.exercises || []).forEach(e => {
      if (!(e.sets || []).some(x => Number(x.reps) > 0)) return;
      moveKeys(e.id, data).forEach(k => seenKeys.add(k));
      seenIds.add(e.id);
      if (data.EASIER && data.EASIER[e.id]) seenIds.add(data.EASIER[e.id]);
      if (data.LOW_IMPACT && data.LOW_IMPACT[e.id]) seenIds.add(data.LOW_IMPACT[e.id]);
      seenMuscles.add(data.detailOf(e.id));
      const dm = data.detailOf(e.id) === 'glutes' ? 'legs' : data.detailOf(e.id);
      muscleHits[dm] = (muscleHits[dm] || 0) + 1;
    }));
    if (!seenKeys.size) return ids;
    const sore = (prog && prog.sore) || [];
    const used = new Set(ids);
    // A repeat is the same move (or its easier version), or another version
    // of a big lift (squat, lunge, hinge, push-up, press, row, pulldown).
    // A different single-muscle move (another curl) is fine.
    const repeats = id => seenIds.has(id) || (data.isCompound && data.isCompound(id) && moveKeys(id, data).some(k => k.startsWith('pattern:') && seenKeys.has(k)));
    const okFor = (v, id) => v !== id && !used.has(v) && data.styleOf(v) === data.styleOf(id)
      && (!data.unitOf || data.unitOf(v) === data.unitOf(id))
      && !repeats(v)
      && !sore.some(a => data.loads && data.loads(v, a))
      && !(prog && prog.lowImpact && data.LOW_IMPACT && data.LOW_IMPACT[v])
      && (data.getExercise(v) || {}).kind !== 'cardio' && (data.getExercise(v) || {}).kind !== 'prep';
    const out = [];
    ids.forEach(id => {
      const e = data.getExercise(id);
      if (!e || e.kind === 'cardio' || !repeats(id)) { out.push(id); return; }
      // 1. Another move for the same muscle that isn't a repeat, unless that
      // muscle was worked hard (2 or more moves) yesterday: then it rests.
      const dm = data.detailOf(id) === 'glutes' ? 'legs' : data.detailOf(id);
      let alt = (muscleHits[dm] || 0) >= 2 ? null
        : data.variationsOf(id).find(v => okFor(v, id) && !moveKeys(v, data).some(k => seenKeys.has(k)))
        || data.variationsOf(id).find(v => okFor(v, id));
      // 2. A move for a muscle that rested yesterday, same kit.
      if (!alt) alt = (data.EXERCISES || []).map(x => x.id).find(v => okFor(v, id) && !seenMuscles.has(data.detailOf(v))
        && (data.detailOf(v) !== 'cardio' || e.kind === 'bodyweight'));
      if (alt) { used.add(alt); out.push(alt); }
      // 3. Nothing fits: leave it out today (as long as 3 moves stay).
      else out.push(null);
    });
    const kept = out.filter(Boolean);
    if (kept.length >= Math.min(3, ids.length)) return kept;
    return out.map((v, i) => v || ids[i]);
  }
  // Supersets: two moves for opposite muscles done back to back, then one
  // rest. Research (Zhang et al. 2025 meta-analysis, 19 studies) finds the
  // same strength and muscle gains as straight sets in a shorter session,
  // with more reps for opposite-muscle pairs, but they feel harder and
  // same-muscle pairs cut volume. So: opposite muscles only, from the second
  // phase (or for people already training), never on care days, after a
  // Tough session or for heavy barbell lifts, and main lifts stay straight
  // for strength goals.
  const SS_PAIRS = new Set(['back|chest', 'biceps|triceps', 'back|shoulders', 'biceps|shoulders', 'core|legs', 'core|glutes', 'biceps|chest', 'back|triceps', 'chest|core', 'back|core',
    // Calves don't compete with anything, so they pair with any other muscle
    // (this gives leg days a superset too).
    'calves|legs', 'calves|glutes', 'calves|chest', 'back|calves', 'calves|shoulders', 'calves|core', 'biceps|calves', 'calves|triceps']);
  const CALF_MOVES = new Set(['calf_raise', 'db_calf_raise']);
  function ssMuscle(id, data) { return CALF_MOVES.has(id) ? 'calves' : data.detailOf(id); }
  function supersetOk(profile, prog) {
    if (profile && profile.supersets === false) return { on: false, why: 'off' };
    if (prog.healthHold || prog.care === 'gentle') return { on: false, why: 'care' };
    if (prog.feel === 'tough') return { on: false, why: 'tough' };
    if (prog.phase === 'foundation' && prog.level !== 'regular') return { on: false, why: 'foundation' };
    return { on: true };
  }
  function supersetPlan(ids, prog, data, profile) {
    const out = { order: ids.slice(), groups: ids.map(() => null), pairs: [] };
    const ok = supersetOk(profile, prog);
    out.why = ok.why || null;
    if (!ok.on) return out;
    const eligible = (id, i) => {
      const e = data.getExercise(id);
      if (!e || e.kind === 'cardio' || e.unit === 'sec' || e.equip === 'barbell') return false;
      if (prog.goal === 'strength' && i < 2) return false;
      return true;
    };
    const used = new Set();
    const pairs = [];
    ids.forEach((a, i) => {
      if (used.has(i) || !eligible(a, i)) return;
      for (let j = i + 1; j < ids.length; j++) {
        if (used.has(j) || !eligible(ids[j], j)) continue;
        const ma = ssMuscle(a, data), mb = ssMuscle(ids[j], data);
        const key = [ma, mb].sort().join('|');
        // Rear-delt and other pulling moves count as back work: the two moves
        // must also sit on different sides (push, pull, legs, core), except
        // calves, which pair with anything.
        const sides = ma === 'calves' || mb === 'calves' || data.muscleOf(a) !== data.muscleOf(ids[j]);
        if (SS_PAIRS.has(key) && sides) { used.add(i); used.add(j); pairs.push([i, j]); break; }
      }
    });
    if (!pairs.length) return out;
    const order = [], groups = [];
    const partner = {};
    pairs.forEach(([i, j], k) => { partner[i] = { j, g: String.fromCharCode(65 + k) }; partner[j] = { skip: true }; });
    ids.forEach((id, i) => {
      if (partner[i] && partner[i].skip) return;
      order.push(id); groups.push(partner[i] ? partner[i].g : null);
      if (partner[i]) { order.push(ids[partner[i].j]); groups.push(partner[i].g); }
    });
    out.order = order; out.groups = groups;
    out.pairs = pairs.map(([i, j]) => [ids[i], ids[j]]);
    return out;
  }
  // Drop sets: straight after the last set of one move, take about 25% off
  // the weight (or one band lighter) and do as many good reps as you can,
  // with no rest. A 2023 meta-analysis (Coleman et al., 5 studies) found the
  // same muscle gain as straight sets in about half to a third of the time,
  // mostly in trained young adults, with drops of 10 to 30% (20% most often)
  // and machines or dumbbells as the safer choice. So: one isolation move a
  // session, from the second phase (or for people already training), for
  // building strength or toning, never on care days, health holds, after a
  // Tough session, in a lighter week, with barbells or for anyone 55+.
  function dropOk(profile, prog) {
    if (profile && profile.dropSets === false) return { on: false, why: 'off' };
    if (prog.healthHold || prog.care) return { on: false, why: 'care' };
    if (prog.feel === 'tough') return { on: false, why: 'tough' };
    if (prog.lighter) return { on: false, why: 'lighter' };
    if (prog.phase === 'foundation' && prog.level !== 'regular') return { on: false, why: 'foundation' };
    if (prog.goal === 'active') return { on: false, why: 'goal' };
    const age = Number(profile && profile.age);
    if (age >= 55) return { on: false, why: 'care' };
    return { on: true };
  }
  // The move that gets the drop set: the last isolation move with weights
  // (not a barbell) or a band, outside any superset. For bands it needs a
  // lighter band you own.
  function dropPick(ids, groups, prog, data, profile) {
    const ok = dropOk(profile, prog);
    if (!ok.on) return { id: null, why: ok.why };
    const bands = ((profile && profile.bands) || []).map(Number);
    for (let i = ids.length - 1; i >= 0; i--) {
      const id = ids[i], e = data.getExercise(id);
      if (!e || (groups && groups[i])) continue;
      const machine = e.equip === 'machine' || e.equip === 'cable';
      // Big free-weight lifts stay straight; machines and cables are stable
      // enough for a drop even on a big lift (leg press, pulldown).
      if (data.isCompound(id) && !machine) continue;
      if (e.kind === 'weights' && e.equip !== 'barbell') return { id, kind: 'kg' };
      if (!e.kind && bands.length > 1) return { id, kind: 'band' };
    }
    return { id: null, why: 'none' };
  }
  // About 25% off, rounded down to a weight you can pick up.
  function dropKg(kg, equip) {
    const k = Number(kg);
    if (!(k > 0)) return null;
    const step = equip === 'cable' || equip === 'machine' ? 2.5 : k <= 12 ? 1 : 2;
    const v = Math.floor((k * 0.75) / step) * step;
    return Math.max(step, Math.min(k - step, v));
  }
  function dropBand(band, owned) {
    const lighter = (owned || []).map(Number).filter(b => b < Number(band)).sort((a, b) => b - a);
    return lighter.length ? lighter[0] : null;
  }
  // Sets for the move at position `i`: the first two get the full count.
  // Weekly volume can add a set to a muscle that falls short (up to 4 sets).
  function programSets(routine, prog, i, id, data) {
    if (routine && routine.sets) return routine.sets;
    const base = i < 2 ? prog.sets : Math.min(prog.sets, prog.accessorySets);
    const k = id && data && prog.setBonus ? volKey(id, data) : null;
    const extra = k ? prog.setBonus[k] || 0 : 0;
    if (extra < 0) return Math.max(Math.min(2, base), base + extra);
    return extra ? Math.max(base, Math.min(4, base + extra)) : base;
  }
  // Rest between sets: longer on the big lifts.
  function restFor(id, prog, data) {
    return data && data.isCompound && data.isCompound(id) && prog.restMain ? prog.restMain : prog.rest;
  }
  // Number of circuit sessions in a normal week of this plan.
  function circuitsPerWeek(profile) {
    return rotationFor(profile).filter(x => x === 'circuit').length;
  }
  // The variant of a family done longest ago (never done counts as oldest).
  function leastRecent(family, sorted) {
    return leastRecentIn(FAMILIES[family], sorted, family);
  }
  function leastRecentIn(members, sorted, fallback) {
    if (!members || !members.length) return fallback;
    const lastIdx = {};
    sorted.forEach((w, i) => { if (members.includes(w.routineId)) lastIdx[w.routineId] = i; });
    let best = members[0], bestIdx = Infinity;
    members.forEach(id => {
      const i = id in lastIdx ? lastIdx[id] : -1;
      if (bestIdx === Infinity || i < bestIdx) { best = id; bestIdx = i; }
    });
    return best;
  }
  // Index of the next slot in the rotation, from the plan workouts done so far.
  function nextSlotIndex(rot, sorted) {
    const fams = sorted.map(w => familyOf(w.routineId)).filter(f => rot.includes(f));
    if (!fams.length) return 0;
    const n = rot.length;
    // A slot can appear more than once in the list: look further back in
    // history until only one place in the list fits what was done.
    let cands = rot.map((f, i) => i).filter(i => rot[i] === fams[fams.length - 1]);
    for (let k = 1; cands.length > 1 && k < fams.length && k < n; k++) {
      const want = fams[fams.length - 1 - k];
      const next = cands.filter(i => rot[(i - k + n * k) % n] === want);
      if (!next.length) break;
      cands = next;
    }
    const idx = cands.length ? cands[0] : 0;
    return (idx + 1) % rot.length;
  }
  // The routine for one slot of the plan. 'mix' takes turns: if the last
  // workout in this slot was at the gym, this one uses bands, and back again.
  // Main lifts stay the same for a whole training block: each block uses one
  // or two of a slot's variants (A and B, then C and A, and so on), so the
  // same lifts come back each week and can progress. A two-variant family
  // (leg day A and B) keeps both. Circuits keep rotating.
  function blockWindow(members, block, slot) {
    if (!members || members.length <= 1 || slot === 'circuit' || slot === 'cardio') return members;
    const n = members.length, w = n >= 3 ? 2 : n, start = ((block || 0) * w) % n;
    return Array.from({ length: w }, (_, k) => members[(start + k) % n]);
  }
  function pickForSlot(slot, sorted, profile, block) {
    const strength = strengthOf(profile);
    let fams = strength === 'gym' ? GYM_FAMILIES : BAND_FAMILIES;
    if (strength === 'mix' && slot !== 'circuit') {
      let last = null;
      for (let i = sorted.length - 1; i >= 0; i--) if (familyOf(sorted[i].routineId) === slot) { last = sorted[i].routineId; break; }
      fams = last && !isGymRoutine(last) ? GYM_FAMILIES : (last ? BAND_FAMILIES : BAND_FAMILIES);
    }
    // Gym push and pull days only work when the week has two upper days;
    // with one, it's a balanced upper day so the back isn't skipped.
    let members = fams[slot];
    if (fams === GYM_FAMILIES && slot === 'upper' && rotationFor(profile).filter(x => x === 'upper').length < 2) members = GYM_FAMILIES.upper1;
    return leastRecentIn(blockWindow(members, block, slot), sorted, slot);
  }
  function nextRoutineId(profile, workouts, date, away) {
    const rot = rotationFor(profile);
    const sorted = sortedWorkouts(workouts);
    const block = date ? blockInfo(date, sorted).block : 0;
    const sw = date ? shortWeek(profile, sorted, date, away) : null;
    if (sw) return pickForSlot(sw.slots[0], sorted, profile, block);
    return pickForSlot(rot[nextSlotIndex(rot, sorted)], sorted, profile, block);
  }
  // A short week: missed or away days leave fewer training days this week
  // (Monday to Sunday) than planned. The days left are planned as their own
  // smaller week (the plan for that many days), minus what was already done
  // this week, so strength days come first and a cardio day or extra circuit
  // is what drops out. Returns null for a normal week.
  function shortWeek(profile, workouts, date, away) {
    const days = (profile && profile.trainingDays) || [];
    if (days.length < 2) return null;
    const set = awaySet(away);
    const ws = weekStart(date);
    const done = trainedIn(sortedWorkouts(workouts)).filter(w => w.date >= ws && w.date < date);
    const doneDates = new Set(done.map(w => w.date));
    const left = weekDates(ws).filter(d => d >= date && days.includes(dayOfWeek(d)) && !set.has(d)).length;
    const n = doneDates.size + left;
    if (!left || n >= days.length) return null;
    const small = rotationFor(Object.assign({}, profile, { trainingDays: days.slice(0, Math.max(1, n)) }));
    const slots = small.slice();
    done.forEach(w => { const i = slots.indexOf(familyOf(w.routineId)); if (i >= 0) slots.splice(i, 1); });
    if (!slots.length) return null;
    const full = rotationFor(profile);
    const dropped = full.filter(f => !small.includes(f));
    return { n, planned: days.length, left, slots, small, dropped: Array.from(new Set(dropped)) };
  }

  // ---- Training blocks: 4 weeks building, then a lighter week ----
  // Weeks count from the first trained week. A week with no training counts
  // only when it falls on the lighter week (resting is a lighter week).
  // A lighter week also comes early after two Tough ratings in a row, or
  // when reps drop on 2 or more lifts within a week, and the planned one is
  // skipped if an early one came in the last 2 weeks.
  const BLOCK_WEEKS = 5;
  function blockInfo(date, workouts) {
    const done = trainedIn(sortedWorkouts(workouts)).filter(w => w.date <= date);
    const thisWeek = weekStart(date);
    let idx = 0;
    if (done.length) {
      const trainedWeeks = new Set(done.map(w => weekStart(w.date)));
      for (let ws = weekStart(done[0].date), i = 0; ws < thisWeek && i < 520; ws = addDays(ws, 7), i++) {
        if (trainedWeeks.has(ws) || idx % BLOCK_WEEKS === BLOCK_WEEKS - 1) idx++;
      }
    }
    const block = Math.floor(idx / BLOCK_WEEKS), week = idx % BLOCK_WEEKS + 1;
    // Two Tough ratings in a row bring a lighter week, but only once in four
    // weeks: someone who keeps rating Tough gets easier moves and fewer sets
    // from the feel rules instead of living in lighter weeks.
    const pairs = [];
    for (let i = 1; i < done.length; i++) if (done[i].feel === 'tough' && done[i - 1].feel === 'tough') pairs.push(done[i].date);
    let toughAt = null;
    for (let k = pairs.length - 1; k >= 0; k--) {
      const d = pairs[k];
      // The first pair of a run starts the lighter week; later pairs within
      // 28 days of it don't start another.
      let first = d;
      for (let j = k - 1; j >= 0 && daysBetween(pairs[j], first) <= 28; j--) first = pairs[j];
      toughAt = first;
      break;
    }
    const fallAt = fallingLiftsAt(done, date);
    const since = d => d ? daysBetween(d, date) : Infinity;
    let lighter = false, why = null, until = null;
    if (since(toughAt) <= 6) { lighter = true; why = 'tough'; until = addDays(toughAt, 7); }
    else if (since(fallAt) <= 6) { lighter = true; why = 'falling'; until = addDays(fallAt, 7); }
    else if (week === BLOCK_WEEKS) {
      if (Math.min(since(toughAt), since(fallAt)) <= 14) why = 'recent';
      else { lighter = true; why = 'planned'; until = addDays(thisWeek, 7); }
    }
    return { block, week, weeks: BLOCK_WEEKS, lighter, why, until, started: done.length > 0 };
  }
  // The latest date in the last 7 days on which reps had dropped (2+ fewer at
  // the same or lighter load than the session before) on 2 or more lifts.
  function fallingLiftsAt(done, date) {
    const from = addDays(date, -6);
    const prevOf = {}, falls = {};
    done.forEach(w => (w.exercises || []).forEach(e => {
      const sets = (e.sets || []).filter(x => Number(x.reps) > 0);
      if (!sets.length || e.unit === 'sec' || e.unit === 'min') return;
      const t = topOf(sets), p = prevOf[e.id];
      if (p && w.date >= from && t.load > 0 && t.load <= p.load && t.reps <= p.reps - 2) falls[e.id] = w.date;
      prevOf[e.id] = t;
    }));
    const dates = Object.values(falls).sort();
    return dates.length >= 2 ? dates[dates.length - 1] : null;
  }

  // ---- Weekly hard sets per muscle ----
  // Counts the sets a normal week of the plan gives chest, back, shoulders
  // and legs (glutes count with legs), from the strength days only, and adds
  // a set to that muscle's moves when it falls short of the phase target.
  // Back gets topped up to at least 80% of chest so pulling keeps up with
  // pushing.
  function volKey(id, data) {
    const m = data.detailOf ? data.detailOf(id) : null;
    return m === 'glutes' ? 'legs' : ['chest', 'back', 'shoulders', 'legs'].includes(m) ? m : null;
  }
  function weekPlanSets(profile, prog, data, block, bonus) {
    const sets = { chest: 0, back: 0, shoulders: 0, legs: 0 }, moves = { chest: 0, back: 0, shoulders: 0, legs: 0 };
    const strength = strengthOf(profile);
    const pools = strength === 'gym' ? [GYM_FAMILIES] : strength === 'mix' ? [BAND_FAMILIES, GYM_FAMILIES] : [BAND_FAMILIES];
    // The rotation is a cycle: scale it to the days trained in a week.
    const rot = rotationFor(profile);
    const perWeek = ((profile.trainingDays || []).length || 3) / rot.length;
    const count = {};
    rot.forEach(slot => { if (slot !== 'circuit' && slot !== 'cardio') count[slot] = (count[slot] || 0) + perWeek; });
    Object.keys(count).forEach(slot => pools.forEach(f => {
      const win = blockWindow(f[slot] || [], block, slot);
      win.forEach(id => {
        const r = data.getRoutine(id);
        if (!r) return;
        const wt = count[slot] / pools.length / win.length;
        programMoves(r, prog, data).forEach((mv, i) => {
          const k = volKey(mv, data);
          if (!k) return;
          sets[k] += programSets(r, Object.assign({}, prog, { setBonus: bonus || {} }), i, mv, data) * wt;
          moves[k] += wt;
        });
      });
    }));
    return { sets, moves };
  }
  function weeklyVolume(profile, prog, data, block) {
    const target = (data.WEEKLY_SETS || {})[prog.phase] || 10;
    const before = weekPlanSets(profile, prog, data, block);
    const bonus = {};
    const cap = prog.phase === 'foundation' ? 1 : 2;
    Object.keys(before.sets).forEach(k => {
      const need = target - before.sets[k];
      if (need > 0.5 && before.moves[k] > 0) bonus[k] = Math.min(cap, Math.ceil(need / before.moves[k]));
    });
    let after = weekPlanSets(profile, prog, data, block, bonus);
    if (after.moves.back > 0 && after.sets.back < 0.8 * after.sets.chest) {
      bonus.back = Math.min(cap, (bonus.back || 0) + Math.ceil((0.8 * after.sets.chest - after.sets.back) / after.moves.back));
      after = weekPlanSets(profile, prog, data, block, bonus);
    }
    // Too much: on 5 to 7 day weeks the same muscle can pile up sets. Take
    // sets off its moves (never below 2 a move) to stay under the weekly max.
    const max = ((data.WEEKLY_MAX || {})[prog.phase]) || null;
    if (max) {
      let cut = false;
      const circ = rotationFor(profile).filter(x => x === 'circuit').length * ((profile.trainingDays || []).length || 3) / rotationFor(profile).length;
      Object.keys(after.sets).forEach(k => {
        // Circuit days add bodyweight work too (mostly legs): leave room for it.
        const lim = (k === 'legs' ? max.legs - 3 * circ : max.upper - circ);
        const over = after.sets[k] - lim;
        if (over > 0.5 && after.moves[k] > 0 && !bonus[k]) { bonus[k] = -Math.ceil(over / after.moves[k]); cut = true; }
      });
      if (cut) after = weekPlanSets(profile, prog, data, block, bonus);
    }
    const r = o => { const x = {}; Object.keys(o).forEach(k => { x[k] = Math.round(o[k]); }); return x; };
    return { target, before: r(before.sets), sets: r(after.sets), bonus };
  }

  // ---- Variety and recovery: don't repeat the last two days ----
  // A move and its easier or jump-free version count as the same move.
  function moveKeys(id, data) {
    const keys = [id];
    if (data && data.EASIER && data.EASIER[id]) keys.push(data.EASIER[id]);
    if (data && data.LOW_IMPACT && data.LOW_IMPACT[id]) keys.push(data.LOW_IMPACT[id]);
    // Band, bodyweight and weighted versions of one move count as the same.
    const pat = data && data.patternOf && keys.map(k => data.patternOf(k)).find(Boolean);
    if (pat) keys.push('pattern:' + pat);
    return keys;
  }
  function trainedIn(list) {
    return list.filter(w => (w.exercises || []).some(e => (e.sets || []).some(s => Number(s.reps) > 0)));
  }
  // Workouts trained in the two days before `date` (not counting `date`).
  function recentBefore(date, sorted) {
    const from = addDays(date, -2);
    return trainedIn(sorted.filter(w => w.date >= from && w.date < date));
  }
  // Share of a routine's moves already done in `recent` workouts.
  function moveShare(routineId, recent, data, prog) {
    const r = data && data.getRoutine(routineId);
    if (!r || !r.exercises.length) return 0;
    // Compare the moves this person would actually be given.
    const ids = prog ? programMoves(r, prog, data) : r.exercises;
    if (!ids.length) return 0;
    const seen = new Set();
    recent.forEach(w => (w.exercises || []).forEach(e => {
      if ((e.sets || []).some(s => Number(s.reps) > 0)) moveKeys(e.id, data).forEach(k => seen.add(k));
    }));
    return ids.filter(id => moveKeys(id, data).some(k => seen.has(k))).length / ids.length;
  }
  // Muscle groups worked hard (2+ moves) in these workouts.
  function loadedMuscles(list, data) {
    const worked = data ? workoutMuscles(list, data) : {};
    return Object.keys(worked).filter(m => ['legs', 'push', 'pull'].includes(m) && worked[m] >= 2);
  }
  // The routine for a training day on `date`: next in the rotation, unless
  // it repeats the moves or the hard-worked muscles of the last two days.
  // Then the plan's other options are tried and the freshest one wins.
  function pickRoutine(date, profile, workouts, data, away) {
    const sorted = sortedWorkouts(workouts).filter(w => w.date < date);
    const block = blockInfo(date, sorted).block;
    const base = nextRoutineId(profile, sorted, date, away);
    const sw = shortWeek(profile, sorted, date, away);
    const out = { id: base, swapped: false, why: null, loaded: [], recent: [], shortWeek: sw };
    if (!data) return out;
    const recent = recentBefore(date, sorted);
    out.recent = recent;
    if (!recent.length) return out;
    // Muscles count for recovery only from the day before.
    const dayBefore = recent.filter(w => w.date === addDays(date, -1));
    const loaded = loadedMuscles(dayBefore, data);
    out.loaded = loaded;
    const prog = data.PRESCRIPTION ? programFor(profile, sorted, data) : null;
    // Two conditioning days (circuit or cardio) in a row only when nothing else fits.
    const cond = f => f === 'circuit' || f === 'cardio';
    const backToBack = dayBefore.some(w => cond(familyOf(w.routineId)));
    // Never two cardio days in a row, and no routine done in the last two
    // days comes back as a swap.
    const cardioYday = dayBefore.some(w => familyOf(w.routineId) === 'cardio');
    const recentIds = new Set(recent.map(w => w.routineId));
    const ydayIds = new Set(dayBefore.map(w => w.routineId));
    const recentFams = new Set(recent.map(w => familyOf(w.routineId)));
    // A second full body or leg day straight after one is the worst choice.
    const ydayFams = new Set(dayBefore.map(w => familyOf(w.routineId)));
    // After a full body day each area had only moderate work, so the next
    // upper or lower day stays as planned.
    // After a circuit or cardio day that spared the legs, a full body day
    // stays as planned too.
    const fullYday = dayBefore.length > 0 && !cond(familyOf(base))
      && ((familyOf(base) !== 'full' && dayBefore.every(w => familyOf(w.routineId) === 'full'))
        || (familyOf(base) === 'full' && dayBefore.every(w => cond(familyOf(w.routineId))) && !loaded.includes('legs')));
    if (fullYday) out.loaded = [];
    // Repeated moves are swapped one by one later (freshMoves), so the routine
    // is chosen mostly for rested muscles.
    // A routine done two days ago can come back only when it's clearly the
    // better rest for the muscles worked yesterday.
    const score = id => moveShare(id, recent, data, prog) * 0.15 + (loaded.length ? overlap(id, loaded, data) : 0)
      + (backToBack && cond(familyOf(id)) ? 0.3 : 0) + (recentIds.has(id) && id !== base ? 0.35 : 0)
      + (['full', 'lower'].includes(familyOf(id)) && ydayFams.has(familyOf(id)) ? 0.5 : 0);
    const baseShare = moveShare(base, recent, data, prog);
    const baseOver = loaded.length ? overlap(base, loaded, data) : 0;
    // Short week: the order of the days left is free, so take the slot that
    // repeats the least of the last two days (ties keep the plan's order).
    if (sw && sw.slots.length > 1) {
      const block2 = block;
      // The cardio day goes last unless the other days would repeat a lot.
      const cands = Array.from(new Set(sw.slots)).map((slot, i) => ({ id: pickForSlot(slot, sorted, profile, block2), i }))
        .filter(c => data.getRoutine(c.id) && !(cardioYday && familyOf(c.id) === 'cardio') && (c.id === base || !recentIds.has(c.id)))
        .map(c => Object.assign(c, { sc: score(c.id) + (familyOf(c.id) === 'cardio' ? 0.6 : 0) }));
      const best = cands.sort((a, b) => a.sc - b.sc || a.i - b.i)[0];
      const baseSc = score(base) + (familyOf(base) === 'cardio' ? 0.6 : 0);
      if (best && best.id !== base && best.sc < baseSc) {
        out.id = best.id; out.swapped = true; out.skipped = base;
        out.why = baseShare >= 0.34 ? 'moves' : 'muscles';
      }
      if (out.swapped || ((baseOver <= 0.3 || fullYday) && !ydayIds.has(base) && !(cardioYday && familyOf(base) === 'cardio'))) return out;
    }
    // The plan's order is built for recovery, and repeated moves are swapped
    // one by one, so the routine changes only when it would load muscles
    // worked hard yesterday, repeat yesterday's routine, or give a second
    // cardio day in a row.
    // A planned circuit or cardio day is light bodyweight work, so it stays
    // even after a leg day (swapping it would pull the next leg day closer).
    const lightBase = cond(familyOf(base)) && !backToBack;
    if ((baseOver <= 0.3 || fullYday || lightBase) && !ydayIds.has(base) && !(cardioYday && familyOf(base) === 'cardio')) return out;
    const rot = sw ? sw.slots : rotationFor(profile);
    const strength = strengthOf(profile);
    const pools = strength === 'gym' ? [GYM_FAMILIES] : strength === 'mix' ? [BAND_FAMILIES, GYM_FAMILIES] : [BAND_FAMILIES];
    const options = [];
    rot.forEach(slot => pools.forEach(f => (blockWindow((f === GYM_FAMILIES && slot === 'upper' && rotationFor(profile).filter(x => x === 'upper').length < 2 ? f.upper1 : f[slot]) || [], block, slot) || []).forEach(id => {
      if (id !== base && !options.includes(id) && data.getRoutine(id) && !(cardioYday && familyOf(id) === 'cardio')
        && !ydayIds.has(id) && !(familyOf(id) === 'cardio' && recentFams.has('cardio'))) options.push(id);
    })));
    const baseScore = score(base);
    const best = options.map((id, i) => ({ id, sc: score(id), i })).sort((a, b) => a.sc - b.sc || a.i - b.i)[0];
    if (best && (best.sc < baseScore - 0.1 || ydayIds.has(base) || (cardioYday && familyOf(base) === 'cardio'))) {
      out.id = best.id; out.swapped = true;
      out.why = baseOver > 0.3 ? 'muscles' : 'moves';
      out.skipped = base;
      if (out.why === 'moves') {
        // Which recent workout it would have repeated, and the moves it shares.
        const r = data.getRoutine(base);
        const ids = prog ? programMoves(r, prog, data) : r.exercises;
        let top = null;
        recent.forEach(w => {
          const seen = new Set();
          (w.exercises || []).forEach(e => moveKeys(e.id, data).forEach(k => seen.add(k)));
          const hit = ids.filter(id => moveKeys(id, data).some(k => seen.has(k)));
          if (!top || hit.length >= top.hit.length) top = { w, hit };
        });
        if (top) { out.repeatOf = top.w; out.repeated = top.hit; }
      }
    }
    return out;
  }

  // The workout to suggest now: today's, or the next one if today is done.
  function suggestRoutine(today, profile, workouts, data, away) {
    const sorted = sortedWorkouts(workouts);
    const doneToday = trainedIn(sorted.filter(w => w.date === today)).length > 0;
    return pickRoutine(doneToday ? addDays(today, 1) : today, profile, sorted, data, away).id;
  }

  // ---- Tomorrow's plan, predicted from today ----
  // Looks at what today's workout worked, picks tomorrow's routine from the
  // rotation, and swaps it for another in the plan if it would hit the same
  // muscles again. `data` is WorkoutData (exercise groups and names).
  const MUSCLE_NAMES = { legs: 'legs', push: 'chest', pull: 'back', core: 'core' };
  function joinNames(list) {
    if (list.length <= 1) return list.join('');
    return list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
  }
  function routineMuscles(routineId, data) {
    const r = data.getRoutine(routineId);
    const counts = {};
    (r ? r.exercises : []).forEach(id => { const m = data.muscleOf(id); counts[m] = (counts[m] || 0) + 1; });
    return counts;
  }
  function workoutMuscles(list, data) {
    const counts = {};
    list.forEach(w => (w.exercises || []).forEach(e => {
      if (!(e.sets || []).some(s => Number(s.reps) > 0)) return;
      const m = data.muscleOf(e.id);
      counts[m] = (counts[m] || 0) + 1;
    }));
    return counts;
  }
  // Share of a routine's moves that hit muscles already worked hard today.
  function overlap(routineId, loaded, data) {
    const r = data.getRoutine(routineId);
    if (!r || !r.exercises.length) return 0;
    return r.exercises.filter(id => loaded.includes(data.muscleOf(id))).length / r.exercises.length;
  }

  function planTomorrow(today, profile, workouts, away, data) {
    const tmr = addDays(today, 1);
    const set = awaySet(away);
    if (set.has(tmr)) return { date: tmr, kind: 'away' };
    const st = dayStatus(tmr, profile, workouts, set);
    const days = profile.trainingDays || [];
    let nextDate = null;
    if (st === 'rest') {
      for (let d = addDays(tmr, 1), i = 0; i < 14; d = addDays(d, 1), i++) {
        if (!set.has(d) && days.includes(dayOfWeek(d))) { nextDate = d; break; }
      }
    }

    const sorted = sortedWorkouts(workouts).filter(w => w.date <= today);
    const pick = pickRoutine(tmr, profile, sorted, data, away);
    const routineId = pick.id;
    const swapped = pick.swapped;
    const loaded = pick.loaded;
    const todays = sorted.filter(w => w.date === today);
    const done = trainedIn(todays);
    let reason = '';
    if (data) {
      const r = data.getRoutine(routineId) || {};
      const isCirc = familyOf(routineId) === 'circuit';
      const lastToday = done[done.length - 1];
      const todayLabel = lastToday && lastToday.routineId ? `Today's ${lastToday.name}` : 'Today\'s workout';
      const todayCirc = lastToday && familyOf(lastToday.routineId) === 'circuit';
      const workedNames = loaded.map(m => MUSCLE_NAMES[m]);
      const fresh = Object.keys(routineMuscles(routineId, data))
        .filter(m => MUSCLE_NAMES[m] && m !== 'core' && !loaded.includes(m)).map(m => MUSCLE_NAMES[m]);
      const lastRecent = pick.recent[pick.recent.length - 1];
      const recentLabel = lastRecent ? `${lastRecent.date === today ? 'Today' : 'Yesterday'}'s ${lastRecent.name || 'workout'}` : '';
      if (swapped && pick.why === 'moves' && pick.repeatOf) {
        const w = pick.repeatOf;
        const when = w.date === today ? 'today' : w.date === addDays(today, -1) ? 'yesterday' : 'recently';
        const skipped = (data.getRoutine(pick.skipped) || {}).name || 'The next workout';
        const moves = pick.repeated.slice(0, 3).map(id => ((data.getExercise(id) || {}).name || id).toLowerCase());
        reason = `${skipped} would repeat ${joinNames(moves)} from ${when}'s ${w.name || 'workout'}, so tomorrow is ${r.name} instead.`;
      } else if (swapped && pick.why === 'moves') reason = `${recentLabel} used many of the same moves, so tomorrow is ${r.name} for variety.`;
      else if (swapped) reason = `${recentLabel} worked your ${joinNames(workedNames)}, so tomorrow switches to ${r.name} while they recover.`;
      else if (lastToday) {
        if (false) reason = '';
        else if (isCirc && !todayCirc) reason = isGymRoutine(lastToday.routineId)
          ? `You lifted weights today, so tomorrow is a no-equipment HIIT circuit to keep the fat burn going.`
          : `You trained with bands today, so tomorrow is a no-band circuit to keep the fat burn going.`;
        else if (!isCirc && todayCirc) reason = isGymRoutine(routineId)
          ? `Today was a fat-burn circuit, so tomorrow is back to the weights for strength.`
          : `Today was a fat-burn circuit, so tomorrow is back to bands for strength.`;
        else if (workedNames.length && fresh.length) reason = `Today worked your ${joinNames(workedNames)}. Tomorrow works your ${joinNames(fresh)}, which are rested.`;
        else reason = `Next in your plan after ${todayLabel.charAt(0).toLowerCase() + todayLabel.slice(1)}.`;
      } else {
        const todaySt = dayStatus(today, profile, workouts, set);
        if (todaySt === 'planned' || todaySt === 'catchup') reason = `${r.name} isn't logged yet today, so it moves to tomorrow. Do it tonight and tomorrow moves on to the next one.`;
        else reason = pick.recent.length ? `Next in your plan, and different from ${recentLabel.charAt(0).toLowerCase() + recentLabel.slice(1)}.` : `Next in your plan, with fresh muscles after a rest.`;
      }
    }

    // Short week: say so, and what waits until next week.
    const sw = pick.shortWeek;
    if (sw && data && st !== 'rest') {
      const nm = { upper: 'upper body', lower: 'lower body', full: 'full body', circuit: 'a circuit', cardio: 'cardio' };
      const waits = sw.dropped.includes('cardio') ? ' The cardio day waits until next week.'
        : sw.dropped.includes('circuit') ? ' The extra circuit waits until next week.' : '';
      reason = `${sw.n} training days this week instead of ${sw.planned}, so the days left are planned as a ${sw.n}-day week: ${joinNames(sw.slots.map(f => nm[f] || f))} to go.${waits} ` + reason;
    }
    const kind = st === 'planned' ? 'train' : st === 'catchup' ? 'catchup' : 'rest';
    return { date: tmr, kind, routineId, reason, swapped, loaded, nextDate, shortWeek: sw || null };
  }

  // Evening plan notification: due once at the plan time when tomorrow is a training day.
  // lateMin lets a delayed server poll still send it (the server sends it once a day).
  function planDue(today, nowMin, profile, workouts, away, windowMin, data, lateMin) {
    if (!profile || profile.planOn === false) return null;
    const [h, m] = (profile.planTime || '19:00').split(':').map(Number);
    const delta = h * 60 + m - nowMin;
    if (delta >= (windowMin || 5) || delta < -(lateMin || 0)) return null;
    const plan = planTomorrow(today, profile, workouts, away, data);
    return plan.kind === 'train' || plan.kind === 'catchup' ? plan : null;
  }

  // ---- What kind of day is today? ----
  // 'away' | 'done' | 'planned' | 'catchup' | 'rest'
  function dayStatus(today, profile, workouts, away) {
    const set = awaySet(away);
    if (set.has(today)) return 'away';
    if (countByDate(workouts)[today]) return 'done';
    const days = profile.trainingDays || [];
    if (days.includes(dayOfWeek(today))) return 'planned';
    // Rest days stay rest unless catch-up workouts are turned on.
    if (!profile.catchUp) return 'rest';
    // Not a planned day: still nudge if the week's goal can't be met otherwise.
    const wk = weekSummary(weekStart(today), days.length || 3, workouts, set);
    const left = Math.max(0, wk.target - wk.daysWorked);
    if (left === 0) return 'rest';
    const remainingPlanned = weekDates(weekStart(today))
      .filter(d => d > today && !set.has(d) && days.includes(dayOfWeek(d))).length;
    return left > remainingPlanned ? 'catchup' : 'rest';
  }

  // ---- Reminder decision (client timers and the push backend share this) ----
  // nowMin: minutes since local midnight. windowMin: how wide a slot counts as "now".
  // lateMin lets a delayed server poll still send it (the server sends it once a day).
  function reminderDue(today, nowMin, profile, workouts, away, windowMin, lateMin) {
    if (!profile || !profile.reminderOn || !profile.reminderTime) return null;
    const [h, m] = profile.reminderTime.split(':').map(Number);
    const at = h * 60 + m;
    const delta = at - nowMin;
    if (delta >= (windowMin || 5) || delta < -(lateMin || 0)) return null;
    const status = dayStatus(today, profile, workouts, away);
    if (status !== 'planned' && status !== 'catchup') return null;
    const goal = (profile.trainingDays || []).length || 3;
    const wk = weekSummary(weekStart(today), goal, workouts, away);
    return { status, done: wk.daysWorked, target: wk.target, left: Math.max(0, wk.target - wk.daysWorked) };
  }

  function milestoneReached(count, milestones) {
    return milestones.includes(count) ? count : null;
  }

  function totals(workouts) {
    let reps = 0, minutes = 0, sets = 0, seconds = 0;
    (workouts || []).forEach(w => {
      minutes += Number(w.minutes) || 0;
      (w.exercises || []).forEach(e => (e.sets || []).forEach(s => {
        if (!(s.reps > 0)) return;
        sets++;
        if (e.unit === 'sec') seconds += Number(s.reps);
        else if (e.unit === 'min') seconds += Number(s.reps) * 60;
        else reps += Number(s.reps);
      }));
    });
    return { workouts: (workouts || []).length, reps, sets, minutes, seconds };
  }


  // ---- Two-player: friendly weekly race ----
  // Each person is { goal, workouts, away }. Scores are the share of each
  // person's own (away-adjusted) weekly goal, so different goals compete fairly.
  // Steps for one week: today's count, days at goal, daily average over days logged.
  function stepsWeek(weekStartStr, todayStr, items, goal) {
    const g = goal || 10000;
    const byDate = {};
    (items || []).forEach(x => { if (x && x.date) byDate[x.date] = Number(x.steps) || 0; });
    const dates = weekDates(weekStartStr).filter(d => d <= todayStr);
    const logged = dates.filter(d => byDate[d] > 0);
    const total = logged.reduce((n, d) => n + byDate[d], 0);
    return {
      goal: g,
      today: byDate[todayStr] || 0,
      daysHit: logged.filter(d => byDate[d] >= g).length,
      avg: logged.length ? Math.round(total / logged.length) : 0,
      total,
    };
  }

  function duoWeek(weekStartStr, person) {
    const s = weekSummary(weekStartStr, person.goal || 3, person.workouts || [], person.away || []);
    const pct = s.target > 0 ? Math.min(1, s.daysWorked / s.target) : null;
    return { done: s.daysWorked, target: s.target, pct, hit: s.hit, away: s.target === 0 };
  }
  function duoCompare(today, me, partner, weeksBack, sinceDate) {
    const thisWeek = weekStart(today);
    const a = duoWeek(thisWeek, me), b = duoWeek(thisWeek, partner);
    const pa = a.pct == null ? -1 : a.pct, pb = b.pct == null ? -1 : b.pct;
    const leader = pa > pb ? 'me' : pb > pa ? 'partner' : 'tie';
    const tally = { me: 0, partner: 0, both: 0, weeks: 0 };
    for (let i = 1; i <= (weeksBack || 8); i++) {
      const wk = addDays(thisWeek, -7 * i);
      if (sinceDate && wk < weekStart(sinceDate)) break;   // before you paired up
      const x = duoWeek(wk, me), y = duoWeek(wk, partner);
      if (x.pct == null && y.pct == null) continue;
      if (!x.done && !y.done && i > 1) continue;   // before either started
      tally.weeks++;
      if (x.hit && y.hit) tally.both++;
      const px = x.pct == null ? -1 : x.pct, py = y.pct == null ? -1 : y.pct;
      if (px > py) tally.me++; else if (py > px) tally.partner++;
    }
    return {
      me: { ...a, streak: weekStreak(today, me.goal || 3, me.workouts || [], me.away || []) },
      partner: { ...b, streak: weekStreak(today, partner.goal || 3, partner.workouts || [], partner.away || []) },
      leader, bothHit: a.hit && b.hit, tally,
    };
  }

  // ---- Body weight ----
  // items: [{date, kg}], one per day. goal: target kg (optional).
  // Weekly averages smooth out day-to-day swings (water, food, salt).
  function weightSummary(items, goal, today, weeks) {
    const list = (items || []).filter(x => x && x.date && Number(x.kg) > 0)
      .map(x => ({ date: x.date, kg: Number(x.kg) })).sort((a, b) => a.date < b.date ? -1 : 1);
    const g = Number(goal) > 0 ? Number(goal) : null;
    if (!list.length) return { count: 0, goal: g, weighInDue: true, weekly: [] };
    const first = list[0], last = list[list.length - 1];
    const r = n => Math.round(n * 10) / 10;
    const nWeeks = weeks || 8;
    const thisWeek = weekStart(today);
    const weekly = [];
    for (let i = nWeeks - 1; i >= 0; i--) {
      const ws = addDays(thisWeek, -7 * i), we = addDays(ws, 6);
      const inWeek = list.filter(x => x.date >= ws && x.date <= we);
      weekly.push({ weekStart: ws, avg: inWeek.length ? r(inWeek.reduce((a, x) => a + x.kg, 0) / inWeek.length) : null, count: inWeek.length });
    }
    const out = {
      count: list.length, current: last.kg, currentDate: last.date, start: first.kg, startDate: first.date,
      goal: g, change: r(last.kg - first.kg), weekly,
      daysSince: daysBetween(last.date, today),
    };
    out.weighInDue = out.daysSince >= 7;
    if (g != null) {
      out.direction = g < first.kg ? 'lose' : g > first.kg ? 'gain' : 'keep';
      out.toGo = r(Math.abs(last.kg - g));
      const span = first.kg - g;
      out.pct = span === 0 ? 100 : Math.max(0, Math.min(100, Math.round((first.kg - last.kg) / span * 100)));
      out.reached = out.direction === 'lose' ? last.kg <= g : out.direction === 'gain' ? last.kg >= g : true;
    }
    // Change between the last two weeks that have a weigh-in.
    const withAvg = weekly.filter(w => w.avg != null);
    if (withAvg.length >= 2) out.weekChange = r(withAvg[withAvg.length - 1].avg - withAvg[withAvg.length - 2].avg);
    return out;
  }

  // Warm-up or cool-down built from the moves of the day. `ids` are the
  // exercise ids done (or about to be done). Each muscle counts once per
  // move; a stretch that covers busy muscles ranks first, and after a pick
  // its muscles count for less so the list spreads across the body.
  // Returns [{ id, secs, sides }]. Empty ids give a general routine.
  function prepFor(phase, ids, D, opts) {
    opts = opts || {};
    const max = opts.max || 5;
    const avoid = opts.avoid || [];
    const pool = (D.PREP || []).filter(m => m.phase === phase && !(m.stress || []).some(x => avoid.includes(x)));
    const w = {};
    (ids || []).forEach(id => {
      const m = D.detailOf(id);
      w[m] = (w[m] || 0) + 1;
      if (m === 'cardio') w.legs = (w.legs || 0) + 0.5;
    });
    const none = !Object.keys(w).length;
    // A little weight on every area, so short or one-muscle days still get a full routine.
    ['legs', 'glutes', 'back', 'shoulders', 'chest', 'core'].forEach(m => { w[m] = (w[m] || 0) + (none ? 1 : 0.12); });
    const out = pool.filter(m => m.always);
    const rest = pool.filter(m => !m.always);
    while (out.length < max) {
      let best = null, bestScore = 0;
      rest.forEach(m => {
        if (out.includes(m)) return;
        const sc = m.for.reduce((t, k) => t + (w[k] || 0), 0) / Math.sqrt(m.for.length);
        if (sc > bestScore + 1e-9) { best = m; bestScore = sc; }
      });
      if (!best) break;
      out.push(best);
      best.for.forEach(k => { if (w[k]) w[k] *= 0.35; });
    }
    // Warm-ups: the march first, anything on the floor next, standing moves
    // last. Cool-downs: standing stretches first, then down to the floor.
    const floor = new Set(['cat_cow', 'inchworm', 'childs_pose', 'cobra', 'hamstring_stretch', 'hip_flexor', 'figure_four']);
    const rank = m => m.always ? -1 : (phase === 'warm' ? (floor.has(m.id) ? 0 : 1) : (floor.has(m.id) ? 1 : 0));
    return out.map((m, i) => ({ m, i })).sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i)
      .map(({ m }) => {
        if (phase !== 'cool' || !m.hold) return { id: m.id, secs: m.secs, sides: !!m.sides };
        const hold = Math.min(60, m.hold + (opts.older ? 15 : 0));
        return { id: m.id, secs: m.sides ? hold * 2 : hold, sides: !!m.sides, hold };
      });
  }
  function prepSeconds(list) { return (list || []).reduce((t, x) => t + x.secs, 0); }

  const CoachLogic = {
    addDays, dayOfWeek, weekStart, daysBetween, weekDates, monthKey,
    awaySet, countByDate, sortedWorkouts,
    weekTarget, weekSummary, weekStreak, bestWeekStreak, homeDaysSinceLast,
    personalBests, newBests, lastSetsFor, lastSessionsFor, progressionTip, bodyweightTip, blockInfo, blockWindow, weeklyVolume, restFor, weightRate,
    rotationFor, circuitsPerWeek, nextRoutineId, shortWeek, pickRoutine, suggestRoutine, moveShare, cardioPlan, cardioPick, firstTrainedDate, trainedCount, programFor, programMoves, freshMoves, programSets, supersetPlan, supersetOk, dropOk, dropPick, dropKg, dropBand, lastFeel, bodyCare, familyOf, leastRecent, planTomorrow, planDue, dayStatus, reminderDue, milestoneReached, totals,
    duoWeek, duoCompare, stepsWeek,
    weightSummary, strengthOf, isGymRoutine, pickForSlot, nextKgStep,
    prepFor, prepSeconds,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = CoachLogic;
  else root.CoachLogic = CoachLogic;
})(typeof window !== 'undefined' ? window : globalThis);
