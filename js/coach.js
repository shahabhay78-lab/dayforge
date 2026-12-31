/* ============================================
   coach.js — DayForge home band coach: screens, setup,
   workout session logging, history, progress, away days,
   reminders and settings.
   Depends on: Storage, WorkoutData, CoachLogic, Notifications,
   and (optionally, loaded as a module) FirebaseSync.
   ============================================ */

const D = WorkoutData;
const L = CoachLogic;

const App = {
  screen: 'splash',
  session: null,        // the workout being logged (mirrors the saved draft)
  sessionTick: null,
  rest: { timer: null, left: 0, total: 0 },
  auth: { signedIn: false, email: '' },
  setup: { step: 0, data: null },
};

/* ================================================
   Small helpers
================================================ */
const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function esc(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function today() { return Storage.todayStr(); }
function prettyDate(dateStr, opts) {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-IN', opts || { weekday: 'short', day: 'numeric', month: 'short' });
}
function relDay(dateStr) {
  const diff = L.daysBetween(dateStr, today());
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7)  return diff + ' days ago';
  return prettyDate(dateStr);
}
function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
function style()   { return Storage.getState().motivationStyle || 'supportive'; }
function profile() { return Storage.getCoach(); }
function goalCount() { return (profile().trainingDays || []).length || 3; }
function workouts() { return Storage.getAllWorkouts(); }
function away()     { return Storage.getAway(); }
// Where you are in your training program: phase, sets, reps, rest.
function latestKg() {
  const list = Storage.getWeights().filter(w => Number(w.kg) > 0).sort((a, b) => a.date < b.date ? -1 : 1);
  return list.length ? Number(list[list.length - 1].kg) : null;
}
function prog() { return L.programFor(profile(), workouts(), D, { weight: latestKg(), goalKg: weightGoal(), weights: Storage.getWeights(), steps: Storage.getSteps(), today: today() }); }
// A workout in progress keeps the reps and rest it started with.
function sessionRx() { return (App.session && App.session.rx) || null; }
function repRange() { const r = sessionRx(); return r && r.reps ? r.reps : prog().reps; }
// Rest between sets: longer on the big lifts (squats, presses, rows).
function restSecs(exId) {
  const r = sessionRx() || {};
  const p = r.rest ? r : prog();
  return exId && D.isCompound(exId) && p.restMain ? p.restMain : p.rest;
}
function restText() {
  const r = sessionRx() || prog();
  const main = r.restMain || r.rest;
  return main > r.rest ? `Rest ${main}s on the big lifts and ${r.rest}s on the rest` : `Rest ${r.rest}s between sets`;
}
// Coach suggestion for one move: load up or down, a stall, a lighter week,
// or the harder version of a bodyweight move.
function tipFor(exId, ws, isNoBandMove) {
  const r = sessionRx() || {};
  const lighter = r.lighter != null ? r.lighter : !!prog().lighter;
  const legs = ['legs', 'glutes'].includes(D.detailOf(exId));
  if (isNoBandMove && !D.isWeights(exId)) {
    if (D.isTimed(exId) || D.isCardio(exId) || (App.session && App.session.circuit)) return null;
    const h = D.harderOf(exId), he = h && D.getExercise(h);
    return he ? L.bodyweightTip(exId, ws, repRange()[1], h, he.name, { lighter }) : null;
  }
  return L.progressionTip(exId, ws, repRange(), Math.max(...(profile().bands || [5]), 1), { lighter, legs });
}
function tipIcon(tip) { return tip.kind === 'hold' ? '🌙' : tip.dir === 'down' ? '⬇️' : '⬆️'; }
function setsFor(routine) {
  if (isCircuit(routine)) return circuitCfg().rounds;
  return (routine && routine.sets) || prog().sets;
}
// The moves a routine has in your current phase.
function movesOf(routine, date) {
  if (isCardioDay(routine)) return [L.cardioPick(routine.id === 'cardio_gym' ? 'gym' : 'home', prog(), workouts(), D)];
  const p = prog();
  return L.freshMoves(L.programMoves(routine, p, D), date || today(), workouts(), D, p);
}
// "3 sets", or "3 to 4 sets" when the main lifts get extra.
function setsText(routine) {
  if (isCircuit(routine)) return plural(circuitCfg().rounds, 'round');
  if (isCardioDay(routine)) return `${prog().cardio.session} min steady`;
  if (routine && routine.sets) return plural(routine.sets, 'set');
  const p = prog();
  const lo = Math.min(p.sets, p.accessorySets);
  return lo === p.sets ? plural(p.sets, 'set') : `${lo} to ${p.sets} sets`;
}
// The trainer's line for today's session.
function coachNote(p) {
  const ph = D.PHASES[p.phase];
  const why = (p.notes || []).length ? ' ' + p.notes.join(' ') : '';
  return `${ph.icon} ${ph.name} phase · ${p.reps[0]}–${p.reps[1]} reps · ${p.tempo}. ${p.effort}${why}`;
}
function defaultBand(exId) {
  const owned = (profile().bands || [3]).slice().sort((a, b) => a - b);
  if (!owned.length) return 3;
  let i = Math.floor((owned.length - 1) / 2);
  const ex = exId && D.getExercise(exId);
  if (ex && profile().sex === 'f' && (ex.group === 'push' || ex.group === 'pull')) i = Math.max(0, i - 1);
  return owned[i];
}
function bandLabel(level) { const b = D.getBand(level); return b.name; }
function isTimed(ex) { return !!ex && (ex.unit === 'sec' || D.isTimed(ex.id || ex)); }
// Cardio is logged in minutes.
function isMins(ex) { return !!ex && (ex.unit === 'min' || D.isCardio(ex.id || ex)); }
// Dumbbell, barbell, cable and machine moves are logged in kg.
function isKg(ex) { return !!ex && D.isWeights(ex.id || ex); }
// No band: bodyweight moves (timed or counted), gym moves, and anything logged without a band.
function noBand(ex) { return !!ex && (isTimed(ex) || isMins(ex) || D.isBodyweight(ex.id || ex) || isKg(ex)); }
function fmtKg(kg) { return Number(kg) ? `${Math.round(Number(kg) * 10) / 10} kg` : ''; }
function setText(ex, x) {
  if (isTimed(ex)) return `${x.reps}s`;
  if (isMins(ex)) return `${x.reps} min`;
  if (isKg(ex) || x.kg) return Number(x.kg) ? `${Math.round(Number(x.kg) * 10) / 10}kg × ${x.reps}` : `${x.reps}`;
  return (noBand(ex) || !x.band) ? `${x.reps}` : `${bandDot(x.band)}${x.reps}`;
}
// What to get ready for a routine, in a few words.
function gearText(r) {
  const st = D.routineStyle(r);
  if (st === 'cardio') return r.id === 'cardio_gym' ? 'gym machine' : 'shoes on';
  if (st === 'gym') return 'dumbbells or gym';
  if (st === 'hiit' || isCircuit(r)) return 'no equipment';
  return 'bands';
}
function styleOfRoutine(r) { return D.STYLES[D.routineStyle(r)] || D.STYLES.band; }
function circuitCfg() { return D.circuitFor(prog().circuitLevel); }
function isCircuit(routine) { return !!routine && routine.type === 'circuit'; }
function isCardioDay(routine) { return !!routine && routine.type === 'cardio'; }
function cardioDayText(p) {
  if (p.cardioDay === false) return 'Off: no separate cardio day. Strength days can still end with a short cardio finisher.';
  const rot = L.rotationFor(p);
  if (!rot.includes('cardio')) return 'Comes in once your week has two or more circuit days (5 days a week for tone up and lose fat).';
  const c = prog().cardio;
  return `One day a week is about ${c.session} minutes of steady cardio: ${p.strength === 'gym' ? 'treadmill, bike, cross-trainer or rower' : 'a brisk walk, jog, cycle or stairs'}.`;
}
// What a strength day adds at the end, in a few words.
function finisherText(routine) {
  if (!routine || isCircuit(routine) || isCardioDay(routine)) return '';
  const m = prog().cardio.finisher;
  return m > 0 ? ` · + ${m} min cardio` : '';
}
// Animated picture of how to do an exercise. Tap it to see it big.
function artThumb(id, band, cls) {
  if (!window.ExerciseArt || !ExerciseArt.has(id)) return '';
  const color = band ? D.getBand(band).color : '';
  return `<button type="button" class="art-thumb ${cls || ''}" data-art-open="${id}" aria-label="See how to do it">` +
         `<span class="art-box" data-art="${id}"${color ? ` data-art-band="${color}"` : ''}></span></button>`;
}
// The exercise figures match you: a man or a woman, build from BMI, age.
function syncArtBody() {
  if (!window.ExerciseArt || !ExerciseArt.setBody) return;
  const p = profile(), h = Number(p.height), kg = latestKg();
  ExerciseArt.setBody({ sex: p.sex, age: p.age, bmi: h >= 120 && kg ? kg / Math.pow(h / 100, 2) : null });
}
function mountArt(root) {
  if (!window.ExerciseArt) return;
  syncArtBody();
  ExerciseArt.mount(root || document);
  $$('[data-art-open]', root || document).forEach(b => b.onclick = (e) => { e.stopPropagation(); openArtSheet(b.dataset.artOpen); });
}
function openArtSheet(id) {
  const ex = D.getExercise(id);
  if (!ex) return;
  const html = `<div class="art-big"><span class="art-box" data-art="${id}"></span></div>
    <p style="margin:12px 0 4px">${esc(ex.cue)}</p>
    ${ex.anchor === 'pole' ? '<p class="muted small">Needs an anchor point: a sturdy pole, bed leg or door anchor.</p>' : ''}
    ${isTimed(ex) ? '<p class="muted small">No band needed. Timed move.</p>' : noBand(ex) ? '<p class="muted small">No band needed. Count your reps.</p>' : ''}`;
  openSheet(ex.name, html, body => { if (window.ExerciseArt) ExerciseArt.mount(body); });
}
function bandDot(level)   { return `<span class="band-dot" style="background:${D.getBand(level).color}"></span>`; }
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), 2400);
}

function confetti(count = 90) {
  const layer = $('#confetti-layer');
  layer.innerHTML = '';
  const colors = ['#FF6B6B', '#00E676', '#FFB347', '#4FC3F7', '#CE93D8', '#667EEA', '#FFD54F'];
  for (let i = 0; i < count; i++) {
    const c = document.createElement('div');
    c.className = 'confetti';
    c.style.left = Math.random() * 100 + 'vw';
    c.style.background = colors[i % colors.length];
    c.style.animationDuration = (1.8 + Math.random() * 1.8) + 's';
    c.style.animationDelay = (Math.random() * 0.4) + 's';
    layer.appendChild(c);
  }
  setTimeout(() => { layer.innerHTML = ''; }, 4200);
}

function celebrate({ icon, title, msg, extraHtml, onClose }) {
  $('#celebrate-icon').textContent = icon;
  $('#celebrate-title').textContent = title;
  $('#celebrate-msg').textContent = msg;
  $('#celebrate-extra').innerHTML = extraHtml || '';
  $('#celebrate').classList.remove('hidden');
  confetti();
  $('#celebrate-close').onclick = () => {
    $('#celebrate').classList.add('hidden');
    if (onClose) onClose();
  };
}

/* ---- Bottom sheet ---- */
function openSheet(title, html, onMount) {
  $('#sheet-title').textContent = title;
  $('#sheet-body').innerHTML = html;
  $('#sheet').classList.remove('hidden');
  if (onMount) onMount($('#sheet-body'));
}
function closeSheet() { $('#sheet').classList.add('hidden'); $('#sheet-body').innerHTML = ''; }
/* ================================================
   (i) info cards: short how-it-works notes in a sheet
================================================ */
function infoBtn(key) { return `<button type="button" class="info-btn" data-info="${key}" aria-label="How this works">i</button>`; }
function infoText(key) {
  const p = profile();
  const c = circuitCfg();
  const g = D.GOALS[p.goal] || D.GOALS.tone;
  const pr = prog();
  const li = (items) => `<ul class="info-list">${items.map(x => `<li>${x}</li>`).join('')}</ul>`;
  const T = {
    learn: ['How the coach learns', `<p>The coach reads your own logs and looks for patterns that should change your plan. It uses learning methods that work with a small amount of data, because one person's history is tens of workouts, not thousands:</p>${li([
      '<b>Your real week:</b> how often each planned day actually happens, with a starting assumption so one missed day isn\'t read as never. Away days don\'t count as misses.',
      '<b>Your usual time:</b> the middle of your recent start times, to put the reminder just before you train.',
      '<b>Your strength:</b> an estimated max for each weighted lift (from sets of 12 reps or fewer, where the estimate holds up), with a trend line that counts recent sessions more.',
      '<b>Your weight:</b> a trend line through your weigh-ins and the date it points to for your goal.',
      '<b>What tires you:</b> whether sessions the day after another feel Tough much more often than after a rest day.'])}<p>Nothing shows until there is enough data, every line says what it's based on, and nothing changes in your plan unless you tap to accept it. It learns from your logs on this phone and your account only; it doesn't compare you with other people.</p>`],
    you: ['Goal and level', `<p>DayForge runs your training like a personal trainer, in three phases. You're in <b>${D.PHASES[pr.phase].name}</b>: ${pr.sets} sets on the main moves, ${pr.reps[0]} to ${pr.reps[1]} reps, ${pr.rest}s rest.</p>${li([
      '<b>Foundation:</b> easier versions (like incline push-ups), up to 5 moves, 2 sets. Learn the form.',
      '<b>Build:</b> full versions, up to 6 moves, 3 sets, weight or band going up.',
      '<b>Perform:</b> every move, extra sets on the first two, at your goal\'s intensity.'])}<p>Your <b>level</b> sets where you start. New to working out moves on after 8 and 20 workouts, getting back into it after 4 and 12, already training starts at Perform. A workout you rate Tough counts as half, so you move on only when the sessions stop feeling too hard. Easier versions of moves in Foundation are for people new to training; getting back into it gets the full moves with fewer sets.</p><p>Your <b>goal</b> sets reps, rest and your week: strength keeps more lifting days, tone up and lose fat adds circuits from 3 days a week.</p><p><b>How it felt</b> changes the next workout. Tough: fewer sets, fewer reps, more rest, and easier versions after two tough ones in a row. Easy: more reps and less rest, and an extra set after two easy ones.</p><p><b>Blocks:</b> training runs in 5-week blocks: 4 building weeks, then a lighter week with half the sets at the same weights so your body catches up. The main lifts stay the same for a whole block so you can add to them; the next block changes the workouts. Two Tough ratings in a row, or reps dropping on 2 or more lifts in a week, bring the lighter week forward.</p><p><b>Weights and reps</b> follow double progression. Stay on a weight until every set reaches the top of the rep range, then add a little (1 kg on light dumbbells, 2.5 kg, or 5 kg on heavy leg lifts) or go up a band, and start again at the bottom of the range. Most sets short: go back down. Same weight and no more reps for 3 sessions is a stall: drop about 10% and build back up. Bodyweight moves add reps, then move to a harder version.</p><p><b>Rest:</b> longer on the big lifts (squats, presses, rows, deadlifts) and 60 to 90 seconds on smaller moves. The timer sets it for each move. Being new to training, 55 and over, extra body weight or a yes on the health check adds 15 to 45 seconds.</p><p><b>Weekly sets:</b> the coach counts the hard sets your week gives chest, back, shoulders and legs, and adds a set where a muscle falls short of the target for your phase (6, then 8, then 10 a week). Back is kept close to chest so pulling keeps up with pushing.</p><p><b>About you</b> (height, age, sex, waist) is optional. It uses Asian Indian cut-offs unless you pick global ones: jump-free cardio from a BMI of 27.5 or age 55, and easier moves with longer rest from 32.5 or age 65 (30 and 35 with global cut-offs). A waist over 90 cm for men or 80 cm for women (102 and 88 global) keeps your cardio aim at 150 minutes a week or more. It's never shown to your partner.</p><p><b>Cardio</b> is planned by the week: 150 minutes for health, or 225 with 3 kg or more to lose once you're past Foundation. Your cardio day, circuits and daily steps (above about 5,000 a day) count first; strength days end with a finisher of up to 10, 15 or 20 minutes only if there's a gap. Weigh-ins are checked too: weight flat for 2 weeks or more means a food check, not more cardio, and losing more than 1% of your weight a week means eat a little more protein.</p>`],
    week: ['Your week', li([
      '<b>Training days</b> set your weekly goal. Your streak counts the weeks in a row where you hit it.',
      '<b>Strength workouts</b> picks bands, gym or a mix for strength days.',
      `<b>HIIT circuits</b> replace some strength days. Tone up and lose fat gets them from 3 days a week, strength only from 6, stay fit from 5. Each circuit is ${c.rounds} rounds at your own pace, ${c.rest}s rest after a move and ${c.roundRest}s between rounds.`,
      '<b>Daily steps</b> is the goal for the steps card on Home.',
      "<b>Away days</b> lower that week's goal while you travel, so a trip never breaks your streak."])],
    partner: ['Workout partner', li([
      'Link with one person using a code. You each sign in with your own Google account, so your data stays separate.',
      'You both see weekly workouts, streaks and steps side by side, and can send a cheer.',
      'Body weight is never shared.'])],
    reminders: ['Reminders and sounds', li([
      '<b>Training day reminder</b> comes at your chosen time on training days only.',
      '<b>Tomorrow\'s plan</b> shows at the top of Home from 4 PM, with one notification at your plan time, only on the evening before a training day.',
      '<b>Timer sounds</b> beep on the last 3 seconds of rests, warm-ups and stretches, and play a double beep when the next move starts. Turn your phone\'s sound up to hear them.',
      'Reminders with the app closed need notifications allowed and you signed in. Use the test button to check.'])],
    coach: ['Coach style', li([
      '<b>Supportive</b> cheers you on and keeps it gentle.',
      '<b>Tough love</b> is blunt about missed days.',
      'It only changes the coach\'s words, never your plan.'])],
    bands: ['My bands', li([
      'Tick the loop bands you own, from lightest to heaviest.',
      'Each set starts with the band you used last time, and the coach suggests the next band up once you hit the top of your rep range.'])],
    dropset: ['Drop sets', `<p>Straight after the last set of one move, take weight off and keep going: about 25% lighter, or one band lighter, for as many good reps as you can.</p>${li([
      '<b>Why:</b> a 2023 review found the same muscle gain as straight sets in about half to a third of the time.',
      '<b>When:</b> one move a session, usually the last single-muscle move or a machine. From your second phase, or from the start if you already train, for building strength or toning.',
      '<b>Not for:</b> people 55 and over, care days, a yes on the health check, after a Tough session, the lighter week or barbells. Effort is high, so these come first.',
      '<b>How:</b> no rest between the last set and the drop. Keep the reps slow and controlled, not fast. It is logged on its own, so it never changes your coach tips or personal bests.',
      'Turn them off in Settings, Plan, Drop sets.'])}`],
    superset: ['Supersets', `<p>Two moves for opposite muscles, like a press and a row, done back to back with one rest after the pair.</p>${li([
      '<b>Why:</b> a 2025 review of 19 studies found the same strength and muscle gains as straight sets, in a shorter session, and opposite-muscle pairs even allowed more reps.',
      '<b>When:</b> from your second phase, or from the start if you already train. Not after a Tough session, on care days or on heavy barbell lifts. Build strength keeps its first two lifts as straight sets.',
      '<b>How:</b> do a set of the first move, go straight to the second (15 seconds to switch), then rest for the pair. Each move keeps its own weight or band and its own coach tips.',
      'Turn them off in Settings, Plan, Supersets.'])}`],
    health: ['Health check', `<p>Optional, but it gives you the most personal and safest workouts.</p>${li([
      '<b>A yes on a health question</b> keeps your moves easy and jump-free, with more rest, until a doctor says you can train harder. Then turn on <b>A doctor says I can exercise</b>.',
      '<b>Sore areas</b> (knees, lower back, shoulders, wrists) swap the moves that load them for safer ones that work the same muscles. Warm-ups and stretches skip them too.',
      '<b>During a workout</b>, tap 🩹 on a move that hurts. It swaps that move and can remember the sore area.',
      'Stop at once and get medical help for chest pain, feeling faint, or breathlessness that doesn\'t settle.',
      'Your answers stay with your account and are never shown to your partner. DayForge is a coach, not medical advice.'])}`],
    sync: ['Cloud sync', li([
      'Signing in backs up workouts, weigh-ins and settings, and syncs them across your devices.',
      'It is also needed for reminders when the app is closed and for a workout partner.',
      'A workout in progress is saved on the phone as you go, so closing the app never loses it.'])],
    circuit: ['How Follow along works', li([
      'Go move by move at your own pace. There is no countdown while you work.',
      '<b>Reps:</b> the box starts at your goal. Use − and + or type what you did, then tap <b>Done, next</b>.',
      '<b>Holds like planks:</b> tap <b>Start stopwatch</b>. It counts up from 0, beeps every 10 seconds, and Stop fills in your seconds.',
      `<b>Rest:</b> ${c.rest}s after each move and ${c.roundRest}s between rounds, with beeps on the last 3 seconds. The next move starts by itself. Tap +10s for more or Skip rest to go now.`,
      '<b>Skip</b> moves on without saving or resting. Skipped moves show grey in the bar at the top.',
      'Close any time. Your progress is kept, and Follow along picks up at the first move not done.'])],
  };
  return T[key];
}
function openInfo(key) {
  const t = infoText(key);
  if (!t) return;
  openSheet(t[0], `<div class="info-body">${t[1]}</div><button class="btn primary full" id="info-ok" style="margin-top:14px">Got it</button>`,
    body => { $('#info-ok', body).onclick = closeSheet; });
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-info]');
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  openInfo(b.dataset.info);
});


/* ================================================
   Navigation
================================================ */
function show(id) {
  const next = $('#screen-' + id);
  if (!next) return;
  $$('.screen.active').forEach(s => { if (s !== next) s.classList.remove('active'); });
  next.classList.add('active');
  next.scrollTop = 0;
  App.screen = id;
  const navScreens = ['home', 'history', 'progress', 'settings'];
  $('#bottom-nav').classList.toggle('hidden', !navScreens.includes(id));
  $$('#bottom-nav button').forEach(b => b.classList.toggle('active', b.dataset.nav === id));
  if (id === 'home')     renderHome();
  if (id === 'history')  renderHistory();
  if (id === 'progress') renderProgress();
  if (id === 'settings') renderSettings();
}

/* ================================================
   Init
================================================ */
async function init() {
  const state = Storage.getState();
  applyTheme(state.theme || 'dark');

  // The push backend needs the device's time zone to know when "7:30" is.
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (tz && state.timezone !== tz) Storage.setState({ timezone: tz });

  $$('#bottom-nav button').forEach(b => b.onclick = () => show(b.dataset.nav));
  $('#sheet-close').onclick = closeSheet;
  $('#sheet').onclick = (e) => { if (e.target.id === 'sheet') closeSheet(); };

  initSession();
  initFirebase();

  await new Promise(r => setTimeout(r, 1700));

  if (!profile().setupDone) startSetup();
  else show('home');

  scheduleReminder();
  // Day changes while the app sits open: refresh once a minute.
  setInterval(() => {
    if (App.screen === 'home' && App._day !== today()) renderHome();
  }, 60000);
}

function applyTheme(theme) {
  document.body.classList.toggle('theme-light', theme === 'light');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'light' ? '#F2F3F5' : '#0F1115';
}

/* ================================================
   Setup (coach onboarding)
================================================ */
function startSetup() {
  const p = profile();
  const st = Storage.getState();
  App.setup = {
    step: 0,
    data: {
      name: st.name && st.name !== 'Friend' ? st.name : '',
      goal: p.goal, level: p.level, trainingDays: p.trainingDays.slice(),
      reminderOn: p.reminderOn, reminderTime: p.reminderTime,
      style: st.motivationStyle || 'supportive', bands: p.bands.slice(), strength: p.strength || 'band',
      height: p.height || '', age: p.age || '', sex: p.sex || '', waist: p.waist || '', bodyStd: p.bodyStd || 'asian', kg: latestKg() || '',
    },
  };
  show('setup');
  renderSetupStep();
}

const STRENGTH_CHOICES = [
  { id: 'band', icon: '🟢', name: 'At home with bands', desc: 'Loop band workouts for upper body, legs and full body.' },
  { id: 'gym',  icon: '🏋️', name: 'At the gym', desc: 'Push, pull and leg days with dumbbells, barbells, cables and machines.' },
  { id: 'mix',  icon: '🔀', name: 'Both', desc: 'Takes turns: a home band session, then a gym session, for each kind of day.' },
];

// Height, age, sex and weight fields, shared by setup and Settings.
const SEXES = [['f', 'Woman'], ['m', 'Man'], ['', 'Prefer not to say']];
/* ---- Health check and sore areas (optional) ---- */
function healthQs(sex) { return D.HEALTH_QS.filter(q => !q.sex || !sex || q.sex === sex); }
function healthFieldsHtml(d, px) {
  const flags = (d.health && d.health.flags) || [];
  const answered = !!(d.health && d.health.answered);
  return `
      <div class="health-qs">${healthQs(d.sex).map(q => {
        const yes = flags.includes(q.id), no = answered && !yes;
        return `<div class="hq-row"><span>${esc(q.q)}</span><div class="chips"><button class="chip ${yes ? 'on' : ''}" data-${px}-hq="${q.id}" data-v="1">Yes</button><button class="chip ${no ? 'on' : ''}" data-${px}-hq="${q.id}" data-v="0">No</button></div></div>`;
      }).join('')}</div>
      <p class="muted small hq-note" id="${px}-hq-note">${healthNote(d)}</p>
      <div class="field"><label>Sore areas</label><div class="chips">${Object.entries(D.SORE_AREAS).map(([k, a]) => `<button class="chip ${(d.sore || []).includes(k) ? 'on' : ''}" data-${px}-sore="${k}">${a.icon} ${a.name}</button>`).join('')}</div>
        <small class="muted">Moves that load these are swapped for safer ones.</small></div>`;
}
function healthNote(d) {
  const flags = ((d.health && d.health.flags) || []).filter(x => x !== 'joint');
  const joint = ((d.health && d.health.flags) || []).includes('joint');
  if (flags.length) return '⚠️ Please check with a doctor before hard training. Until then your workouts stay easy and jump-free.';
  if (joint) return 'Pick the sore areas below so the coach can swap moves that load them.';
  return '';
}
function healthFieldsMount(d, px, onChange) {
  d.health = Object.assign({ flags: [] }, d.health || {});
  d.health.flags = (d.health.flags || []).slice();
  d.sore = (d.sore || []).slice();
  $$(`[data-${px}-hq]`).forEach(b => b.onclick = () => {
    const id = b.getAttribute(`data-${px}-hq`), yes = b.dataset.v === '1';
    d.health.flags = d.health.flags.filter(x => x !== id).concat(yes ? [id] : []);
    d.health.answered = true;
    d.health.date = today();
    $$(`[data-${px}-hq="${id}"]`).forEach(x => x.classList.toggle('on', x === b));
    const n = $('#' + px + '-hq-note'); if (n) n.textContent = healthNote(d);
    if (onChange) onChange();
  });
  $$(`[data-${px}-sore]`).forEach(b => b.onclick = () => {
    const k = b.getAttribute(`data-${px}-sore`);
    d.sore = d.sore.includes(k) ? d.sore.filter(x => x !== k) : d.sore.concat(k);
    b.classList.toggle('on', d.sore.includes(k));
    if (onChange) onChange();
  });
}
function bodyFieldsHtml(d, px) {
  return `
      <div class="body-grid">
        <div class="field"><label>Height (cm)</label><input class="input" id="${px}-height" type="number" inputmode="numeric" min="120" max="230" placeholder="e.g. 170" value="${esc(d.height || '')}" /></div>
        <div class="field"><label>Age</label><input class="input" id="${px}-age" type="number" inputmode="numeric" min="13" max="100" placeholder="e.g. 30" value="${esc(d.age || '')}" /></div>
        <div class="field"><label>Waist (cm)</label><input class="input" id="${px}-waist" type="number" inputmode="numeric" min="50" max="200" placeholder="at the belly button" value="${esc(d.waist || '')}" /></div>
        <div class="field"><label>${px === 'su' ? 'Weight today (kg)' : 'Weight (kg)'}</label><input class="input" id="${px}-kg" type="number" step="0.1" inputmode="decimal" min="30" max="300" placeholder="e.g. 75" value="${esc(d.kg || '')}" /></div>
        <div class="field"><label>Goal weight (kg)</label><input class="input" id="${px}-goalkg" type="number" step="0.1" inputmode="decimal" min="30" max="300" placeholder="optional, e.g. 70" value="${esc(weightGoal() || '')}" /></div>
      </div>
      <div class="field"><label>Sex</label><div class="chips">${SEXES.map(([k, n]) => `<button class="chip ${(d.sex || '') === k ? 'on' : ''}" data-${px}-sex="${k}">${n}</button>`).join('')}</div></div>
      <div class="field"><label>Body cut-offs</label><div class="chips">${[['asian', 'Asian Indian'], ['global', 'Global (WHO)']].map(([k, n]) => `<button class="chip ${(d.bodyStd || 'asian') === k ? 'on' : ''}" data-${px}-std="${k}">${n}</button>`).join('')}</div>
        <small class="muted">Asian Indian bodies carry more risk at a lower BMI: overweight from 23, a healthy waist under 90 cm for men and 80 cm for women.</small></div>
      <p class="muted small">The exercise pictures match you: a man or a woman from what you pick here, a build from your BMI, and grey hair from 50.</p>`;
}
function bodyFieldsMount(d, px) {
  // Goal weight saves on its own, the same goal as in Log weight.
  const g = $(`#${px}-goalkg`);
  if (g) g.onchange = () => {
    const kg = parseFloat(g.value);
    const ok = kg >= 30 && kg <= 300;
    if (g.value !== '' && !ok) { toast('Pick a goal weight between 30 and 300 kg.'); g.value = weightGoal() || ''; return; }
    Storage.setState({ targetWeight: ok ? Math.round(kg * 10) / 10 : null });
    toast(ok ? 'Goal weight saved.' : 'Goal weight cleared.');
    if (typeof renderWeightCard === 'function') renderWeightCard();
  };
  $$(`[data-${px}-sex]`).forEach(b => b.onclick = () => {
    d.sex = b.getAttribute(`data-${px}-sex`);
    $$(`[data-${px}-sex]`).forEach(x => x.classList.toggle('on', x === b));
    if (d.onSex) d.onSex();
  });
  $$(`[data-${px}-std]`).forEach(b => b.onclick = () => {
    d.bodyStd = b.getAttribute(`data-${px}-std`);
    $$(`[data-${px}-std]`).forEach(x => x.classList.toggle('on', x === b));
    if (d.onSex) d.onSex();
  });
}
function bodyFieldsRead(d, px) {
  const num = id => { const el = $('#' + id); const v = el ? el.value.trim() : ''; return v === '' ? '' : Number(v); };
  const h = num(px + '-height'), a = num(px + '-age'), wc = num(px + '-waist');
  if (h !== '' && !(h >= 120 && h <= 230)) return 'Height should be between 120 and 230 cm.';
  if (wc !== '' && !(wc >= 50 && wc <= 200)) return 'Waist should be between 50 and 200 cm.';
  d.waist = wc === '' ? '' : Math.round(wc);
  if (a !== '' && !(a >= 13 && a <= 100)) return 'Age should be between 13 and 100.';
  d.height = h === '' ? '' : Math.round(h);
  d.age = a === '' ? '' : Math.round(a);
  {
    const k = num(px + '-kg');
    if (k !== '' && !(k >= 30 && k <= 300)) return 'Weight should be between 30 and 300 kg.';
    d.kg = k === '' ? '' : Math.round(k * 10) / 10;
  }
  return true;
}

const SETUP_STEPS = [
  { // 0 name
    render: d => `
      <div class="setup-icon">👋</div>
      <h2>I'm your fitness coach.</h2>
      <p class="lead">Home workouts, gym sessions and quick HIIT when you're short on time, built around your week. What should I call you?</p>
      <input class="input" id="su-name" maxlength="20" placeholder="Your name" value="${esc(d.name)}" />`,
    read: d => { d.name = $('#su-name').value.trim(); return !!d.name || 'Add your name to continue.'; },
  },
  { // 1 goal
    render: d => `
      <div class="setup-icon">🎯</div>
      <h2>What's the main goal?</h2>
      <p class="lead">This sets your rep targets and rest times.</p>
      ${Object.entries(D.GOALS).map(([k, g]) => `
        <button class="pick-item ${d.goal === k ? 'selected' : ''}" data-goal="${k}">
          <div class="mini-icon">${g.icon}</div>
          <div class="mini-body"><strong>${g.name}</strong><small>${g.desc} ${g.reps[0]}–${g.reps[1]} reps.</small></div>
        </button>`).join('')}`,
    mount: d => $$('[data-goal]').forEach(b => b.onclick = () => { d.goal = b.dataset.goal; renderSetupStep(); }),
    read: () => true,
  },
  { // 2 level
    render: d => `
      <div class="setup-icon">📶</div>
      <h2>Where are you starting from?</h2>
      <p class="lead">I'll pick the number of sets to match.</p>
      ${Object.entries(D.LEVELS).map(([k, l]) => `
        <button class="pick-item ${d.level === k ? 'selected' : ''}" data-level="${k}">
          <div class="mini-body"><strong>${l.name}</strong><small>${l.desc}</small></div>
        </button>`).join('')}`,
    mount: d => $$('[data-level]').forEach(b => b.onclick = () => { d.level = b.dataset.level; renderSetupStep(); }),
    read: () => true,
  },
  { // 2b about you (optional)
    render: d => `
      <div class="setup-icon">🧍</div>
      <h2>A bit about you</h2>
      <p class="lead">Optional. I use it to keep moves safe for your joints, like jump-free cardio when that's kinder on knees. It stays with your account and is never shown to your partner.</p>
      ${bodyFieldsHtml(d, 'su')}`,
    mount: d => bodyFieldsMount(d, 'su'),
    read: d => bodyFieldsRead(d, 'su'),
  },
  { // 2c health check (optional)
    render: d => `
      <div class="setup-icon">🩺</div>
      <h2 class="info-h">Health check ${infoBtn('health')}</h2>
      <p class="lead">Optional, for your safest and most personal workouts. Skip any question you'd rather not answer.</p>
      ${healthFieldsHtml(d, 'su')}`,
    mount: d => healthFieldsMount(d, 'su'),
    read: () => true,
  },
  { // 3 days
    render: d => `
      <div class="setup-icon">📅</div>
      <h2>Which days will you train?</h2>
      <p class="lead">Your weekly goal is the number of days you pick. Rest days in between help you recover.</p>
      <div class="chips days">${[1, 2, 3, 4, 5, 6, 0].map(i => `<button class="chip ${d.trainingDays.includes(i) ? 'on' : ''}" data-day="${i}">${DAY_LETTERS[i]}</button>`).join('')}</div>
      <p class="muted small" style="margin-top:12px" id="su-days-note"></p>`,
    mount: d => {
      const note = () => {
        const n = d.trainingDays.length, c = L.circuitsPerWeek({ trainingDays: d.trainingDays });
        $('#su-days-note').textContent = !n ? 'Pick at least one day.'
          : `Goal: ${plural(n, 'workout')} a week.` + (c ? (c === 1 ? ' One of them is a no-equipment HIIT circuit (push-ups, jumping jacks, planks).' : ` ${c} of them are no-equipment HIIT circuits (push-ups, jumping jacks, planks).`) : '');
      };
      note();
      $$('[data-day]').forEach(b => b.onclick = () => {
        const i = Number(b.dataset.day);
        d.trainingDays = d.trainingDays.includes(i) ? d.trainingDays.filter(x => x !== i) : d.trainingDays.concat(i).sort();
        b.classList.toggle('on');
        note();
      });
    },
    read: d => d.trainingDays.length > 0 || 'Pick at least one training day.',
  },
  { // 4 where you train
    render: d => `
      <div class="setup-icon">🏋️</div>
      <h2>Where do you train?</h2>
      <p class="lead">This picks your strength days. You can still choose any workout on any day.</p>
      ${STRENGTH_CHOICES.map(c => `
        <button class="pick-item ${d.strength === c.id ? 'selected' : ''}" data-strength="${c.id}">
          <div class="mini-icon">${c.icon}</div>
          <div class="mini-body"><strong>${c.name}</strong><small>${c.desc}</small></div>
        </button>`).join('')}`,
    mount: d => $$('[data-strength]').forEach(b => b.onclick = () => { d.strength = b.dataset.strength; renderSetupStep(); }),
    read: () => true,
  },
  { // 5 bands (only for home or both)
    skip: d => d.strength === 'gym',
    render: d => `
      <div class="setup-icon">🟢</div>
      <h2>Which bands do you have?</h2>
      <p class="lead">Colours vary by brand, so pick by resistance. You can change this later in Settings.</p>
      ${D.BANDS.map(b => `
        <button class="pick-item ${d.bands.includes(b.level) ? 'selected' : ''}" data-band="${b.level}">
          <div class="mini-icon"><span class="band-dot" style="width:22px;height:22px;background:${b.color}"></span></div>
          <div class="mini-body"><strong>${b.name}</strong><small>Level ${b.level}</small></div>
        </button>`).join('')}`,
    mount: d => $$('[data-band]').forEach(b => b.onclick = () => {
      const lv = Number(b.dataset.band);
      d.bands = d.bands.includes(lv) ? d.bands.filter(x => x !== lv) : d.bands.concat(lv).sort();
      b.classList.toggle('selected');
    }),
    read: d => d.bands.length > 0 || 'Pick at least one band.',
  },
  { // 6 reminder + style
    render: d => `
      <div class="setup-icon">⏰</div>
      <h2>When should I nudge you?</h2>
      <p class="lead">On training days, if you haven't logged a workout yet. Never on days you mark as away.</p>
      <div class="toggle-row"><span>Workout reminders</span><label class="switch"><input type="checkbox" id="su-rem" ${d.reminderOn ? 'checked' : ''}><span></span></label></div>
      <div class="field"><input type="time" class="input" id="su-time" value="${esc(d.reminderTime)}" /></div>
      <div class="field"><label>Coaching style</label>
        <div class="chips">
          <button class="chip ${d.style === 'supportive' ? 'on' : ''}" data-style="supportive">🌱 Supportive</button>
          <button class="chip ${d.style === 'toughLove' ? 'on' : ''}" data-style="toughLove">🔥 Tough love</button>
        </div>
      </div>`,
    mount: d => $$('[data-style]').forEach(b => b.onclick = () => { d.style = b.dataset.style; $$('[data-style]').forEach(x => x.classList.toggle('on', x === b)); }),
    read: d => { d.reminderOn = $('#su-rem').checked; d.reminderTime = $('#su-time').value || '07:30'; return true; },
  },
];

// Steps that apply to this person (the bands step only shows if they train with bands).
function setupSteps(d) { return SETUP_STEPS.map((s, i) => i).filter(i => !(SETUP_STEPS[i].skip && SETUP_STEPS[i].skip(d))); }

function renderSetupStep() {
  const { data } = App.setup;
  let list = setupSteps(data);
  if (!list.includes(App.setup.step)) App.setup.step = list.find(i => i > App.setup.step) ?? list[list.length - 1];
  const step = App.setup.step;
  const def = SETUP_STEPS[step];
  const pos = list.indexOf(step);
  $('#setup-bar').style.width = ((pos + 1) / list.length * 100) + '%';
  $('#setup-step').innerHTML = def.render(data);
  if (def.mount) def.mount(data);
  $('#setup-back').style.visibility = pos === 0 ? 'hidden' : 'visible';
  $('#setup-next').textContent = pos === list.length - 1 ? 'Start coaching 🚀' : 'Next';
  $('#setup-back').onclick = () => { App.setup.step = list[Math.max(0, pos - 1)]; renderSetupStep(); };
  $('#setup-next').onclick = () => {
    const ok = def.read(data);
    if (ok !== true) { toast(ok); return; }
    list = setupSteps(data);
    const p = list.indexOf(step);
    if (p < list.length - 1) { App.setup.step = list[p + 1]; renderSetupStep(); return; }
    finishSetup();
  };
}

function finishSetup() {
  const d = App.setup.data;
  Storage.setState({ name: d.name, motivationStyle: d.style, setupComplete: true });
  Storage.setCoach({
    setupDone: true, goal: d.goal, level: d.level, trainingDays: d.trainingDays,
    reminderOn: d.reminderOn, reminderTime: d.reminderTime, bands: d.bands.length ? d.bands : [2, 3, 4],
    strength: d.strength || 'band',
    height: d.height || null, age: d.age || null, sex: d.sex || null, waist: d.waist || null, bodyStd: d.bodyStd || 'asian',
    health: d.health && d.health.answered ? d.health : null, sore: d.sore || [],
  });
  if (d.kg && d.kg !== latestKg()) Storage.logWeight(today(), d.kg);
  if (d.reminderOn) Notifications.requestPermission().then(() => scheduleReminder());
  show('home');
}

/* ================================================
   Home
================================================ */
/* ================================================
   Add to home screen card
   Shows only in a browser tab. Never in the installed app, never once the
   app was installed from this phone, and not for 14 days after "Not now".
   Kept on this device only (no df_ prefix, so it doesn't sync).
   ================================================ */
const INSTALL_KEY = 'dayforge.install';
let installEvent = null;
function installInfo() { try { return JSON.parse(localStorage.getItem(INSTALL_KEY)) || {}; } catch (e) { return {}; } }
function setInstallInfo(x) { try { localStorage.setItem(INSTALL_KEY, JSON.stringify(Object.assign(installInfo(), x))); } catch (e) {} }
function runningInstalled() {
  const mm = q => window.matchMedia && window.matchMedia(q).matches;
  return mm('(display-mode: standalone)') || mm('(display-mode: fullscreen)') || mm('(display-mode: minimal-ui)') || navigator.standalone === true;
}
function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
function installCardWanted() {
  if (runningInstalled()) { setInstallInfo({ installed: true }); return false; }
  const info = installInfo();
  if (info.installed) return false;
  if (info.snoozeUntil && Date.now() < info.snoozeUntil) return false;
  // Chrome only offers the install event when the app isn't on the phone yet.
  // Without it (incognito, other browsers, or Chrome not offering yet), show
  // the menu steps instead, once the page has had a few seconds to get it.
  return !!installEvent || isIOS() || installWaited;
}
let installWaited = false;
setTimeout(() => {
  installWaited = true;
  // If Chrome can tell the app is already on this phone, never show the card.
  const check = navigator.getInstalledRelatedApps ? navigator.getInstalledRelatedApps().catch(() => []) : Promise.resolve([]);
  check.then(apps => {
    if (apps && apps.length) setInstallInfo({ installed: true });
    if (document.getElementById('home-install')) renderInstall();
  });
}, 4000);
function renderInstall() {
  const box = $('#home-install');
  if (!box) return;
  if (!installCardWanted()) { box.innerHTML = ''; return; }
  const ios = !installEvent && isIOS();
  const manual = !installEvent && !ios;
  const how = ios ? 'Tap the Share button, then <b>Add to Home Screen</b>. It opens full screen and reminders work better.'
    : manual ? 'Your browser adds it, not a button here: tap the <b>⋮</b> menu at the top right, then <b>Add to home screen</b> or <b>Install app</b>. Full steps are in Settings.'
    : 'Open it in one tap, full screen, like a normal app. Reminders work better too.';
  box.innerHTML = `
    <div class="card install-card">
      <div class="install-ico">📲</div>
      <div class="install-body">
        <strong>Add DayForge to your home screen</strong>
        <span>${how}</span>
        <div class="install-actions">
          ${installEvent ? '<button class="btn primary small" id="install-yes">Add to home screen</button>' : ''}
          <button class="btn ghost small" id="install-later">Not now</button>
        </div>
      </div>
    </div>`;
  const yes = $('#install-yes');
  if (yes) yes.onclick = () => promptInstall(() => { renderInstall(); renderInstallSettings(); });
  $('#install-later').onclick = () => { setInstallInfo({ snoozeUntil: Date.now() + 14 * 864e5 }); renderInstall(); };
}
const INSTALL_STEPS_ANDROID = '<ol class="install-steps"><li>In Chrome, tap the <b>⋮</b> menu at the top right.</li><li>Tap <b>Add to home screen</b> (some phones say <b>Install app</b>).</li><li>Tap <b>Install</b> or <b>Add</b>. The DayForge icon appears on your home screen.</li></ol><p class="muted small">Don\'t see it in the menu? DayForge may already be on this phone: look for its icon in your app list. Incognito tabs never show it.</p>';
const INSTALL_STEPS_IOS = '<ol class="install-steps"><li>In Safari, tap the <b>Share</b> button.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li></ol>';
async function promptInstall(after) {
  const ev = installEvent; if (!ev) return;
  installEvent = null;
  ev.prompt();
  try {
    const r = await ev.userChoice;
    if (r && r.outcome === 'accepted') setInstallInfo({ installed: true });
    else setInstallInfo({ snoozeUntil: Date.now() + 14 * 864e5 });
  } catch (e) {}
  if (after) after();
}
function renderInstallSettings() {
  const box = $('#set-install-box');
  if (!box) return;
  if (runningInstalled()) {
    box.innerHTML = '<p class="muted small">✅ You\'re using the home screen app.</p>';
    return;
  }
  if (!installEvent && installInfo().installed) {
    box.innerHTML = '<p class="muted small">✅ DayForge is on this phone. Open it from its icon for full screen and better reminders.</p>';
    return;
  }
  if (installEvent) {
    box.innerHTML = '<p class="muted small" style="margin-bottom:10px">Open DayForge in one tap, full screen, with better reminders.</p><button class="btn primary full" id="set-install">📲 Add to home screen</button>';
    $('#set-install').onclick = () => promptInstall(() => { renderInstallSettings(); renderInstall(); });
    return;
  }
  box.innerHTML = (isIOS() ? INSTALL_STEPS_IOS : INSTALL_STEPS_ANDROID);
}
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installEvent = e;
  if (!installInfo().installed) renderInstall();
  renderInstallSettings();
});
window.addEventListener('appinstalled', () => { installEvent = null; setInstallInfo({ installed: true }); renderInstall(); renderInstallSettings(); });

// Your training program: phase, progress to the next one, today's numbers.
function programCardHtml(p) {
  const ph = D.PHASES[p.phase];
  const goal = D.GOALS[p.goal] || D.GOALS.tone;
  const span = p.next ? p.next.at - p.start : 0;
  const pct = p.next ? Math.round(100 * (p.done - p.start) / Math.max(1, span)) : 100;
  const lo = Math.min(p.sets, p.accessorySets);
  let nextLine;
  if (p.next) {
    const n = D.PHASES[p.next.phase], rx = D.PRESCRIPTION[p.goal][p.next.phase];
    nextLine = `<b>Next: ${n.name}</b> in ${plural(p.next.left, 'workout')}. ${rx.sets} sets on the main moves, ${rx.reps[0]}–${rx.reps[1]} reps${p.phase === 'foundation' ? ', full versions of every move' : ', every move in the workout'}.`;
  } else {
    nextLine = 'This is the full program for your goal. When you hit the top of the rep range on every set, go up a band or 1 to 2.5 kg.';
  }
  return `<div class="card program-card">
    <div class="prog-head"><span class="prog-ico">${ph.icon}</span>
      <div class="prog-title"><small>Your program · ${goal.icon} ${esc(goal.name)}</small><strong>${ph.name} phase</strong></div>
      ${p.next ? `<span class="sec-count">${p.done - p.start}/${span}</span>` : ''}</div>
    ${p.next ? `<div class="prog-bar"><i style="width:${Math.min(100, Math.max(4, pct))}%"></i></div>` : ''}
    <p class="prog-desc">${ph.desc}</p>
    ${blockHtml(p)}
    <div class="prog-stats">
      <div><b>${lo === p.sets ? p.sets : lo + '–' + p.sets}</b><small>sets</small></div>
      <div><b>${p.reps[0]}–${p.reps[1]}</b><small>reps</small></div>
      <div><b>${p.restMain > p.rest ? p.rest + '–' + p.restMain : p.rest}s</b><small>rest</small></div>
    </div>
    ${(p.notes || []).length ? `<div class="prog-adjust">🎚️ <span><b>Next workout:</b> ${esc(p.notes.join(' '))}</span></div>` : ''}
    ${volumeHtml(p)}
    ${p.cardio && p.cardio.why ? `<div class="prog-line">🫀 <span><b>Cardio this week:</b> ${esc(p.cardio.why)}</span></div>` : ''}
    ${bodyLineHtml(p)}
    ${p.cardio && p.cardio.foodNote ? `<div class="prog-adjust">🍽️ <span><b>Food check:</b> ${esc(p.cardio.foodNote)}</span></div>` : ''}
    <p class="prog-next">${nextLine}</p>
  </div>`;
}
// Training block: 4 building weeks, then a lighter week.
function blockHtml(p) {
  const b = p.block;
  if (!b) return '';
  const dots = Array.from({ length: b.weeks }, (_, i) => `<i class="${i + 1 < b.week ? 'done' : i + 1 === b.week ? 'now' : ''}${i + 1 === b.weeks ? ' light' : ''}"></i>`).join('');
  const label = p.lighter ? 'Lighter week' : b.week === b.weeks ? 'Building (lighter week moved earlier)' : 'Building';
  return `<div class="block-row"><div><small>Block ${b.block + 1} · week ${b.week} of ${b.weeks}</small><strong>${label}</strong></div>
    <div class="block-dots" aria-label="Week ${b.week} of ${b.weeks}">${dots}</div></div>`;
}
// Hard sets per muscle a week, against the target for this phase.
function volumeHtml(p) {
  const v = p.volume;
  if (!v || p.lighter) return '';
  const names = { chest: 'Chest', back: 'Back', shoulders: 'Shoulders', legs: 'Legs & glutes' };
  return `<div class="vol-grid">${Object.keys(names).map(k => {
    const n = v.sets[k] || 0;
    return `<div class="${n >= v.target ? 'ok' : ''}"><b>${n}</b><small>${names[k]}</small></div>`;
  }).join('')}</div><p class="vol-note">Hard sets a week. Aim: ${v.target}+ per muscle in this phase.${Object.keys(v.bonus || {}).length ? ' Extra sets added where a muscle fell short.' : ''}</p>`;
}
// BMI and waist, judged by the chosen cut-offs.
function bodyLineHtml(p) {
  if (p.bmi == null && p.waist == null) return '';
  const std = p.bodyStd === 'global' ? 'global (WHO)' : 'Asian Indian';
  const cat = { under: 'under the healthy range', normal: 'in the healthy range', over: 'overweight', obese: 'in the obese range' }[p.bmiCategory];
  const parts = [];
  if (p.bmi != null) parts.push(`BMI ${p.bmi}, ${cat} by ${std} cut-offs`);
  if (p.waist != null && p.waistRisk != null) parts.push(p.waistRisk ? `waist ${p.waist} cm, above the ${std} limit for belly fat` : `waist ${p.waist} cm, within the limit`);
  return `<div class="prog-line">📏 <span><b>Body:</b> ${esc(parts.join('; '))}.${p.care ? ' Jump-free moves are on to protect your joints.' : ''}</span></div>`;
}
function renderProgram() {
  const box = $('#home-program');
  if (box) box.innerHTML = programCardHtml(prog());
  renderLearn();
}
// What the coach has learned from your own logs.
function learnedNow() {
  if (!window.CoachLearn) return { insights: [], learning: 6, workouts: 0 };
  return CoachLearn.insights({ profile: profile(), workouts: workouts(), away: away(), weights: Storage.getWeights(), goalKg: weightGoal(), today: today(),
    names: id => (D.getExercise(id) || {}).name });
}
function renderLearn() {
  const box = $('#home-learn');
  if (!box) return;
  const r = learnedNow();
  const list = r.insights;
  const body = list.length ? list.map((x, i) => `<div class="learn-item"><span class="learn-ico">${x.icon}</span><div><p>${esc(x.text)}</p>
      <small>Based on ${esc(x.basis.charAt(0).toLowerCase() + x.basis.slice(1))}.</small>
      ${x.action ? `<button class="btn small" data-learn-act="${i}">${esc(x.action.label)}</button>` : ''}</div></div>`).join('')
    : `<p class="muted small">${r.learning ? `Log ${plural(r.learning, 'more workout')} and the coach starts reading your patterns: which days really happen, when you usually train, how fast each lift is going up, and when you'll reach your goal weight.` : 'Nothing stands out yet. The coach keeps watching as you log, and shows a pattern here once there is enough to go on.'}</p>`;
  box.innerHTML = `<div class="card learn-card"><h2 class="sec-title">🧠 Learned from you ${infoBtn('learn')}</h2>${body}</div>`;
  $$('[data-learn-act]', box).forEach(b => b.onclick = () => {
    const a = list[Number(b.dataset.learnAct)].action;
    const p = profile();
    if (a.kind === 'reminder') {
      Storage.setCoach({ reminderTime: a.time });
      scheduleReminder();
      toast('Reminder time saved.');
    } else if (a.kind === 'swapDay') {
      const days = (p.trainingDays || []).filter(d => d !== a.from).concat([a.to]).sort();
      Storage.setCoach({ trainingDays: days });
      scheduleReminder();
      toast('Training day moved.');
    }
    renderHome();
  });
}

function renderHome() {
  syncArtBody();
  App._day = today();
  const t     = today();
  const st    = Storage.getState();
  const p     = profile();
  const ws    = workouts();
  const aw    = away();
  const goal  = goalCount();
  const status = L.dayStatus(t, p, ws, aw);
  const wk    = L.weekSummary(L.weekStart(t), goal, ws, aw);
  const streak = L.weekStreak(t, goal, ws, aw);

  const h = new Date().getHours();
  const hello = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  $('#home-greeting').textContent = `${hello}, ${st.name || 'friend'}`;
  $('#home-date').textContent = prettyDate(t, { weekday: 'long', day: 'numeric', month: 'long' });
  const chip = $('#home-streak');
  chip.innerHTML = `${streak}<small>week streak</small>`;
  chip.classList.toggle('on', streak > 0);
  chip.title = `${plural(streak, 'week')} in a row hitting your goal`;

  renderPlan(t, p, ws, aw);
  renderInstall();
  renderProgram();
  renderSteps();
  renderWeightCard();
  renderDuo();

  // Resume an unfinished session
  const draft = Storage.getDraft();
  // Test offer banner: only on a phone that sent itself the test offer.
  const offerBox = $('#home-offer');
  if (offerBox) {
    offerBox.innerHTML = offerTestOn() ? `
      <div class="offer-banner"><div class="offer-txt"><strong>🎁 December offer · 25% off</strong><small>Test offer, only shown to you. Ends 31 December.</small></div>
      <button class="offer-x" id="offer-close" aria-label="Close offer">✕</button></div>` : '';
    const ox = $('#offer-close');
    if (ox) ox.onclick = () => { localStorage.removeItem(OFFER_TEST_KEY); Storage.setState({ offerBanner: null }); renderHome(); };
  }
  // Today card
  const nextId  = L.suggestRoutine(t, p, ws, D, aw);
  // An unfinished workout from before you switched between bands and gym:
  // Resume asks first whether to keep it or start today's workout in the new style.
  $('#home-resume').innerHTML = !draft ? '' : `<div class="resume"><span>⏸️ ${esc(draft.name)} is still open</span><button class="btn small primary" id="home-resume-btn">Resume</button></div>`;
  if (draft) $('#home-resume-btn').onclick = () => draftStyleMismatch(Storage.getDraft(), profile()) ? askStyleSwitch() : resumeSession();
  const routine = D.getRoutine(nextId);
  const gap     = L.homeDaysSinceLast(t, ws, aw);
  const vars    = { name: st.name || 'friend', routine: routine.name, minutes: routine.minutes, left: Math.max(0, wk.target - wk.daysWorked), days: (gap || 0) + 1 };
  let html = '';

  if (status === 'away') {
    const reason = (aw.find(a => a.date === t) || {}).reason || 'travel';
    html = `<div class="card away">
      <div class="today-label">${D.AWAY_REASONS[reason].icon} ${D.AWAY_REASONS[reason].name}</div>
      <div class="today-title">Streak paused</div>
      <p class="today-msg">${esc(D.message(style(), 'away', vars))}</p>
      <button class="btn soft full" id="today-back">I'm back, clear today</button>
      <button class="btn ghost full" id="today-anyway">Train anyway</button>
    </div>`;
  } else if (status === 'done') {
    const todays = ws.filter(w => w.date === t);
    html = `<div class="card done">
      <div class="today-label">Today</div>
      <div class="today-title">Done ✅ ${esc(todays[todays.length - 1].name)}</div>
      <p class="today-msg">${esc(D.message(style(), wk.hit ? 'goalHit' : 'doneToday', vars))}</p>
      ${todays.some(w => w.cooldown)
        ? '<button class="btn ghost full" id="today-cool">✓ Stretched today · stretch again</button>'
        : `<button class="btn soft full" id="today-cool">🧘 Cool-down stretches · ${prepMinutes(cooldownMoves())}</button>`}
      <button class="btn ghost full" id="today-anyway">Log another</button>
    </div>`;
  } else if (status === 'planned' || status === 'catchup') {
    let msgKind = ws.length === 0 ? 'fresh' : status === 'catchup' ? 'catchup' : 'planned';
    if (gap !== null && gap >= 3) msgKind = 'gap';
    const sets = setsFor(routine);
    html = `<div class="card hero">
      <div class="today-label">${status === 'catchup' ? 'Catch-up workout' : "Today's workout"}</div>
      <div class="today-title">${routine.icon} ${esc(routine.name)}</div>
      <div class="muted small">${isCircuit(routine)
        ? `${movesOf(routine).length} moves · ${sets} rounds · at your own pace · no equipment`
        : isCardioDay(routine) ? `Steady cardio · ${setsText(routine)} · ${gearText(routine)}`
        : `${movesOf(routine).length} exercises · ${setsText(routine)} · about ${routine.minutes} min · ${gearText(routine)}${finisherText(routine)}`}</div>
      <p class="today-msg">${esc(D.message(style(), msgKind, vars))}</p>
      <div class="move-strip">${movesOf(routine).map(id => `<div class="move">${artThumb(id, null, 'sm')}<small>${esc((D.getExercise(id) || {}).name || id)}</small></div>`).join('')}</div>
      <button class="btn primary big full" id="today-start">Start workout</button>
      ${gap !== null && gap >= 3 ? '<button class="btn ghost full" id="today-quick" style="color:#fff;border-color:rgba(255,255,255,.4)">Just do the Quick 10</button>' : ''}
      ${nextId !== 'hiit_quick' ? '<button class="btn ghost full" id="today-short" style="color:#fff;border-color:rgba(255,255,255,.4)">⚡ Short on time? Quick HIIT, 12 min</button>' : ''}
    </div>`;
  } else { // rest
    html = `<div class="card rest">
      <div class="today-label">Rest day</div>
      <div class="today-title">Recover 😌</div>
      <p class="today-msg">${esc(D.message(style(), wk.hit ? 'goalHit' : 'rest', vars))}</p>
      ${!p.catchUp && ws.length && L.dayStatus(t, Object.assign({}, p, { catchUp: true }), ws, aw) === 'catchup'
        ? `<p class="muted small">You're ${plural(Math.max(0, wk.target - wk.daysWorked), 'workout')} short this week. Resting is fine; tap Train anyway if you'd like to catch up.</p>` : ''}
      <button class="btn soft full" id="today-anyway">Train anyway</button>
    </div>`;
  }
  $('#home-today').innerHTML = html;
  mountArt($('#home-today'));
  const bind = (id, fn) => { const el = $('#' + id); if (el) el.onclick = fn; };
  bind('today-start',  () => startSession(nextId));
  bind('today-quick',  () => startSession('quick'));
  bind('today-short', () => startSession('hiit_quick'));
  bind('today-cool', () => startCooldown());
  bind('today-anyway', () => openRoutinePicker(false));
  bind('today-back',   () => { Storage.removeAway([t]); toast('Welcome back! Today counts again.'); renderHome(); });

  // Week card
  const counts = L.countByDate(ws);
  const awaySet = L.awaySet(aw);
  const strip = L.weekDates(L.weekStart(t)).map(d => {
    const dow = L.dayOfWeek(d);
    let cls = '', mark = '';
    if (counts[d])            { cls = 'done';    mark = '✓'; }
    else if (awaySet.has(d))  { cls = 'away';    mark = '✈'; }
    else if (p.trainingDays.includes(dow)) { cls = d < t ? 'missed' : 'planned'; mark = ''; }
    return `<div class="wday ${d === t ? 'today' : ''}">${DAY_NAMES[dow]}<div class="wdot ${cls}">${mark || new Date(d + 'T00:00:00').getDate()}</div></div>`;
  }).join('');
  const pct = wk.target ? Math.min(100, wk.daysWorked / wk.target * 100) : 100;
  const note = wk.awayDays === 7 ? 'Whole week away. Your streak is paused.'
             : wk.awayDays ? `Goal lowered from ${goal} to ${wk.target} for ${plural(wk.awayDays, 'away day')}.`
             : wk.hit ? 'Goal reached this week 🎯' : `${plural(Math.max(0, wk.target - wk.daysWorked), 'workout')} to go.`;
  $('#home-week').innerHTML = `
    <div class="week-head"><span class="muted">This week</span><strong>${wk.daysWorked} / ${wk.target}</strong></div>
    <div class="week-strip">${strip}</div>
    <div class="progress"><div style="width:${pct}%"></div></div>
    <p class="muted small">${note}</p>`;

  $('#home-choose').onclick   = () => openRoutinePicker(false);
  $('#home-log-past').onclick = () => openRoutinePicker(true);
  $('#home-away').onclick     = () => openAwaySheet();

  // Last workout
  const last = ws[ws.length - 1];
  $('#home-last').innerHTML = last ? `
    <h2 class="sec-title">Last workout</h2>
    <div class="card">
      <div class="mini-workout" id="home-last-item">
        <div class="mini-icon">${(D.getRoutine(last.routineId) || {}).icon || '💪'}</div>
        <div class="mini-body"><strong>${esc(last.name)}</strong><span class="muted small">${relDay(last.date)} · ${workoutLine(last)}</span></div>
        <span class="chev">›</span>
      </div>
    </div>` : '';
  if (last) $('#home-last-item').onclick = () => openWorkoutDetail(last);
}

// Tomorrow's plan: on top of Home from 4 PM, predicted from what you did today.
function renderPlan(t, p, ws, aw) {
  const box = $('#home-plan');
  if (!box) return;
  if (new Date().getHours() < 16 || !p.setupDone) { box.innerHTML = ''; return; }
  const plan = L.planTomorrow(t, p, ws, aw, D);
  const dayName = prettyDate(plan.date, { weekday: 'long' });
  let html;
  if (plan.kind === 'away') {
    html = `<div class="today-label">🗓️ Tomorrow · ${dayName}</div>
      <div class="plan-title">Away ✈️</div>
      <p class="plan-why">You marked tomorrow as away, so your streak stays paused. Enjoy it.</p>`;
  } else if (plan.kind === 'rest') {
    const nextR = D.getRoutine(plan.routineId);
    html = `<div class="today-label">🗓️ Tomorrow · ${dayName}</div>
      <div class="plan-title">Rest day 😌</div>
      <p class="plan-why">${plan.nextDate ? `Next workout: ${esc(nextR.name)} on ${prettyDate(plan.nextDate, { weekday: 'long' })}.` : 'Recover well.'}</p>`;
  } else {
    const r = D.getRoutine(plan.routineId);
    const st = Storage.getState();
    html = `<div class="today-label">🗓️ ${plan.kind === 'catchup' ? 'Catch-up tomorrow' : 'Tomorrow'} · ${dayName}</div>
      <div class="plan-title">${r.icon} ${esc(r.name)}</div>
      <div class="muted small">${isCardioDay(r) ? `Steady cardio · ${setsText(r)} · ${gearText(r)}` : `${movesOf(r, plan.date).length} ${isCircuit(r) ? 'moves' : 'exercises'} · ${setsText(r)} · about ${r.minutes} min · ${gearText(r)}${finisherText(r)}`}</div>
      <p class="plan-why">${esc(plan.reason)}</p>
      <div class="move-strip">${movesOf(r, plan.date).map(id => `<div class="move">${artThumb(id, null, 'sm')}<small>${esc((D.getExercise(id) || {}).name || id)}</small></div>`).join('')}</div>
      <p class="plan-cheer">${esc(D.message(style(), 'tomorrow', { name: st.name || 'friend' }, (Number(plan.date.slice(8)) % 7) / 7))}</p>`;
  }
  box.innerHTML = `<div class="card plan">${html}</div>`;
  mountArt(box);
}

function workoutLine(w) {
  const tot = L.totals([w]);
  const feel = D.FEELS[w.feel] ? ' · ' + D.FEELS[w.feel].icon : '';
  const work = tot.reps ? ` · ${tot.reps} reps` : tot.seconds ? ` · ${Math.round(tot.seconds / 60)} min of work` : '';
  return `${w.minutes || '?'} min · ${plural(tot.sets, 'set')}${work}${feel}`;
}

/* ================================================
   Choosing a workout
================================================ */
function openRoutinePicker(past) {
  const next = L.suggestRoutine(today(), profile(), workouts(), D, away());
  const order = profile().strength === 'gym' ? ['gym', 'hiit', 'cardio', 'band'] : ['band', 'gym', 'hiit', 'cardio'];
  const html = `
    ${past ? '<p class="muted small" style="margin-bottom:10px">Pick what you did. You can change the date on the next screen.</p>' : ''}
    <button class="pick-item pick-own" data-routine="">
      <div class="mini-icon">🛠️</div>
      <div class="mini-body"><strong>Pick single exercises</strong><small>Choose exactly the exercises you want, with search and filters by muscle and equipment.</small></div>
    </button>
    ${order.map(st => `
    <div class="group-label">${D.STYLES[st].icon} ${D.STYLES[st].name}</div>
    <p class="muted small" style="margin:-4px 0 8px">${esc(D.STYLES[st].desc)}</p>
    ${D.ROUTINES.filter(r => D.routineStyle(r) === st).map(r => `
      <button class="pick-item" data-routine="${r.id}">
        <div class="mini-icon">${r.icon}</div>
        <div class="mini-body"><strong>${esc(r.name)}${r.id === next ? ' · up next' : ''}</strong><small>${esc(r.desc)} ${isCardioDay(r) ? `About ${prog().cardio.session} min.` : `${movesOf(r).length} moves, ~${r.minutes} min.`}</small>
          <div class="pick-arts">${movesOf(r).map(id => `<span class="art-box xs" data-art="${id}"></span>`).join('')}</div></div>
      </button>`).join('')}`).join('')}
`;
  openSheet(past ? 'Log a past workout' : 'Choose a workout', html, body => {
    if (window.ExerciseArt) ExerciseArt.mount(body);
    $$('[data-routine]', body).forEach(b => b.onclick = () => {
      closeSheet();
      startSession(b.dataset.routine || null, past ? Storage.offsetDateStr(-1) : null);
    });
  });
}

/* ================================================
   Workout session (logging)
================================================ */
function newSet(exId, index) {
  const last = L.lastSetsFor(exId, workouts(), null, D.unitOf);
  const raw  = last ? (last.sets[index] || last.sets[last.sets.length - 1]) : null;
  const shift = prog().hintShift || 0;
  const step = D.isTimed(exId) ? 5 : 2;
  const ref  = raw && shift && Number(raw.reps) > 0 ? Object.assign({}, raw, { reps: Math.max(1, Number(raw.reps) + shift * step) }) : raw;
  if (D.isCardio(exId)) {
    // Cardio: the coach's minutes for today (set by the caller), or last time's.
    return { reps: '', hint: raw ? raw.reps : (prog().cardio.session || 20), band: 0, done: false };
  }
  if (D.isTimed(exId)) {
    // Holds: aim for last time's seconds, or the coach's target for your level.
    return { reps: '', hint: ref ? ref.reps : D.holdSecs(exId, prog().circuitLevel), band: 0, done: false };
  }
  if (D.isBodyweight(exId)) {
    // Counted no-band move: one more rep than last time (unless the coach
    // shifted it after a tough or easy session), or the target for your level.
    const target = D.targetReps(exId, prog().circuitLevel);
    const beat = ref && !shift ? Math.min(Number(ref.reps) + 1, 100) : ref ? ref.reps : null;
    return { reps: '', hint: beat != null ? beat : (target || repRange()[0]), band: 0, done: false };
  }
  // Weights and bands: last time's load, moved up or down when the coach
  // says so (top of the range on every set, or most sets short).
  const tip = last ? tipFor(exId, workouts(), false) : null;
  if (D.isWeights(exId)) {
    if (tip && tip.kind === 'kg') return { reps: '', hint: repRange()[0], kg: tip.kg, band: 0, done: false };
    return { reps: '', hint: ref ? ref.reps : repRange()[0], kg: ref && Number(ref.kg) ? Number(ref.kg) : '', band: 0, done: false };
  }
  if (tip && tip.kind === 'band') return { reps: '', hint: repRange()[0], band: tip.band, done: false };
  return { reps: '', hint: ref ? ref.reps : repRange()[0], band: ref ? Number(ref.band) || defaultBand(exId) : defaultBand(exId), done: false };
}

function newExercise(exId, setCount, minutes) {
  const ex = D.getExercise(exId);
  const out = { id: exId, name: ex ? ex.name : exId, sets: Array.from({ length: setCount }, (_, i) => newSet(exId, i)) };
  if (ex && ex.unit === 'sec') out.unit = 'sec';
  if (ex && ex.unit === 'min') {
    out.unit = 'min';
    if (minutes) out.sets.forEach(x => { x.hint = minutes; });
  }
  return out;
}

function startSession(routineId, pastDate) {
  if (Storage.getDraft() && !confirm('You have an unfinished workout. Start a new one and discard it?')) return;
  const routine = routineId ? D.getRoutine(routineId) : null;
  const sets = setsFor(routine);
  App.session = {
    id: Storage.uuid(),
    routineId: routine ? routine.id : null,
    name: routine ? routine.name : 'My workout',
    date: pastDate || today(),
    past: !!pastDate,
    startedAt: new Date().toISOString(),
    circuit: isCircuit(routine) ? Object.assign({}, circuitCfg()) : null,
    exercises: [],
  };
  const p = prog();
  App.session.rx = { reps: p.reps.slice(), rest: p.rest, restMain: p.restMain, lighter: !!p.lighter, phase: p.phase, note: coachNote(p), why: (p.notes || []).join(' ') };
  if (routine && isCardioDay(routine)) {
    App.session.exercises = [newExercise(movesOf(routine)[0], 1, p.cardio.session)];
    App.session.rx.note = '';
    App.session.rx.why = `About ${p.cardio.session} minutes at a pace where you can still talk.` +
      (p.cardio.aim === 'lose' ? ` Steady cardio like this helps close the ${p.cardio.gap} kg to your goal.` : '') +
      (p.cardio.lowImpact ? ' Jump-free options only.' : '');
  } else if (routine) {
    const ids = movesOf(routine, App.session.date);
    if (isCircuit(routine)) App.session.exercises = ids.map(id => newExercise(id, sets));
    else {
      // Supersets: pairs move next to each other and share a set count.
      const counts = {};
      ids.forEach((id, i) => { counts[id] = L.programSets(routine, p, i, id, D); });
      const plan = L.supersetPlan(ids, p, D, profile());
      App.session.exercises = plan.order.map((id, i) => {
        const g = plan.groups[i];
        const mate = g ? plan.order.find((x, k) => k !== i && plan.groups[k] === g) : null;
        const ex = newExercise(id, mate ? Math.max(counts[id], counts[mate]) : counts[id]);
        if (g) ex.ss = g;
        return ex;
      });
      const dp = L.dropPick(plan.order, plan.groups, p, D, profile());
      const dex = dp.id && App.session.exercises.find(e => e.id === dp.id && !e.ss);
      if (dex) {
        const last = dex.sets[dex.sets.length - 1] || {};
        dex.sets.push({ reps: '', hint: repRange()[1], drop: true, kg: '', band: dp.kind === 'band' ? (L.dropBand(last.band, profile().bands) || last.band) : 0, done: false });
        App.session.rx.why = ((App.session.rx.why || '') + ` ${dex.name} ends with a drop set: lighter straight after the last set, as many good reps as you can.`).trim();
      }
      if (plan.pairs.length) App.session.rx.why = ((App.session.rx.why || '') + ` ${plan.pairs.length === 1 ? 'One superset' : plan.pairs.length + ' supersets'} today: opposite muscles back to back, then one rest, so the session is shorter with the same results.`).trim();
    }
    // Strength days end with a cardio finisher when the plan has one.
    if (!isCircuit(routine) && !pastDate && p.cardio.finisher > 0) {
      const where = D.routineStyle(routine) === 'gym' ? 'gym' : 'home';
      const fin = newExercise(L.cardioPick(where, p, workouts(), D), 1, p.cardio.finisher);
      fin.finisher = true;
      App.session.exercises.push(fin);
    }
  }
  saveDraft();
  openSessionScreen();
  if (!routine) openExercisePicker();
}

// A workout started before a move changed from seconds to reps (or back) keeps the old unit in
// its draft. Match the catalogue, keep every finished set, and refresh the goal of sets not done.
function fixDraftUnits(s) {
  if (!s || !Array.isArray(s.exercises)) return false;
  let changed = false;
  s.exercises.forEach(ex => {
    if (!ex || !D.getExercise(ex.id)) return;
    const unitNow = D.unitOf(ex.id);
    if (unitNow === (ex.unit || 'reps')) return;
    if (unitNow === 'reps') delete ex.unit; else ex.unit = unitNow;
    (ex.sets || []).forEach((set, i) => { if (!set.done) set.hint = newSet(ex.id, i).hint; });
    changed = true;
  });
  return changed;
}

// True once any set in an unfinished workout has been ticked or has reps typed.
// Popup when the open workout is from the other style (gym vs bands).
// Empty: start today's workout in the new style, or keep the old one.
// Sets logged: save them as a workout first, so nothing is lost.
function askStyleSwitch() {
  const d = Storage.getDraft(), p = profile();
  if (!d || !draftStyleMismatch(d, p)) return false;
  const ws = workouts();
  const nextId = L.suggestRoutine(today(), p, ws, D, away());
  const next = D.getRoutine(nextId);
  if (!next || D.routineStyle(next) === D.routineStyle(D.getRoutine(d.routineId))) return false;
  const was = D.routineStyle(D.getRoutine(d.routineId)) === 'gym' ? 'gym' : 'band';
  const now = was === 'gym' ? 'bands' : 'the gym';
  const kept = cleanedExercises(d);
  const n = kept.reduce((a, ex) => a + ex.sets.length, 0), logged = n > 0;
  const html = `<p class="lead" style="margin:0 0 14px">${esc(d.name)} is a ${was} workout and it's still open. You now train with ${now}.${logged ? ` It has ${n} set${n === 1 ? '' : 's'} logged.` : ''}</p>
    <button class="btn primary full" id="sw-new">${logged ? `Save logged sets, start ${esc(next.name)}` : `Start ${esc(next.name)}`}</button>
    <button class="btn ghost full" id="sw-keep" style="margin-top:10px">Keep ${esc(d.name)}</button>`;
  openSheet(`Switch to ${was === 'gym' ? 'a band' : 'a gym'} workout?`, html, body => {
    $('#sw-keep', body).onclick = () => { closeSheet(); resumeSession(); };
    $('#sw-new', body).onclick = () => {
      if (logged) {
        const mins = Math.max(1, Math.round((Date.now() - new Date(d.startedAt).getTime()) / 60000)) || 1;
        const w = { id: d.id, date: d.date, routineId: d.routineId, name: d.name, startedAt: d.startedAt,
          minutes: Math.min(mins, 180), feel: null, notes: '', exercises: kept };
        if (d.warmup === 'done') w.warmup = true;
        Storage.saveWorkout(w);
      }
      Storage.clearDraft(); App.session = null; closeSheet();
      startSession(nextId);
    };
  });
  return true;
}
// The unfinished workout is gym but the plan is now bands, or the other way.
function draftStyleMismatch(d, p) {
  const r = d && D.getRoutine(d.routineId);
  if (!r) return false;
  const st = D.routineStyle(r), want = p.strength || 'band';
  if (want === 'mix' || (st !== 'gym' && st !== 'band')) return false;
  return st !== want;
}
function resumeSession() {
  App.session = Storage.getDraft();
  if (!App.session) return;
  if (fixDraftUnits(App.session)) saveDraft();
  openSessionScreen();
}

function saveDraft() { Storage.setDraft(App.session); }

function openSessionScreen() {
  show('session');
  renderSession();
  clearInterval(App.sessionTick);
  const tick = () => {
    const s = App.session;
    if (!s) return;
    if (s.past) { $('#session-timer').textContent = 'Past workout'; return; }
    const secs = Math.max(0, Math.floor((Date.now() - new Date(s.startedAt)) / 1000));
    const m = Math.floor(secs / 60), sec = secs % 60;
    $('#session-timer').textContent = m >= 600 ? '—' : `${m}:${String(sec).padStart(2, '0')}`;
  };
  tick();
  App.sessionTick = setInterval(tick, 1000);
}

function initSession() {
  $('#session-back').onclick = () => {
    clearInterval(App.sessionTick);
    stopRest();
    if (App.circuit) stopCircuit(false);
    toast('Saved. Resume it from Home.');
    show('home');
  };
  $('#session-date').onchange = (e) => {
    const v = e.target.value;
    if (!v || v > today()) { e.target.value = App.session.date; toast("A workout can't be in the future."); return; }
    App.session.date = v;
    App.session.past = v !== today();
    saveDraft();
    renderSession();
  };
  $('#session-add-ex').onclick = () => openExercisePicker();
  $('#session-discard').onclick = () => {
    if (!confirm('Discard this workout? Nothing from it will be saved.')) return;
    Storage.clearDraft();
    App.session = null;
    clearInterval(App.sessionTick);
    stopRest();
    show('home');
  };
  $('#session-finish').onclick = () => openFinishSheet();
  $('#rest-skip').onclick = () => stopRest();
}

function renderSession() {
  if (App.session && fixDraftUnits(App.session)) saveDraft();
  const s = App.session;
  $('#session-name').textContent = s.name;
  const dateInput = $('#session-date');
  dateInput.value = s.date;
  dateInput.max = today();

  const ws = workouts();
  const [lo, hi] = repRange();
  $('#session-tip').classList.toggle('hidden', !!s.tipSeen);
  $('#session-tip').innerHTML = s.circuit
    ? `<b>${plural(s.circuit.rounds, 'round')}, at your own pace.</b> Tap <b>Follow along</b> to go move by move with ${Number(s.circuit.rest) || 20}s rests and ${Number(s.circuit.roundRest) || 60}s between rounds, or tick sets here. Type the reps you did; the grey number is your target. For planks and other holds, tap <b>⏱</b> to start a stopwatch from 0. Tap a picture to see a move big. <button class="link-btn" id="tip-ok">Got it</button>`
    : `Aim for <b>${lo}–${hi} reps</b>. Tap ✓ when a set is done; an empty box takes the grey number (your last time). For dumbbell and gym moves, type the weight in kg. ${restText()}. Tap ⇄ to swap a move for a variation, or a picture to see it big. <button class="link-btn" id="tip-ok">Got it</button>`;
  const tipOk = $('#tip-ok');
  if (tipOk) tipOk.onclick = () => { s.tipSeen = true; saveDraft(); $('#session-tip').classList.add('hidden'); };

  const owned = (profile().bands || []);
  const bandOptions = sel => D.BANDS.map(b =>
    `<option value="${b.level}" ${Number(sel) === b.level ? 'selected' : ''}>${owned.includes(b.level) ? '' : '· '}${b.name}</option>`).join('');

  const circuitBtn = s.circuit && s.exercises.length ? `<div class="circuit-start card">
      <div><strong>⚡ Fat-burn circuit</strong> ${infoBtn('circuit')}<div class="muted small">${plural(s.exercises.length, 'move')} × ${plural(s.circuit.rounds, 'round')} · at your own pace · about ${circuitMinutes(s)} min</div></div>
      <button class="btn primary" id="circuit-go">▶ Follow along</button></div>` : '';
  const nEx = s.exercises.length;
  const listTitle = nEx ? `<h2 class="sec-title">${s.circuit ? 'Moves' : 'Exercises'} <span class="sec-count">${nEx}</span></h2>` : '';
  const note = s.past || !s.rx ? '' : !s.circuit && s.rx.note ? `<div class="coach-note">🧑‍🏫 <span><b>Coach:</b> ${esc(s.rx.note)} ${restText()}.</span></div>`
    : (s.circuit || isCardioDay(D.getRoutine(s.routineId))) && s.rx.why ? `<div class="coach-note">🧑‍🏫 <span><b>Coach:</b> ${esc(s.rx.why)}</span></div>` : '';
  $('#session-exercises').innerHTML = warmupCardHtml(s) + circuitBtn + note + listTitle + (s.exercises.length ? s.exercises.map((ex, ei) => {
    const info = D.getExercise(ex.id) || {};
    const timed = isTimed(ex);
    const mins = isMins(ex);
    const nb = noBand(ex);
    const kgMove = isKg(ex);
    const last = L.lastSetsFor(ex.id, ws, null, D.unitOf);
    const tip  = last ? tipFor(ex.id, ws, nb) : null;
    const lastTxt = !last ? (mins ? 'First time doing this one. Go at a pace where you can still talk.'
        : kgMove ? (info.equip === 'barbell' ? `First time doing this one. Learn the form with the empty bar or a light one for a session or two, then pick a weight you could lift about ${hi + 3} times and do ${lo} to ${hi}.` : `First time doing this one. Pick a weight you could lift about ${hi + 3} times, do ${lo} to ${hi} good reps, and log it. The coach builds from there.`)
        : nb ? 'First time doing this one.' : `First time doing this one. Pick a band that lets you do about ${hi + 3} reps, then do ${lo} to ${hi}.`)
      : timed ? `Last time (${relDay(last.date)}): ` + last.sets.map(x => `${x.reps}s`).join(', ')
      : mins ? `Last time (${relDay(last.date)}): ${last.sets.map(x => x.reps).join(' + ')} min`
      : kgMove ? `Last time (${relDay(last.date)}): ` + last.sets.map(x => setText(ex, x)).join(', ')
      : nb ? `Last time (${relDay(last.date)}): ` + last.sets.map(x => `${x.reps}`).join(', ') + ' reps'
      : `Last time (${relDay(last.date)}): ` + last.sets.map(x => `${x.reps}`).join(', ') + ' reps on ' + bandLabel(Math.max(...last.sets.map(x => Number(x.band) || 0)));
    const curBand = nb ? null : ((ex.sets.find(x => !x.done) || ex.sets[ex.sets.length - 1] || {}).band || defaultBand());
    const doneSets = ex.sets.filter(x => x.done).length;
    const exDone = ex.sets.length && doneSets === ex.sets.length;
    const mi = s.circuit ? null : ssMate(s, ei);
    const mate = mi != null ? s.exercises[mi] : null;
    const ssFirst = mate && mi > ei;
    const ssHtml = !mate ? '' : ssFirst
      ? `<div class="ss-head"><b>Superset ${esc(ex.ss)}</b> · ${esc(ex.name)} and ${esc(mate.name)} ${infoBtn('superset')}<small>Do 1 set of ${esc(ex.name)}, then straight away 1 set of ${esc(mate.name)}, then rest ${Math.max(restSecs(ex.id), restSecs(mate.id))}s and repeat. Keep your usual weight or band for each. If your reps drop by more than 2, rest 30s between the two.</small></div>`
      : '';
    return `${ssHtml}<div class="ex-card ${exDone ? 'all-done' : ''} ${mate ? 'in-ss ' + (ssFirst ? 'ss-a' : 'ss-b') : ''}" data-ex="${ei}">
      <div class="ex-count"><span class="ex-num">${mate ? esc(ex.ss) + (ssFirst ? '1' : '2') : ei + 1}</span>${s.circuit ? 'Move' : 'Exercise'} ${ei + 1} of ${nEx}<span class="ex-sets-done">${exDone ? '✓ Done' : `${doneSets}/${ex.sets.length} sets`}</span></div>
      <div class="ex-head">
        ${artThumb(ex.id, curBand)}
        <div class="grow">
          <h3>${esc(ex.name)}</h3>
          ${info.cue ? `<div class="ex-cue">${esc(info.cue)}${info.anchor === 'pole' ? ' Needs an anchor point.' : ''}</div>` : ''}
          <div class="ex-last">${esc(lastTxt)}</div>
          ${tip ? `<div class="ex-coach">${tipIcon(tip)} ${esc(tip.text)}</div>` : ''}
        </div>
        <div class="ex-btns">
          ${D.variationsOf(ex.id).length ? `<button class="ex-menu" data-swap-ex="${ei}" aria-label="Swap for a variation" title="Swap for a variation">⇄</button>` : ''}
          <button class="ex-menu" data-pain-ex="${ei}" aria-label="This move hurts" title="This move hurts">🩹</button>
          <button class="ex-menu" data-remove-ex="${ei}" aria-label="Remove exercise">✕</button>
        </div>
      </div>
      ${dropNote(ex)}
      ${ex.finisher ? `<div class="ex-coach">🫀 Cardio finisher: ${esc(String(ex.sets[0] ? ex.sets[0].hint : ''))} minutes to end the workout.</div>` : ''}
      <div class="set-head"><span>${mins ? '' : 'Set'}</span><span>${timed ? 'Seconds' : mins ? 'Minutes' : 'Reps'}</span><span>${kgMove ? 'Weight (kg)' : nb ? '' : 'Band'}</span><span></span></div>
      ${ex.sets.map((set, si) => `
        <div class="set-row ${set.done ? 'done' : ''} ${set.drop ? 'drop' : ''}">
          <span class="set-num" ${set.drop ? 'title="Drop set"' : ''}>${set.drop ? '↓' : si + 1}</span>
          <div class="reps-box">
            <button data-step="${timed ? -5 : -1}" data-e="${ei}" data-s="${si}" aria-label="${timed ? 'Fewer seconds' : mins ? 'Fewer minutes' : 'Fewer reps'}">−</button>
            <input type="number" inputmode="numeric" min="0" max="${timed ? 600 : mins ? 300 : 200}" placeholder="${esc(set.hint)}" value="${esc(set.reps)}" data-reps data-e="${ei}" data-s="${si}" />
            <button data-step="${timed ? 5 : 1}" data-e="${ei}" data-s="${si}" aria-label="${timed ? 'More seconds' : mins ? 'More minutes' : 'More reps'}">+</button>
          </div>
          ${timed ? `<button type="button" class="sw-btn" data-sw data-e="${ei}" data-s="${si}" aria-label="Start a stopwatch from 0">⏱ Time it</button>` : kgMove ? `<input type="number" class="kg-input" inputmode="decimal" min="0" max="500" step="0.5" placeholder="${set.drop ? esc(dropKgFor(ex, si) || 'kg') : 'kg'}" value="${esc(set.kg != null ? set.kg : '')}" data-kg data-e="${ei}" data-s="${si}" aria-label="Weight in kg" />`
            : mins ? '<span class="no-band">min</span>' : nb ? '<span class="no-band">No band</span>' : `<select class="band-select" data-band data-e="${ei}" data-s="${si}">${bandOptions(set.band)}</select>`}
          <button class="check ${set.done ? 'on' : ''}" data-check data-e="${ei}" data-s="${si}" aria-label="Set done">✓</button>
        </div>`).join('')}
      <div class="set-actions">
        <button class="link-btn" data-add-set="${ei}">+ Add set</button>
        ${ex.sets.length > 1 ? `<button class="link-btn danger" data-del-set="${ei}">− Remove set</button>` : ''}
      </div>
    </div>`;
  }).join('') : '<div class="empty"><span class="big">🧩</span>No exercises yet. Add one below.</div>');

  const root = $('#session-exercises');
  mountArt(root);
  const go = $('#circuit-go');
  if (go) go.onclick = () => startCircuit();
  const wgo = $('#warm-go');
  if (wgo) wgo.onclick = () => startWarmup();
  const wskip = $('#warm-skip');
  if (wskip) wskip.onclick = () => { s.warmup = 'skipped'; saveDraft(); renderSession(); };
  const setOf = el => s.exercises[Number(el.dataset.e)].sets[Number(el.dataset.s)];
  $$('[data-reps]', root).forEach(inp => inp.oninput = () => {
    const v = inp.value === '' ? '' : Math.max(0, Math.min(Number(inp.max) || 200, parseInt(inp.value, 10) || 0));
    setOf(inp).reps = v;
    saveDraft();
  });
  $$('[data-step]', root).forEach(btn => btn.onclick = () => {
    const set = setOf(btn);
    const base = set.reps === '' ? Number(set.hint) || 0 : Number(set.reps);
    set.reps = Math.max(0, base + Number(btn.dataset.step));
    btn.parentElement.querySelector('input').value = set.reps;
    saveDraft();
  });
  $$('[data-kg]', root).forEach(inp => {
    inp.oninput = () => {
      const v = inp.value === '' ? '' : Math.max(0, Math.min(500, Math.round(parseFloat(inp.value) * 10) / 10 || 0));
      setOf(inp).kg = v;
      saveDraft();
    };
    // Carry a weight change down to the sets not done yet
    inp.onchange = () => {
      const ex = s.exercises[Number(inp.dataset.e)];
      const si = Number(inp.dataset.s);
      ex.sets.forEach((st, i) => { if (i > si && !st.done) st.kg = ex.sets[si].kg; });
      saveDraft();
      renderSession();
    };
  });
  $$('[data-swap-ex]', root).forEach(btn => btn.onclick = () => openSwapSheet(Number(btn.dataset.swapEx)));
  $$('[data-pain-ex]', root).forEach(btn => btn.onclick = () => openPainSheet(Number(btn.dataset.painEx)));
  $$('[data-sw]', root).forEach(btn => btn.onclick = () => startStopwatch(Number(btn.dataset.e), Number(btn.dataset.s)));
  $$('[data-band]', root).forEach(sel => sel.onchange = () => {
    const ex = s.exercises[Number(sel.dataset.e)];
    const si = Number(sel.dataset.s);
    ex.sets[si].band = Number(sel.value);
    // Carry a band change down to the sets not done yet
    ex.sets.forEach((st, i) => { if (i > si && !st.done) st.band = Number(sel.value); });
    saveDraft();
    renderSession();
  });
  $$('[data-check]', root).forEach(btn => btn.onclick = () => {
    const set = setOf(btn);
    set.done = !set.done;
    if (set.done && (set.reps === '' || set.reps === 0)) set.reps = Number(set.hint) || 0;
    saveDraft();
    renderSession();
    if (set.done) restAfterSet(s, Number(btn.dataset.e));
  });
  $$('[data-add-set]', root).forEach(btn => btn.onclick = () => {
    const ex = s.exercises[Number(btn.dataset.addSet)];
    const hasDrop = ex.sets.length && ex.sets[ex.sets.length - 1].drop;
    const straight = ex.sets.filter(x => !x.drop);
    const prev = straight[straight.length - 1];
    const ns = newSet(ex.id, straight.length);
    if (prev) { ns.band = prev.band; if (isKg(ex)) ns.kg = prev.kg; }
    if (hasDrop) ex.sets.splice(ex.sets.length - 1, 0, ns); else ex.sets.push(ns);
    saveDraft();
    renderSession();
  });
  $$('[data-del-set]', root).forEach(btn => btn.onclick = () => {
    s.exercises[Number(btn.dataset.delSet)].sets.pop();
    saveDraft();
    renderSession();
  });
  $$('[data-remove-ex]', root).forEach(btn => btn.onclick = () => {
    const ex = s.exercises[Number(btn.dataset.removeEx)];
    if (ex.sets.some(x => x.reps !== '') && !confirm(`Remove ${ex.name} from this workout?`)) return;
    s.exercises.splice(Number(btn.dataset.removeEx), 1);
    saveDraft();
    renderSession();
  });
}

function exercisePickItem(e, inSession, picked) {
  const added = inSession && inSession.has(e.id);
  const on = picked && picked.has(e.id);
  return `<button class="pick-item ${on ? 'selected' : ''}" data-pick-ex="${e.id}" ${added ? 'disabled style="opacity:.45"' : ''}>
        <span class="art-box pick-art" data-art="${e.id}"></span>
        <div class="mini-body"><strong>${esc(e.name)}${added ? ' · added' : ''}</strong><small>${esc(e.cue)}</small></div>
        ${picked ? `<span class="pick-check" aria-hidden="true">${on ? '✓' : '+'}</span>` : ''}
      </button>`;
}
const EQUIP_NAMES = { machine: 'Machines', cable: 'Cables', dumbbell: 'Dumbbells', barbell: 'Barbell', smith: 'Smith machine' };
// Single exercises, filtered by kind, muscle, equipment and a search, grouped
// by muscle (chest, back, triceps…).
function exerciseListHtml(f, inSession, picked) {
  const q = (f.q || '').trim().toLowerCase();
  const list = D.EXERCISES.filter(e => (D.getExercise(e.id) || {}).kind !== 'prep'
    && (q || f.style === 'all' || D.styleOf(e.id) === f.style)
    && (f.muscle === 'all' || D.detailOf(e.id) === f.muscle)
    && (f.equip === 'all' || D.styleOf(e.id) !== 'gym' || e.equip === f.equip || (f.equip === 'machine' && e.equip === 'bar'))
    && (!q || e.name.toLowerCase().includes(q) || (D.MUSCLES[D.detailOf(e.id)] || {}).name.toLowerCase().includes(q)));
  if (!list.length) return `<p class="muted small" style="text-align:center;margin:18px 0">No exercises match. Try another filter or search word.</p>`;
  return Object.entries(D.MUSCLES).map(([m, info]) => {
    const items = list.filter(e => D.detailOf(e.id) === m);
    if (!items.length) return '';
    return `<div class="group-label">${info.icon} ${info.name} <span class="muted small">· ${items.length}</span></div>${items.map(e => exercisePickItem(e, inSession, picked)).join('')}`;
  }).join('');
}
function openExercisePicker() {
  const inSession = new Set(App.session.exercises.map(e => e.id));
  const r = D.getRoutine(App.session.routineId);
  const f = Object.assign({ style: r ? D.routineStyle(r) : (profile().strength === 'gym' ? 'gym' : 'band'), muscle: 'all', equip: 'all', q: '' }, App.pickFilter || {}, { q: '' });
  const picked = new Set();
  const chips = (key, opts) => opts.map(([k, n]) => `<button class="chip ${f[key] === k ? 'on' : ''}" data-f-${key}="${k}">${n}</button>`).join('');
  const html = `
    <div class="pick-filters">
      <input type="search" class="input pick-search" id="pick-q" placeholder="Search exercises, e.g. rope pulldown" autocomplete="off" />
      <div class="chips chip-scroll">${chips('style', [['all', 'All']].concat(Object.entries(D.STYLES).map(([k, st]) => [k, `${st.icon} ${st.name}`])))}</div>
      <div class="chips chip-scroll">${chips('muscle', [['all', 'All muscles']].concat(Object.entries(D.MUSCLES).map(([k, m]) => [k, `${m.icon} ${m.name}`])))}</div>
      <div class="chips chip-scroll" id="pick-equip">${chips('equip', [['all', 'All equipment']].concat(Object.entries(EQUIP_NAMES)))}</div>
    </div>
    <div id="pick-list"></div>
    <div class="pick-footer hidden" id="pick-footer"><button class="btn primary big full" id="pick-add">Add</button></div>`;
  openSheet('Add exercises', html, body => {
    const draw = () => {
      $('#pick-equip', body).classList.toggle('hidden', !(f.style === 'gym' || f.style === 'all'));
      $('#pick-list', body).innerHTML = exerciseListHtml(f, inSession, picked);
      if (window.ExerciseArt) ExerciseArt.mount($('#pick-list', body));
      $$('[data-pick-ex]', body).forEach(b => b.onclick = () => {
        const id = b.dataset.pickEx;
        if (picked.has(id)) picked.delete(id); else picked.add(id);
        b.classList.toggle('selected', picked.has(id));
        $('.pick-check', b).textContent = picked.has(id) ? '✓' : '+';
        footer();
      });
    };
    const footer = () => {
      $('#pick-footer', body).classList.toggle('hidden', !picked.size);
      $('#pick-add', body).textContent = picked.size === 1 ? 'Add 1 exercise' : `Add ${picked.size} exercises`;
    };
    ['style', 'muscle', 'equip'].forEach(key => $$(`[data-f-${key}]`, body).forEach(b => b.onclick = () => {
      f[key] = b.getAttribute(`data-f-${key}`);
      App.pickFilter = { style: f.style, muscle: f.muscle, equip: f.equip };
      $$(`[data-f-${key}]`, body).forEach(x => x.classList.toggle('on', x === b));
      draw();
    }));
    let t = null;
    $('#pick-q', body).oninput = e => { clearTimeout(t); t = setTimeout(() => { f.q = e.target.value; draw(); }, 150); };
    $('#pick-add', body).onclick = () => {
      const s = App.session;
      picked.forEach(id => s.exercises.push(newExercise(id, s.circuit ? s.circuit.rounds : setsFor(null))));
      saveDraft();
      closeSheet();
      renderSession();
      const cards = $$('.ex-card');
      if (cards.length) cards[cards.length - picked.size].scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    draw();
  });
}

// A move hurts: stop it, swap it for one that spares that area, and
// optionally remember the area. Logged sets stay where they are.
function painSwapFor(id, area, skip) {
  const sore = profile().sore || [];
  const areas = area === 'other' ? sore : sore.concat(area);
  if (area !== 'other') { const t = D.safeMove(id, areas); if (t !== id && !(skip || []).includes(t)) return t; }
  // Not in the swap table, or somewhere else: another move for the same
  // muscle, same kit, a different movement, that spares the sore areas.
  const st = D.styleOf(id), pat = D.patternOf(id);
  const pick = D.variationsOf(id)
    .filter(v => D.styleOf(v) === st && (!pat || D.patternOf(v) !== pat))
    .map(v => D.safeMove(v, areas))
    .filter(v => v !== id && !areas.some(a => D.loads(v, a)));
  return pick.find(v => !(skip || []).includes(v)) || null;
}
function openPainSheet(ei) {
  const s = App.session;
  const cur = s && s.exercises[ei];
  if (!cur) return;
  const html = `<p class="lead" style="margin:0 0 10px">Stop this move. Where does it hurt?</p>
    <div class="chips">${Object.entries(D.SORE_AREAS).map(([k, a]) => `<button class="chip" data-pain-area="${k}">${a.icon} ${a.name}</button>`).join('')}<button class="chip" data-pain-area="other">Somewhere else</button></div>
    <div class="toggle-row" style="margin-top:12px"><span>Keep swapping moves that load this area</span><label class="switch"><input type="checkbox" id="pain-keep" checked><span></span></label></div>
    <p class="muted small" style="margin-top:10px">⚠️ Chest pain, feeling faint, or breathlessness that doesn't settle: stop the workout and get medical help. Pain that lasts more than a few days is worth a doctor or physio visit.</p>`;
  openSheet(`${cur.name} hurts`, html, body => {
    $$('[data-pain-area]', body).forEach(b => b.onclick = () => {
      const area = b.dataset.painArea;
      const keep = $('#pain-keep', body).checked;
      if (keep && area !== 'other') {
        const p = profile();
        if (!(p.sore || []).includes(area)) Storage.setCoach({ sore: (p.sore || []).concat(area) });
      }
      const to = painSwapFor(cur.id, area, s.exercises.map(e => e.id));
      const done = cur.sets.filter(x => x.done);
      const left = Math.max(1, cur.sets.length - done.length);
      closeSheet();
      if (!to) {
        if (done.length) cur.sets = done; else s.exercises.splice(ei, 1);
        saveDraft(); renderSession();
        toast(`${cur.name} stopped. No safe swap for it, so it's left out today.`);
        return;
      }
      const nx = newExercise(to, s.circuit ? s.circuit.rounds : left);
      if (cur.ss) { nx.ss = cur.ss; delete cur.ss; }
      if (done.length) { cur.sets = done; s.exercises.splice(ei + 1, 0, nx); }
      else s.exercises[ei] = nx;
      saveDraft(); renderSession();
      toast(`Swapped for ${nx.name}.`);
    });
  });
}

// Swap a move for another that works the same muscle (same kit first).
function openSwapSheet(ei) {
  const s = App.session;
  const cur = s.exercises[ei];
  if (!cur) return;
  const ids = D.variationsOf(cur.id);
  const inSession = new Set(s.exercises.map(e => e.id));
  const byStyle = {};
  ids.forEach(id => { const st = D.styleOf(id); (byStyle[st] = byStyle[st] || []).push(D.getExercise(id)); });
  const html = `<p class="muted small" style="margin-bottom:8px">Other ways to work your ${esc((D.MUSCLES[D.detailOf(cur.id)] || {}).name || 'same muscles').toLowerCase()}. Your sets for ${esc(cur.name)} move to the new one only if you haven't logged any yet.</p>` +
    [D.styleOf(cur.id)].concat(Object.keys(D.STYLES).filter(st => st !== D.styleOf(cur.id))).filter(st => byStyle[st]).map(st => `<div class="group-label">${D.STYLES[st].icon} ${D.STYLES[st].name}</div>${byStyle[st].map(e => exercisePickItem(e, inSession)).join('')}`).join('');
  openSheet(`Swap ${cur.name}`, html, body => {
    if (window.ExerciseArt) ExerciseArt.mount(body);
    $$('[data-pick-ex]', body).forEach(b => b.onclick = () => {
      const logged = cur.sets.some(x => x.done || x.reps !== '');
      if (logged && !confirm(`You've logged sets for ${cur.name}. Replace them with ${D.getExercise(b.dataset.pickEx).name}?`)) return;
      const n = s.circuit ? s.circuit.rounds : Math.max(1, cur.sets.length);
      const keepSs = cur.ss;
      s.exercises[ei] = newExercise(b.dataset.pickEx, n);
      if (keepSs) s.exercises[ei].ss = keepSs;
      saveDraft();
      closeSheet();
      renderSession();
      toast(`Swapped for ${s.exercises[ei].name}.`);
    });
  });
}

/* ---- Rest timer ---- */
// Drop sets: the suggested lighter weight or band, from the set before.
function dropKgFor(ex, si) {
  const prev = ex.sets[si - 1];
  const kg = prev && (Number(prev.kg) || null);
  return kg ? L.dropKg(kg, (D.getExercise(ex.id) || {}).equip) : null;
}
function dropNote(ex) {
  const di = ex.sets.findIndex(x => x.drop);
  if (di < 0) return '';
  const kgMove = isKg(ex);
  const prev = ex.sets[di - 1] || {};
  const to = kgMove ? dropKgFor(ex, di) : null;
  const what = kgMove ? (to ? `drop to about ${to} kg (about 25% lighter)` : 'take about 25% off the weight')
    : `go one band lighter${ex.sets[di].band && ex.sets[di].band !== prev.band ? ' (' + bandLabel(ex.sets[di].band) + ')' : ''}`;
  return `<div class="ex-coach">⬇️ Drop set ${infoBtn('dropset')}: straight after your last set, ${what} and do as many good reps as you can, slow and controlled. No rest in between.</div>`;
}
// The other move in a superset, if it's still in the workout.
function ssMate(s, ei) {
  const ex = s.exercises[ei];
  if (!ex || !ex.ss) return null;
  const i = s.exercises.findIndex((e, k) => k !== ei && e.ss === ex.ss);
  return i < 0 ? null : i;
}
// After a set: in a superset, a short switch to the other move while it
// still owes a set this round, then one rest for the pair (the longer of
// the two moves' rests).
function restAfterSet(s, ei) {
  if (s.circuit) { startRest(circuitRest(s, ei)); return; }
  const ex = s.exercises[ei];
  // Next up is the drop set: fill in the lighter weight or band and go.
  const nextUp = ex && ex.sets.find(x => !x.done);
  if (nextUp && nextUp.drop) {
    const di = ex.sets.indexOf(nextUp);
    if (isKg(ex) && (nextUp.kg === '' || nextUp.kg == null)) { const k = dropKgFor(ex, di); if (k) nextUp.kg = k; }
    saveDraft(); renderSession();
    startRest(10, 'Drop set: lighten');
    return;
  }
  const mi = ssMate(s, ei);
  if (mi == null) { startRest(restSecs((ex || {}).id)); return; }
  const mate = s.exercises[mi];
  const doneHere = ex.sets.filter(x => x.done).length, doneMate = mate.sets.filter(x => x.done).length;
  const left = ex.sets.length - doneHere;
  // Two sets in a row of the same move: they're doing straight sets, so give
  // that move's full rest and say what comes next.
  if (doneHere - doneMate >= 2) {
    startRest(restSecs(ex.id), left > 0 ? `Rest, then set ${doneHere + 1} of ${ex.name}` : `Rest, then ${mate.name}`);
    return;
  }
  if (doneMate < doneHere && doneMate < mate.sets.length) {
    startRest(SS_SWITCH, `Superset: ${mate.name} next`);
    // Bring the other move into view so it's clear where to go.
    const card = document.querySelector(`.ex-card[data-ex="${mi}"]`);
    if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  // Pair done: rest once, then the round starts again with the first move.
  const first = ei < mi ? ex : mate, second = ei < mi ? mate : ex;
  const nextEx = first.sets.some(x => !x.done) ? first : second.sets.some(x => !x.done) ? second : null;
  startRest(Math.max(restSecs(ex.id), restSecs(mate.id)), nextEx ? `Rest, then set ${nextEx.sets.filter(x => x.done).length + 1} of ${nextEx.name}` : '');
}
const SS_SWITCH = 15;
function startRest(secs, label) {
  stopRest();
  const total = secs || restSecs();
  App.rest = { left: total, total, timer: null, label: label || '' };
  const el = $('#rest-timer');
  el.classList.remove('hidden');
  const draw = () => {
    $('#rest-text').textContent = App.rest.label ? (App.rest.left > 0 ? `${App.rest.label} · ${App.rest.left}s` : 'Go 💪')
      : App.rest.left > 0 ? `Rest ${App.rest.left}s` : 'Next set 💪';
    $('#rest-fill').style.width = ((App.rest.total - App.rest.left) / App.rest.total * 100) + '%';
  };
  draw();
  App.rest.timer = setInterval(() => {
    App.rest.left--;
    draw();
    if (App.rest.left > 0 && App.rest.left <= 3) Notifications.tick();
    if (App.rest.left <= 0) {
      clearInterval(App.rest.timer);
      Notifications.go();
      if (navigator.vibrate) navigator.vibrate(200);
      setTimeout(stopRest, 2500);
    }
  }, 1000);
}
function stopRest() {
  if (App.rest.timer) clearInterval(App.rest.timer);
  App.rest.timer = null;
  $('#rest-timer').classList.add('hidden');
}

/* ---- Stopwatch for holds (plank, wall sit): counts up from 0 ---- */
function fmtClock(secs) { const m = Math.floor(secs / 60), sc = secs % 60; return `${m}:${String(sc).padStart(2, '0')}`; }
function startStopwatch(ei, si) {
  const s = App.session;
  if (!s || !s.exercises[ei]) return;
  if (App.sw) stopStopwatch(true);
  stopRest();
  Notifications.unlock();
  Notifications.go();
  const ex = s.exercises[ei];
  const W = App.sw = { ei, si, start: Date.now(), timer: null, wake: null, lastBeep: 0 };
  let bar = $('#sw-bar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'sw-bar'; bar.className = 'sw-bar'; document.body.appendChild(bar); }
  bar.innerHTML = `<div class="sw-info"><span class="sw-name">⏱ ${esc(ex.name)} · set ${si + 1}</span><span class="sw-time" id="sw-time">0:00</span></div>
    <button class="btn primary" id="sw-stop">■ Stop and save</button><button class="icon-btn" id="sw-cancel" aria-label="Cancel">✕</button>`;
  bar.classList.remove('hidden');
  $('#sw-stop').onclick = () => stopStopwatch(true);
  $('#sw-cancel').onclick = () => stopStopwatch(false);
  if (navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request('screen').then(w => { W.wake = w; }).catch(() => {});
  W.timer = setInterval(() => {
    if (App.sw !== W) return;
    const secs = Math.floor((Date.now() - W.start) / 1000);
    const t = $('#sw-time'); if (t) t.textContent = fmtClock(secs);
    // A short beep every 10 seconds, so you know the time without looking.
    if (secs > 0 && secs % 10 === 0 && secs !== W.lastBeep) { W.lastBeep = secs; Notifications.tick(); }
  }, 200);
}
function stopStopwatch(save) {
  const W = App.sw;
  if (!W) return;
  clearInterval(W.timer);
  if (W.wake) W.wake.release().catch(() => {});
  App.sw = null;
  const bar = $('#sw-bar');
  if (bar) { bar.classList.add('hidden'); bar.innerHTML = ''; }
  const secs = Math.floor((Date.now() - W.start) / 1000);
  const s = App.session;
  if (!save || !s || !s.exercises[W.ei] || secs < 1) return;
  const set = s.exercises[W.ei].sets[W.si];
  if (!set) return;
  set.reps = Math.min(600, secs);
  set.done = true;
  saveDraft();
  renderSession();
  toast(`${fmtClock(set.reps)} saved.`);
  startRest(s.circuit ? circuitRest(s, W.ei) : restSecs((s.exercises[W.ei] || {}).id));
}

/* ---- Circuit: self-paced, one move at a time, round by round ---- */
function circuitQueue(s) {
  const q = [];
  for (let r = 0; r < s.circuit.rounds; r++) for (let i = 0; i < s.exercises.length; i++) q.push({ ex: i, round: r });
  return q;
}
function circuitRest(s, ei) {
  const c = (s && s.circuit) || circuitCfg();
  const endOfRound = s && ei === s.exercises.length - 1;
  return endOfRound ? (Number(c.roundRest) || 60) : (Number(c.rest) || 20);
}
function circuitMinutes(s) {
  const r = D.getRoutine(s.routineId);
  return r && r.minutes ? r.minutes : Math.max(5, Math.round(s.exercises.length * s.circuit.rounds * 0.75));
}

function startCircuit() {
  const s = App.session;
  if (!s || !s.circuit || !s.exercises.length) return;
  stopRest();
  if (App.sw) stopStopwatch(true);
  Notifications.unlock();
  const q = circuitQueue(s);
  // Pick up at the first move not done yet.
  let start = q.findIndex(st => { const set = s.exercises[st.ex].sets[st.round]; return !set || !set.done; });
  if (start < 0) start = 0;
  const C = App.circuit = { q, i: start, wake: null, sw: null };

  let ov = $('#circuit-ov');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'circuit-ov';
    ov.className = 'circuit-ov';
    document.body.appendChild(ov);
  }
  ov.innerHTML = `
    <div class="fa-wrap">
      <div class="co-top"><span id="co-round"></span><span class="co-top-btns">${infoBtn('circuit')}<button class="icon-btn" id="co-stop" aria-label="Close">✕</button></span></div>
      <div class="fa-steps" id="co-steps"></div>
      <div class="fa-phase" id="co-phase"></div>
      <div class="fa-art"><span class="art-box" id="co-art"></span></div>
      <div class="fa-name" id="co-name"></div>
      <div class="fa-cue" id="co-cue"></div>
      <div class="fa-goal" id="co-goal"></div>
      <div class="fa-rest" id="co-rest">
        <div class="fa-rest-time" id="co-rest-time">0</div>
        <div class="fa-bar"><div id="co-rest-fill"></div></div>
      </div>
      <div class="fa-log">
        <div class="fa-label" id="co-label"></div>
        <div class="fa-time hidden" id="co-time">0:00</div>
        <div class="fa-stepper">
          <button id="co-minus" aria-label="Less">−</button>
          <input type="number" inputmode="numeric" min="0" max="600" id="co-input" />
          <button id="co-plus" aria-label="More">+</button>
        </div>
        <button class="btn soft fa-sw hidden" id="co-sw">▶ Start stopwatch</button>
      </div>
      <div class="fa-next" id="co-next"></div>
    </div>
    <div class="fa-btns"><button class="btn ghost" id="co-skip">Skip</button><button class="btn primary" id="co-done">✓ Done, next</button></div>`;
  ov.classList.remove('hidden');
  ov.classList.add('fa-ov');
  ov.dataset.kind = 'work';
  $('#co-stop').onclick = () => stopCircuit(false);
  $('#co-skip').onclick = () => (App.circuit && App.circuit.rest) ? addCircuitRest(10) : nextCircuitStep(false);
  $('#co-done').onclick = () => (App.circuit && App.circuit.rest) ? endCircuitRest(false) : nextCircuitStep(true);
  const step = (d) => {
    const inp = $('#co-input');
    inp.value = Math.max(0, (Number(inp.value) || 0) + d);
  };
  $('#co-minus').onclick = () => step(C.timed ? -5 : -1);
  $('#co-plus').onclick = () => step(C.timed ? 5 : 1);
  $('#co-sw').onclick = () => toggleCircuitStopwatch();
  if (navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request('screen').then(w => { C.wake = w; }).catch(() => {});
  beginCircuitStep();
}

function circuitCue() {
  if (Notifications.soundOn()) Notifications.playChime();
  if (navigator.vibrate) navigator.vibrate(150);
}

function stopCircuitStopwatch(keep) {
  const C = App.circuit;
  if (!C || !C.sw) return;
  clearInterval(C.sw.timer);
  const secs = Math.floor((Date.now() - C.sw.start) / 1000);
  C.sw = null;
  if (keep && secs > 0) $('#co-input').value = Math.min(600, secs);
  $('#co-sw').textContent = '▶ Start stopwatch';
  $('#co-sw').classList.remove('primary');
}
// Holds: the stopwatch counts up from 0. Stop puts the seconds in the box.
function toggleCircuitStopwatch() {
  const C = App.circuit;
  if (!C) return;
  if (C.sw) { stopCircuitStopwatch(true); Notifications.tick(); return; }
  Notifications.unlock();
  Notifications.go();
  C.sw = { start: Date.now(), lastBeep: 0, timer: null };
  const t = $('#co-time');
  t.classList.remove('hidden');
  t.textContent = '0:00';
  $('#co-sw').textContent = '■ Stop';
  $('#co-sw').classList.add('primary');
  C.sw.timer = setInterval(() => {
    if (!App.circuit || !C.sw) return;
    const secs = Math.floor((Date.now() - C.sw.start) / 1000);
    t.textContent = fmtClock(secs);
    if (secs > 0 && secs % 10 === 0 && secs !== C.sw.lastBeep) { C.sw.lastBeep = secs; Notifications.tick(); }
  }, 200);
}

function beginCircuitStep() {
  const C = App.circuit, s = App.session;
  const st = C.q[C.i];
  const ex = s.exercises[st.ex];
  while (ex.sets.length <= st.round) ex.sets.push(newSet(ex.id, ex.sets.length));
  const set = ex.sets[st.round];
  const timed = C.timed = isTimed(ex);
  const total = s.circuit.rounds;
  $('#co-round').textContent = `Round ${st.round + 1} of ${total} · move ${st.ex + 1} of ${s.exercises.length}`;
  const newRound = st.ex === 0 && st.round > 0;
  const phase = $('#co-phase');
  phase.textContent = newRound ? `Round ${st.round + 1}. Catch your breath, then go` : 'At your own pace';
  phase.classList.toggle('rest', newRound);
  // One small bar per move, grouped by round: done, skipped, now.
  $('#co-steps').innerHTML = Array.from({ length: total }, (_, r) => `<div class="fa-round">${
    s.exercises.map((e, x) => {
      const set = e.sets[r];
      const idx = C.q.findIndex(t => t.round === r && t.ex === x);
      const cls = idx === C.i ? 'now' : set && set.done ? 'done' : idx < C.i ? 'skip' : '';
      return `<i class="${cls}"></i>`;
    }).join('')}</div>`).join('');
  $('#co-name').textContent = ex.name;
  const info = D.getExercise(ex.id) || {};
  $('#co-cue').textContent = info.cue || '';
  $('#co-goal').textContent = timed ? `🎯 Goal: hold ${set.hint}s` : `🎯 Goal: ${set.hint} reps`;
  $('#co-label').textContent = timed ? 'Seconds held' : 'Reps done';
  $('#co-input').value = set.reps !== '' && set.reps != null ? set.reps : (timed ? '' : set.hint);
  $('#co-input').placeholder = set.hint;
  $('#co-sw').classList.toggle('hidden', !timed);
  $('#co-time').classList.add('hidden');
  const art = $('#co-art');
  art.innerHTML = '';
  art.dataset.art = ex.id;
  if (window.ExerciseArt) ExerciseArt.mount($('#circuit-ov'));
  const nxt = C.q[C.i + 1];
  $('#co-next').textContent = nxt ? `Next: ${s.exercises[nxt.ex].name}${nxt.round !== st.round ? ' (next round)' : ''}` : 'Last one. Give it everything!';
}

function nextCircuitStep(done) {
  const C = App.circuit, s = App.session;
  if (!C) return;
  if (C.sw) stopCircuitStopwatch(true);
  const st = C.q[C.i];
  if (done) {
    const ex = s.exercises[st.ex];
    while (ex.sets.length <= st.round) ex.sets.push(newSet(ex.id, ex.sets.length));
    const set = ex.sets[st.round];
    const v = parseInt($('#co-input') ? $('#co-input').value : '', 10);
    set.reps = v > 0 ? Math.min(600, v) : Number(set.hint) || 0;
    set.done = true;
    saveDraft();
  }
  C.i++;
  if (C.i >= C.q.length) { circuitCue(); stopCircuit(true); return; }
  if (done) { startCircuitRest(circuitRest(s, st.ex)); return; }
  Notifications.go();
  if (navigator.vibrate) navigator.vibrate(120);
  beginCircuitStep();
}

// Rest between moves: countdown with beeps, the next move on screen, +10s or skip.
function startCircuitRest(secs) {
  const C = App.circuit, s = App.session;
  if (!C) return;
  beginCircuitStep();             // shows the next move's picture, name and goal
  const ov = $('#circuit-ov');
  ov.dataset.kind = 'rest';
  const st = C.q[C.i];
  const newRound = st.ex === 0 && st.round > 0;
  const phase = $('#co-phase');
  phase.textContent = newRound ? `Round ${st.round} done. Rest, then round ${st.round + 1}` : 'Rest · up next';
  phase.classList.add('rest');
  const nx = $('#co-next'); if (nx.textContent.startsWith('Next: ')) nx.textContent = 'Then: ' + nx.textContent.slice(6);
  $('#co-skip').textContent = '+10s';
  $('#co-done').textContent = 'Skip rest ›';
  C.rest = { total: secs, endAt: Date.now() + secs * 1000, lastBeep: 0, timer: null };
  const draw = () => {
    const R = C.rest;
    if (!R) return;
    const left = Math.max(0, Math.ceil((R.endAt - Date.now()) / 1000));
    $('#co-rest-time').textContent = fmtClock(left);
    $('#co-rest-fill').style.width = Math.min(100, (1 - left / R.total) * 100) + '%';
    if (left > 0 && left <= 3 && left !== R.lastBeep) { R.lastBeep = left; Notifications.tick(); }
    if (left <= 0) endCircuitRest(true);
  };
  draw();
  C.rest.timer = setInterval(draw, 200);
}
function addCircuitRest(secs) {
  const C = App.circuit;
  if (!C || !C.rest) return;
  C.rest.endAt += secs * 1000;
  C.rest.total += secs;
  C.rest.lastBeep = 0;
}
function endCircuitRest(auto) {
  const C = App.circuit;
  if (!C || !C.rest) return;
  clearInterval(C.rest.timer);
  C.rest = null;
  $('#circuit-ov').dataset.kind = 'work';
  $('#co-skip').textContent = 'Skip';
  $('#co-done').textContent = '✓ Done, next';
  Notifications.go();
  if (navigator.vibrate) navigator.vibrate(auto ? 200 : 80);
  beginCircuitStep();
}

function stopCircuit(completed) {
  const C = App.circuit;
  if (C) {
    if (C.sw) clearInterval(C.sw.timer);
    if (C.rest) clearInterval(C.rest.timer);
    if (C.wake) C.wake.release().catch(() => {});
  }
  App.circuit = null;
  const ov = $('#circuit-ov');
  if (ov) { ov.classList.add('hidden'); ov.innerHTML = ''; }
  if (App.session) { renderSession(); if (completed) { toast('Circuit done! 🔥'); openFinishSheet(); } }
}

/* ---- Warm-up and cool-down ---- */
function prepMinutes(list) {
  const secs = L.prepSeconds(list);
  return `${Math.max(1, Math.round(secs / 60))} min`;
}
function warmupMoves(s) {
  return L.prepFor('warm', (s.exercises || []).map(e => e.id), D, { avoid: prepAvoid() });
}
// Stretches for everything done today (all of today's workouts).
function cooldownMoves() {
  const ids = [];
  workouts().filter(w => w.date === today()).forEach(w => (w.exercises || []).forEach(e => { if (!ids.includes(e.id)) ids.push(e.id); }));
  return ids.length ? L.prepFor('cool', ids, D, { avoid: prepAvoid(), older: Number(profile().age) >= 65 }) : [];
}
// Warm-up and stretch moves to leave out: sore areas, and jumps when the body needs care.
function prepAvoid() { const p = prog(); return (p.sore || []).concat(p.lowImpact ? ['jump'] : []); }
function prepStrip(list) {
  return `<div class="move-strip">${list.map(m => `<div class="move">${artThumb(m.id, null, 'sm')}<small>${esc((D.getExercise(m.id) || {}).name || m.id)}</small></div>`).join('')}</div>`;
}
// Shown at the top of a workout until you start a set, warm up or skip.
function warmupCardHtml(s) {
  if (!s || s.past || !s.exercises.length) return '';
  if (s.warmup === 'done') return '<div class="warm-done">🔥 Warmed up. Let\'s go.</div>';
  const started = s.exercises.some(ex => ex.sets.some(x => x.done || x.reps !== ''));
  if (s.warmup === 'skipped' || started) return '';
  const moves = warmupMoves(s);
  if (!moves.length) return '';
  return `<div class="card warm-card">
    <div class="warm-head"><div><strong>🔥 Warm up first</strong><div class="muted small">${plural(moves.length, 'move')} · about ${prepMinutes(moves)} · picked for today's workout</div></div></div>
    ${prepStrip(moves)}
    <div class="warm-btns"><button class="btn primary" id="warm-go">▶ Start warm-up</button><button class="btn ghost" id="warm-skip">Skip</button></div>
  </div>`;
}
function startWarmup() {
  const s = App.session;
  if (!s) return;
  runGuide({
    kind: 'warm', title: 'Warm-up', moves: warmupMoves(s),
    onDone: () => { if (App.session) { App.session.warmup = 'done'; saveDraft(); renderSession(); } toast('Warmed up! Now the real work. 💪'); },
    onStop: () => { if (App.session) renderSession(); },
  });
}
function startCooldown() {
  const moves = cooldownMoves();
  if (!moves.length) { toast('Log a workout today first, then stretch the muscles you used.'); return; }
  runGuide({
    kind: 'cool', title: 'Cool-down', moves,
    onDone: () => {
      const last = workouts().filter(w => w.date === today()).pop();
      if (last && !last.cooldown) Storage.saveWorkout(Object.assign({}, last, { cooldown: true }));
      toast('Nicely done. Your muscles will thank you tomorrow. 🧘');
      if (App.screen === 'home') renderHome();
    },
  });
}

// Guided timer for warm-up and cool-down moves: picture, countdown, next up.
function runGuide({ kind, title, moves, onDone, onStop }) {
  if (!moves || !moves.length) return;
  stopRest();
  Notifications.unlock();
  const G = App.guide = { kind, moves, i: -1, endAt: 0, left: 0, secs: 5, paused: false, waiting: false, timer: null, wake: null, halfCued: false, lastBeep: 0 };
  let ov = $('#guide-ov');
  if (!ov) { ov = document.createElement('div'); ov.id = 'guide-ov'; ov.className = 'circuit-ov guide-ov'; document.body.appendChild(ov); }
  ov.dataset.mode = kind;
  ov.innerHTML = `
    <div class="co-top"><span id="g-count"></span><button class="icon-btn" id="g-stop" aria-label="Stop">✕</button></div>
    <div class="co-phase" id="g-phase"></div>
    <div class="co-art"><span class="art-box" id="g-art"></span></div>
    <div class="co-name" id="g-name"></div>
    <div class="co-cue muted" id="g-cue"></div>
    <div class="co-time" id="g-time"></div>
    <div class="co-bar"><div id="g-fill"></div></div>
    <div class="co-next muted" id="g-next"></div>
    <div class="co-btns"><button class="btn ghost" id="g-back">‹ Back</button><button class="btn soft" id="g-pause">Pause</button><button class="btn ghost" id="g-skip">Next ›</button></div>`;
  ov.classList.remove('hidden');
  const finish = (completed) => {
    clearInterval(G.timer);
    if (G.wake) G.wake.release().catch(() => {});
    App.guide = null;
    ov.classList.add('hidden');
    ov.innerHTML = '';
    if (completed) { if (onDone) onDone(); } else if (onStop) onStop();
  };
  const tick = () => {
    if (App.guide !== G || G.paused || G.waiting) return;
    const ms = Math.max(0, G.endAt - Date.now());
    const m = G.moves[G.i];
    // Two-sided stretches count down each side on its own.
    const half = m && m.sides ? G.secs * 500 : 0;
    const sideMs = half && ms > half ? ms - half : ms;
    const left = Math.ceil(sideMs / 1000);
    $('#g-time').textContent = left;
    // Beep on the last 3 seconds of each move (and of each side).
    if (left > 0 && left <= 3 && left !== G.lastBeep) { G.lastBeep = left; Notifications.tick(); if (navigator.vibrate) navigator.vibrate(60); }
    $('#g-fill').style.width = ((1 - ms / (G.secs * 1000)) * 100) + '%';
    if (half && !G.halfCued && ms <= half) { G.halfCued = true; G.lastBeep = 0; $('#g-phase').textContent = 'Switch sides · side 2'; circuitCue(); }
    if (ms <= 0) next();
  };
  const begin = () => {
    const ready = G.i < 0;
    const m = G.moves[Math.max(0, G.i)];
    const info = D.getExercise(m.id) || {};
    G.secs = ready ? 5 : m.secs;
    G.endAt = Date.now() + G.secs * 1000;
    G.halfCued = false;
    G.lastBeep = 0;
    ov.dataset.kind = ready ? 'ready' : 'work';
    $('#g-count').textContent = `${title} · ${Math.max(1, G.i + 1)} of ${G.moves.length}`;
    $('#g-phase').textContent = ready ? 'Get ready' : kind === 'warm' ? 'Warm up' : m.sides ? `Side 1 · ${Math.round(m.secs / 2)}s each side` : `Hold ${m.secs}s and breathe`;
    $('#g-name').textContent = info.name || m.id;
    $('#g-cue').textContent = info.cue || '';
    const art = $('#g-art');
    art.innerHTML = '';
    art.dataset.art = m.id;
    if (window.ExerciseArt) ExerciseArt.mount(ov);
    const nxt = ready ? null : G.moves[G.i + 1];
    $('#g-next').textContent = nxt ? `Next: ${(D.getExercise(nxt.id) || {}).name || nxt.id}` : (ready ? '' : 'Last one');
    $('#g-back').disabled = G.i <= 0;
    tick();
  };
  // Show a move without starting its timer: it waits for Start.
  const showWaiting = () => {
    G.waiting = true; G.paused = false;
    ov.classList.remove('paused');
    ov.dataset.kind = 'ready';
    $('#g-phase').textContent = 'Tap Start when you are ready';
    $('#g-time').textContent = (G.moves[G.i] || {}).sides ? Math.round(G.secs / 2) : G.secs;
    $('#g-fill').style.width = '0%';
    $('#g-pause').textContent = '▶ Start';
    $('#g-pause').classList.add('primary');
  };
  // Next or Back: move there and wait for Start.
  function goTo(i) {
    if (i < 0) i = 0;
    if (i >= G.moves.length) { circuitCue(); finish(true); return; }
    G.i = i;
    begin();
    showWaiting();
  }
  function next() {
    G.i++;
    if (G.i >= G.moves.length) { circuitCue(); finish(true); return; }
    // A clear double beep as each move starts.
    Notifications.go();
    if (navigator.vibrate) navigator.vibrate(150);
    begin();
  }
  $('#g-stop').onclick = () => finish(false);
  $('#g-skip').onclick = () => goTo(G.i + 1);
  $('#g-back').onclick = () => { if (G.i > 0) goTo(G.i - 1); };
  $('#g-pause').onclick = () => {
    if (G.waiting) {
      // Start the move that was waiting.
      G.waiting = false;
      G.endAt = Date.now() + G.secs * 1000;
      G.lastBeep = 0; G.halfCued = false;
      ov.dataset.kind = 'work';
      { const cm = G.moves[G.i] || {}; $('#g-phase').textContent = kind === 'warm' ? 'Warm up' : cm.sides ? `Side 1 · ${Math.round(cm.secs / 2)}s each side` : `Hold ${cm.secs}s and breathe`; }
      $('#g-pause').textContent = 'Pause';
      $('#g-pause').classList.remove('primary');
      Notifications.go();
      if (navigator.vibrate) navigator.vibrate(150);
      tick();
      return;
    }
    G.paused = !G.paused;
    if (G.paused) G.left = Math.max(0, G.endAt - Date.now());
    else G.endAt = Date.now() + G.left;
    $('#g-pause').textContent = G.paused ? 'Resume' : 'Pause';
    ov.classList.toggle('paused', G.paused);
  };
  if (navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request('screen').then(w => { G.wake = w; }).catch(() => {});
  begin();
  G.timer = setInterval(tick, 200);
}

/* ---- Finish ---- */
function cleanedExercises(s) {
  return s.exercises
    .map(ex => {
      const timed = isTimed(ex), nb = noBand(ex), kg = isKg(ex);
      const one = x => kg ? (Number(x.kg) > 0 ? { reps: Number(x.reps), kg: Number(x.kg) } : { reps: Number(x.reps) })
        : nb ? { reps: Number(x.reps) } : { reps: Number(x.reps), band: Number(x.band) };
      // Drop sets are kept apart so progress tips, bests and weekly sets
      // only ever read straight sets.
      const out = { id: ex.id, name: ex.name, sets: ex.sets.filter(x => !x.drop && Number(x.reps) > 0).map(one) };
      const drops = ex.sets.filter(x => x.drop && Number(x.reps) > 0).map(one);
      if (drops.length) out.drops = drops;
      if (timed) out.unit = 'sec';
      if (isMins(ex)) out.unit = 'min';
      if (ex.finisher) out.finisher = true;
      return out;
    })
    .filter(ex => ex.sets.length);
}

function openFinishSheet() {
  const s = App.session;
  const exs = cleanedExercises(s);
  if (!exs.length) { toast('Log at least one set first: enter reps or tap ✓.'); return; }
  const routine = D.getRoutine(s.routineId);
  const elapsed = Math.round((Date.now() - new Date(s.startedAt)) / 60000);
  const minutes = s.past || elapsed > 180 || elapsed < 1 ? (routine ? routine.minutes : 20) : elapsed;
  const unticked = s.exercises.reduce((n, ex) => n + ex.sets.filter(x => !x.done && Number(x.reps) > 0).length, 0);
  const html = `
    <p class="muted" style="margin-bottom:6px">${plural(exs.length, 'exercise')}, ${plural(exs.reduce((n, e) => n + e.sets.length, 0), 'set')} on ${prettyDate(s.date)}.${unticked ? ` Includes ${plural(unticked, 'set')} with reps typed but not ticked.` : ''}</p>
    <ul class="fin-list">${exs.map(e => `<li>${esc(e.name)} <span class="muted">· ${plural(e.sets.length, 'set')}</span></li>`).join('')}</ul>
    <div class="field"><label>How did it feel?</label>
      <div class="chips">${Object.entries(D.FEELS).map(([k, f]) => `<button class="chip ${k === 'good' ? 'on' : ''}" data-feel="${k}">${f.icon} ${f.name}</button>`).join('')}</div>
    </div>
    <div class="field"><label>Minutes</label><input type="number" class="input" id="fin-min" min="1" max="300" value="${minutes}" inputmode="numeric" /></div>
    <div class="field"><label>Notes (optional)</label><textarea class="input" id="fin-notes" placeholder="Anything to remember for next time?"></textarea></div>
    <button class="btn primary big full" id="fin-save">Save workout ✅</button>`;
  openSheet('Finish workout', html, body => {
    let feel = 'good';
    $$('[data-feel]', body).forEach(b => b.onclick = () => { feel = b.dataset.feel; $$('[data-feel]', body).forEach(x => x.classList.toggle('on', x === b)); });
    $('#fin-save').onclick = () => saveSession({ feel, minutes: Math.max(1, parseInt($('#fin-min').value, 10) || minutes), notes: $('#fin-notes').value.trim() });
  });
}

function saveSession({ feel, minutes, notes }) {
  const s = App.session;
  const before = workouts();
  const goal = goalCount();
  const aw = away();
  const weekBefore = L.weekSummary(L.weekStart(s.date), goal, before, aw);

  const workout = {
    id: s.id, date: s.date, routineId: s.routineId, name: s.name,
    startedAt: s.startedAt, minutes, feel, notes,
    exercises: cleanedExercises(s),
  };
  if (s.warmup === 'done') workout.warmup = true;
  Storage.saveWorkout(workout);
  Duo.clear();
  Storage.clearDraft();
  App.session = null;
  clearInterval(App.sessionTick);
  stopRest();
  closeSheet();

  const after  = workouts();
  const count  = after.length;
  const pbs    = L.newBests(workout, before, D.unitOf);
  const weekAfter = L.weekSummary(L.weekStart(workout.date), goal, after, aw);
  const milestone = L.milestoneReached(count, D.MILESTONES);
  const streak = L.weekStreak(today(), goal, after, aw);

  let icon = '💪', title = 'Workout saved';
  let msg = D.message(style(), 'finished', { count }).replace(/\b1 workouts\b/, '1 workout');
  if (milestone) { icon = '🏅'; title = milestone === 1 ? 'First workout logged!' : `${milestone} workouts!`; }
  else if (!weekBefore.hit && weekAfter.hit) { icon = '🎯'; title = 'Weekly goal hit!'; msg = streak > 1 ? `That's ${streak} weeks in a row. 🔥` : msg; }
  else if (pbs.length) { icon = '🏆'; title = pbs.length === 1 ? 'New personal best!' : `${pbs.length} new personal bests!`; }

  const extra = pbs.map(pb => pb.unit === 'min'
    ? `<div class="pb-pill">🏆 ${esc(pb.name)}: ${pb.reps} min (was ${pb.prev.reps} min)</div>`
    : pb.unit === 'sec'
    ? `<div class="pb-pill">🏆 ${esc(pb.name)}: ${pb.reps}s (was ${pb.prev.reps}s)</div>`
    : pb.kg ? `<div class="pb-pill">🏆 ${esc(pb.name)}: ${fmtKg(pb.kg)} × ${pb.reps} (was ${pb.prev.kg ? fmtKg(pb.prev.kg) + ' × ' : ''}${pb.prev.reps})</div>`
    : !pb.band ? `<div class="pb-pill">🏆 ${esc(pb.name)}: ${pb.reps} reps (was ${pb.prev.reps})</div>`
    : `<div class="pb-pill">🏆 ${esc(pb.name)}: ${pb.reps} reps on ${bandLabel(pb.band)} (was ${pb.prev.reps} on ${bandLabel(pb.prev.band)})</div>`).join('');
  show('home');
  const cool = workout.date === today() ? cooldownMoves() : [];
  const coolBtn = cool.length ? `<button class="btn soft full" id="cel-cool" style="margin-top:12px">🧘 Cool-down stretches · ${prepMinutes(cool)}</button>` : '';
  const saved = `<p class="muted small" style="margin-top:8px">Saved: ${plural(workout.exercises.length, 'exercise')}, ${plural(workout.exercises.reduce((n, e) => n + e.sets.length, 0), 'set')}.</p>`;
  celebrate({ icon, title, msg, extraHtml: saved + extra + coolBtn });
  const cb = $('#cel-cool');
  if (cb) cb.onclick = () => { $('#celebrate').classList.add('hidden'); startCooldown(); };
  scheduleReminder();
}

/* ================================================
   History
================================================ */
function awayRanges(items) {
  const sorted = items.slice().sort((a, b) => a.date.localeCompare(b.date));
  const ranges = [];
  sorted.forEach(a => {
    const r = ranges[ranges.length - 1];
    if (r && r.reason === a.reason && L.addDays(r.to, 1) === a.date) r.to = a.date;
    else ranges.push({ from: a.date, to: a.date, reason: a.reason });
  });
  return ranges;
}

function renderHistory() {
  const ws = workouts().slice().reverse();
  const ranges = awayRanges(away().filter(a => a.date <= today()));
  if (!ws.length && !ranges.length) {
    $('#history-list').innerHTML = '<div class="empty"><span class="big">📜</span>No workouts yet. Your first one will show up here.</div>';
    return;
  }
  const entries = ws.map(w => ({ kind: 'w', date: w.date, w }))
    .concat(ranges.map(r => ({ kind: 'a', date: r.to, r })))
    .sort((a, b) => b.date.localeCompare(a.date));
  let html = '', month = '';
  entries.forEach(e => {
    const m = prettyDate(e.date, { month: 'long', year: 'numeric' });
    if (m !== month) { html += `<div class="month-label">${m}</div>`; month = m; }
    if (e.kind === 'a') {
      const info = D.AWAY_REASONS[e.r.reason] || D.AWAY_REASONS.travel;
      const span = e.r.from === e.r.to ? prettyDate(e.r.from) : `${prettyDate(e.r.from)} – ${prettyDate(e.r.to)}`;
      html += `<div class="h-item away-item">${info.icon} ${info.name} · ${span} · not counted</div>`;
    } else {
      const w = e.w;
      html += `<div class="h-item mini-workout" data-wid="${esc(w.id)}">
        <div class="mini-icon">${(D.getRoutine(w.routineId) || {}).icon || '💪'}</div>
        <div class="mini-body"><strong>${esc(w.name)}</strong><span class="muted small">${prettyDate(w.date)} · ${workoutLine(w)}</span></div>
        <span class="chev">›</span></div>`;
    }
  });
  $('#history-list').innerHTML = html;
  $$('[data-wid]').forEach(el => el.onclick = () => {
    const w = workouts().find(x => x.id === el.dataset.wid);
    if (w) openWorkoutDetail(w);
  });
}

function openWorkoutDetail(w) {
  const html = `
    <p class="muted" style="margin-bottom:8px">${prettyDate(w.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${workoutLine(w)}</p>
    ${w.notes ? `<p style="margin-bottom:10px">📝 ${esc(w.notes)}</p>` : ''}
    ${w.warmup || w.cooldown ? `<p class="muted small" style="margin-bottom:10px">${[w.warmup ? '🔥 Warmed up' : '', w.cooldown ? '🧘 Stretched after' : ''].filter(Boolean).join(' · ')}</p>` : ''}
    ${w.exercises.map(ex => `<div class="detail-ex"><strong>${esc(ex.name)}</strong>
      <div class="detail-sets">${ex.sets.map(x => setText(ex, x)).join(' &nbsp; ')}${(ex.drops || []).length ? ' &nbsp; ↓ ' + ex.drops.map(x => setText(ex, x)).join(' ') : ''}</div></div>`).join('')}
    <button class="btn danger full" style="margin-top:16px" id="detail-delete">Delete this workout</button>`;
  openSheet(w.name, html, () => {
    $('#detail-delete').onclick = () => {
      if (!confirm(`Delete ${w.name} from ${prettyDate(w.date)}? This can't be undone.`)) return;
      Storage.deleteWorkout(w.id, w.date);
      closeSheet();
      toast('Workout deleted.');
      show(App.screen);
    };
  });
}

/* ================================================
   Progress
================================================ */
const PROG_TABS = [
  { id: 'overview', name: 'Overview' },
  { id: 'badges', name: 'Milestones' },
  { id: 'bests', name: 'Bests' },
  { id: 'weight', name: 'Weight' },
];
let progressTab = 'overview';
function applyProgressTab() {
  const bar = $('#progress-tabs');
  if (bar && !bar.children.length) {
    bar.innerHTML = PROG_TABS.map(t => `<button class="seg-tab" role="tab" data-prog-tab="${t.id}">${t.name}</button>`).join('');
    $$('[data-prog-tab]', bar).forEach(b => b.onclick = () => {
      progressTab = b.dataset.progTab;
      applyProgressTab();
      const scr = $('#screen-progress'); if (scr) scr.scrollTop = 0;
    });
  }
  $$('#progress-tabs [data-prog-tab]').forEach(b => { const on = b.dataset.progTab === progressTab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
  $$('#screen-progress [data-ptab]').forEach(el => el.classList.toggle('hidden', el.dataset.ptab !== progressTab));
}
function renderProgress() {
  applyProgressTab();
  const t = today();
  const ws = workouts();
  const aw = away();
  const goal = goalCount();
  const monthWs = ws.filter(w => w.date.slice(0, 7) === t.slice(0, 7));
  const all = L.totals(ws), mon = L.totals(monthWs);
  const streak = L.weekStreak(t, goal, ws, aw);
  const best = L.bestWeekStreak(t, goal, ws, aw);
  $('#progress-stats').innerHTML = [
    [all.workouts, 'workouts logged'],
    [mon.workouts, 'this month'],
    [`${streak} 🔥`, 'week streak'],
    [best, 'best streak (weeks)'],
    [mon.minutes, 'minutes this month'],
    [all.reps.toLocaleString('en-IN'), 'total reps'],
  ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');

  // 12-week bars
  const weeks = [];
  for (let i = 11; i >= 0; i--) weeks.push(L.weekSummary(L.addDays(L.weekStart(t), -7 * i), goal, ws, aw));
  const maxV = Math.max(goal, ...weeks.map(w => w.daysWorked), 1);
  $('#progress-weeks').innerHTML = weeks.map(w => {
    const cls = w.awayDays === 7 ? 'away' : w.hit ? 'hit' : '';
    const hgt = w.awayDays === 7 ? 30 : Math.max(4, w.daysWorked / maxV * 100);
    return `<div class="wbar ${cls}" title="Week of ${prettyDate(w.start)}: ${w.daysWorked}/${w.target}"><div class="bar" style="height:${hgt}%"></div><small>${new Date(w.start + 'T00:00:00').getDate()}</small></div>`;
  }).join('');
  $('#progress-weeks-note').textContent = 'Solid bar: goal hit. Light blue: whole week away. Each bar starts on a Monday.';

  $('#progress-milestones').innerHTML = D.MILESTONES.slice(0, 10).map(m =>
    `<div class="badge ${all.workouts >= m ? 'on' : ''}"><b>${m}</b>${m === 1 ? 'first' : 'workouts'}</div>`).join('');

  const pbs = L.personalBests(ws, D.unitOf);
  const rows = Object.values(pbs).sort((a, b) => a.name.localeCompare(b.name));
  $('#progress-pbs').innerHTML = rows.length
    ? rows.map(pb => `<div class="pb-row"><span>${esc(pb.name)}</span><span>${pb.unit === 'sec' ? `${pb.reps}s` : pb.unit === 'min' ? `${pb.reps} min` : pb.kg ? `${fmtKg(pb.kg)} × ${pb.reps}` : !pb.band ? `${pb.reps} reps` : `${bandDot(pb.band)}${bandLabel(pb.band)} × ${pb.reps}`}</span></div>`).join('')
    : '<p class="muted small">Your best weight, band and reps for each exercise will appear here.</p>';

  // Body weight
  $('#progress-weight').innerHTML = weightPanelHtml(true);
  bindWeightPanel($('#progress-weight'));
}

/* ================================================
   Body weight: weekly weigh-ins against a goal weight
   (kept on this phone and your own account; never shared with your partner)
================================================ */
function weightGoal() { return Number(Storage.getState().targetWeight) || null; }
function weightSum() { return L.weightSummary(Storage.getWeights(), weightGoal(), today()); }
function weightChartSvg(sum) {
  const pts = sum.weekly.map((w, i) => ({ i, v: w.avg })).filter(p => p.v != null);
  if (!pts.length) return '';
  const vals = pts.map(p => p.v).concat(sum.goal ? [sum.goal] : []);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 2) { const m = (hi + lo) / 2; lo = m - 1; hi = m + 1; }
  const W = 300, H = 90, pad = 8, n = sum.weekly.length;
  const x = i => pad + (W - 2 * pad) * (n === 1 ? 0.5 : i / (n - 1));
  const y = v => pad + (H - 2 * pad) * (hi - v) / (hi - lo);
  const line = pts.map(p => `${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const goal = sum.goal ? `<line class="wgoal" x1="${pad}" x2="${W - pad}" y1="${y(sum.goal).toFixed(1)}" y2="${y(sum.goal).toFixed(1)}" /><text class="wlab" x="${W - pad}" y="${(y(sum.goal) - 3).toFixed(1)}" text-anchor="end">goal ${sum.goal}</text>` : '';
  return `<svg class="wchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weekly average weight">${goal}
    ${pts.length > 1 ? `<polyline class="wline" points="${line}" />` : ''}
    ${pts.map(p => `<circle class="wdot" cx="${x(p.i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3.2" />`).join('')}</svg>`;
}
function weightPanelHtml(full) {
  const sum = weightSum();
  const st = Storage.getState();
  if (!sum.count) {
    return `<p>${st.currentWeight ? `Last noted: <b>${st.currentWeight} kg</b>. ` : ''}Log your weight once a week, same time of day, to see your trend against your goal.</p>
      <button class="btn primary full" data-weight-open>⚖️ Log weight</button>`;
  }
  const head = `<div class="wt-head"><div><b class="wt-now">${sum.current} kg</b><span class="muted small"> ${relDay(sum.currentDate)}</span></div>
    ${sum.goal ? `<div class="wt-goal">Goal <b>${sum.goal} kg</b></div>` : ''}</div>`;
  const prog = sum.goal ? (sum.reached
      ? `<p class="wt-msg">🎉 Goal reached. Set a new one whenever you're ready.</p>`
      : `<div class="progress"><div style="width:${sum.pct}%"></div></div>
         <p class="muted small">${sum.toGo} kg to go · ${sum.direction === 'gain' ? '+' : ''}${Math.abs(sum.change)} kg ${sum.direction === 'gain' ? 'gained' : 'down'} since ${prettyDate(sum.startDate)} (${sum.start} kg)</p>`)
    : `<p class="muted small">Set a goal weight to see how far you have to go.</p>`;
  const week = sum.weekChange != null ? `<p class="muted small">Weekly average: ${sum.weekChange <= 0 ? '▼' : '▲'} ${Math.abs(sum.weekChange)} kg on the week before.</p>` : '';
  const due = sum.weighInDue ? `<p class="wt-due">⏰ Weekly weigh-in due: last one was ${plural(sum.daysSince, 'day')} ago.</p>` : '';
  return head + prog + (full ? bodyStagesHtml(sum) + weightChartSvg(sum) + week : '') + due +
    `<button class="btn ${sum.weighInDue ? 'primary' : 'soft'} full" data-weight-open>⚖️ Log weight</button>`;
}
// Your body at your start, now and goal weight, drawn from your height.
function bodyStagesHtml(sum) {
  if (!window.ExerciseArt || !ExerciseArt.bodySvg) return '';
  const p = profile(), h = Number(p.height);
  if (!(h >= 120)) return '<p class="muted small">Add your height in Settings > You to see your body change as your weight does.</p>';
  const bmi = kg => kg / Math.pow(h / 100, 2);
  const stages = [['Start', sum.start], ['Now', sum.current]];
  if (sum.goal) stages.push(['Goal', sum.goal]);
  return `<div class="body-stages">${stages.map(([l, kg]) => `<div class="body-stage"><div class="body-fig-box">${ExerciseArt.bodySvg({ sex: p.sex, age: p.age, bmi: bmi(kg) }, l)}</div><small>${l}</small><b>${kg} kg</b></div>`).join('')}</div>`;
}
function bindWeightPanel(root) {
  const b = root && root.querySelector('[data-weight-open]');
  if (b) b.onclick = () => openWeightSheet();
}
function weightTileHtml() {
  const sum = weightSum();
  const st = Storage.getState();
  const now = sum.count ? sum.current : st.currentWeight;
  const num = now ? `${now}<small> kg</small>` : '–';
  let sub, bar = '';
  if (!sum.count) sub = 'Weigh in once a week';
  else if (sum.weighInDue) sub = '⏰ Weigh-in due';
  else if (sum.count && sum.goal && sum.reached) sub = 'Goal reached 🎉';
  else if (sum.count && sum.goal) sub = `${sum.toGo} kg to ${sum.goal} kg`;
  else sub = relDay(sum.currentDate);
  if (sum.count && sum.goal && !sum.reached) bar = `<div class="progress"><div style="width:${sum.pct}%"></div></div>`;
  else bar = '<div class="progress tile-empty"><div style="width:0"></div></div>';
  return `<div class="tile-label">⚖️ Weight</div><div class="tile-num">${num}</div><div class="tile-sub">${sub}</div>${bar}
    <button class="btn ${sum.weighInDue || !sum.count ? 'primary' : 'soft'} small full" data-weight-open>${sum.count ? 'Update' : 'Log weight'}</button>`;
}
function renderWeightCard() {
  const box = $('#home-weight');
  if (!box) return;
  box.innerHTML = weightTileHtml();
  bindWeightPanel(box);
}
function openWeightSheet() {
  const sum = weightSum();
  let date = today();
  const items = Storage.getWeights().slice().reverse().slice(0, 8);
  const html = `
    <div class="chips" style="margin-bottom:12px">
      <button class="chip on" data-wday="0">Today</button>
      <button class="chip" data-wday="-1">Yesterday</button>
    </div>
    <div class="field"><label>Weight (kg)</label>
      <div class="reps-box big">
        <button data-wstep="-0.1" aria-label="Less">−</button>
        <input type="number" inputmode="decimal" step="0.1" min="20" max="400" id="wt-kg" placeholder="${sum.current || '75.0'}" value="${sum.current || ''}" />
        <button data-wstep="0.1" aria-label="More">+</button>
      </div></div>
    <button class="btn primary big full" id="wt-save">Save weight</button>
    <div class="field" style="margin-top:16px"><label>Goal weight (kg)</label>
      <div class="weight-line"><input type="number" step="0.1" inputmode="decimal" class="input" id="wt-target" placeholder="e.g. 70" value="${weightGoal() || ''}" />
      <button class="btn soft" id="wt-target-save">Set goal</button></div></div>
    <p class="muted small">Weigh in once a week, same day and time, before breakfast. The weekly average evens out day-to-day swings. Your weight stays private: your workout partner never sees it.</p>
    ${items.length ? `<div class="group-label" style="margin-top:12px">Recent weigh-ins</div>
      ${items.map(w => `<div class="pb-row"><span>${prettyDate(w.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span><span>${w.kg} kg <button class="link-btn danger" data-wdel="${w.date}" aria-label="Delete">✕</button></span></div>`).join('')}` : ''}`;
  openSheet('⚖️ Log weight', html, body => {
    $$('[data-wday]', body).forEach(b => b.onclick = () => {
      date = Storage.offsetDateStr(Number(b.dataset.wday));
      $$('[data-wday]', body).forEach(x => x.classList.toggle('on', x === b));
    });
    $$('[data-wstep]', body).forEach(b => b.onclick = () => {
      const inp = $('#wt-kg', body);
      const base = parseFloat(inp.value) || parseFloat(inp.placeholder) || 0;
      inp.value = (Math.round((base + Number(b.dataset.wstep)) * 10) / 10).toFixed(1);
    });
    $('#wt-save', body).onclick = () => {
      const kg = parseFloat($('#wt-kg', body).value);
      if (!(kg > 20 && kg < 400)) { toast('Enter your weight in kg.'); return; }
      Storage.logWeight(date, Math.round(kg * 10) / 10);
      closeSheet();
      const after = weightSum();
      toast(after.goal && after.reached ? 'Saved. Goal reached! 🎉' : after.goal ? `Saved. ${after.toGo} kg to go.` : 'Weight saved.');
      show(App.screen);
    };
    $('#wt-target-save', body).onclick = () => {
      const kg = parseFloat($('#wt-target', body).value);
      Storage.setState({ targetWeight: kg > 20 && kg < 400 ? Math.round(kg * 10) / 10 : null });
      toast(kg > 20 && kg < 400 ? 'Goal saved.' : 'Goal cleared.');
      closeSheet();
      show(App.screen);
    };
    $$('[data-wdel]', body).forEach(b => b.onclick = () => {
      if (!confirm('Delete this weigh-in?')) return;
      Storage.logWeight(b.dataset.wdel, 0);
      closeSheet();
      openWeightSheet();
    });
  });
}

/* ================================================
   Away days
================================================ */
function openAwaySheet() {
  const t = today();
  const upcoming = awayRanges(away().filter(a => a.date >= t));
  const html = `
    <p class="muted" style="margin-bottom:14px">Away days don't count against you. Your weekly goal shrinks to fit, your streak pauses, and reminders stay quiet.</p>
    <div class="field"><label>Reason</label>
      <div class="chips">${Object.entries(D.AWAY_REASONS).map(([k, r], i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-reason="${k}">${r.icon} ${r.name}</button>`).join('')}</div>
    </div>
    <div class="row-actions" style="margin-top:0">
      <div class="field"><label>From</label><input type="date" class="input" id="away-from" value="${t}" min="${L.addDays(t, -30)}" /></div>
      <div class="field"><label>To</label><input type="date" class="input" id="away-to" value="${t}" min="${L.addDays(t, -30)}" /></div>
    </div>
    <button class="btn primary full" id="away-save">Mark as away</button>
    ${upcoming.length ? `<div class="group-label">Coming up</div>${upcoming.map(r => {
      const info = D.AWAY_REASONS[r.reason] || D.AWAY_REASONS.travel;
      const span = r.from === r.to ? prettyDate(r.from) : `${prettyDate(r.from)} – ${prettyDate(r.to)}`;
      return `<div class="h-item away-item" style="display:flex;justify-content:space-between;align-items:center">${info.icon} ${span}<button class="link-btn danger" data-unaway="${r.from}|${r.to}">Remove</button></div>`;
    }).join('')}` : ''}`;
  openSheet("I'm away", html, body => {
    let reason = 'travel';
    $$('[data-reason]', body).forEach(b => b.onclick = () => { reason = b.dataset.reason; $$('[data-reason]', body).forEach(x => x.classList.toggle('on', x === b)); });
    $('#away-from').onchange = () => { if ($('#away-to').value < $('#away-from').value) $('#away-to').value = $('#away-from').value; };
    $('#away-save').onclick = () => {
      const from = $('#away-from').value, to = $('#away-to').value;
      if (!from || !to || to < from) { toast('Check the dates.'); return; }
      if (L.daysBetween(from, to) > 90) { toast('Pick 90 days or fewer.'); return; }
      Storage.addAwayRange(from, to, reason);
      closeSheet();
      toast(from === to ? 'Marked as away.' : `Marked ${L.daysBetween(from, to) + 1} days as away.`);
      show(App.screen);
      scheduleReminder();
    };
    $$('[data-unaway]', body).forEach(b => b.onclick = () => {
      const [from, to] = b.dataset.unaway.split('|');
      const dates = [];
      for (let d = from; d <= to; d = L.addDays(d, 1)) dates.push(d);
      Storage.removeAway(dates);
      closeSheet();
      openAwaySheet();
      show(App.screen);
    });
  });
}

/* ================================================
   Reminders (in-app; the push backend covers a closed app)
================================================ */
function reminderText() {
  const t = today();
  const now = new Date();
  const due = L.reminderDue(t, now.getHours() * 60 + now.getMinutes(), profile(), workouts(), away(), 2);
  if (!due) return null;
  const routine = D.getRoutine(L.suggestRoutine(t, profile(), workouts(), D, away()));
  return {
    title: due.status === 'catchup' ? '💪 Catch-up workout?' : `💪 Time for ${routine.name}`,
    body: `${due.done} of ${due.target} this week. ${isCardioDay(routine) ? `Steady cardio, about ${prog().cardio.session}` : `${D.routineStyle(routine) === 'gym' ? 'Gym time, about' : isCircuit(routine) ? 'No equipment needed, about' : 'Bands out, about'} ${routine.minutes}`} minutes.`,
  };
}
function scheduleReminder() {
  const p = profile();
  if (!p.setupDone || !p.reminderOn) { Notifications.scheduleReminder(null); return; }
  Notifications.scheduleReminder(p.reminderTime, () => reminderText());
}

/* ================================================
   Settings
================================================ */
const SET_TABS = [
  { id: 'you', icon: '👤', name: 'You' },
  { id: 'plan', icon: '📅', name: 'Plan' },
  { id: 'alerts', icon: '🔔', name: 'Alerts' },
  { id: 'app', icon: '⚙️', name: 'App' },
];
let settingsTab = 'you';
function openSettingsTab(tab, focusSel) {
  settingsTab = tab;
  show('settings');
  const el = focusSel && $(focusSel);
  if (el && el.scrollIntoView) el.scrollIntoView();
}
function applySettingsTab() {
  $$('#settings-form [data-set-tab]').forEach(b => { const on = b.dataset.setTab === settingsTab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
  $$('#settings-form [data-tab]').forEach(sec => sec.classList.toggle('hidden', sec.dataset.tab !== settingsTab));
}
function dropSetNote(p) {
  const ok = L.dropOk(p, prog());
  if (ok.on) return 'On: one move a session ends with a lighter drop set.';
  return ({ off: 'Off.', care: 'On, but held back: effort is high, so easier sessions come first for you.',
    tough: 'On, but not after a Tough session.', lighter: 'On, but not in the lighter week.',
    foundation: 'On: they start in your second phase.', goal: 'Not used for Stay fit, which keeps effort comfortable.' })[ok.why] || '';
}
function supersetNote(p) {
  const ok = L.supersetOk(p, prog());
  if (ok.on) return 'On: opposite-muscle moves are paired back to back with one rest, for a shorter session.';
  return ({ off: 'Off: straight sets only.', care: 'On, but held back for now: easy sessions come first.',
    tough: 'On, but not after a Tough session. They come back once a session feels Good.',
    foundation: 'On: they start in your second phase, once the moves feel familiar.' })[ok.why] || '';
}
function healthClearedHtml(p) {
  const flags = ((p.health && p.health.flags) || []).filter(x => x !== 'joint');
  if (!flags.length) return '';
  return `<div class="toggle-row"><span>A doctor says I can exercise</span><label class="switch"><input type="checkbox" id="set-cleared" ${p.health.cleared ? 'checked' : ''}><span></span></label></div>`;
}
function mountCleared() {
  const c = $('#set-cleared');
  if (!c) return;
  c.onchange = () => {
    const p = profile();
    Storage.setCoach({ health: Object.assign({}, p.health, { cleared: c.checked, clearedDate: c.checked ? today() : null }) });
    toast(c.checked ? 'Normal training is back on.' : 'Workouts stay easy until a doctor clears you.');
  };
}
function renderSettings() {
  const p = profile();
  const st = Storage.getState();
  const perm = Notifications.permission();
  const permText = perm === 'granted' ? 'Allowed on this device.' : perm === 'denied' ? 'Blocked in your browser settings.' : perm === 'unsupported' ? 'Not supported in this browser.' : 'Not allowed yet.';
  $('#settings-form').innerHTML = `
    <div class="seg-tabs" role="tablist">${SET_TABS.map(t => `<button class="seg-tab" role="tab" data-set-tab="${t.id}"><span>${t.icon}</span>${t.name}</button>`).join('')}</div>
    <div class="settings-section" data-tab="you">
      <h3 class="info-h"><span class="sec-ico">👤</span>You ${infoBtn('you')}</h3>
      <div class="field"><label>Name</label><input class="input" id="set-name" maxlength="20" value="${esc(st.name || '')}" /></div>
      <div class="field"><label>Goal</label><div class="chips">${Object.entries(D.GOALS).map(([k, g]) => `<button class="chip ${p.goal === k ? 'on' : ''}" data-set-goal="${k}">${g.icon} ${g.name}</button>`).join('')}</div></div>
      <div class="field"><label>Level</label><div class="chips">${Object.entries(D.LEVELS).map(([k, l]) => `<button class="chip ${p.level === k ? 'on' : ''}" data-set-level="${k}">${l.name}</button>`).join('')}</div></div>
      <div class="sub-h">About you <small>(optional, never shown to your partner)</small></div>
      ${bodyFieldsHtml({ height: p.height, age: p.age, sex: p.sex, waist: p.waist, bodyStd: p.bodyStd, kg: latestKg() || '' }, 'set')}
    </div>
    <div class="settings-section" data-tab="you">
      <h3 class="info-h"><span class="sec-ico">🩺</span>Health check ${infoBtn('health')}</h3>
      <p class="muted small" style="margin:-4px 0 10px">Optional, for your safest and most personal workouts. Never shown to your partner.</p>
      ${healthFieldsHtml({ health: p.health, sore: p.sore, sex: p.sex }, 'set')}
      <div id="set-cleared-row">${healthClearedHtml(p)}</div>
    </div>
    <div class="settings-section" data-tab="plan">
      <h3 class="info-h"><span class="sec-ico">📅</span>Your week ${infoBtn('week')}</h3>
      <div class="field"><label>Training days (weekly goal: ${p.trainingDays.length})</label>
        <div class="chips days">${[1, 2, 3, 4, 5, 6, 0].map(i => `<button class="chip ${p.trainingDays.includes(i) ? 'on' : ''}" data-set-day="${i}">${DAY_LETTERS[i]}</button>`).join('')}</div></div>
      <div class="field"><label>Strength workouts</label>
        <div class="chips">${STRENGTH_CHOICES.map(c => `<button class="chip ${(p.strength || 'band') === c.id ? 'on' : ''}" data-set-strength="${c.id}">${c.icon} ${c.name}</button>`).join('')}</div></div>
      <div class="toggle-row"><span>HIIT circuits in my week</span><label class="switch"><input type="checkbox" id="set-circuits" ${p.circuits !== false ? 'checked' : ''}><span></span></label></div>
      <p class="muted small" style="margin:2px 0 12px">${p.circuits === false ? 'Off: every day is a strength workout.'
        : L.circuitsPerWeek(Object.assign({}, p, { circuits: true })) === 0
          ? `With ${p.trainingDays.length} days and your goal, every session is a strength workout. ${p.goal === 'strength' ? 'Circuits start at 6 days for strength.' : p.goal === 'tone' ? '' : 'Circuits start at 5 days.'}`
          : `With ${p.trainingDays.length} days and your goal, ${L.circuitsPerWeek(p) === 1 ? '1 day a week is a no-equipment HIIT circuit' : L.circuitsPerWeek(p) + ' days a week are no-equipment HIIT circuits'} (push-ups, jumping jacks, planks) and the rest are strength workouts.`}</p>
      <div class="toggle-row"><span class="info-h">Supersets ${infoBtn('superset')}</span><label class="switch"><input type="checkbox" id="set-supersets" ${p.supersets !== false ? 'checked' : ''}><span></span></label></div>
      <p class="muted small" style="margin:2px 0 12px">${supersetNote(p)}</p>
      <div class="toggle-row"><span class="info-h">Drop sets ${infoBtn('dropset')}</span><label class="switch"><input type="checkbox" id="set-dropsets" ${p.dropSets !== false ? 'checked' : ''}><span></span></label></div>
      <p class="muted small" style="margin:2px 0 12px">${dropSetNote(p)}</p>
      <div class="toggle-row"><span>A cardio day in my week</span><label class="switch"><input type="checkbox" id="set-cardio-day" ${p.cardioDay !== false ? 'checked' : ''}><span></span></label></div>
      <p class="muted small" style="margin:2px 0 12px">${cardioDayText(p)}</p>
      <div class="toggle-row"><span>Catch up missed workouts on rest days</span><label class="switch"><input type="checkbox" id="set-catchup" ${p.catchUp ? 'checked' : ''}><span></span></label></div>
      <p class="muted small" style="margin:2px 0 12px">${p.catchUp ? 'On: if you fall behind, a rest day can become a catch-up workout.' : 'Off: rest days stay rest, even after a missed or away day.'}</p>
      <div class="field" style="margin-top:4px"><label>Daily steps goal</label><input class="input" id="set-steps" type="number" inputmode="numeric" min="1000" max="50000" step="500" value="${esc(p.stepGoal || 10000)}" /></div>
      <button class="btn soft full" id="set-away">✈️ Away days</button>
    </div>
    <div class="settings-section" data-tab="alerts">
      <h3 class="info-h"><span class="sec-ico">🔔</span>Reminders ${infoBtn('reminders')}</h3>
      <div class="toggle-row"><span>Remind me on training days</span><label class="switch"><input type="checkbox" id="set-rem" ${p.reminderOn ? 'checked' : ''}><span></span></label></div>
      <div class="field"><label>Time</label><input type="time" class="input" id="set-time" value="${esc(p.reminderTime)}" /></div>
      <div class="toggle-row"><span>Tomorrow's plan in the evening</span><label class="switch"><input type="checkbox" id="set-plan" ${p.planOn !== false ? 'checked' : ''}><span></span></label></div>
      <div class="field"><label>Plan notification time</label><input type="time" class="input" id="set-plan-time" value="${esc(p.planTime || '19:00')}" /></div>
      <p class="muted small" style="margin:2px 0 12px">From 4 PM, tomorrow's workout shows at the top of Home. You get one notification with it at this time.</p>
      <div class="toggle-row"><span>Timer sounds (countdown beeps)</span><label class="switch"><input type="checkbox" id="set-sound" ${Notifications.soundOn() ? 'checked' : ''}><span></span></label></div>
      <p class="muted small" style="margin:6px 0 10px">Notifications: ${permText} Reminders with the app closed need you signed in under App, Cloud sync.</p>
      <button class="btn soft full" id="set-notif">${perm !== 'granted' ? 'Allow notifications' : App.auth.signedIn ? 'Send a test push to this phone' : 'Send a test notification'}</button>
      ${perm === 'granted' && App.auth.signedIn ? '<button class="btn soft full" id="set-offer-test" style="margin-top:8px">🎁 Send a test offer to this phone</button>' : ''}
    </div>
    <div class="settings-section" data-tab="you">
      <h3 class="info-h"><span class="sec-ico">💬</span>Coach ${infoBtn('coach')}</h3>
      <div class="chips">
        <button class="chip ${st.motivationStyle !== 'toughLove' ? 'on' : ''}" data-set-style="supportive">🌱 Supportive</button>
        <button class="chip ${st.motivationStyle === 'toughLove' ? 'on' : ''}" data-set-style="toughLove">🔥 Tough love</button>
      </div>
    </div>
    ${p.strength === 'gym' ? '' : `<div class="settings-section" data-tab="plan">
      <h3 class="info-h"><span class="sec-ico">🎗️</span>My bands ${infoBtn('bands')}</h3>
      <div class="chips">${D.BANDS.map(b => `<button class="chip ${p.bands.includes(b.level) ? 'on' : ''}" data-set-band="${b.level}">${bandDot(b.level)}${b.name}</button>`).join('')}</div>
    </div>`}
    <div class="settings-section" data-tab="app">
      <h3 class="info-h"><span class="sec-ico">🎨</span>Look</h3>
      <button class="btn soft full" id="set-theme">${st.theme === 'light' ? '🌙 Switch to dark mode' : '☀️ Switch to light mode'}</button>
    </div>
    <div class="settings-section" data-tab="app">
      <h3 class="info-h"><span class="sec-ico">📲</span>App on your home screen</h3>
      <div id="set-install-box"></div>
    </div>
    <div class="settings-section" data-tab="app">
      <h3 class="info-h"><span class="sec-ico">☁️</span>Cloud sync ${infoBtn('sync')}</h3>
      <p class="muted small" style="margin-bottom:10px">${App.auth.signedIn ? '✅ Signed in as ' + esc(App.auth.email) + '. Workouts sync across your devices.' : 'Sign in to back up workouts, sync devices and get reminders with the app closed.'}</p>
      ${App.auth.signedIn
        ? '<button class="btn soft full" id="set-upload">Upload this device\'s data now</button><button class="btn ghost full" style="margin-top:8px" id="set-logout">Sign out</button>'
        : '<button class="btn primary full" id="set-login">Sign in with Google</button>'}
    </div>
    <div class="settings-section" id="set-duo" data-tab="app">
      <h3 class="info-h"><span class="sec-ico">👫</span>Workout partner ${infoBtn('partner')}</h3>
      <div id="set-duo-body"></div>
    </div>
    <p class="muted small" data-tab="app" style="text-align:center;margin:10px 0 20px">DayForge by Abhay · home, gym and HIIT coach</p>`;

  applySettingsTab();
  $$('[data-set-tab]').forEach(b => b.onclick = () => {
    settingsTab = b.dataset.setTab;
    applySettingsTab();
    const scr = $('#screen-settings'); if (scr) scr.scrollTop = 0;
  });
  const save = (partial, msg) => { Storage.setCoach(partial); scheduleReminder(); if (msg) toast(msg); };
  {
    const hd = { health: p.health, sore: p.sore, sex: p.sex };
    healthFieldsMount(hd, 'set', () => {
      const now = profile().health || null;
      Storage.setCoach({ health: hd.health && hd.health.answered ? Object.assign({}, hd.health, { cleared: !!(now && now.cleared), clearedDate: now ? now.clearedDate || null : null }) : now, sore: hd.sore });
      const row = $('#set-cleared-row'); if (row) { row.innerHTML = healthClearedHtml(profile()); mountCleared(); }
    });
    mountCleared();
  }
  $('#set-name').onchange = e => { Storage.setState({ name: e.target.value.trim() || 'friend' }); toast('Saved.'); };
  $$('[data-set-goal]').forEach(b => b.onclick = () => { save({ goal: b.dataset.setGoal }, 'Goal updated.'); renderSettings(); });
  $$('[data-set-level]').forEach(b => b.onclick = () => { save({ level: b.dataset.setLevel }, 'Level updated.'); renderSettings(); });
  $$('[data-set-day]').forEach(b => b.onclick = () => {
    const i = Number(b.dataset.setDay);
    const days = p.trainingDays.includes(i) ? p.trainingDays.filter(x => x !== i) : p.trainingDays.concat(i).sort();
    if (!days.length) { toast('Keep at least one training day.'); return; }
    save({ trainingDays: days });
    renderSettings();
  });
  $$('[data-set-style]').forEach(b => b.onclick = () => { Storage.setState({ motivationStyle: b.dataset.setStyle }); toast('Coach style updated.'); renderSettings(); });
  $$('[data-set-band]').forEach(b => b.onclick = () => {
    const lv = Number(b.dataset.setBand);
    const bands = p.bands.includes(lv) ? p.bands.filter(x => x !== lv) : p.bands.concat(lv).sort();
    if (!bands.length) { toast('Keep at least one band.'); return; }
    save({ bands });
    renderSettings();
  });
  $('#set-rem').onchange = e => {
    save({ reminderOn: e.target.checked }, e.target.checked ? 'Reminders on.' : 'Reminders off.');
    if (e.target.checked) Notifications.requestPermission().then(() => renderSettings());
  };
  $('#set-time').onchange = e => save({ reminderTime: e.target.value || '07:30' }, 'Reminder time saved.');
  $('#set-plan').onchange = e => save({ planOn: e.target.checked }, e.target.checked ? 'Evening plan on.' : 'Evening plan notification off.');
  $('#set-plan-time').onchange = e => save({ planTime: e.target.value || '19:00' }, 'Plan time saved.');
  $('#set-sound').onchange = e => { Storage.setState({ timerSound: e.target.checked }); if (e.target.checked) { Notifications.unlock(); Notifications.go(); } };
  $('#set-notif').onclick = () => {
    Storage.setState({ notificationsOn: true });
    Notifications.requestPermission().then(ok => {
      if (!ok) { toast('Notifications are blocked. Allow them in your browser settings.'); renderSettings(); return; }
      if (App.auth.signedIn && window.FirebaseSync) testPush();
      else Notifications.sendTest();
      renderSettings();
    });
  };
  const offerBtn = $('#set-offer-test');
  if (offerBtn) offerBtn.onclick = () => testOfferPush();
  $('#set-away').onclick = () => openAwaySheet();
  renderInstallSettings();
  const body = { height: p.height, age: p.age, sex: p.sex || '', waist: p.waist, bodyStd: p.bodyStd || 'asian', kg: latestKg() || '' };
  const saveBody = () => {
    const ok = bodyFieldsRead(body, 'set');
    if (ok !== true) { toast(ok); return; }
    // A new weight here is today's weigh-in, so the plan and the figures follow it.
    if (body.kg && body.kg !== latestKg()) { Storage.logWeight(today(), body.kg); if (typeof renderWeightCard === 'function') renderWeightCard(); }
    save({ height: body.height || null, age: body.age || null, sex: body.sex || null, waist: body.waist || null, bodyStd: body.bodyStd || 'asian' }, 'Saved.');
  };
  body.onSex = saveBody;
  bodyFieldsMount(body, 'set');
  $('#set-height').onchange = saveBody;
  $('#set-age').onchange = saveBody;
  $('#set-waist').onchange = saveBody;
  $('#set-kg').onchange = saveBody;
  $('#set-steps').onchange = e => {
    const n = Math.round(Number(e.target.value));
    if (!Number.isFinite(n) || n < 1000 || n > 50000) { toast('Pick a goal between 1,000 and 50,000.'); e.target.value = p.stepGoal || 10000; return; }
    save({ stepGoal: n }, 'Steps goal saved.');
  };
  $$('[data-set-strength]').forEach(b => b.onclick = () => {
    const c = STRENGTH_CHOICES.find(x => x.id === b.dataset.setStrength);
    save({ strength: c.id }, `Strength days: ${c.name.toLowerCase()}.`);
    renderSettings();
    askStyleSwitch();
  });
  $('#set-dropsets').onchange = e => { save({ dropSets: e.target.checked }, e.target.checked ? 'Drop sets on.' : 'Drop sets off.'); renderSettings(); };
  $('#set-supersets').onchange = e => { save({ supersets: e.target.checked }, e.target.checked ? 'Supersets on.' : 'Supersets off: straight sets only.'); renderSettings(); };
  $('#set-cardio-day').onchange = e => { save({ cardioDay: e.target.checked }, e.target.checked ? 'Cardio day on.' : 'Cardio day off.'); renderSettings(); };
  $('#set-catchup').onchange = e => { save({ catchUp: e.target.checked }, e.target.checked ? 'Catch-up workouts on rest days on.' : 'Rest days stay rest.'); renderSettings(); };
  $('#set-circuits').onchange = e => { save({ circuits: e.target.checked }, e.target.checked ? 'Circuits on for extra days.' : 'Circuits off.'); renderSettings(); };
  $('#set-theme').onclick = () => {
    const theme = Storage.getState().theme === 'light' ? 'dark' : 'light';
    Storage.setState({ theme });
    applyTheme(theme);
    renderSettings();
  };
  const fs = window.FirebaseSync;
  const login = $('#set-login');
  if (login) login.onclick = () => {
    if (!fs) { toast('Still connecting. Try again in a moment.'); return; }
    fs.login();
  };
  const logout = $('#set-logout');
  if (logout && fs) logout.onclick = () => fs.logout();
  const upload = $('#set-upload');
  if (upload && fs) upload.onclick = () => {
    upload.disabled = true;
    fs.pushAllLocalData().then(() => toast('Uploaded.')).catch(() => toast('Upload failed. Check your connection.')).finally(() => { upload.disabled = false; });
  };
  renderDuoSettings();
}

/* ================================================
   Push test: one real push through the same route as the reminders,
   plus what tomorrow's plan notice will do today.
================================================ */
async function callPushTest(fs, token, kind) {
  const idToken = await fs.getIdToken();
  const r = await fetch('/api/push-test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + idToken },
    body: JSON.stringify(kind ? { token, kind } : { token }),
  });
  return r.json();
}
// Test offer: one offer-style push to this phone only, plus the Home banner
// on this phone. Nothing reaches anyone else.
const OFFER_TEST_KEY = 'df_offer_test';
function offerTestOn() {
  const synced = Storage.getState().offerBanner;
  if (synced && synced >= today()) return true;
  try { const v = JSON.parse(localStorage.getItem(OFFER_TEST_KEY) || 'null'); return !!v && v.until >= today(); } catch (e) { return false; }
}
async function testOfferPush() {
  const fs = window.FirebaseSync;
  toast('Sending a test offer…');
  try {
    let token = await fs.registerPushToken();
    let res = await callPushTest(fs, token, 'offer');
    if (!res.sent && /registration-token|invalid-argument|no-token/.test(res.code || '')) {
      token = await fs.registerPushToken(true);
      res = await callPushTest(fs, token, 'offer');
    }
    if (res.sent) localStorage.setItem(OFFER_TEST_KEY, JSON.stringify({ until: '2026-12-31' }));
    openSheet('Test offer', res.sent
      ? '<p>✅ Sent to this phone only. The offer notice should show within a few seconds, and the offer banner is now on Home.</p>'
      : `<p>❌ The test offer didn't send (${esc(res.error || res.code || 'unknown error')}). Close and reopen DayForge, then try again.</p>`);
    renderHome();
  } catch (e) {
    toast("Couldn't send the test offer. Check your connection and that you're signed in.");
  }
}
function planStatusText(p) {
  if (!p) return '';
  const time = p.planTime;
  if (!p.planOn) return "Tomorrow's plan notification is off in Settings.";
  if (p.tomorrow === 'rest') return `Tomorrow is a rest day in your plan, so there's no plan notification tonight. It comes the evening before a training day, at ${time}.`;
  if (p.tomorrow === 'away') return "You're marked away tomorrow, so there's no plan notification tonight.";
  if (p.sentToday) return `Tonight's plan notification was already sent. It goes out once a day, so changing the time won't send it again until tomorrow evening.`;
  return `Tonight's plan notification (${p.routine || 'tomorrow\'s workout'}) goes out at ${time}, or within 5 minutes of it.`;
}
async function testPush() {
  const fs = window.FirebaseSync;
  toast('Sending a test push…');
  try {
    let token = await fs.registerPushToken();
    let res = await callPushTest(fs, token);
    if (!res.sent && /registration-token|invalid-argument|no-token/.test(res.code || '')) {
      token = await fs.registerPushToken(true);   // old token stopped working: get a new one
      res = await callPushTest(fs, token);
    }
    const head = res.sent
      ? '✅ Sent. It should show on this phone within a few seconds, even if you close the app now.'
      : `❌ The push didn't send (${esc(res.error || res.code || 'unknown error')}). Close and reopen DayForge, then try again.`;
    openSheet('Push test', `<p style="margin-bottom:10px">${head}</p>
      <p class="muted small" style="margin-bottom:10px">${esc(planStatusText(res.plan))}</p>
      <p class="muted small">If the test shows but reminders don't, check that DayForge notifications are allowed in your phone's settings and that battery saver isn't stopping Chrome.</p>`);
  } catch (e) {
    toast("Couldn't reach the server. Check your connection and try again.");
  }
}

/* ================================================
   Daily steps: one total per day against a daily goal (10,000 by default)
================================================ */
function fmtNum(n) { return Number(n || 0).toLocaleString('en-IN'); }
function stepGoal() { return Number(profile().stepGoal) || 10000; }

function renderSteps() {
  const box = $('#home-steps');
  if (!box) return;
  if (!profile().setupDone) { box.innerHTML = ''; box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  const t = today(), g = stepGoal();
  const s = L.stepsWeek(L.weekStart(t), t, Storage.getSteps(), g);
  const pct = Math.min(100, s.today / g * 100);
  const note = s.today >= g ? `Goal done today 🎉 ${s.today >= g * 1.5 ? 'Way past it!' : ''}`
             : s.today ? `${fmtNum(g - s.today)} to go.`
             : 'Log your steps from your phone\'s health app.';
  const sub = s.today >= g ? `Goal done 🎉${s.daysHit > 1 ? ` · ${s.daysHit} days` : ''}` : s.today ? `${fmtNum(g - s.today)} to go` : `Goal ${fmtNum(g)}`;
  box.innerHTML = `<div class="tile-label">👣 Steps today</div><div class="tile-num">${fmtNum(s.today)}</div><div class="tile-sub">${sub}</div>
    <div class="progress steps"><div style="width:${pct}%"></div></div>
    <button class="btn ${s.today ? 'soft' : 'primary'} small full" id="steps-log" title="${esc(note.trim())}">${s.today ? 'Update' : 'Log steps'}</button>`;
  $('#steps-log').onclick = () => openStepsSheet();
}

function openStepsSheet() {
  const t = today(), y = Storage.addDaysStr ? Storage.addDaysStr(t, -1) : L.addDays(t, -1);
  const items = Storage.getSteps();
  const val = d => (items.find(x => x.date === d) || {}).steps || '';
  let day = t;
  openSheet('👣 Log steps', `
    <div class="chips" style="margin-bottom:10px">
      <button class="chip on" data-steps-day="${t}">Today</button>
      <button class="chip" data-steps-day="${y}">Yesterday</button>
    </div>
    <div class="field"><label>Total steps for the day</label>
      <input class="input" id="steps-input" type="number" inputmode="numeric" min="0" max="100000" step="1" placeholder="e.g. 8500" value="${val(t)}" /></div>
    <p class="muted small" style="margin:-4px 0 12px">Copy the day's total from your phone's health app. Logging again replaces it.</p>
    <button class="btn primary full" id="steps-save">Save</button>`, root => {
    $$('[data-steps-day]', root).forEach(b => b.onclick = () => {
      day = b.dataset.stepsDay;
      $$('[data-steps-day]', root).forEach(x => x.classList.toggle('on', x === b));
      $('#steps-input', root).value = val(day);
    });
    $('#steps-save', root).onclick = () => {
      const n = Math.round(Number($('#steps-input', root).value));
      if (!Number.isFinite(n) || n < 0 || n > 100000) { toast('Enter a number between 0 and 100,000.'); return; }
      const g = stepGoal();
      const before = val(day) || 0;
      Storage.logSteps(day, n);
      Duo.clear();
      closeSheet();
      if (App.screen === 'home') renderHome();
      if (day === t && n >= g && before < g) toast(`Steps goal done today! ${fmtNum(n)} steps 🎉`);
      else toast(n ? `${fmtNum(n)} steps saved.` : 'Steps cleared.');
    };
  });
}

/* ================================================
   Two-player mode: you vs your partner
   Each person uses their own phone and Google sign-in. The server
   (api/partner.js) pairs two accounts by a one-time code and returns
   only a summary of the partner: name, this week's count against
   their own goal, streak and last workout.
================================================ */
const Duo = {
  cache: null, at: 0, busy: null,
  async call(action, extra) {
    const fs = window.FirebaseSync;
    if (!fs || !App.auth.signedIn) throw new Error('Sign in first (Settings > Cloud sync).');
    const token = await fs.getIdToken();
    const r = await fetch('/api/partner', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(Object.assign({ action }, extra || {})),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Something went wrong. Try again in a minute.');
    if ('paired' in data) { Duo.cache = data; Duo.at = Date.now(); }
    return data;
  },
  status(force) {
    if (!force && Duo.cache && Date.now() - Duo.at < 60000) return Promise.resolve(Duo.cache);
    if (!Duo.busy) Duo.busy = Duo.call('status').finally(() => { Duo.busy = null; });
    return Duo.busy;
  },
  clear() { Duo.cache = null; Duo.at = 0; },
};

function duoName(b) { return b && b.partner && b.partner.name && b.partner.name !== 'Partner' ? b.partner.name : 'your partner'; }
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

// One friendly line about who's ahead. Scored by share of each person's own goal.
function duoLeaderLine(b) {
  const n = duoName(b), N = cap(n);
  if (b.me.away && b.partner.away) return 'You\'re both away this week. Streaks are safe.';
  if (b.me.away) return `You're away this week, so your streak is safe. Cheer ${n} on.`;
  if (b.partner.away) return `${N} is away this week. Keep your own streak going.`;
  if (b.bothHit) return 'You both hit your goal this week. Team win! 🎉';
  if (b.leader === 'tie') return b.me.done === 0 ? 'Fresh week. The first workout takes the lead.' : 'Neck and neck. The next workout takes the lead.';
  if (b.leader === 'me') return b.me.hit ? `Goal done! Send ${n} a cheer to finish theirs.` : `You're ahead this week. Send ${n} a cheer.`;
  const need = Math.max(1, Math.ceil((b.partner.pct || 0) * b.me.target - 1e-9) - b.me.done);
  return `${N} is ahead. ${need === 1 ? 'One workout evens it up.' : need + ' workouts catch you up.'}`;
}

// Steps side by side: today, and goal days this week. Each against their own goal.
function duoStepsHtml(b) {
  const s = b.steps;
  if (!s || (!s.me.total && !s.partner.total)) return '<p class="muted small duo-steps">👣 Log steps on Home to compare them here.</p>';
  const N = cap(duoName(b));
  const cell = (label, x) => `<div><span class="muted small">${esc(label)}</span><strong>${fmtNum(x.today)}</strong><span class="muted small">${x.daysHit}/${new Date().getDay() === 0 ? 7 : new Date().getDay()} goal days</span></div>`;
  return `<div class="duo-steps-grid"><span class="duo-steps-title">👣 Steps today</span>${cell('You', s.me)}${cell(N, s.partner)}</div>`;
}

function duoPartnerLine(b) {
  const N = cap(duoName(b)), p = b.partner;
  if (p.doneToday) return `✅ ${N} worked out today${p.last ? ': ' + esc(p.last.name) : ''}.`;
  if (p.awayToday) return `✈️ ${N} is away today.`;
  if (p.last) return `Last workout: ${esc(p.last.name)}, ${relDay(p.last.date).toLowerCase()}.`;
  return `${N} hasn't logged a workout yet.`;
}

function duoRow(label, s) {
  const pct = s.pct == null ? 0 : Math.round(s.pct * 100);
  const score = s.away ? 'Away' : `${s.done} / ${s.target}`;
  return `<div class="duo-row">
      <div class="duo-who"><strong>${esc(label)}</strong><span class="muted small">🔥 ${s.streak || 0}</span></div>
      <div class="progress duo-bar"><div style="width:${s.away ? 0 : pct}%"></div></div>
      <span class="duo-score">${score}${s.hit ? ' 🎯' : ''}</span>
    </div>`;
}

function renderDuo() {
  const box = $('#home-duo');
  if (!box) return;
  const st = Storage.getState();
  const hint = (text) => st.duoHint === false ? '' : `
    <div class="card duo-hint">
      <div class="duo-hint-body"><strong>👫 Train with a partner</strong><span class="muted small">${text}</span></div>
      <button class="btn soft" id="duo-setup">Set up</button>
      <button class="icon-x" id="duo-hide" aria-label="Hide">✕</button>
    </div>`;
  const wire = () => {
    const s = $('#duo-setup'); if (s) s.onclick = () => { openSettingsTab('app', '#set-duo'); };
    const h = $('#duo-hide'); if (h) h.onclick = () => { Storage.setState({ duoHint: false }); box.innerHTML = ''; toast('Hidden. You can pair any time in Settings.'); };
  };
  if (!profile().setupDone) { box.innerHTML = ''; return; }
  if (!App.auth.signedIn) { box.innerHTML = hint('Sign in, then pair up for a friendly weekly score.'); wire(); return; }
  if (Duo.cache) paint(Duo.cache);
  Duo.status().then(paint).catch(() => { if (!Duo.cache) box.innerHTML = ''; });

  function paint(b) {
    if (App.screen !== 'home') return;
    if (!b.paired) { box.innerHTML = hint('Pair up for a friendly weekly score and cheers.'); wire(); return; }
    const n = duoName(b), N = cap(n), t = b.tally || {};
    const cheersIn = b.partner.cheers ? `<p class="duo-cheered">📣 ${N} cheered you on today${b.partner.cheers > 1 ? ' (' + b.partner.cheers + '×)' : ''}!</p>` : '';
    const tally = t.weeks ? `<span class="muted small">Weeks won: you ${t.me || 0} · ${esc(N)} ${t.partner || 0}${t.both ? ' · both ' + t.both : ''}</span>` : '<span class="muted small">Scored by each of your own goals.</span>';
    box.innerHTML = `
      <div class="card duo">
        <div class="duo-head"><h3>👫 You vs ${esc(N)}</h3><span class="muted small">This week</span></div>
        ${cheersIn}
        ${duoRow('You', b.me)}
        ${duoRow(N, b.partner)}
        <p class="duo-line">${duoLeaderLine(b)}</p>
        ${duoStepsHtml(b)}
        <p class="muted small">${duoPartnerLine(b)}</p>
        <div class="duo-foot">${tally}<button class="btn soft" id="duo-cheer" ${b.me.cheersLeft === 0 ? 'disabled' : ''}>📣 Cheer</button></div>
      </div>`;
    $('#duo-cheer').onclick = () => {
      const btn = $('#duo-cheer');
      btn.disabled = true;
      Duo.call('cheer').then(r => {
        if (Duo.cache && Duo.cache.me) Duo.cache.me.cheersLeft = r.left;
        toast(r.sent ? `Cheer sent to ${N} 📣` : `Cheer saved. ${N} will see it on their Home.`);
        btn.disabled = r.left === 0;
      }).catch(e => { toast(e.message); btn.disabled = false; });
    };
  }
}

// Settings: create a code, enter a code, or unpair.
function renderDuoSettings() {
  const body = $('#set-duo-body');
  if (!body) return;
  const privacy = '<p class="muted small" style="margin-top:10px">Only weekly counts, streaks, daily step totals and the name of your last workout are shared. Sets, weights and notes stay private. Away days protect each of your streaks.</p>';
  if (!App.auth.signedIn) {
    body.innerHTML = '<p class="muted small">Sign in with Google under Cloud sync above first. Each of you needs your own phone and your own Google sign-in.</p>' + privacy;
    return;
  }
  body.innerHTML = '<p class="muted small">Loading…</p>';
  Duo.status(true).then(paint).catch(e => {
    body.innerHTML = `<p class="muted small">${esc(e.message)}</p><button class="btn soft full" id="duo-retry">Try again</button>`;
    $('#duo-retry').onclick = renderDuoSettings;
  });

  function paint(b) {
    if (!$('#set-duo-body')) return;
    if (b.paired) {
      const N = cap(duoName(b));
      body.innerHTML = `<p>✅ Paired with <strong>${esc(N)}</strong>. Your scores show on Home.</p>${privacy}
        <button class="btn ghost full" style="margin-top:8px" id="duo-leave">Unpair</button>`;
      $('#duo-leave').onclick = () => {
        if (!confirm(`Unpair from ${N}? Your own workouts stay as they are.`)) return;
        Duo.call('leave').then(() => { toast('Unpaired.'); renderDuoSettings(); }).catch(e => toast(e.message));
      };
      return;
    }
    const code = b.code;
    body.innerHTML = `
      <p class="muted small">Compete in a friendly way with your partner. Each of you keeps your own log, goal and streak. The weekly score compares how much of your own goal each of you has done, so different goals are fair.</p>
      ${code ? `<div class="duo-code" id="duo-code">${esc(code)}</div><p class="muted small" style="text-align:center">Your code, valid for 7 days</p>
        <button class="btn primary full" id="duo-share">Share code</button>
        <button class="btn ghost full" style="margin-top:8px" id="duo-new">Make a new code</button>`
      : '<button class="btn primary full" id="duo-new">Create invite code</button>'}
      <div class="field" style="margin-top:14px"><label>Got a code from your partner?</label>
        <div class="duo-join"><input class="input" id="duo-input" maxlength="8" placeholder="ABC123" autocapitalize="characters" autocomplete="off" /><button class="btn soft" id="duo-join">Join</button></div></div>
      ${privacy}`;
    $('#duo-new').onclick = () => {
      $('#duo-new').disabled = true;
      Duo.call('invite').then(paint).catch(e => { toast(e.message); $('#duo-new').disabled = false; });
    };
    const share = $('#duo-share');
    if (share) share.onclick = () => {
      const url = location.origin;
      const text = `Join me on DayForge for a friendly weekly workout challenge 💪\n1. Open ${url} on your phone and set it up.\n2. In Settings, sign in with Google.\n3. Settings > Workout partner > enter my code: ${code}`;
      if (navigator.share) navigator.share({ title: 'DayForge', text }).catch(() => {});
      else if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Invite copied. Paste it to your partner.')).catch(() => toast('Your code is ' + code));
      else toast('Your code is ' + code);
    };
    $('#duo-join').onclick = () => {
      const val = $('#duo-input').value.trim();
      if (!val) { toast('Type the code first.'); return; }
      $('#duo-join').disabled = true;
      Duo.call('join', { code: val }).then(b2 => {
        celebrate({ icon: '👫', title: 'You\'re paired!', msg: `You and ${cap(duoName(b2))} can now see each other's weekly score and send cheers.` });
        renderDuoSettings();
      }).catch(e => { toast(e.message); $('#duo-join').disabled = false; });
    };
  }
}

/* ================================================
   Cloud sync (Firebase module loads asynchronously)
================================================ */
function initFirebase(attempt = 0) {
  if (!window.FirebaseSync) {
    if (attempt < 20) setTimeout(() => initFirebase(attempt + 1), 500);
    return;
  }
  window.FirebaseSync.init((signedIn, user) => {
    App.auth = { signedIn, email: user ? user.email : '' };
    if (signedIn && window.FirebaseSync.pushAllLocalData) window.FirebaseSync.pushAllLocalData().catch(() => {});
    Duo.clear();
    if (App.screen === 'settings') renderSettings();
    if (App.screen === 'home') renderDuo();
  });
}

// Data arrived from another device: refresh whatever is on screen,
// except mid-workout where a re-render would disturb typing.
window.addEventListener('dayforge-sync', () => {
  if (['home', 'history', 'progress', 'settings'].includes(App.screen)) show(App.screen);
  else if (App.screen === 'setup' && profile().setupDone) show('home');
  scheduleReminder();
});

window.addEventListener('DOMContentLoaded', init);
