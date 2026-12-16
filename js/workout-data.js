/* ============================================
   workout-data.js — Loop band exercise library, routines,
   band levels, coach profiles and motivation copy.
   Plain data only: no DOM, no storage.
   ============================================ */

(function (root) {

  // Band levels. Colours differ between brands, so the app stores the level
  // number (1–5) and shows a name + colour dot only as a guide.
  const BANDS = [
    { level: 1, name: 'X-Light', color: '#F6D743' },
    { level: 2, name: 'Light',   color: '#FF5F5F' },
    { level: 3, name: 'Medium',  color: '#00C853' },
    { level: 4, name: 'Heavy',   color: '#2F80ED' },
    { level: 5, name: 'X-Heavy', color: '#3A3A3A' },
  ];

  const GROUPS = {
    legs: { name: 'Legs & glutes',              icon: '🦵' },
    push: { name: 'Chest, shoulders & triceps', icon: '🫸' },
    pull: { name: 'Back & biceps',              icon: '🫷' },
    core: { name: 'Core',                       icon: '🧱' },
    cardio: { name: 'Fat-burn (no band)',       icon: '⚡' },
  };

  // Every move works with a loop band (big "power" loop or mini loop).
  // anchor: 'pole' needs the loop round a sturdy pole, bed leg or door anchor.
  const EXERCISES = [
    // Legs & glutes
    { id: 'squat',         group: 'legs', name: 'Banded squat',        cue: 'Stand on the loop, other end over your shoulders. Sit back and down, knees out, stand tall.' },
    { id: 'rdl',           group: 'legs', name: 'Romanian deadlift',   cue: 'Stand on the loop, hold it at your thighs. Push hips back with a flat back, then stand and squeeze.' },
    { id: 'glute_bridge',  group: 'legs', name: 'Glute bridge',        cue: 'Mini loop just above the knees. Push knees out, drive hips up, pause at the top.' },
    { id: 'reverse_lunge', group: 'legs', name: 'Reverse lunge',       cue: 'Front foot on the loop, hands at shoulders. Step back, lower the back knee. Reps per leg.' },
    { id: 'lateral_walk',  group: 'legs', name: 'Lateral band walk',   cue: 'Mini loop above knees or round ankles. Half squat and step sideways. Steps each way.' },
    { id: 'kickback',      group: 'legs', name: 'Glute kickback',      cue: 'On all fours, loop round both feet. Push one heel back and up. Reps per leg.' },
    { id: 'clamshell',     group: 'legs', name: 'Clamshell',           cue: 'Lie on your side, mini loop above knees. Open the top knee, keep feet together. Reps per side.' },
    { id: 'good_morning',  group: 'legs', name: 'Good morning',        cue: 'Stand on the loop, other end behind your neck. Hinge at the hips, then stand up tall.' },

    // Push
    { id: 'band_pushup',   group: 'push', name: 'Banded push-up',      cue: 'Loop across your upper back, ends under your hands. Body straight. Knees down is fine.' },
    { id: 'chest_press',   group: 'push', name: 'Standing chest press',cue: 'Loop round your upper back, one end in each hand. Press straight out and squeeze.' },
    { id: 'overhead_press',group: 'push', name: 'Overhead press',      cue: 'Stand on the loop, hands at shoulders. Press up without arching your back.' },
    { id: 'lateral_raise', group: 'push', name: 'Lateral raise',       cue: 'Stand on the loop. Lift arms out to shoulder height with soft elbows.' },
    { id: 'triceps_ext',   group: 'push', name: 'Triceps extension',   cue: 'One hand holds the loop at your chest, the other pushes down to a straight arm. Reps per arm.' },

    // Pull
    { id: 'bent_row',      group: 'pull', name: 'Bent-over row',       cue: 'Stand on the loop, hinge forward with a flat back. Pull elbows back past your ribs.' },
    { id: 'seated_row',    group: 'pull', name: 'Seated row',          cue: 'Sit tall, loop round your feet. Pull to your belly and squeeze the shoulder blades.' },
    { id: 'pull_apart',    group: 'pull', name: 'Band pull-apart',     cue: 'Arms straight out at chest height. Pull the loop apart until it touches your chest.' },
    { id: 'face_pull',     group: 'pull', name: 'Face pull',           cue: 'Loop round a pole at head height. Pull to your forehead, elbows high and wide.', anchor: 'pole' },
    { id: 'lat_pulldown',  group: 'pull', name: 'Overhead pulldown',   cue: 'Arms up holding the loop wide. Pull it apart and down behind your head, elbows to ribs.' },
    { id: 'biceps_curl',   group: 'pull', name: 'Biceps curl',         cue: 'Stand on the loop, elbows pinned to your sides. Curl up, lower for 3 seconds.' },

    // Core
    { id: 'pallof_press',  group: 'core', name: 'Pallof press',        cue: 'Loop round a pole at chest height, stand side on. Press out and resist the twist. Reps per side.', anchor: 'pole' },
    { id: 'dead_bug',      group: 'core', name: 'Banded dead bug',     cue: 'Lie down, loop round both feet. Lower one leg slowly, back flat. Reps per side.' },
    { id: 'mountain_climber', group: 'core', name: 'Banded mountain climber', cue: 'Mini loop round both feet in a plank. Drive knees in one at a time. Reps per leg.' },
    { id: 'bicycle',       group: 'core', name: 'Banded bicycle',      cue: 'Mini loop round your feet, lying down. Pedal slowly, touch elbow to opposite knee.' },

    // More band variations
    { id: 'sumo_squat',    group: 'legs', name: 'Sumo band squat',     cue: 'Wide stance, toes out, standing on the loop. Sit straight down, knees over toes, stand and squeeze.' },
    { id: 'split_squat',   group: 'legs', name: 'Split squat',         cue: 'Front foot on the loop, back foot stays put. Drop the back knee straight down. Reps per leg.' },
    { id: 'side_leg_raise',group: 'legs', name: 'Standing side leg raise', cue: 'Mini loop round your ankles. Stand tall and lift one leg out to the side. Reps per leg.' },
    { id: 'donkey_kick',   group: 'legs', name: 'Donkey kick',         cue: 'On all fours, mini loop above the knees. Keep the knee bent and push the foot up to the ceiling. Reps per leg.' },
    { id: 'front_raise',   group: 'push', name: 'Front raise',         cue: 'Stand on the loop. Lift straight arms forward to shoulder height, lower slowly.' },
    { id: 'upright_row',   group: 'push', name: 'Upright row',         cue: 'Stand on the loop, hands close. Pull up to your chest, elbows high and out.' },
    { id: 'overhead_triceps', group: 'push', name: 'Overhead triceps press', cue: 'Loop under one foot, hands behind your head. Straighten your arms up, elbows pointing forward.' },
    { id: 'hammer_curl',   group: 'pull', name: 'Hammer curl',         cue: 'Stand on the loop, palms facing each other. Curl up, elbows still, lower slowly.' },
    { id: 'single_arm_row',group: 'pull', name: 'Single-arm row',      cue: 'Front foot on the loop, hinge forward, free hand on your knee. Row the elbow back past your ribs. Reps per arm.' },
    { id: 'woodchop',      group: 'core', name: 'Band woodchop',       cue: 'Loop round a pole up high, stand side on. Pull it down across your body to the opposite hip. Reps per side.', anchor: 'pole' },

    // Fat-burn: bodyweight moves for circuit days. No band.
    // Counted moves are logged in reps; holds and cardio are timed in seconds.
    // target = reps to aim for in one circuit interval: [new, returning, regular].
    { id: 'jumping_jack',  group: 'cardio', kind: 'bodyweight', unit: 'sec', name: 'Jumping jacks',    cue: 'Jump feet wide as your arms go overhead, then back. Stay light on your toes.' },
    { id: 'high_knees',    group: 'cardio', kind: 'bodyweight', unit: 'sec', name: 'High knees',       cue: 'Run on the spot, knees up to hip height, arms pumping.' },
    { id: 'butt_kicks',    group: 'cardio', kind: 'bodyweight', unit: 'sec', name: 'Butt kicks',       cue: 'Jog on the spot, kicking your heels up to your glutes.' },
    { id: 'mountain_climber_bw', group: 'cardio', kind: 'bodyweight', unit: 'sec', name: 'Mountain climbers', cue: 'High plank, drive knees to your chest one after the other, fast.' },
    { id: 'plank',         group: 'cardio', kind: 'bodyweight', unit: 'sec', name: 'Plank',            cue: 'Forearms down, body straight from head to heels. Squeeze your belly and glutes.' },
    { id: 'side_plank',    group: 'cardio', kind: 'bodyweight', unit: 'sec', name: 'Side plank',       cue: 'On one forearm, body in a straight line, hips up. Switch sides halfway.' },
    { id: 'wall_sit',      group: 'cardio', kind: 'bodyweight', unit: 'sec', name: 'Wall sit',         cue: 'Back flat on a wall, slide down until thighs are level with the floor. Hold.', prop: 'wall' },
    { id: 'pushup',        group: 'cardio', kind: 'bodyweight', target: [8, 10, 15],  name: 'Push-ups',        cue: 'Hands under shoulders, body straight, chest to the floor. Knees down is fine.' },
    { id: 'incline_pushup',group: 'cardio', kind: 'bodyweight', target: [10, 12, 16], name: 'Incline push-ups', cue: 'Hands on a bed, sofa or table edge, body straight. Easier than the floor.' },
    { id: 'wide_pushup',   group: 'cardio', kind: 'bodyweight', target: [8, 10, 14],  name: 'Wide push-ups',   cue: 'Hands wider than your shoulders. Works more chest. Knees down is fine.' },
    { id: 'diamond_pushup',group: 'cardio', kind: 'bodyweight', target: [5, 8, 12],   name: 'Diamond push-ups', cue: 'Hands close together under your chest, elbows brush your ribs. Works the triceps.' },
    { id: 'shoulder_tap',  group: 'cardio', kind: 'bodyweight', target: [16, 20, 28], name: 'Plank shoulder taps', cue: 'High plank, feet wide. Tap each shoulder with the opposite hand without rocking. Count both sides.' },
    { id: 'bw_squat',      group: 'cardio', kind: 'bodyweight', target: [15, 18, 22], name: 'Bodyweight squat', cue: 'Feet shoulder width, arms forward. Sit back and down, then stand tall.' },
    { id: 'bw_sumo_squat', group: 'cardio', kind: 'bodyweight', target: [15, 18, 22], name: 'Sumo squat',      cue: 'Wide stance, toes out, hands at your chest. Sit straight down, then stand and squeeze.' },
    { id: 'jump_squat',    group: 'cardio', kind: 'bodyweight', target: [8, 10, 14],  name: 'Jump squat',      cue: 'Squat down, then jump up. Land softly and go straight into the next one.' },
    { id: 'bw_lunge',      group: 'cardio', kind: 'bodyweight', target: [12, 16, 20], name: 'Alternating lunges', cue: 'Step back into a lunge, back knee close to the floor. Switch legs each rep. Count both legs.' },
    { id: 'lateral_lunge', group: 'cardio', kind: 'bodyweight', target: [10, 12, 16], name: 'Side lunges',     cue: 'Big step to the side, sit back into that hip, other leg straight. Push back. Count both sides.' },
    { id: 'calf_raise',    group: 'cardio', kind: 'bodyweight', target: [15, 20, 25], name: 'Calf raises',     cue: 'Stand tall, rise onto your toes, pause, lower slowly.' },
    { id: 'bw_glute_bridge', group: 'cardio', kind: 'bodyweight', target: [15, 18, 22], name: 'Glute bridge (no band)', cue: 'Lie on your back, feet flat. Drive hips up, squeeze, lower slowly.' },
    { id: 'star_jump',     group: 'cardio', kind: 'bodyweight', target: [8, 10, 14],  name: 'Star jumps',      cue: 'Crouch a little, then jump up spreading arms and legs into a star. Land soft with knees bent.' },
    { id: 'burpee',        group: 'cardio', kind: 'bodyweight', target: [5, 7, 10],   name: 'Burpees',         cue: 'Squat, hands down, jump feet back to a plank, jump them in, jump up. Step back instead of jumping if needed.' },
    { id: 'skater',        group: 'cardio', kind: 'bodyweight', target: [16, 20, 24], name: 'Skater jumps',    cue: 'Leap sideways onto one foot, swing the other leg behind, then leap back. Count both sides.' },
    { id: 'russian_twist', group: 'cardio', kind: 'bodyweight', target: [16, 20, 30], name: 'Russian twists',  cue: 'Sit with knees bent, lean back a little. Turn your hands to one hip, then the other. Count both sides.' },
    { id: 'bicycle_crunch',group: 'cardio', kind: 'bodyweight', target: [16, 20, 30], name: 'Bicycle crunches', cue: 'On your back, hands by your ears. Elbow to the opposite knee, switch. Count both sides.' },
    { id: 'superman',      group: 'cardio', kind: 'bodyweight', target: [10, 12, 15], name: 'Superman',        cue: 'Lie face down. Lift arms, chest and legs off the floor, hold a second, lower.' },
  ];

  // Ready-made routines.
  const ROUTINES = [
    { id: 'full_a', name: 'Full body A',       icon: '💪', minutes: 25, desc: 'Squat, push, pull and core.',
      exercises: ['squat', 'band_pushup', 'bent_row', 'overhead_press', 'glute_bridge', 'dead_bug'] },
    { id: 'full_b', name: 'Full body B',       icon: '🔥', minutes: 25, desc: 'Hinge, press, pull and arms.',
      exercises: ['rdl', 'chest_press', 'seated_row', 'reverse_lunge', 'biceps_curl', 'triceps_ext', 'bicycle'] },
    { id: 'full_c', name: 'Full body C',       icon: '🌟', minutes: 30, desc: 'New variations: sumo squats, upright rows, single-arm rows.',
      exercises: ['sumo_squat', 'upright_row', 'single_arm_row', 'split_squat', 'hammer_curl', 'overhead_triceps', 'donkey_kick', 'side_leg_raise'] },
    { id: 'upper',  name: 'Upper body',        icon: '🫸', minutes: 25, desc: 'Chest, back, shoulders and arms.',
      exercises: ['band_pushup', 'bent_row', 'overhead_press', 'pull_apart', 'lateral_raise', 'biceps_curl', 'triceps_ext'] },
    { id: 'lower',  name: 'Lower body & core', icon: '🦵', minutes: 25, desc: 'Legs, glutes and a strong middle.',
      exercises: ['squat', 'rdl', 'reverse_lunge', 'lateral_walk', 'glute_bridge', 'mountain_climber'] },
    { id: 'circuit_a', name: 'Fat-burn circuit A', icon: '⚡', minutes: 20, type: 'circuit', desc: 'No band. Classic moves, timed rounds.',
      exercises: ['jumping_jack', 'bw_squat', 'pushup', 'mountain_climber_bw', 'bw_lunge', 'plank', 'bicycle_crunch'] },
    { id: 'circuit_b', name: 'Fat-burn circuit B', icon: '🏃', minutes: 20, type: 'circuit', desc: 'No band. Harder moves, same timed rounds.',
      exercises: ['high_knees', 'jump_squat', 'burpee', 'skater', 'side_plank', 'wide_pushup'] },
    { id: 'circuit_c', name: 'Fat-burn circuit C', icon: '🌀', minutes: 25, type: 'circuit', desc: 'No band. Legs, core and push-up variations.',
      exercises: ['butt_kicks', 'bw_sumo_squat', 'incline_pushup', 'lateral_lunge', 'russian_twist', 'star_jump', 'bw_glute_bridge', 'wall_sit'] },
    { id: 'quick',  name: 'Quick 10',          icon: '⚡', minutes: 10, desc: 'Short on time? Four moves, two rounds.', sets: 2,
      exercises: ['squat', 'band_pushup', 'pull_apart', 'glute_bridge'] },
  ];

  // Coach profile choices.
  const GOALS = {
    strength: { name: 'Build strength', icon: '🏋️', reps: [8, 12],  rest: 75, desc: 'Heavier bands, fewer reps.' },
    tone:     { name: 'Tone up & lose fat', icon: '🔥', reps: [12, 15], rest: 45, desc: 'Moderate bands, more reps, short rests.' },
    active:   { name: 'Stay fit & mobile', icon: '🌿', reps: [10, 15], rest: 60, desc: 'Steady sessions that keep you moving.' },
  };

  const LEVELS = {
    new:       { name: 'New to bands',       sets: 2, desc: 'Start light, learn the moves.' },
    returning: { name: 'Getting back into it', sets: 2, desc: 'Ease back in, build up over a few weeks.' },
    regular:   { name: 'Already training',   sets: 3, desc: 'Full sessions from day one.' },
  };

  // Circuit timing by level: seconds of work, seconds of rest, rounds.
  const CIRCUIT = {
    new:       { work: 30, rest: 30, rounds: 2, roundRest: 60 },
    returning: { work: 35, rest: 25, rounds: 3, roundRest: 60 },
    regular:   { work: 40, rest: 20, rounds: 3, roundRest: 60 },
  };

  const FEELS = {
    easy:  { icon: '😌', name: 'Easy' },
    good:  { icon: '💪', name: 'Good' },
    tough: { icon: '🥵', name: 'Tough' },
  };

  const AWAY_REASONS = {
    travel: { icon: '✈️', name: 'Out of town' },
    sick:   { icon: '🤒', name: 'Unwell' },
    rest:   { icon: '🛌', name: 'Planned break' },
  };

  const MILESTONES = [1, 5, 10, 25, 50, 75, 100, 150, 200, 300, 500];

  // Coach messages. 'supportive' is the default; 'toughLove' only when picked.
  const MESSAGES = {
    supportive: {
      fresh:     ['Your first band session is the hardest one. Ten minutes counts. 🌱', 'Grab your loop band. Today is day one.'],
      planned:   ['Today is a training day. {routine} is ready for you.', 'Bands out, {name}. {routine} today, about {minutes} minutes.'],
      doneToday: ['Workout done today. Rest and recover well. ✅', 'Done for today. This is how habits get built.'],
      rest:      ['Rest day. Muscles grow while you recover. 😌', 'No session planned today. A walk or a stretch is a nice bonus.'],
      away:      ['You marked today as away. Your streak is paused, not broken. ✈️', 'Away today. Enjoy it, your progress is safe.'],
      goalHit:   ['Weekly goal reached. Anything extra is a bonus. 🎯', 'Goal done for the week. Proud of this one.'],
      catchup:   ['{left} more to hit this week\'s goal. Today is a good day for one.', 'You can still make this week. {left} to go.'],
      gap:       ['It\'s been {days} days. A Quick 10 keeps the habit alive.', 'No guilt, just start small today. Even 10 minutes resets things.'],
      finished:  ['Nice work. That\'s {count} workouts logged. 💪', 'Session saved. Every one of these adds up.'],
      tomorrow:  ['Put your band out tonight and the hard part is done. 💪', 'Sleep well, {name}. Tomorrow\'s session is ready for you.', 'One more step for your streak tomorrow. You\'ve got this.'],
    },
    toughLove: {
      fresh:     ['The band is sitting there. Pick it up. Day one starts now.', 'No more "tomorrow". 10 minutes. Go.'],
      planned:   ['Training day. {routine}. No negotiating.', '{name}, {routine} is on the plan. Get it done.'],
      doneToday: ['Done today. Don\'t get comfy, same again next time.', 'Box ticked. Recover and come back stronger.'],
      rest:      ['Rest day. Earned it? Then rest properly.', 'Recovery day. Sleep, eat, come back hungry.'],
      away:      ['Away today. Streak paused. Back to work when you\'re home.', 'Marked away. Enjoy it, then no excuses.'],
      goalHit:   ['Goal hit. Want to see what one more looks like?', 'Weekly goal done. Champions do one more.'],
      catchup:   ['{left} short this week. Today fixes that.', '{left} to go. The week isn\'t over. Move.'],
      gap:       ['{days} days off. That\'s enough rest.', '{days} days. Excuses don\'t build muscle. Today.'],
      finished:  ['Logged. That\'s {count}. Keep stacking.', 'Good. Now do it again next session.'],
      tomorrow:  ['Tomorrow is decided. Just show up.', 'Plan\'s set, {name}. No thinking tomorrow, just doing.', 'Band out tonight. No excuses in the morning.'],
    },
  };

  function getExercise(id) { return EXERCISES.find(e => e.id === id) || null; }
  function getRoutine(id)  { return ROUTINES.find(r => r.id === id) || null; }
  function isTimed(id)     { const e = getExercise(id); return !!(e && e.unit === 'sec'); }
  function isBodyweight(id){ const e = getExercise(id); return !!(e && e.kind === 'bodyweight'); }
  function unitOf(id)      { return isTimed(id) ? 'sec' : 'reps'; }
  // Which muscles a move mainly works. Band moves use their group;
  // no-band moves are mapped here so tomorrow's plan can avoid them.
  const WORKS = {
    pushup: 'push', incline_pushup: 'push', wide_pushup: 'push', diamond_pushup: 'push',
    bw_squat: 'legs', bw_sumo_squat: 'legs', jump_squat: 'legs', bw_lunge: 'legs', lateral_lunge: 'legs',
    calf_raise: 'legs', bw_glute_bridge: 'legs', skater: 'legs', wall_sit: 'legs',
    superman: 'pull', plank: 'core', side_plank: 'core', shoulder_tap: 'core', russian_twist: 'core',
    bicycle_crunch: 'core', star_jump: 'legs', mountain_climber_bw: 'core',
  };
  function muscleOf(id) { if (WORKS[id]) return WORKS[id]; const e = getExercise(id); return e ? e.group : 'cardio'; }
  // Reps to aim for in one circuit interval, by level.
  function targetReps(id, level) {
    const e = getExercise(id);
    if (!e || !e.target) return null;
    const i = level === 'new' ? 0 : level === 'regular' ? 2 : 1;
    return e.target[i];
  }
  function circuitFor(level) { return CIRCUIT[level] || CIRCUIT.returning; }
  function getBand(level)  { return BANDS.find(b => b.level === Number(level)) || BANDS[2]; }

  function message(style, kind, vars, rand) {
    const set  = MESSAGES[style === 'toughLove' ? 'toughLove' : 'supportive'];
    const list = set[kind] || set.fresh;
    const r    = typeof rand === 'number' ? rand : Math.random();
    let text   = list[Math.floor(r * list.length) % list.length];
    Object.entries(vars || {}).forEach(([k, v]) => { text = text.split('{' + k + '}').join(String(v)); });
    return text;
  }

  const WorkoutData = { BANDS, GROUPS, EXERCISES, ROUTINES, GOALS, LEVELS, FEELS, AWAY_REASONS, MILESTONES, MESSAGES, CIRCUIT,
                        getExercise, getRoutine, getBand, message, isTimed, isBodyweight, unitOf, targetReps, muscleOf, circuitFor };

  if (typeof module !== 'undefined' && module.exports) module.exports = WorkoutData;
  else root.WorkoutData = WorkoutData;
})(typeof window !== 'undefined' ? window : globalThis);
