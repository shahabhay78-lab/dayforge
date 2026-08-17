/* ============================================
   storage.js — localStorage persistence layer
   ============================================ */

const Storage = (() => {
  const KEYS = {
    APP_STATE:    'df_app_state',
    STREAKS:      'df_streaks',
    REWARDS:      'df_rewards',
    DAY_PREFIX:   'df_day_',
    TASKS_PREFIX: 'df_tasks_',
    WEEK_REWARDS: 'df_week_rewards',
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

  const DEFAULT_STREAKS = {
    daily:          0,
    dailyLastDate:  null,
    exercise:       0,
    exerciseLastDate: null,
    exerciseSkippedDays: 0, // consecutive skips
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

  function remove(key) {
    localStorage.removeItem(key);
  }

  // --- App State ---
  function getState()               { return { ...DEFAULT_STATE, ...get(KEYS.APP_STATE, {}) }; }
  function setState(partial)        { set(KEYS.APP_STATE, { ...getState(), ...partial }); }
  function isSetupComplete()        { return getState().setupComplete; }

  // --- Streaks ---
  function getStreaks()             { return { ...DEFAULT_STREAKS, ...get(KEYS.STREAKS, {}) }; }
  function setStreaks(partial)      { set(KEYS.STREAKS, { ...getStreaks(), ...partial }); }

  function updateDailyStreak() {
    const s   = getStreaks();
    const today = todayStr();
    if (s.dailyLastDate === today) return s; // already counted
    const yesterday = offsetDateStr(-1);
    const streak = s.dailyLastDate === yesterday ? s.daily + 1 : 1;
    const updated = { ...s, daily: streak, dailyLastDate: today };
    set(KEYS.STREAKS, updated);
    return updated;
  }

  function updateExerciseStreak(didExercise, dateStr) {
    const date = dateStr || todayStr();
    // Always update the day plan flag first
    updateDayPlan(date, { exerciseDone: didExercise });
    // Then recompute streak from actual stored data (never increment blindly)
    return recomputeExerciseStreak();
  }

  // Recompute exercise streak from actual stored day plans — single source of truth
  function recomputeExerciseStreak() {
    const s = getStreaks();
    let streak   = 0;
    let lastDate = null;

    // Walk backwards from today — count consecutive days with exerciseDone:true
    for (let i = 0; i <= 90; i++) {
      const d    = offsetDateStr(-i);
      const plan = getDayPlan(d);

      // A day counts if exerciseDone is true OR if the schedule has a done exercise block
      const dayDone = plan && (
        plan.exerciseDone === true ||
        (plan.schedule || []).some(b => b.type === 'exercise' && b.status === 'done')
      );

      if (dayDone) {
        streak++;
        if (!lastDate) lastDate = d;
      } else {
        break; // streak broken — stop counting
      }
    }

    const updated = {
      ...s,
      exercise: streak,
      exerciseLastDate: lastDate,
      exerciseSkippedDays: streak === 0 ? (s.exerciseSkippedDays || 0) + 1 : 0,
    };
    set(KEYS.STREAKS, updated);
    return updated;
  }

  // --- Day Plans ---
  function getDayKey(dateStr)       { return KEYS.DAY_PREFIX + dateStr; }
  function getDayPlan(dateStr)      { return get(getDayKey(dateStr), null); }
  function setDayPlan(dateStr, plan){ set(getDayKey(dateStr), plan); }
  function updateDayPlan(dateStr, partial) {
    const existing = getDayPlan(dateStr) || {};
    set(getDayKey(dateStr), { ...existing, ...partial });
  }

  // --- Tasks ---
  // Stored wrapped as { items: [...] } (not a bare array) so set() can stamp
  // _ts on it — arrays are skipped by the _ts stamping below, which used to
  // mean the cloud-sync "local wins if newer" conflict check never applied
  // to task data at all. Old bare-array payloads are still read correctly
  // for a seamless migration.
  function getTasksKey(dateStr)     { return KEYS.TASKS_PREFIX + dateStr; }
  function getTasks(dateStr) {
    const raw = get(getTasksKey(dateStr), null);
    if (!raw) return [];
    if (Array.isArray(raw)) return raw; // legacy pre-migration format
    return raw.items || [];
  }
  function setTasks(dateStr, tasks) { set(getTasksKey(dateStr), { items: tasks }); }
  function addTask(dateStr, task)   {
    const tasks = getTasks(dateStr);
    tasks.push(task);
    setTasks(dateStr, tasks);
  }
  function updateTask(dateStr, taskId, partial) {
    const tasks = getTasks(dateStr).map(t => t.id === taskId ? { ...t, ...partial } : t);
    setTasks(dateStr, tasks);
  }
  function removeTask(dateStr, taskId) {
    setTasks(dateStr, getTasks(dateStr).filter(t => t.id !== taskId));
  }

  // Get tasks that were pending (not completed) from yesterday
  function getPendingFromDate(dateStr) {
    return getTasks(dateStr).filter(t => t.status === 'pending' || t.status === 'in_progress');
  }

  // --- Weekly Rewards ---
  function getWeekRewards()         { return get(KEYS.WEEK_REWARDS, []); }
  function addWeekReward(reward)    {
    const arr = getWeekRewards();
    arr.push({ ...reward, date: todayStr() });
    set(KEYS.WEEK_REWARDS, arr);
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
    getStreaks, setStreaks, updateDailyStreak, updateExerciseStreak, recomputeExerciseStreak,
    getDayPlan, setDayPlan, updateDayPlan,
    getTasks, setTasks, addTask, updateTask, removeTask, getPendingFromDate,
    getWeekRewards, addWeekReward,
    todayStr, offsetDateStr, toLocalDateStr, formatDate, formatDateShort, getWeekDates,
    resetAll, uuid,
  };
})();

// Classic <script> top-level `const` bindings aren't visible to ES modules
// (firebase.js loads as type="module", with its own separate scope) — they
// can only reach this via `window.Storage`. Without this line that property
// falls through to the browser's *native* Storage interface constructor
// (the one behind localStorage/sessionStorage), which has no setState().
window.Storage = Storage;
