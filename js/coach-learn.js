/* ============================================
   coach-learn.js — Learns each person's own patterns from their logs.

   One person's history is small (tens of workouts, not thousands), so this
   uses learning methods that stay honest with little data:
   - Bayesian rates with a prior (which planned days really happen),
   - recency-weighted trend lines (strength and body-weight trends),
   - medians (the time you usually start),
   - simple comparisons with a minimum sample size (what makes a session
     feel tough).
   Nothing is shown until there's enough data, and every insight says what
   it's based on. Plain functions: no DOM, no storage.
   ============================================ */

(function (root) {
  const DAY_MS = 86400000;
  const toUTC = d => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
  const fromUTC = ms => new Date(ms).toISOString().slice(0, 10);
  const addDays = (d, n) => fromUTC(toUTC(d) + n * DAY_MS);
  const dow = d => new Date(toUTC(d)).getUTCDay();
  const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / DAY_MS);
  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const trained = w => (w.exercises || []).some(e => (e.sets || []).some(s => Number(s.reps) > 0));
  const sorted = list => (list || []).filter(w => w && w.date).slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

  // Weighted least squares: y = a + b x, weights w. Returns slope b.
  function wls(xs, ys, ws) {
    let sw = 0, sx = 0, sy = 0;
    xs.forEach((x, i) => { sw += ws[i]; sx += ws[i] * x; sy += ws[i] * ys[i]; });
    const mx = sx / sw, my = sy / sw;
    let num = 0, den = 0;
    xs.forEach((x, i) => { num += ws[i] * (x - mx) * (ys[i] - my); den += ws[i] * (x - mx) * (x - mx); });
    return den > 0 ? { slope: num / den, mean: my, mx } : null;
  }
  // Recent points count more: half the weight every `half` days.
  const recency = (ageDays, half) => Math.pow(0.5, ageDays / (half || 21));

  // ---- 1. Which planned days really happen ----
  // For each planned weekday over the last 8 weeks (not counting away days
  // or the days before the first workout): trained / planned, shrunk toward
  // 2 in 3 by a Beta(2,1) prior so 1 miss out of 1 isn't read as "never".
  function dayReliability(today, profile, workouts, away) {
    const list = sorted(workouts).filter(trained);
    if (!list.length) return null;
    const awaySet = new Set((away || []).map(a => a.date));
    const doneDates = new Set(list.map(w => w.date));
    const start = [list[0].date, addDays(today, -56)].sort()[1];
    const days = (profile && profile.trainingDays) || [];
    const stats = {};
    for (let d = start; d < today; d = addDays(d, 1)) {
      const k = dow(d);
      stats[k] = stats[k] || { planned: 0, done: 0, extra: 0 };
      if (awaySet.has(d)) continue;
      if (days.includes(k)) { stats[k].planned++; if (doneDates.has(d)) stats[k].done++; }
      else if (doneDates.has(d)) stats[k].extra++;
    }
    Object.values(stats).forEach(s => { s.rate = (s.done + 2) / (s.planned + 3); });
    return stats;
  }

  // ---- 2. The time you usually start ----
  // Median start time of live-logged workouts (past ones are logged later).
  function usualStart(workouts) {
    const mins = sorted(workouts).filter(trained).slice(-12).map(w => {
      if (!w.startedAt) return null;
      const t = new Date(w.startedAt);
      if (isNaN(t)) return null;
      const local = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
      return local === w.date ? t.getHours() * 60 + t.getMinutes() : null;
    }).filter(x => x != null).sort((a, b) => a - b);
    if (mins.length < 5) return null;
    const mid = mins.length >> 1;
    const median = mins.length % 2 ? mins[mid] : Math.round((mins[mid - 1] + mins[mid]) / 2);
    const spread = mins[Math.floor(mins.length * 0.75)] - mins[Math.floor(mins.length * 0.25)];
    return { median, spread, n: mins.length };
  }

  // ---- 3. Strength trend per lift ----
  // Estimated max (Epley, only sets of 12 reps or fewer, where it's
  // reliable) per session, then a recency-weighted trend in kg per week.
  // Needs 4 sessions over 2 weeks or more.
  function liftTrends(workouts, names) {
    const by = {};
    sorted(workouts).forEach(w => (w.exercises || []).forEach(e => {
      const best = Math.max(0, ...(e.sets || []).filter(s => Number(s.kg) > 0 && Number(s.reps) > 0 && Number(s.reps) <= 12)
        .map(s => Number(s.kg) * (1 + Number(s.reps) / 30)));
      if (best > 0) (by[e.id] = by[e.id] || []).push({ date: w.date, e1rm: best, name: e.name });
    }));
    const out = [];
    Object.keys(by).forEach(id => {
      const pts = by[id];
      if (pts.length < 4) return;
      const last = pts[pts.length - 1].date;
      const span = daysBetween(pts[0].date, last);
      if (span < 14) return;
      const fit = wls(pts.map(p => daysBetween(pts[0].date, p.date)), pts.map(p => p.e1rm), pts.map(p => recency(daysBetween(p.date, last))));
      if (!fit) return;
      const perWeek = fit.slope * 7;
      out.push({ id, name: (names && names(id)) || pts[pts.length - 1].name || id, sessions: pts.length,
        current: Math.round(pts[pts.length - 1].e1rm * 10) / 10, perWeek: Math.round(perWeek * 100) / 100,
        pctPerWeek: Math.round(perWeek / fit.mean * 1000) / 10 });
    });
    return out.sort((a, b) => b.sessions - a.sessions);
  }

  // ---- 4. Body weight trend and goal date ----
  function weightTrend(weights, goalKg, today) {
    const list = (weights || []).filter(w => w && w.date && Number(w.kg) > 0 && w.date >= addDays(today, -56) && w.date <= today)
      .sort((a, b) => a.date < b.date ? -1 : 1);
    if (list.length < 3 || daysBetween(list[0].date, list[list.length - 1].date) < 14) return null;
    const last = list[list.length - 1].date;
    const fit = wls(list.map(w => daysBetween(list[0].date, w.date)), list.map(w => Number(w.kg)), list.map(w => recency(daysBetween(w.date, last), 14)));
    if (!fit) return null;
    const perWeek = Math.round(fit.slope * 7 * 100) / 100;
    const out = { perWeek, n: list.length };
    const now = Number(list[list.length - 1].kg), g = Number(goalKg);
    if (g > 0 && Math.abs(now - g) > 0.3) {
      const towards = (g < now && perWeek < -0.05) || (g > now && perWeek > 0.05);
      if (towards) {
        const weeks = Math.abs(now - g) / Math.abs(perWeek);
        if (weeks <= 104) { out.goalDate = addDays(today, Math.round(weeks * 7)); out.weeks = Math.round(weeks); }
      } else out.away = true;
    }
    return out;
  }

  // ---- 5. What makes a session feel tough ----
  // Compares Tough ratings the day after another workout with those after
  // a rest day. Needs 4 rated sessions of each kind.
  function toughAfterBackToBack(workouts) {
    const list = sorted(workouts).filter(trained);
    const dates = new Set(list.map(w => w.date));
    const a = { n: 0, tough: 0 }, b = { n: 0, tough: 0 };
    list.forEach(w => {
      if (!w.feel) return;
      const g = dates.has(addDays(w.date, -1)) ? a : b;
      g.n++; if (w.feel === 'tough') g.tough++;
    });
    if (a.n < 4 || b.n < 4) return null;
    return { backToBack: a.tough / a.n, afterRest: b.tough / b.n, n: a.n + b.n };
  }

  const fmtTime = m => { const h = Math.floor(m / 60) % 24, mm = m % 60; return `${h % 12 || 12}:${String(mm).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  const toHHMM = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const fmtDate = d => new Date(toUTC(d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

  // Everything learned so far, as plain insights. Each has: id, icon, text,
  // basis (what it's based on), and an optional action the app can offer.
  // opts: { profile, workouts, away, weights, goalKg, today, names }
  function insights(opts) {
    const o = opts || {};
    const out = [];
    const p = o.profile || {};
    const done = sorted(o.workouts).filter(trained);
    const need = Math.max(0, 6 - done.length);
    // Days.
    const rel = dayReliability(o.today, p, o.workouts, o.away);
    if (rel) {
      const planned = Object.keys(rel).map(Number).filter(k => rel[k].planned >= 4);
      const weak = planned.filter(k => rel[k].rate < 0.45).sort((x, y) => rel[x].rate - rel[y].rate)[0];
      if (weak != null) {
        const s = rel[weak];
        const swap = Object.keys(rel).map(Number).filter(k => !(p.trainingDays || []).includes(k) && rel[k].extra >= 2)
          .sort((x, y) => rel[y].extra - rel[x].extra)[0];
        out.push({ id: 'day', icon: '📅',
          text: `${DAY_NAMES[weak]}s happen ${s.done} of ${s.planned} times.` + (swap != null ? ` You've trained on ${rel[swap].extra} ${DAY_NAMES[swap]}s instead, so moving it there could fit your week better.` : ' A lighter session or a different day might fit better.'),
          basis: `Your last ${Math.min(8, Math.ceil(daysBetween([done[0].date, addDays(o.today, -56)].sort()[1], o.today) / 7))} weeks of planned days`,
          action: swap != null ? { kind: 'swapDay', from: weak, to: swap, label: `Move to ${DAY_NAMES[swap]}` } : null });
      }
      const best = planned.filter(k => rel[k].planned >= 4 && rel[k].done === rel[k].planned).map(k => DAY_NAMES[k] + 's');
      if (best.length && weak == null) out.push({ id: 'days-ok', icon: '✅', text: `You haven't missed a planned ${best.slice(0, 2).join(' or ')} yet.`, basis: 'Your planned days' });
    }
    // Start time.
    const u = usualStart(o.workouts);
    if (u && p.reminderOn !== false && p.reminderTime) {
      const [h, m] = p.reminderTime.split(':').map(Number);
      const rem = h * 60 + m, ideal = Math.max(0, Math.round((u.median - 30) / 15) * 15);
      if (Math.abs(rem - ideal) >= 90 && u.spread <= 120) out.push({ id: 'time', icon: '⏰',
        text: `You usually start around ${fmtTime(u.median)}. A reminder at ${fmtTime(ideal)} would land just before, instead of ${fmtTime(rem)}.`,
        basis: `Start times of your last ${u.n} workouts`, action: { kind: 'reminder', time: toHHMM(ideal), label: `Remind me at ${fmtTime(ideal)}` } });
    }
    // Strength.
    liftTrends(o.workouts, o.names).slice(0, 3).forEach(t => {
      const month = Math.round(t.perWeek * 4.3 * 10) / 10;
      out.push({ id: 'lift-' + t.id, icon: month > 0 ? '📈' : '➖',
        text: month > 0.2 ? `${t.name}: your estimated max is going up about ${month} kg a month (now about ${t.current} kg).`
          : `${t.name}: your estimated max has held at about ${t.current} kg. The stall rule will step the weight back if it stays flat.`,
        basis: `${t.sessions} sessions, recent ones counted more` });
    });
    // Body weight.
    const wt = weightTrend(o.weights, o.goalKg, o.today);
    if (wt) {
      if (wt.goalDate) out.push({ id: 'goal', icon: '🎯', text: `At your recent rate (${Math.abs(wt.perWeek)} kg a week) you'd reach ${o.goalKg} kg around ${fmtDate(wt.goalDate)}.`, basis: `${wt.n} weigh-ins, recent ones counted more` });
      else if (wt.away) out.push({ id: 'goal', icon: '🎯', text: `Your weight is moving ${wt.perWeek > 0 ? 'up' : 'down'} about ${Math.abs(wt.perWeek)} kg a week, away from your goal of ${o.goalKg} kg.`, basis: `${wt.n} weigh-ins` });
    }
    // Feel.
    const tf = toughAfterBackToBack(o.workouts);
    if (tf && tf.backToBack - tf.afterRest >= 0.3) out.push({ id: 'feel', icon: '🥵',
      text: `Workouts the day after another one feel Tough ${Math.round(tf.backToBack * 100)}% of the time, against ${Math.round(tf.afterRest * 100)}% after a rest day. A rest day between hard sessions may suit you.`,
      basis: `${tf.n} rated workouts` });
    return { insights: out, learning: need > 0 ? need : 0, workouts: done.length };
  }

  const CoachLearn = { dayReliability, usualStart, liftTrends, weightTrend, toughAfterBackToBack, insights, wls };
  if (typeof module !== 'undefined' && module.exports) module.exports = CoachLearn;
  else root.CoachLearn = CoachLearn;
})(typeof window !== 'undefined' ? window : globalThis);
