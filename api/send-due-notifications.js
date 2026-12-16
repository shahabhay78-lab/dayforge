/* ============================================
   api/send-due-notifications.js — Vercel serverless function

   Polled every ~5 minutes by a GitHub Actions cron workflow
   (.github/workflows/notify-cron.yml). For every signed-in user
   with notifications on and a registered push token, it decides
   whether a workout reminder is due right now and sends a real
   push, so it arrives with the phone locked and the app closed.

   A reminder is due when, in the user's own time zone:
   - reminders are on and it's their reminder time (within the poll window),
   - today is a planned training day, or a catch-up day because the
     week's goal can't be met on the remaining planned days,
   - today is not marked as away, and
   - no workout has been logged today.
   The rules live in js/coach-logic.js, shared with the app.

   Required env vars (set in Vercel dashboard, never in chat/repo):
     CRON_SECRET                  — shared secret checked against
                                    the x-cron-secret request header
     FIREBASE_SERVICE_ACCOUNT_KEY — full Firebase service account
                                    JSON (Project Settings > Service
                                    Accounts > Generate new private key)
   ============================================ */

const admin = require('firebase-admin');
const CoachLogic  = require('../js/coach-logic.js');
const WorkoutData = require('../js/workout-data.js');

const POLL_WINDOW_MIN = 5; // must match the cron interval in the workflow

function getApp() {
  if (admin.apps.length) return admin.app();
  const keyJson = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (!keyJson) throw new Error('FIREBASE_SERVICE_ACCOUNT_KEY is not set');
  const serviceAccount = JSON.parse(keyJson);
  return admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
}

function localDateStrInTz(timeZone, now) {
  // "en-CA" formats as YYYY-MM-DD, which matches the client's date strings
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function localMinutesInTz(timeZone, now) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(now);
  const h = Number(parts.find(p => p.type === 'hour').value);
  const m = Number(parts.find(p => p.type === 'minute').value);
  return h * 60 + m;
}

function parse(json, fallback) {
  try { return json ? JSON.parse(json) : fallback; } catch (e) { return fallback; }
}

// Workouts for the months that today's week touches.
function workoutsForWeek(data, today) {
  const months = new Set([CoachLogic.monthKey(CoachLogic.weekStart(today)), CoachLogic.monthKey(today)]);
  const all = [];
  months.forEach(m => {
    const raw = parse(data['df_workouts_' + m], null);
    if (raw && Array.isArray(raw.items)) all.push(...raw.items);
  });
  return all;
}

// Decide what (if anything) to send this user right now. Exported for tests.
function buildReminder(data, now) {
  const state = parse(data.df_app_state, null);
  if (!state || !state.notificationsOn || !state.fcmToken || !state.timezone) return { skip: 'no-state-token-or-tz' };
  const coach = parse(data.df_coach, null);
  if (!coach || !coach.setupDone) return { skip: 'coach-not-set-up' };

  const today  = localDateStrInTz(state.timezone, now);
  const nowMin = localMinutesInTz(state.timezone, now);
  const away   = (parse(data.df_away, {}) || {}).items || [];
  const workouts = workoutsForWeek(data, today);

  const due = CoachLogic.reminderDue(today, nowMin, coach, workouts, away, POLL_WINDOW_MIN);
  if (!due) return { skip: 'not-due', today, nowMin };

  // Name the routine the app will suggest (needs all history for rotation,
  // but the last few weeks are enough to know what came last).
  const routine = WorkoutData.getRoutine(CoachLogic.nextRoutineId(coach, workouts)) || WorkoutData.ROUTINES[0];
  const name = state.name && state.name !== 'Friend' ? state.name : '';
  const title = due.status === 'catchup'
    ? '💪 Catch-up workout today?'
    : `💪 ${name ? name + ', time' : 'Time'} for ${routine.name}`;
  const body = due.status === 'catchup'
    ? `${due.done} of ${due.target} this week. A session today keeps your streak going.`
    : `${due.done} of ${due.target} this week. Bands out, about ${routine.minutes} minutes.`;
  return { today, token: state.fcmToken, state, title, body, tag: 'dayforge-workout-' + today };
}

async function handler(req, res) {
  if (!process.env.CRON_SECRET || req.headers['x-cron-secret'] !== process.env.CRON_SECRET) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  let app;
  try { app = getApp(); }
  catch (e) { res.status(500).json({ error: e.message }); return; }

  const db = admin.firestore(app);
  const messaging = admin.messaging(app);
  const debug = req.query && req.query.debug === '1';
  const summary = { usersScanned: 0, usersNotified: 0, tokensPruned: 0, errors: [] };
  if (debug) summary.debug = [];

  const now = new Date();
  const usersSnap = await db.collection('users').get();

  for (const userDoc of usersSnap.docs) {
    summary.usersScanned++;
    const uid = userDoc.id;
    try {
      const r = buildReminder(userDoc.data(), now);
      if (debug) summary.debug.push({ uid: uid.slice(0, 6) + '…', skip: r.skip || null, today: r.today, nowMin: r.nowMin });
      if (r.skip) continue;

      // Send at most one workout reminder per user per day.
      const notifiedRef = db.collection('users').doc(uid).collection('_notified').doc(r.today);
      const notifiedSnap = await notifiedRef.get();
      const sent = new Set(notifiedSnap.exists ? (notifiedSnap.data().blockIds || []) : []);
      if (sent.has('workout-reminder')) continue;

      try {
        await messaging.send({
          token: r.token,
          webpush: { notification: { title: r.title, body: r.body, icon: '/icon.svg', tag: r.tag } },
        });
        sent.add('workout-reminder');
        await notifiedRef.set({ blockIds: Array.from(sent) });
        summary.usersNotified++;
      } catch (sendErr) {
        if (sendErr.code === 'messaging/registration-token-not-registered' ||
            sendErr.code === 'messaging/invalid-registration-token') {
          await db.collection('users').doc(uid).set(
            { df_app_state: JSON.stringify({ ...r.state, fcmToken: null }) }, { merge: true });
          summary.tokensPruned++;
        } else {
          summary.errors.push(`${uid.slice(0, 6)}…: ${sendErr.message}`);
        }
      }
    } catch (e) {
      summary.errors.push(`${uid.slice(0, 6)}…: ${e.message}`);
    }
  }

  res.status(200).json(summary);
}

module.exports = handler;
module.exports.buildReminder = buildReminder;
