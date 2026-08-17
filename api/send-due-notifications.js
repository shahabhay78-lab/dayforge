/* ============================================
   api/send-due-notifications.js — Vercel serverless function

   Polled every ~5 minutes by a GitHub Actions cron workflow
   (.github/workflows/notify-cron.yml). For every user with
   notifications enabled and a registered FCM token, finds
   schedule blocks starting within the poll window and sends
   a real push notification — this is what makes alerts arrive
   even with the phone locked and the app fully closed, since
   delivery happens at the OS/push-service level, not in page JS.

   Required env vars (set in Vercel dashboard, never in chat/repo):
     CRON_SECRET                 — shared secret checked against
                                    the x-cron-secret request header
     FIREBASE_SERVICE_ACCOUNT_KEY — full Firebase service account
                                    JSON (Project Settings > Service
                                    Accounts > Generate new private key)
   ============================================ */

const admin = require('firebase-admin');

const POLL_WINDOW_MIN = 5; // must match the cron interval in the workflow

function getApp() {
  if (admin.apps.length) return admin.app();
  const keyJson = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (!keyJson) throw new Error('FIREBASE_SERVICE_ACCOUNT_KEY is not set');
  const serviceAccount = JSON.parse(keyJson);
  return admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
}

function localDateStrInTz(timeZone) {
  // "en-CA" formats as YYYY-MM-DD, which matches the client's toLocalDateStr format
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date());
}

function localMinutesInTz(timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  }).formatToParts(new Date());
  const h = Number(parts.find(p => p.type === 'hour').value);
  const m = Number(parts.find(p => p.type === 'minute').value);
  return h * 60 + m;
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
  switch (block.type) {
    case 'exercise': return `Get your body moving. You've got this! 💪`;
    case 'meal':     return `${block.label}. Nourish that brain!`;
    case 'break':    return `Step away from the screen. You've earned it!`;
    case 'sleep':    return `Start winding down. A good night's sleep = a great tomorrow.`;
    default:         return `"${block.label}" is starting. Let's focus!`;
  }
}

module.exports = async (req, res) => {
  if (req.headers['x-cron-secret'] !== process.env.CRON_SECRET || !process.env.CRON_SECRET) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  let app;
  try {
    app = getApp();
  } catch (e) {
    res.status(500).json({ error: e.message });
    return;
  }

  const db = admin.firestore(app);
  const messaging = admin.messaging(app);

  const usersSnap = await db.collection('users').get();
  const summary = { usersScanned: 0, usersNotified: 0, tokensPruned: 0, errors: [] };

  for (const userDoc of usersSnap.docs) {
    summary.usersScanned++;
    const uid = userDoc.id;
    const data = userDoc.data();

    try {
      const state = data.df_app_state ? JSON.parse(data.df_app_state) : null;
      if (!state || !state.notificationsOn || !state.fcmToken || !state.timezone) continue;

      const today = localDateStrInTz(state.timezone);
      const nowMin = localMinutesInTz(state.timezone);

      const dayPlanRaw = data['df_day_' + today];
      if (!dayPlanRaw) continue;
      const dayPlan = JSON.parse(dayPlanRaw);
      const schedule = dayPlan.schedule || [];

      const notifiedRef = db.collection('users').doc(uid).collection('_notified').doc(today);
      const notifiedSnap = await notifiedRef.get();
      const alreadyNotified = new Set(notifiedSnap.exists ? (notifiedSnap.data().blockIds || []) : []);

      const due = schedule.filter(b =>
        b.status !== 'done' &&
        b.startMin - nowMin >= 0 &&
        b.startMin - nowMin < POLL_WINDOW_MIN &&
        !alreadyNotified.has(b.id)
      );

      if (due.length === 0) continue;

      for (const block of due) {
        try {
          await messaging.send({
            token: state.fcmToken,
            webpush: {
              notification: {
                title: getBlockTitle(block),
                body: getBlockBody(block),
                icon: '/icon.svg',
                tag: 'dayforge-' + block.id,
              },
            },
          });
          alreadyNotified.add(block.id);
        } catch (sendErr) {
          if (sendErr.code === 'messaging/registration-token-not-registered' ||
              sendErr.code === 'messaging/invalid-registration-token') {
            await db.collection('users').doc(uid).set(
              { df_app_state: JSON.stringify({ ...state, fcmToken: null }) },
              { merge: true }
            );
            summary.tokensPruned++;
          } else {
            summary.errors.push(`${uid}/${block.id}: ${sendErr.message}`);
          }
        }
      }

      await notifiedRef.set({ blockIds: Array.from(alreadyNotified) });
      summary.usersNotified++;
    } catch (e) {
      summary.errors.push(`${uid}: ${e.message}`);
    }
  }

  res.status(200).json(summary);
};
