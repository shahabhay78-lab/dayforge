/* ============================================
   notifications.js — notification permission, in-app
   reminders and the chime.

   Two paths reach the phone:
   1. While the app is open, a timer here shows the reminder.
   2. With the app closed, api/send-due-notifications.js sends a
      real push (called every 5 minutes by an external cron service).
   Settings > "Send a test push" sends one real push through api/push-test.js.
   ============================================ */

const Notifications = (() => {
  let reminderTimer = null;
  let audioCtx      = null;

  async function requestPermission() {
    if (!('Notification' in window)) return false;
    let granted;
    if (Notification.permission === 'granted') granted = true;
    else if (Notification.permission === 'denied') granted = false;
    else granted = (await Notification.requestPermission()) === 'granted';
    // Also register this device for push with the app closed (needs sign-in).
    if (granted && window.FirebaseSync) window.FirebaseSync.registerPushToken();
    return granted;
  }

  function permission() {
    return ('Notification' in window) ? Notification.permission : 'unsupported';
  }

  function show(title, body) {
    if (permission() !== 'granted') return;
    if (!Storage.getState().notificationsOn) return;
    const options = { body, icon: 'icon.svg', badge: 'icon.svg', tag: 'dayforge-' + Date.now() };
    try {
      // Android Chrome only allows notifications through the service worker.
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready.then(reg => reg.showNotification(title, options));
      } else {
        const n = new Notification(title, options);
        n.onclick = () => { window.focus(); n.close(); };
      }
      if (Storage.getState().soundOn) playChime();
    } catch (e) {
      console.warn('Notification failed:', e);
    }
  }

  // Schedule today's workout reminder while the app stays open.
  // `decide(nowMin)` returns reminder text or null (see coach.js).
  function scheduleReminder(reminderTime, decide) {
    clearTimeout(reminderTimer);
    reminderTimer = null;
    if (!reminderTime) return;
    const [h, m] = reminderTime.split(':').map(Number);
    const now = new Date();
    const at  = new Date(now);
    at.setHours(h, m, 0, 0);
    const ms = at - now;
    if (ms <= 0 || ms > 24 * 3600 * 1000) return;
    reminderTimer = setTimeout(() => {
      const text = decide(h * 60 + m);
      if (text) show(text.title, text.body);
    }, ms);
  }

  function playChime() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc  = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.frequency.value = freq;
        osc.type = 'sine';
        const t = audioCtx.currentTime + i * 0.12;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.15, t + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
        osc.start(t);
        osc.stop(t + 0.5);
      });
    } catch (e) { /* audio blocked until the first tap, that's fine */ }
  }

  window.addEventListener('click', () => {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) {}
  }, { once: true });

  function sendTest() {
    show('💪 DayForge', 'Notifications are on. I\'ll remind you on training days.');
  }

  return { requestPermission, permission, show, scheduleReminder, playChime, sendTest };
})();
