/* ============================================
   api/partner.js — Vercel serverless function for two-player mode

   Two people, each signed in on their own phone, pair up with a
   one-time invite code. Each keeps their own log, streak and away days.
   This endpoint returns only a small summary of the partner (name,
   this week's count against their own goal, streak, last workout,
   daily step totals) and
   never their sets, weight or notes.

   POST JSON with header  Authorization: Bearer <Firebase ID token>
     { action: 'status' }            -> paired? board : { paired:false, code? }
     { action: 'invite' }            -> { code }   (valid 7 days)
     { action: 'join', code }        -> board
     { action: 'cheer' }             -> { sent }   (push to partner, 3 a day)
     { action: 'leave' }             -> { paired:false }
   ============================================ */

const admin = require('firebase-admin');
const CoachLogic  = require('../js/coach-logic.js');
const WorkoutData = require('../js/workout-data.js');
const { getApp, parse, localDateStrInTz } = require('./send-due-notifications.js').helpers;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const INVITE_DAYS = 7;
const CHEERS_PER_DAY = 3;

function newCode() {
  let c = '';
  for (let i = 0; i < 6; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return c;
}

function allWorkouts(data) {
  const all = [];
  Object.keys(data || {}).forEach(k => {
    if (!k.startsWith('df_workouts_')) return;
    const raw = parse(data[k], null);
    if (raw && Array.isArray(raw.items)) all.push(...raw.items);
  });
  return all;
}

// Everything the board needs about one person, from their user doc.
function personFrom(data) {
  const state = parse(data.df_app_state, {}) || {};
  const coach = parse(data.df_coach, {}) || {};
  const name = state.name && state.name !== 'Friend' && state.name !== 'friend' ? state.name : 'Partner';
  return {
    name,
    timezone: state.timezone || 'Asia/Kolkata',
    goal: (coach.trainingDays || []).length || 3,
    workouts: allWorkouts(data),
    away: (parse(data.df_away, {}) || {}).items || [],
    steps: (parse(data.df_steps, {}) || {}).items || [],
    stepGoal: Number(coach.stepGoal) || 10000,
    state,
  };
}

function lastWorkout(person) {
  const sorted = CoachLogic.sortedWorkouts(person.workouts);
  const w = sorted[sorted.length - 1];
  if (!w) return null;
  const r = w.routineId && WorkoutData.getRoutine(w.routineId);
  return { date: w.date, name: (r && r.name) || w.name || 'Workout', minutes: w.minutes || null };
}

// The board, seen by `me`. Exported for tests.
function buildBoard(meData, partnerData, now, pairedOn) {
  const me = personFrom(meData), partner = personFrom(partnerData);
  const today = localDateStrInTz(me.timezone, now || new Date());
  const partnerToday = localDateStrInTz(partner.timezone, now || new Date());
  const cmp = CoachLogic.duoCompare(today, me, partner, 8, pairedOn);
  const awaySet = CoachLogic.awaySet(partner.away);
  return {
    paired: true,
    today,
    me: { name: me.name, ...cmp.me },
    partner: {
      name: partner.name, ...cmp.partner,
      last: lastWorkout(partner),
      doneToday: CoachLogic.sortedWorkouts(partner.workouts).some(w => w.date === partnerToday),
      awayToday: awaySet.has(partnerToday),
    },
    leader: cmp.leader, bothHit: cmp.bothHit, tally: cmp.tally,
    steps: {
      me: CoachLogic.stepsWeek(CoachLogic.weekStart(today), today, me.steps, me.stepGoal),
      partner: CoachLogic.stepsWeek(CoachLogic.weekStart(partnerToday), partnerToday, partner.steps, partner.stepGoal),
    },
  };
}

async function findPair(db, uid) {
  const snap = await db.collection('pairs').where('members', 'array-contains', uid).limit(1).get();
  return snap.empty ? null : snap.docs[0];
}

async function boardFor(db, uid, pairDoc) {
  const other = pairDoc.data().members.find(m => m !== uid);
  const [meSnap, otherSnap] = await Promise.all([db.collection('users').doc(uid).get(), db.collection('users').doc(other).get()]);
  const meData = meSnap.exists ? meSnap.data() : {};
  const created = pairDoc.data().createdAt;
  const pairedOn = created ? localDateStrInTz(personFrom(meData).timezone, new Date(created)) : null;
  const otherData = otherSnap.exists ? otherSnap.data() : {};
  const board = buildBoard(meData, otherData, new Date(), pairedOn);
  // Cheers: how many the partner sent me today, and how many I have left.
  const cheers = pairDoc.data().cheers || {};
  const theirs = cheers[other], mine = cheers[uid];
  const theirDay = localDateStrInTz(personFrom(otherData).timezone, new Date());
  board.partner.cheers = theirs && theirs.date === theirDay ? theirs.count : 0;
  board.me.cheersLeft = CHEERS_PER_DAY - (mine && mine.date === board.today ? mine.count : 0);
  return board;
}

const CHEERS = [
  '{name} cheered you on. Your band is waiting! 💪',
  '{name} says: you\'ve got this today. 🔥',
  '{name} sent you a high five. Keep it going! 🙌',
];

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
  try {
    const pair = await findPair(db, uid);
    switch (body.action) {
      case 'status': {
        if (pair) { res.json(await boardFor(db, uid, pair)); return; }
        const inv = await db.collection('invites').where('uid', '==', uid).limit(1).get();
        const live = !inv.empty && inv.docs[0].data().expires > Date.now() ? inv.docs[0].id : null;
        res.json({ paired: false, code: live });
        return;
      }
      case 'invite': {
        if (pair) { res.status(409).json({ error: 'You already have a partner.' }); return; }
        const old = await db.collection('invites').where('uid', '==', uid).get();
        await Promise.all(old.docs.map(d => d.ref.delete()));
        let code;
        for (let i = 0; i < 5; i++) {
          code = newCode();
          const exists = await db.collection('invites').doc(code).get();
          if (!exists.exists) break;
        }
        await db.collection('invites').doc(code).set({ uid, expires: Date.now() + INVITE_DAYS * 864e5 });
        res.json({ paired: false, code });
        return;
      }
      case 'join': {
        if (pair) { res.status(409).json({ error: 'You already have a partner.' }); return; }
        const code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const inv = code ? await db.collection('invites').doc(code).get() : null;
        if (!inv || !inv.exists || inv.data().expires < Date.now()) { res.status(404).json({ error: 'That code didn\'t work. Check it, or ask for a new one.' }); return; }
        const other = inv.data().uid;
        if (other === uid) { res.status(400).json({ error: 'That\'s your own code. Send it to your partner instead.' }); return; }
        if (await findPair(db, other)) { res.status(409).json({ error: 'That person already has a partner.' }); return; }
        const ref = await db.collection('pairs').add({ members: [other, uid], createdAt: Date.now(), cheers: {} });
        await inv.ref.delete();
        res.json(await boardFor(db, uid, await ref.get()));
        return;
      }
      case 'cheer': {
        if (!pair) { res.status(400).json({ error: 'Pair up first.' }); return; }
        const other = pair.data().members.find(m => m !== uid);
        const [meSnap, otherSnap] = await Promise.all([db.collection('users').doc(uid).get(), db.collection('users').doc(other).get()]);
        const me = personFrom(meSnap.data() || {});
        const them = personFrom(otherSnap.data() || {});
        const today = localDateStrInTz(me.timezone, new Date());
        const cheers = pair.data().cheers || {};
        const mine = cheers[uid] && cheers[uid].date === today ? cheers[uid].count : 0;
        if (mine >= CHEERS_PER_DAY) { res.status(429).json({ error: 'That\'s 3 cheers today. Save some for tomorrow!' }); return; }
        let sent = false;
        if (them.state.notificationsOn && them.state.fcmToken) {
          const msg = CHEERS[Math.floor(Math.random() * CHEERS.length)].replace('{name}', me.name === 'Partner' ? 'Your partner' : me.name);
          try {
            await admin.messaging(app).send({ token: them.state.fcmToken,
              webpush: { notification: { title: '📣 DayForge', body: msg, icon: '/icon.svg', tag: 'dayforge-cheer' } } });
            sent = true;
          } catch (e) { sent = false; }
        }
        await pair.ref.set({ cheers: { ...cheers, [uid]: { date: today, count: mine + 1 } } }, { merge: true });
        res.json({ sent, left: CHEERS_PER_DAY - mine - 1 });
        return;
      }
      case 'leave': {
        if (pair) await pair.ref.delete();
        res.json({ paired: false });
        return;
      }
      default:
        res.status(400).json({ error: 'unknown action' });
    }
  } catch (e) {
    res.status(500).json({ error: 'Something went wrong. Try again in a minute.' });
  }
}

module.exports = handler;
module.exports.buildBoard = buildBoard;
module.exports.personFrom = personFrom;
