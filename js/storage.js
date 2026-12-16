/* ============================================
   storage.js — localStorage persistence layer (synced to the
   cloud by firebase.js for every df_ key)
   ============================================ */

const Storage = (() => {
  const KEYS = {
    APP_STATE:      'df_app_state',
    COACH:          'df_coach',
    WORKOUT_PREFIX: 'df_workouts_',
    DRAFT:          'df_workout_draft',
    AWAY:           'df_away',
    WEIGHTS:        'df_weights',
    STEPS:          'df_steps',
  };

  const DEFAULT_STATE = {
    name:           'Friend',
    defaultWakeTime:'07:00',
    defaultSleepTime:'23:00',
    setupComplete:  false,
    selectedRewards:['pizza','movie','shopping'],
    customRewards:  [], // array of { id, name }
    notificationsOn: true,
    soundOn:        false,
    theme:          'dark',
    lastCheckinDate: null,
    currentWeight:   null,
    targetWeight:    null,
    motivationStyle: 'supportive', // 'supportive' (default) | 'toughLove' (opt-in)
    timezone:        null, // IANA tz, set automatically — used by the push-notification backend
    fcmToken:        null, // push-notification device token, set automatically once permission is granted
  };


  // --- Generic helpers ---
  function get(key, defaultVal) {
    try {
      const val = localStorage.getItem(key);
      return val ? JSON.parse(val) : defaultVal;
    } catch {
      return defaultVal;
    }
  }

  function set(key, value) {
    try {
      if (typeof value === 'object' && value !== null) {
        // Arrays can't carry a _ts property usefully for the sync merge
        // check — callers storing array data (e.g. setTasks) wrap it in a
        // plain object first so it gets stamped here.
        if (!Array.isArray(value)) {
          value._ts = Date.now();
        }
      }
      localStorage.setItem(key, JSON.stringify(value));
      if (window.FirebaseSync) {
        window.FirebaseSync.pushData(key, value);
      }
    } catch (e) {
      console.warn('Storage set failed', e);
    }
  }

  function storageKeys() {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    return keys.filter(Boolean);
  }

  function remove(key) {
    localStorage.removeItem(key);
  }

  // --- App State ---
  function getState()               { return { ...DEFAULT_STATE, ...get(KEYS.APP_STATE, {}) }; }
  function setState(partial)        { set(KEYS.APP_STATE, { ...getState(), ...partial }); }
  function isSetupComplete()        { return getState().setupComplete; }

  // ==============================================
  // Workout coach data
  // All keys start with df_ so they sync to the cloud like everything else.
  // Nothing here deletes a key: the cloud listener would put a deleted key
  // straight back, so removals are written as updated lists instead.
  // ==============================================

  const DEFAULT_COACH = {
    setupDone:    false,
    goal:         'tone',          // strength | tone | active
    level:        'returning',     // new | returning | regular
    trainingDays: [1, 3, 5],       // 0 = Sunday … 6 = Saturday
    reminderOn:   true,
    reminderTime: '07:30',
    bands:        [2, 3, 4],       // band levels owned (1–5)
    strength:     'band',          // band | gym | mix: what strength days use
    stepGoal:     10000,           // daily steps goal
  };

  function getCoach()          { return { ...DEFAULT_COACH, ...get(KEYS.COACH, {}) }; }
  function setCoach(partial)   { set(KEYS.COACH, { ...getCoach(), ...partial }); }

  // Workouts are stored one key per month: df_workouts_YYYY-MM = { items: [...] }
  function workoutKey(dateStr) { return KEYS.WORKOUT_PREFIX + dateStr.slice(0, 7); }
  function getWorkoutsForMonth(ym) {
    const raw = get(KEYS.WORKOUT_PREFIX + ym, null);
    return raw && raw.items ? raw.items : [];
  }
  function getAllWorkouts() {
    const all = [];
    storageKeys()
      .filter(k => k.startsWith(KEYS.WORKOUT_PREFIX))
      .forEach(k => {
        const raw = get(k, null);
        if (raw && Array.isArray(raw.items)) all.push(...raw.items);
      });
    return all.sort((a, b) => a.date === b.date
      ? String(a.startedAt || '').localeCompare(String(b.startedAt || ''))
      : a.date.localeCompare(b.date));
  }
  function saveWorkout(workout) {
    // Remove it from whichever month it was in (its date may have changed)
    storageKeys()
      .filter(k => k.startsWith(KEYS.WORKOUT_PREFIX))
      .forEach(k => {
        const raw = get(k, null);
        if (raw && Array.isArray(raw.items) && raw.items.some(w => w.id === workout.id) && k !== workoutKey(workout.date)) {
          set(k, { items: raw.items.filter(w => w.id !== workout.id) });
        }
      });
    const key   = workoutKey(workout.date);
    const items = (get(key, null) || { items: [] }).items.filter(w => w.id !== workout.id);
    items.push(workout);
    set(key, { items });
  }
  function deleteWorkout(id, dateStr) {
    const key = workoutKey(dateStr);
    const raw = get(key, null);
    if (!raw || !raw.items) return;
    set(key, { items: raw.items.filter(w => w.id !== id) });
  }

  // In-progress session, so leaving the app mid-workout loses nothing.
  function getDraft()          { const d = get(KEYS.DRAFT, null); return d && d.active ? d : null; }
  function setDraft(draft)     { set(KEYS.DRAFT, { ...draft, active: true }); }
  function clearDraft()        { set(KEYS.DRAFT, { active: false }); }

  // Away days: { items: [{ date, reason }] }
  function getAway()           { const raw = get(KEYS.AWAY, null); return raw && raw.items ? raw.items : []; }
  function setAway(items)      {
    const byDate = {};
    items.forEach(a => { byDate[a.date] = a; });
    set(KEYS.AWAY, { items: Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date)) });
  }
  function addAwayRange(from, to, reason) {
    const items = getAway();
    for (let d = from, i = 0; d <= to && i < 120; d = addDaysStr(d, 1), i++) items.push({ date: d, reason });
    setAway(items);
  }
  function removeAway(dates) {
    const drop = new Set(dates);
    setAway(getAway().filter(a => !drop.has(a.date)));
  }

  // Body weight log: { items: [{ date, kg }] }, one entry per day
  function getWeights()        { const raw = get(KEYS.WEIGHTS, null); return raw && raw.items ? raw.items : []; }
  // kg 0 (or less) removes that day's weigh-in.
  function logWeight(dateStr, kg) {
    const items = getWeights().filter(w => w.date !== dateStr);
    if (kg > 0) items.push({ date: dateStr, kg });
    items.sort((a, b) => a.date.localeCompare(b.date));
    set(KEYS.WEIGHTS, { items });
    const latest = items[items.length - 1];
    setState({ currentWeight: latest ? latest.kg : null });
  }

  // Daily steps: { items: [{ date, steps }] }, one total per day, last 120 days kept
  function getSteps()          { const raw = get(KEYS.STEPS, null); return raw && raw.items ? raw.items : []; }
  function logSteps(dateStr, steps) {
    const cutoff = addDaysStr(todayStr(), -120);
    const items = getSteps().filter(x => x.date !== dateStr && x.date >= cutoff);
    if (steps > 0) items.push({ date: dateStr, steps });
    items.sort((a, b) => a.date.localeCompare(b.date));
    set(KEYS.STEPS, { items });
  }

  function addDaysStr(dateStr, n) {
    const d = new Date(dateStr + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return toLocalDateStr(d);
  }

  // --- Date Utilities ---
  // Local calendar date as "YYYY-MM-DD" (NOT toISOString, which is UTC and
  // misdates anything before ~5:30AM for IST users)
  function toLocalDateStr(d) {
    const y   = d.getFullYear();
    const m   = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function todayStr() {
    return toLocalDateStr(new Date());
  }

  function offsetDateStr(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return toLocalDateStr(d);
  }

  function formatDate(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function formatDateShort(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  }

  function getWeekDates(referenceDate) {
    const d    = referenceDate ? new Date(referenceDate + 'T00:00:00') : new Date();
    const day  = d.getDay(); // 0=Sun
    const mon  = new Date(d);
    mon.setDate(d.getDate() - ((day + 6) % 7)); // Monday start
    return Array.from({ length: 7 }, (_, i) => {
      const dd = new Date(mon);
      dd.setDate(mon.getDate() + i);
      return toLocalDateStr(dd);
    });
  }

  // --- Reset ---
  function resetAll() {
    Object.keys(localStorage)
      .filter(k => k.startsWith('df_'))
      .forEach(k => localStorage.removeItem(k));
  }

  // --- UUID ---
  function uuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }

  return {
    getState, setState, isSetupComplete,
    getCoach, setCoach,
    getWorkoutsForMonth, getAllWorkouts, saveWorkout, deleteWorkout,
    getDraft, setDraft, clearDraft,
    getAway, setAway, addAwayRange, removeAway,
    getWeights, logWeight,
    getSteps, logSteps,
    todayStr, offsetDateStr, toLocalDateStr, addDaysStr, formatDate, formatDateShort, getWeekDates,
    resetAll, uuid,
  };
})();

// Classic <script> top-level `const` bindings aren't visible to ES modules
// (firebase.js loads as type="module", with its own separate scope) — they
// can only reach this via `window.Storage`. Without this line that property
// falls through to the browser's *native* Storage interface constructor
// (the one behind localStorage/sessionStorage), which has no setState().
window.Storage = Storage;
