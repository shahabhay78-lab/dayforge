/* ============================================
   api/push-test.js — "Test push" button in Settings

   Sends one real push to this phone through the same route the reminders
   use (Firebase Cloud Messaging), so you can check that notifications
   arrive with the app closed. It also says what the evening plan notice
   will do today, so "why didn't I get it?" has an answer.

   POST JSON with header  Authorization: Bearer <Firebase ID token>
     { token, kind? }  -> { sent: true, plan } | { sent: false, code, error, plan }
   kind 'offer' sends a test offer notice instead (still to this phone only).
   ============================================ */

const admin = require('firebase-admin');
const CoachLogic  = require('../js/coach-logic.js');
const WorkoutData = require('../js/workout-data.js');
const notify = require('./send-due-notifications.js');
const { getApp, parse, localDateStrInTz } = notify.helpers;

// What the evening plan notice does today for this user. Exported for tests.
function planStatus(data, now, sentIds) {
  const state = parse(data.df_app_state, {}) || {};
  const coach = parse(data.df_coach, {}) || {};
  const tz = state.timezone || 'Asia/Kolkata';
  const today = localDateStrInTz(tz, now);
  const out = { today, planOn: coach.planOn !== false, planTime: coach.planTime || '19:00', sentToday: (sentIds || []).includes('tomorrow-plan') };
  if (!coach.setupDone) return Object.assign(out, { tomorrow: 'unknown' });
  const away = (parse(data.df_away, {}) || {}).items || [];
  const workouts = [];
  Object.keys(data).forEach(k => {
    if (!k.startsWith('df_workouts_')) return;
    const raw = parse(data[k], null);
    if (raw && Array.isArray(raw.items)) workouts.push(...raw.items);
  });
  const plan = CoachLogic.planTomorrow(today, coach, workouts, away, WorkoutData);
  out.tomorrow = plan.kind;           // train | catchup | rest | away
  const r = plan.routineId && WorkoutData.getRoutine(plan.routineId);
  if (r) out.routine = r.name;
  return out;
}

async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST only' }); return; }
  let app;
  try { app = getApp(); } catch (e) { res.status(500).json({ error: 'server not configured' }); return; }

  const authz = req.headers.authorization || '';
  const idToken = authz.startsWith('Bearer ') ? authz.slice(7) : '';
  let uid;
  try { uid = (await admin.auth(app).verifyIdToken(idToken)).uid; }
  catch (e) { res.status(401).json({ error: 'Please sign in again.' }); return; }

  const body = typeof req.body === 'string' ? parse(req.body, {}) : (req.body || {});
  const db = admin.firestore(app);
  const snap = await db.collection('users').doc(uid).get();
  const data = snap.exists ? snap.data() : {};
  const state = parse(data.df_app_state, {}) || {};
  const now = new Date();
  const today = localDateStrInTz(state.timezone || 'Asia/Kolkata', now);
  const notified = await db.collection('users').doc(uid).collection('_notified').doc(today).get();
  const plan = planStatus(data, now, notified.exists ? notified.data().blockIds : []);
  plan.serverHasToken = !!state.fcmToken;
  plan.tokenMatches = !!body.token && body.token === state.fcmToken;

  const token = body.token || state.fcmToken;
  if (!token) { res.json({ sent: false, code: 'no-token', error: 'This phone has no push token yet.', plan }); return; }
  try {
    // kind 'offer': a test of an offer-style notice, sent to this phone only.
    const note = body.kind === 'offer'
      ? { title: '🎁 December offer: 25% off', body: 'Test offer from DayForge. Open the app to see it on Home.', icon: '/icon.svg', tag: 'dayforge-offer-test' }
      : { title: '✅ DayForge test', body: 'Push notifications reach this phone, even with the app closed.', icon: '/icon.svg', tag: 'dayforge-test' };
    await admin.messaging(app).send({ token, webpush: { notification: note } });
    // Make sure the reminders use this same phone.
    if (body.token && body.token !== state.fcmToken) {
      await db.collection('users').doc(uid).set({ df_app_state: JSON.stringify({ ...state, fcmToken: body.token, pushStale: false, _ts: Date.now() }) }, { merge: true });
      plan.tokenMatches = true;
    }
    res.json({ sent: true, plan });
  } catch (e) {
    res.json({ sent: false, code: e.code || 'send-failed', error: e.message, plan });
  }
}

module.exports = handler;
module.exports.planStatus = planStatus;
