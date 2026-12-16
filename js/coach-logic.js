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
  function weekTarget(startStr, goal, away) {
    const set = away instanceof Set ? away : awaySet(away);
    const homeDays = weekDates(startStr).filter(d => !set.has(d)).length;
    if (homeDays === 7) return goal;
    return Math.max(0, Math.round(goal * homeDays / 7));
  }

  function weekSummary(startStr, goal, workouts, away) {
    const set    = away instanceof Set ? away : awaySet(away);
    const counts = countByDate(workouts);
    const dates  = weekDates(startStr);
    const done   = dates.reduce((n, d) => n + (counts[d] || 0), 0);
    const daysWorked = dates.filter(d => counts[d]).length;
    const awayDays   = dates.filter(d => set.has(d)).length;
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
  // Best = heaviest band used, then most reps in one set on that band.
  function better(a, b) { // is a better than b?
    if (!b) return true;
    if (a.band !== b.band) return a.band > b.band;
    return a.reps > b.reps;
  }
  function personalBests(workouts) {
    const bests = {};
    sortedWorkouts(workouts).forEach(w => (w.exercises || []).forEach(ex => (ex.sets || []).forEach(s => {
      if (!(s.reps > 0)) return;
      const cand = { band: Number(s.band) || 0, reps: Number(s.reps), date: w.date, name: ex.name, unit: ex.unit || 'reps' };
      if (better(cand, bests[ex.id])) bests[ex.id] = cand;
    })));
    return bests;
  }
  // Exercises in `workout` that beat the bests from `previous` workouts.
  function newBests(workout, previous) {
    const before = personalBests(previous);
    const after  = personalBests([workout]);
    return Object.entries(after)
      .filter(([id, b]) => before[id] && better(b, before[id]))
      .map(([id, b]) => ({ id, name: b.name, band: b.band, reps: b.reps, unit: b.unit, prev: before[id] }));
  }

  // ---- Last time / progression ----
  function lastSetsFor(exerciseId, workouts, beforeDate) {
    const sorted = sortedWorkouts(workouts).filter(w => !beforeDate || w.date <= beforeDate);
    for (let i = sorted.length - 1; i >= 0; i--) {
      const ex = (sorted[i].exercises || []).find(e => e.id === exerciseId);
      if (ex && ex.sets && ex.sets.some(s => s.reps > 0)) return { date: sorted[i].date, sets: ex.sets.filter(s => s.reps > 0) };
    }
    return null;
  }
  // If every set last time reached the top of the rep range, suggest moving up.
  function progressionTip(exerciseId, workouts, repRange, maxBand) {
    const last = lastSetsFor(exerciseId, workouts);
    if (!last) return null;
    const top  = repRange[1];
    const band = Math.max(...last.sets.map(s => Number(s.band) || 0));
    const onBand = last.sets.filter(s => (Number(s.band) || 0) === band);
    if (onBand.length && onBand.every(s => s.reps >= top)) {
      if (band < (maxBand || 5)) return { kind: 'band', band: band + 1, text: 'You hit ' + top + '+ reps on every set last time. Try the next band up.' };
      return { kind: 'tempo', text: 'Top band and top reps last time. Slow the lowering to 3 seconds to make it harder.' };
    }
    return null;
  }

  // ---- Plan: which routine is next ----
  // Up to 4 days a week every session is a band workout. From 5 days on,
  // the extra days become no-band fat-burn circuits (unless turned off).
  function rotationFor(profile) {
    const days = (profile.trainingDays || []).length || 3;
    const circuits = profile.circuits !== false;
    if (days >= 7 && circuits) return ['upper', 'circuit_a', 'lower', 'circuit_b', 'full_a', 'circuit_a', 'full_b'];
    if (days === 6 && circuits) return ['upper', 'lower', 'circuit_a', 'full_a', 'full_b', 'circuit_b'];
    if (days === 5 && circuits) return ['upper', 'lower', 'circuit_a', 'full_a', 'full_b'];
    return days >= 4 ? ['upper', 'lower', 'full_a', 'full_b'] : ['full_a', 'full_b'];
  }
  // Number of circuit sessions in a normal week of this plan.
  function circuitsPerWeek(profile) {
    return rotationFor(profile).filter(id => id.indexOf('circuit') === 0).length;
  }
  function nextRoutineId(profile, workouts) {
    const rot = rotationFor(profile);
    const sorted = sortedWorkouts(workouts).filter(w => rot.includes(w.routineId));
    if (!sorted.length) return rot[0];
    const last = sorted[sorted.length - 1].routineId;
    const prev = sorted.length > 1 ? sorted[sorted.length - 2].routineId : null;
    // A routine can appear twice in the list (7-day plan): use the one before it to tell them apart.
    let idx = rot.indexOf(last);
    if (prev) {
      const n = rot.length;
      const match = rot.findIndex((id, i) => id === last && rot[(i - 1 + n) % n] === prev);
      if (match >= 0) idx = match;
    }
    return rot[(idx + 1) % rot.length];
  }

  // ---- What kind of day is today? ----
  // 'away' | 'done' | 'planned' | 'catchup' | 'rest'
  function dayStatus(today, profile, workouts, away) {
    const set = awaySet(away);
    if (set.has(today)) return 'away';
    if (countByDate(workouts)[today]) return 'done';
    const days = profile.trainingDays || [];
    if (days.includes(dayOfWeek(today))) return 'planned';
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
  function reminderDue(today, nowMin, profile, workouts, away, windowMin) {
    if (!profile || !profile.reminderOn || !profile.reminderTime) return null;
    const [h, m] = profile.reminderTime.split(':').map(Number);
    const at = h * 60 + m;
    const delta = at - nowMin;
    if (delta < 0 || delta >= (windowMin || 5)) return null;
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
        if (e.unit === 'sec') seconds += Number(s.reps); else reps += Number(s.reps);
      }));
    });
    return { workouts: (workouts || []).length, reps, sets, minutes, seconds };
  }

  const CoachLogic = {
    addDays, dayOfWeek, weekStart, daysBetween, weekDates, monthKey,
    awaySet, countByDate, sortedWorkouts,
    weekTarget, weekSummary, weekStreak, bestWeekStreak, homeDaysSinceLast,
    personalBests, newBests, lastSetsFor, progressionTip,
    rotationFor, circuitsPerWeek, nextRoutineId, dayStatus, reminderDue, milestoneReached, totals,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = CoachLogic;
  else root.CoachLogic = CoachLogic;
})(typeof window !== 'undefined' ? window : globalThis);
