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

   In the evening (default 7 PM, set in the app) it also sends one
   "tomorrow's plan" notification naming tomorrow's workout and why
   it was picked, based on what was logged today.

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
// GitHub's scheduler often runs the poll late or skips runs, so a notice is
// still sent if the poll comes late (once a day per notice, deduped below).
const REMINDER_LATE_MIN = 120;
const PLAN_LATE_MIN = 180;
const PLAN_LATEST_MIN = 23 * 60; // never send tomorrow's plan after 11 PM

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

// Workouts for the months that this week and last week touch, so the
// rotation and tomorrow's plan can see what was done recently.
function workoutsForWeek(data, today) {
  const months = new Set([
    CoachLogic.monthKey(CoachLogic.addDays(CoachLogic.weekStart(today), -7)),
    CoachLogic.monthKey(CoachLogic.weekStart(today)),
    CoachLogic.monthKey(today),
  ]);
  const all = [];
  months.forEach(m => {
    const raw = parse(data['df_workouts_' + m], null);
    if (raw && Array.isArray(raw.items)) all.push(...raw.items);
  });
  return all;
}

// Decide what (if anything) to send this user right now. Exported for tests.
// One-time demo of an offer notice (Dec 20-21, 2026), for the app owner's
// own account only (profile name Abhay). Sent once, then the banner shows on Home.
function buildOfferDemo(data, now) {
  const state = parse(data.df_app_state, null);
  if (!state || !state.fcmToken) return { skip: 'no-push-token' };
  if (String(state.name || '').trim().toLowerCase() !== 'abhay') return { skip: 'not-demo-account' };
  const today = localDateStrInTz(state.timezone || 'Asia/Kolkata', now);
  if (today < '2026-12-20' || today > '2026-12-21') return { skip: 'demo-over' };
  return { today, token: state.fcmToken, state, offerBanner: '2026-12-31',
    title: '🎁 December offer: 25% off', body: 'Test offer from DayForge. Open the app to see it on Home.', tag: 'dayforge-offer-test' };
}

function buildReminder(data, now) {
  const state = parse(data.df_app_state, null);
  if (!state) return { skip: 'no-app-state' };
  if (!state.notificationsOn) return { skip: 'notifications-off' };
  if (!state.fcmToken) return { skip: 'no-push-token' };
  if (!state.timezone) return { skip: 'no-timezone' };
  const coach = parse(data.df_coach, null);
  if (!coach || !coach.setupDone) return { skip: 'coach-not-set-up' };

  const today  = localDateStrInTz(state.timezone, now);
  const nowMin = localMinutesInTz(state.timezone, now);
  const away   = (parse(data.df_away, {}) || {}).items || [];
  const workouts = workoutsForWeek(data, today);

  const due = CoachLogic.reminderDue(today, nowMin, coach, workouts, away, POLL_WINDOW_MIN, REMINDER_LATE_MIN);
  if (!due) return { skip: 'not-due', today, nowMin };

  // Name the routine the app will suggest (needs all history for rotation,
  // but the last few weeks are enough to know what came last).
  const routine = WorkoutData.getRoutine(CoachLogic.suggestRoutine(today, coach, workouts, WorkoutData, away)) || WorkoutData.ROUTINES[0];
  const name = state.name && state.name !== 'Friend' ? state.name : '';
  const title = due.status === 'catchup'
    ? '💪 Catch-up workout today?'
    : `💪 ${name ? name + ', time' : 'Time'} for ${routine.name}`;
  const body = due.status === 'catchup'
    ? `${due.done} of ${due.target} this week. A session today keeps your streak going.`
    : `${due.done} of ${due.target} this week. ${gearLine(routine)}, about ${routine.minutes} minutes.`;
  return { today, token: state.fcmToken, state, title, body, tag: 'dayforge-workout-' + today };
}

// What to get ready for a routine.
function gearLine(routine) {
  const style = WorkoutData.routineStyle(routine);
  if (style === 'cardio') return routine.id === 'cardio_gym' ? 'Cardio at the gym' : 'Shoes on for cardio';
  if (style === 'gym') return 'Gym time';
  if (style === 'hiit' || routine.type === 'circuit') return 'No equipment needed';
  return 'Bands out';
}

// Evening "tomorrow's plan" notice. Exported for tests.
function buildPlanNotice(data, now) {
  const state = parse(data.df_app_state, null);
  if (!state) return { skip: 'no-app-state' };
  if (!state.notificationsOn) return { skip: 'notifications-off' };
  if (!state.fcmToken) return { skip: 'no-push-token' };
  if (!state.timezone) return { skip: 'no-timezone' };
  const coach = parse(data.df_coach, null);
  if (!coach || !coach.setupDone) return { skip: 'coach-not-set-up' };

  const today  = localDateStrInTz(state.timezone, now);
  const nowMin = localMinutesInTz(state.timezone, now);
  const away   = (parse(data.df_away, {}) || {}).items || [];
  const workouts = workoutsForWeek(data, today);

  const plan = nowMin > PLAN_LATEST_MIN ? null
    : CoachLogic.planDue(today, nowMin, coach, workouts, away, POLL_WINDOW_MIN, WorkoutData, PLAN_LATE_MIN);
  if (!plan) return { skip: 'plan-not-due', today, nowMin };
  const routine = WorkoutData.getRoutine(plan.routineId) || WorkoutData.ROUTINES[0];
  const title = plan.kind === 'catchup'
    ? `🗓️ Catch-up tomorrow: ${routine.name}`
    : `🗓️ Tomorrow: ${routine.name}`;
  const style = WorkoutData.routineStyle(routine);
  const body = `${plan.reason} About ${routine.minutes} min${routine.type === 'circuit' ? (style === 'hiit' ? ', no equipment needed' : ', no band needed') : style === 'gym' ? ' at the gym' : ''}.`;
  return { today, token: state.fcmToken, state, title, body, tag: 'dayforge-plan-' + today };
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
      const data = userDoc.data();
      const notices = [['workout-reminder', buildReminder(data, now)], ['tomorrow-plan', buildPlanNotice(data, now)], ['offer-demo-dec20', buildOfferDemo(data, now)]];
      if (debug) notices.forEach(([id, r]) =>
        summary.debug.push({ uid: uid.slice(0, 6) + '…', notice: id, skip: r.skip || null, today: r.today, nowMin: r.nowMin }));

      for (const [blockId, r] of notices) {
      if (r.skip) continue;

      // Send each kind of notice at most once per user per day.
      const notifiedRef = db.collection('users').doc(uid).collection('_notified').doc(r.today);
      const notifiedSnap = await notifiedRef.get();
      const sent = new Set(notifiedSnap.exists ? (notifiedSnap.data().blockIds || []) : []);
      if (sent.has(blockId)) continue;

      try {
        await messaging.send({
          token: r.token,
          webpush: { notification: { title: r.title, body: r.body, icon: '/icon.svg', tag: r.tag } },
        });
        sent.add(blockId);
        await notifiedRef.set({ blockIds: Array.from(sent) });
        if (r.offerBanner) {
          // Show the offer banner on Home once the phone syncs.
          await db.collection('users').doc(uid).set(
            { df_app_state: JSON.stringify({ ...r.state, offerBanner: r.offerBanner, _ts: Date.now() }) }, { merge: true });
        }
        summary.usersNotified++;
      } catch (sendErr) {
        if (sendErr.code === 'messaging/registration-token-not-registered' ||
            sendErr.code === 'messaging/invalid-registration-token') {
          await db.collection('users').doc(uid).set(
            // _ts and pushStale tell the phone to fetch a new token next time it opens.
            { df_app_state: JSON.stringify({ ...r.state, fcmToken: null, pushStale: true, _ts: Date.now() }) }, { merge: true });
          summary.tokensPruned++;
        } else {
          summary.errors.push(`${uid.slice(0, 6)}…: ${sendErr.message}`);
        }
        break;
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
module.exports.buildOfferDemo = buildOfferDemo;
module.exports.buildPlanNotice = buildPlanNotice;
module.exports.helpers = { getApp, parse, localDateStrInTz };
