/* ============================================
   notifications.js — Browser Notification API
   ============================================ */

const Notifications = (() => {
  // Sync with actual browser permission on load
  let permission = ('Notification' in window) ? Notification.permission : 'denied';
  let timers     = [];
  let audioCtx   = null;

  /* -----------------------------------------------
     Request notification permission
  ----------------------------------------------- */
  async function requestPermission() {
    if (!('Notification' in window)) return false;
    let granted;
    if (Notification.permission === 'granted') { permission = 'granted'; granted = true; }
    else if (Notification.permission === 'denied') { permission = 'denied'; granted = false; }
    else {
      const result = await Notification.requestPermission();
      permission = result;
      granted = result === 'granted';
    }
    // Also register this device for real (closed-app) push, if signed in.
    if (granted && window.FirebaseSync) window.FirebaseSync.registerPushToken();
    return granted;
  }

  /* -----------------------------------------------
     Show a browser notification
  ----------------------------------------------- */
  function show(title, body, icon = '⚡') {
    // Always read live browser permission (not just our cached var)
    const perm = ('Notification' in window) ? Notification.permission : 'denied';
    if (perm !== 'granted') return;
    const state = Storage.getState();
    if (!state.notificationsOn) return;

    const options = {
      body,
      icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">' + encodeURIComponent(icon) + '</text></svg>',
      badge: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">⚡</text></svg>',
      tag: 'dayforge-' + Date.now(),
      requireInteraction: false,
      silent: false,
    };

    try {
      // Android Chrome throws "Illegal constructor" on `new Notification()`
      // directly from a page — it requires going through an active service
      // worker instead. Use it when one is already controlling this page;
      // otherwise fall back to the plain constructor (desktop browsers,
      // or a page's very first load before the SW has taken control).
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready.then(reg => reg.showNotification(title, options));
      } else {
        const n = new Notification(title, options);
        n.onclick = () => { window.focus(); n.close(); };
        setTimeout(() => n.close(), 8000);
      }

      // Play chime if enabled
      const state2 = Storage.getState();
      if (state2.soundOn) playChime();
    } catch (e) {
      console.warn('Notification failed:', e);
    }
  }

  /* -----------------------------------------------
     Schedule notifications for all blocks in a day
  ----------------------------------------------- */
  function scheduleAll(schedule) {
    clearAll();
    // Always sync permission with actual browser state
    permission = ('Notification' in window) ? Notification.permission : 'denied';
    const state = Storage.getState();
    if (!state.notificationsOn || permission !== 'granted') return;

    const now  = new Date();
    const nowM = now.getHours() * 60 + now.getMinutes();

    for (const block of schedule) {
      // Notify 2 minutes before block starts
      const alertMin = block.startMin - 2;
      if (alertMin <= nowM) continue; // already past

      const msFromNow = (alertMin - nowM) * 60 * 1000 -
                        (now.getSeconds() * 1000 + now.getMilliseconds());
      if (msFromNow <= 0) continue;

      const title = getBlockTitle(block);
      const body  = getBlockBody(block);
      const icon  = block.icon || '⚡';

      const timer = setTimeout(() => {
        show(title, body, icon);
      }, msFromNow);

      timers.push(timer);

      // Also notify exactly at start time for exercise
      if (block.type === 'exercise') {
        const msAtStart = (block.startMin - nowM) * 60 * 1000 -
                          (now.getSeconds() * 1000 + now.getMilliseconds());
        if (msAtStart > 0) {
          const exTimer = setTimeout(() => {
            show('💪 EXERCISE TIME!', 'No excuses today. 20 minutes. GO! 🔥', '🏋️');
          }, msAtStart);
          timers.push(exTimer);
        }
      }
    }
  }

  function getBlockTitle(block) {
    switch (block.type) {
      case 'exercise': return '💪 Exercise Starting Soon!';
      case 'meal':     return '🍽️ Meal Time!';
      case 'break':    return '☕ Break Time!';
      case 'sleep':    return '😴 Wind Down — Sleep Soon!';
      default:         return `⏰ Starting: ${block.label}`;
    }
  }

  function getBlockBody(block) {
    const time = Scheduler.displayTime(block.startTime);
    switch (block.type) {
      case 'exercise': return `Get your body moving at ${time}. You've got this! 💪`;
      case 'meal':     return `${block.label} at ${time}. Nourish that brain!`;
      case 'break':    return `Step away from the screen. You've earned it!`;
      case 'sleep':    return `Start winding down. A good night's sleep = a great tomorrow.`;
      default:         return `"${block.label}" starts at ${time}. Let's focus!`;
    }
  }

  /* -----------------------------------------------
     Clear all pending notification timers
  ----------------------------------------------- */
  function clearAll() {
    timers.forEach(t => clearTimeout(t));
    timers = [];
  }

  /* -----------------------------------------------
     Play a simple chime using Web Audio API
  ----------------------------------------------- */
  /* -----------------------------------------------
     Play a simple chime using Web Audio API
  ----------------------------------------------- */
  function playChime() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
      const freqs = [523.25, 659.25, 783.99]; // C5, E5, G5
      freqs.forEach((freq, i) => {
        const osc   = audioCtx.createOscillator();
        const gain  = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.frequency.value = freq;
        osc.type = 'sine';
        gain.gain.setValueAtTime(0, audioCtx.currentTime + i * 0.12);
        gain.gain.linearRampToValueAtTime(0.15, audioCtx.currentTime + i * 0.12 + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + i * 0.12 + 0.5);
        osc.start(audioCtx.currentTime + i * 0.12);
        osc.stop(audioCtx.currentTime + i * 0.12 + 0.5);
      });
    } catch (e) {
      // Audio context may be blocked before user interaction — that's fine
      console.warn('Audio play failed:', e);
    }
  }

  // Initialize audio context on first user interaction to unlock it (especially for iOS)
  window.addEventListener('click', () => {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch(e) {}
  }, { once: true });

  /* -----------------------------------------------
     Test notification (for settings)
  ----------------------------------------------- */
  function sendTest() {
    show('⚡ DayForge', 'Notifications are working! You\'ll be notified before each block.', '⚡');
  }

  return {
    requestPermission,
    show,
    scheduleAll,
    clearAll,
    playChime,
    sendTest,
  };
})();
