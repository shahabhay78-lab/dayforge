/* ============================================
   workout-data.js — Exercise library (bands, gym weights and
   no-equipment HIIT and core), routines, band levels, coach
   profiles and motivation copy.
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
    cardio: { name: 'Fat-burn (no equipment)',  icon: '⚡' },
  };

  // Three styles of training. Every exercise and routine belongs to one.
  const STYLES = {
    band: { name: 'Bands',           icon: '🟢', desc: 'Resistance loop bands at home.' },
    gym:  { name: 'Gym & dumbbells', icon: '🏋️', desc: 'Dumbbells, barbell, cables and machines.' },
    hiit: { name: 'HIIT & core',     icon: '⚡', desc: 'No equipment. Rounds at your own pace, good when short on time.' },
    cardio: { name: 'Cardio',        icon: '🫀', desc: 'Steady cardio in minutes: walks, runs, cycling, or gym machines like the treadmill.' },
  };

  // Muscles, for browsing variations and swapping one move for another.
  const MUSCLES = {
    chest:     { name: 'Chest',      icon: '🫁' },
    back:      { name: 'Back',       icon: '🔙' },
    shoulders: { name: 'Shoulders',  icon: '🤷' },
    biceps:    { name: 'Biceps',     icon: '💪' },
    triceps:   { name: 'Triceps',    icon: '🦾' },
    legs:      { name: 'Legs',       icon: '🦵' },
    glutes:    { name: 'Glutes',     icon: '🍑' },
    core:      { name: 'Core & abs', icon: '🧱' },
    cardio:    { name: 'Cardio',     icon: '⚡' },
  };

  const EQUIP = {
    dumbbell: 'Dumbbells', barbell: 'Barbell', cable: 'Cable machine', machine: 'Machine',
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
    { id: 'band_fly',      group: 'push', muscle: 'chest', name: 'Band chest fly',      cue: 'Loop round a pole at chest height, back to it. Arms wide with soft elbows, hug them together in front.', anchor: 'pole' },
    { id: 'band_incline_press', group: 'push', muscle: 'chest', name: 'Incline band press', cue: 'Loop round your upper back, one end in each hand. Press up and forward at 45 degrees for the upper chest.' },
    { id: 'band_kickback', group: 'push', muscle: 'triceps', name: 'Band triceps kickback', cue: 'Stand on the loop, hinge forward, upper arm by your side. Straighten the elbow back and squeeze. Reps per arm.' },
    { id: 'band_conc_curl',group: 'pull', muscle: 'biceps', name: 'Band concentration curl', cue: 'Sit, loop under one foot, elbow on your inner thigh. Curl up slowly and squeeze. Reps per arm.' },

    // Fat-burn: bodyweight moves for circuit days. No band.
    // Counted moves (cardio too) are logged in reps; holds like planks in seconds.
    // target = reps to aim for each round, hold = seconds to aim for: [new, returning, regular].
    { id: 'jumping_jack',  group: 'cardio', kind: 'bodyweight', target: [20, 30, 40], name: 'Jumping jacks',    cue: 'Jump feet wide as your arms go overhead, then back. Stay light on your toes.' },
    { id: 'high_knees',    group: 'cardio', kind: 'bodyweight', target: [20, 30, 40], name: 'High knees',       cue: 'Run on the spot, knees up to hip height, arms pumping. Count both legs.' },
    { id: 'butt_kicks',    group: 'cardio', kind: 'bodyweight', target: [20, 30, 40], name: 'Butt kicks',       cue: 'Jog on the spot, kicking your heels up to your glutes. Count both legs.' },
    { id: 'mountain_climber_bw', group: 'cardio', kind: 'bodyweight', target: [16, 24, 30], name: 'Mountain climbers', cue: 'High plank, drive knees to your chest one after the other, fast. Count both legs.' },
    { id: 'plank',         group: 'cardio', kind: 'bodyweight', unit: 'sec', hold: [20, 30, 45], name: 'Plank',            cue: 'Forearms down, body straight from head to heels. Squeeze your belly and glutes.' },
    { id: 'side_plank',    group: 'cardio', kind: 'bodyweight', unit: 'sec', hold: [15, 20, 30], name: 'Side plank',       cue: 'On one forearm, body in a straight line, hips up. Hold, then do the other side. Log one side.' },
    { id: 'wall_sit',      group: 'cardio', kind: 'bodyweight', unit: 'sec', hold: [20, 30, 45], name: 'Wall sit',         cue: 'Back flat on a wall, slide down until thighs are level with the floor. Hold.', prop: 'wall' },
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
    { id: 'step_jack',     group: 'cardio', kind: 'bodyweight', target: [16, 24, 30], name: 'Step-out jacks',  cue: 'No jumping. Step one foot out as your arms go up, step back in, then the other side. Count each step.' },
    { id: 'power_march',   group: 'cardio', kind: 'bodyweight', target: [30, 40, 50], name: 'Power march',     cue: 'March on the spot at a brisk pace, knees up, arms pumping. No jumping. Count each step.' },
    { id: 'skater',        group: 'cardio', kind: 'bodyweight', target: [16, 20, 24], name: 'Skater jumps',    cue: 'Leap sideways onto one foot, swing the other leg behind, then leap back. Count both sides.' },
    { id: 'russian_twist', group: 'cardio', kind: 'bodyweight', target: [16, 20, 30], name: 'Russian twists',  cue: 'Sit with knees bent, lean back a little. Turn your hands to one hip, then the other. Count both sides.' },
    { id: 'bicycle_crunch',group: 'cardio', kind: 'bodyweight', target: [16, 20, 30], name: 'Bicycle crunches', cue: 'On your back, hands by your ears. Elbow to the opposite knee, switch. Count both sides.' },
    { id: 'superman',      group: 'cardio', kind: 'bodyweight', target: [10, 12, 15], name: 'Superman',        cue: 'Lie face down. Lift arms, chest and legs off the floor, hold a second, lower.' },

    // More no-equipment moves: core, shoulders and triceps.
    { id: 'crunch',        group: 'cardio', kind: 'bodyweight', target: [15, 20, 25], name: 'Crunches',        cue: 'On your back, knees bent, hands by your ears. Curl your shoulders up, pause, lower slowly.' },
    { id: 'leg_raise',     group: 'cardio', kind: 'bodyweight', target: [10, 12, 15], name: 'Lying leg raises', cue: 'On your back, hands under your hips. Lift straight legs to vertical, lower slowly without touching the floor.' },
    { id: 'reverse_crunch',group: 'cardio', kind: 'bodyweight', target: [10, 14, 18], name: 'Reverse crunches', cue: 'On your back, knees bent up. Roll your hips off the floor towards your chest, lower with control.' },
    { id: 'heel_tap',      group: 'cardio', kind: 'bodyweight', target: [16, 20, 30], name: 'Heel taps',       cue: 'On your back, knees bent, shoulders lifted. Reach side to side to tap each heel. Count both sides.' },
    { id: 'flutter_kick',  group: 'cardio', kind: 'bodyweight', target: [20, 30, 40], name: 'Flutter kicks',  cue: 'On your back, legs straight and just off the floor. Kick small and fast, lower back pressed down. Count both legs.' },
    { id: 'hollow_hold',   group: 'cardio', kind: 'bodyweight', unit: 'sec', hold: [15, 20, 30], name: 'Hollow hold',    cue: 'On your back, arms overhead. Lift shoulders and legs a little, press your lower back down. Hold.' },
    { id: 'plank_jack',    group: 'cardio', kind: 'bodyweight', target: [10, 15, 20], name: 'Plank jacks',    cue: 'High plank. Jump your feet wide and back together, hips steady.' },
    { id: 'pike_pushup',   group: 'cardio', kind: 'bodyweight', target: [6, 8, 12],   name: 'Pike push-ups',   cue: 'Hips high in an upside-down V. Bend the elbows to bring your head towards the floor, push back up. Works the shoulders.' },
    { id: 'chair_dip',     group: 'cardio', kind: 'bodyweight', target: [8, 10, 15],  name: 'Chair dips',       cue: 'Hands on the edge of a sturdy chair or bed behind you. Bend the elbows to lower, push back up. Works the triceps.', prop: 'box' },

    // Gym and dumbbell moves. Logged as reps and kilograms.
    // Chest
    { id: 'db_bench_press',  group: 'push', muscle: 'chest', kind: 'weights', equip: 'dumbbell', name: 'Dumbbell bench press',  cue: 'Lie on a flat bench, dumbbells over your chest. Lower them to the sides of your chest, press back up.' },
    { id: 'db_incline_press',group: 'push', muscle: 'chest', kind: 'weights', equip: 'dumbbell', name: 'Incline dumbbell press', cue: 'Bench at about 30 degrees. Lower the dumbbells to your upper chest, press up and together.' },
    { id: 'db_fly',          group: 'push', muscle: 'chest', kind: 'weights', equip: 'dumbbell', name: 'Dumbbell fly',          cue: 'Lie on a flat bench, arms up with a soft bend. Open wide until you feel a chest stretch, then hug back up.' },
    { id: 'bb_bench_press',  group: 'push', muscle: 'chest', kind: 'weights', equip: 'barbell',  name: 'Barbell bench press',   cue: 'Eyes under the bar. Lower it to mid chest, press up. Use a spotter or safety bars when it gets heavy.' },
    { id: 'cable_fly',       group: 'push', muscle: 'chest', kind: 'weights', equip: 'cable',    name: 'Cable crossover',       cue: 'Cables set high, one step forward. Bring your hands together in front of your hips and squeeze the chest.' },
    { id: 'machine_chest_press', group: 'push', muscle: 'chest', kind: 'weights', equip: 'machine', name: 'Machine chest press', cue: 'Handles at mid chest. Press out without locking the elbows, return slowly.' },
    // Shoulders
    { id: 'db_shoulder_press', group: 'push', muscle: 'shoulders', kind: 'weights', equip: 'dumbbell', name: 'Dumbbell shoulder press', cue: 'Seated or standing, dumbbells at shoulder height. Press overhead without arching your back.' },
    { id: 'arnold_press',      group: 'push', muscle: 'shoulders', kind: 'weights', equip: 'dumbbell', name: 'Arnold press',           cue: 'Start with palms facing you at chin height. Turn the palms out as you press overhead.' },
    { id: 'db_lateral_raise',  group: 'push', muscle: 'shoulders', kind: 'weights', equip: 'dumbbell', name: 'Dumbbell lateral raise', cue: 'Light dumbbells at your sides. Raise out to shoulder height with soft elbows, lower slowly.' },
    { id: 'db_front_raise',    group: 'push', muscle: 'shoulders', kind: 'weights', equip: 'dumbbell', name: 'Dumbbell front raise',   cue: 'Dumbbells in front of your thighs. Lift straight arms to shoulder height, lower slowly.' },
    { id: 'db_rear_fly',       group: 'pull', muscle: 'shoulders', kind: 'weights', equip: 'dumbbell', name: 'Rear delt fly',          cue: 'Hinge forward with a flat back. Raise the dumbbells out to the sides and squeeze your upper back.' },
    // Triceps
    { id: 'db_overhead_ext', group: 'push', muscle: 'triceps', kind: 'weights', equip: 'dumbbell', name: 'Overhead dumbbell extension', cue: 'Hold one dumbbell overhead with both hands. Lower it behind your head, elbows up, then straighten.' },
    { id: 'db_kickback',     group: 'push', muscle: 'triceps', kind: 'weights', equip: 'dumbbell', name: 'Dumbbell kickback',      cue: 'Hinge forward, upper arm by your side. Straighten the elbow back, squeeze, return. Reps per arm.' },
    { id: 'skull_crusher',   group: 'push', muscle: 'triceps', kind: 'weights', equip: 'dumbbell', name: 'Lying triceps extension', cue: 'Lie on a bench, dumbbells up. Bend only the elbows to lower them beside your head, then straighten.' },
    { id: 'close_grip_press',group: 'push', muscle: 'triceps', kind: 'weights', equip: 'dumbbell', name: 'Close-grip dumbbell press', cue: 'Lie on a bench, dumbbells touching, palms facing. Lower to your chest and press up with elbows tucked.' },
    { id: 'cable_pushdown',  group: 'push', muscle: 'triceps', kind: 'weights', equip: 'cable',    name: 'Cable triceps pushdown', cue: 'Rope or bar on a high cable. Elbows pinned to your sides, push down to straight arms.' },
    // Back
    { id: 'db_row',         group: 'pull', muscle: 'back', kind: 'weights', equip: 'dumbbell', name: 'One-arm dumbbell row', cue: 'One knee and hand on a bench, back flat. Row the dumbbell to your hip, lower slowly. Reps per arm.' },
    { id: 'bb_row',         group: 'pull', muscle: 'back', kind: 'weights', equip: 'barbell',  name: 'Barbell row',          cue: 'Hinge to about 45 degrees with a flat back. Pull the bar to your belly button, lower with control.' },
    { id: 'lat_pulldown_m', group: 'pull', muscle: 'back', kind: 'weights', equip: 'machine',  name: 'Lat pulldown',         cue: 'Wide grip, chest up. Pull the bar to your upper chest, elbows down and back.' },
    { id: 'cable_row',      group: 'pull', muscle: 'back', kind: 'weights', equip: 'cable',    name: 'Seated cable row',     cue: 'Sit tall with a slight lean. Pull the handle to your belly and squeeze the shoulder blades.' },
    { id: 'db_pullover',    group: 'pull', muscle: 'back', kind: 'weights', equip: 'dumbbell', name: 'Dumbbell pullover',    cue: 'Lie on a bench holding one dumbbell over your chest. Lower it back over your head, then pull it back up.' },
    // Biceps
    { id: 'db_curl',            group: 'pull', muscle: 'biceps', kind: 'weights', equip: 'dumbbell', name: 'Dumbbell curl',         cue: 'Elbows by your sides, palms up. Curl, squeeze, lower for 3 seconds.' },
    { id: 'db_hammer_curl',     group: 'pull', muscle: 'biceps', kind: 'weights', equip: 'dumbbell', name: 'Dumbbell hammer curl',  cue: 'Palms facing each other. Curl up without swinging, lower slowly.' },
    { id: 'concentration_curl', group: 'pull', muscle: 'biceps', kind: 'weights', equip: 'dumbbell', name: 'Concentration curl',    cue: 'Sit, elbow against your inner thigh. Curl the dumbbell up, squeeze, lower. Reps per arm.' },
    { id: 'incline_curl',       group: 'pull', muscle: 'biceps', kind: 'weights', equip: 'dumbbell', name: 'Incline dumbbell curl', cue: 'Lie back on an incline bench, arms hanging straight. Curl up without moving the elbows.' },
    { id: 'bb_curl',            group: 'pull', muscle: 'biceps', kind: 'weights', equip: 'barbell',  name: 'Barbell curl',          cue: 'Shoulder-width grip, elbows by your sides. Curl the bar up, lower slowly, no swinging.' },
    // Legs & glutes
    { id: 'goblet_squat',    group: 'legs', muscle: 'legs',   kind: 'weights', equip: 'dumbbell', name: 'Goblet squat',          cue: 'Hold one dumbbell at your chest. Squat down between your knees, chest up, then stand tall.' },
    { id: 'bb_squat',        group: 'legs', muscle: 'legs',   kind: 'weights', equip: 'barbell',  name: 'Barbell back squat',    cue: 'Bar on your upper back. Sit back and down to at least parallel, drive up through your heels.' },
    { id: 'db_lunge',        group: 'legs', muscle: 'legs',   kind: 'weights', equip: 'dumbbell', name: 'Dumbbell lunge',        cue: 'Dumbbells at your sides. Step forward, lower the back knee, push back. Reps per leg.' },
    { id: 'bulgarian_split', group: 'legs', muscle: 'legs',   kind: 'weights', equip: 'dumbbell', name: 'Bulgarian split squat', cue: 'Back foot on a bench, dumbbells at your sides. Lower straight down on the front leg. Reps per leg.' },
    { id: 'db_rdl',          group: 'legs', muscle: 'legs',   kind: 'weights', equip: 'dumbbell', name: 'Dumbbell Romanian deadlift', cue: 'Soft knees, push hips back and slide the dumbbells down your thighs. Stand and squeeze.' },
    { id: 'leg_press',       group: 'legs', muscle: 'legs',   kind: 'weights', equip: 'machine',  name: 'Leg press',             cue: 'Feet shoulder width on the platform. Lower until knees reach 90 degrees, press without locking out.' },
    { id: 'db_step_up',      group: 'legs', muscle: 'legs',   kind: 'weights', equip: 'dumbbell', name: 'Dumbbell step-up',      cue: 'Step onto a bench or box, drive through the top foot, step down slowly. Reps per leg.' },
    { id: 'db_calf_raise',   group: 'legs', muscle: 'legs',   kind: 'weights', equip: 'dumbbell', name: 'Dumbbell calf raise',   cue: 'Dumbbells at your sides. Rise onto your toes, pause, lower slowly.' },
    { id: 'hip_thrust',      group: 'legs', muscle: 'glutes', kind: 'weights', equip: 'barbell',  name: 'Hip thrust',            cue: 'Upper back on a bench, weight across your hips. Drive your hips up until flat, squeeze the glutes.', prop: 'box' },
    // Cardio, logged in minutes. `where` says gym machine or home/outdoors;
    // `impact` high means running or jumping (swapped out for joint care).
    { id: 'treadmill_walk', group: 'cardio', muscle: 'cardio', kind: 'cardio', unit: 'min', where: 'gym',  name: 'Incline treadmill walk', cue: 'Set an incline of 6 to 12 and a pace you can talk at. Don\'t hold the rails.' },
    { id: 'treadmill_run',  group: 'cardio', muscle: 'cardio', kind: 'cardio', unit: 'min', where: 'gym',  impact: 'high', name: 'Treadmill jog or run', cue: 'Warm up walking for 2 minutes, then jog at a pace you can keep. Slow down if you can\'t speak in short sentences.' },
    { id: 'bike',           group: 'cardio', muscle: 'cardio', kind: 'cardio', unit: 'min', where: 'gym',  name: 'Stationary bike', cue: 'Seat at hip height, a slight bend in the knee at the bottom. Steady pace, add resistance as you go.' },
    { id: 'cross_trainer',  group: 'cardio', muscle: 'cardio', kind: 'cardio', unit: 'min', where: 'gym',  name: 'Cross-trainer', cue: 'Stand tall, push and pull the handles, keep the whole foot on the pedals. Easy on the knees.' },
    { id: 'rower',          group: 'cardio', muscle: 'cardio', kind: 'cardio', unit: 'min', where: 'gym',  name: 'Rowing machine', cue: 'Push with the legs first, then lean back a little and pull to your ribs. Return arms, body, then legs.' },
    { id: 'stair_climber',  group: 'cardio', muscle: 'cardio', kind: 'cardio', unit: 'min', where: 'gym',  name: 'Stair climber', cue: 'Upright, light touch on the rails, full steps. Pick a speed you can hold.' },
    { id: 'brisk_walk',     group: 'cardio', muscle: 'cardio', kind: 'cardio', unit: 'min', where: 'home', name: 'Brisk walk', cue: 'Walk fast enough to breathe harder but still talk. Swing your arms.' },
    { id: 'jog',            group: 'cardio', muscle: 'cardio', kind: 'cardio', unit: 'min', where: 'home', impact: 'high', name: 'Jog or run', cue: 'Short, light steps at a pace you can keep. Walk a minute whenever you need to.' },
    { id: 'cycling',        group: 'cardio', muscle: 'cardio', kind: 'cardio', unit: 'min', where: 'home', name: 'Cycling', cue: 'Outdoors or an exercise bike at home. Steady pace, a little out of breath.' },
    { id: 'skipping',       group: 'cardio', muscle: 'cardio', kind: 'cardio', unit: 'min', where: 'home', impact: 'high', name: 'Skipping rope', cue: 'Small hops on the balls of your feet, wrists turn the rope. Rest 30 seconds whenever you trip.' },
    { id: 'stair_climb',    group: 'cardio', muscle: 'cardio', kind: 'cardio', unit: 'min', where: 'home', name: 'Stair climbing', cue: 'Walk up the stairs steadily, use the rail to come down. Every step counts.' },
    { id: 'home_march',     group: 'cardio', muscle: 'cardio', kind: 'cardio', unit: 'min', where: 'home', name: 'Marching in place', cue: 'Knees up, arms pumping, at a pace that gets you breathing harder. Good indoors or in the rain.' },
  ];

  // ---- Gym library: single exercises to pick from (machines, cables,
  // barbells, dumbbells). [id, muscle, equipment, name, how-to, pattern]
  const GYM_MORE = [
    // Chest
    ['incline_bb_press', 'chest', 'barbell', 'Incline barbell bench press', 'Bench at about 30 degrees. Lower the bar to your upper chest, press back up over your shoulders.', 'chest_press'],
    ['decline_bench_press', 'chest', 'barbell', 'Decline bench press', 'Feet hooked on a decline bench. Lower the bar to your lower chest, press back up.', 'chest_press'],
    ['smith_bench_press', 'chest', 'smith', 'Smith machine bench press', 'Bench under the bar so it lowers to mid-chest. Unhook, lower with control, press up.', 'chest_press'],
    ['smith_incline_press', 'chest', 'smith', 'Smith machine incline press', 'Incline bench under the bar so it lowers to your upper chest. Lower slowly, press up.', 'chest_press'],
    ['incline_machine_press', 'chest', 'machine', 'Incline machine chest press', 'Handles at upper-chest height. Press forward and up, then let them come back slowly.', 'chest_press'],
    ['pec_deck', 'chest', 'machine', 'Pec deck (machine fly)', 'Elbows soft, arms out wide. Bring the pads together in front of your chest, open back slowly.', 'fly'],
    ['incline_db_fly', 'chest', 'dumbbell', 'Incline dumbbell fly', 'On an incline bench, arms over your chest, elbows soft. Open wide until you feel a stretch, bring them back.', 'fly'],
    ['low_cable_fly', 'chest', 'cable', 'Low-to-high cable fly', 'Pulleys low. Sweep the handles up and together to chest height, lower with control.', 'fly'],
    ['high_cable_fly', 'chest', 'cable', 'High-to-low cable crossover', 'Pulleys high. Lean slightly forward and sweep the handles down and together in front of your hips.', 'fly'],
    ['assisted_dip', 'chest', 'machine', 'Assisted dip (machine)', 'Knees on the pad, lean a little forward. Lower until your elbows are at 90 degrees, press back up.', 'dip'],
    // Shoulders
    ['bb_overhead_press', 'shoulders', 'barbell', 'Barbell overhead press', 'Stand tall, bar at your collarbones. Press straight up past your face, lock out overhead.', 'shoulder_press'],
    ['seated_db_press', 'shoulders', 'dumbbell', 'Seated dumbbell shoulder press', 'Back against an upright bench. Press the dumbbells from shoulder height to overhead.', 'shoulder_press'],
    ['machine_shoulder_press', 'shoulders', 'machine', 'Machine shoulder press', 'Handles at shoulder height. Press up until your arms are almost straight, lower slowly.', 'shoulder_press'],
    ['smith_shoulder_press', 'shoulders', 'smith', 'Smith machine shoulder press', 'Seated under the bar. Lower it to chin height, press back up.', 'shoulder_press'],
    ['cable_lateral_raise', 'shoulders', 'cable', 'Cable lateral raise', 'Pulley low, handle in the far hand. Raise your arm out to the side to shoulder height. Reps per side.', 'raise'],
    ['machine_lateral_raise', 'shoulders', 'machine', 'Machine lateral raise', 'Pads on the outside of your arms. Raise out to the sides to shoulder height, lower slowly.', 'raise'],
    ['cable_face_pull', 'shoulders', 'cable', 'Rope face pull (cable)', 'Rope at face height. Pull it towards your eyes, elbows high and wide, squeeze the back of your shoulders.', 'rear'],
    ['reverse_pec_deck', 'shoulders', 'machine', 'Reverse pec deck', 'Face the machine, arms straight in front. Open them out wide, squeeze the back of your shoulders.', 'rear'],
    ['db_upright_row', 'shoulders', 'dumbbell', 'Dumbbell upright row', 'Dumbbells in front of your thighs. Pull them up to chest height, elbows leading.', 'upright'],
    // Triceps
    ['rope_pushdown', 'triceps', 'cable', 'Rope triceps pushdown', 'Elbows pinned to your sides. Push the rope down and pull the ends apart at the bottom.', 'triceps'],
    ['overhead_cable_ext', 'triceps', 'cable', 'Overhead cable triceps extension', 'Face away from a low or mid pulley, rope behind your head. Straighten your arms overhead.', 'triceps'],
    ['single_arm_pushdown', 'triceps', 'cable', 'Single-arm cable pushdown', 'One handle, elbow at your side. Push down until your arm is straight. Reps per side.', 'triceps'],
    ['ez_skull_crusher', 'triceps', 'barbell', 'EZ-bar skull crusher', 'Lying on a bench, bar over your chest. Bend at the elbows to lower it to your forehead, straighten back up.', 'triceps'],
    ['machine_dip', 'triceps', 'machine', 'Seated dip machine', 'Sit tall, hands on the handles. Push down until your arms are straight, come back up slowly.', 'triceps'],
    // Back
    ['rope_pulldown', 'back', 'cable', 'Seated rope pulldown', 'Sit at the pulldown with a rope. Pull it down to your upper chest, elbows to your sides, then let it up slowly.', 'pulldown'],
    ['cable_row_rope', 'back', 'cable', 'Seated cable row (rope)', 'Sit tall with a rope on the low pulley. Pull to your belly, ends apart, squeeze your shoulder blades.', 'row'],
    ['wide_grip_pulldown', 'back', 'cable', 'Wide-grip lat pulldown', 'Hands wide on the bar. Pull it down to your upper chest, chest up, then let it rise slowly.', 'pulldown'],
    ['close_grip_pulldown', 'back', 'cable', 'Close-grip lat pulldown (V-bar)', 'V-handle, palms facing. Pull down to your upper chest, elbows close to your body.', 'pulldown'],
    ['reverse_grip_pulldown', 'back', 'cable', 'Reverse-grip lat pulldown', 'Palms facing you, shoulder width. Pull to your upper chest, elbows down and back.', 'pulldown'],
    ['straight_arm_pulldown', 'back', 'cable', 'Straight-arm pulldown', 'Stand facing a high pulley, arms straight. Sweep the bar or rope down to your thighs.', 'pullover'],
    ['assisted_pullup', 'back', 'machine', 'Assisted pull-up (machine)', 'Knees on the pad. Pull your chin over the bar, lower all the way down slowly.', 'pulldown'],
    ['machine_row', 'back', 'machine', 'Seated machine row', 'Chest on the pad. Pull the handles back, squeeze your shoulder blades, return slowly.', 'row'],
    ['tbar_row', 'back', 'barbell', 'T-bar row', 'Hinge forward over the bar, back flat. Pull the handle to your chest, lower with control.', 'row'],
    ['chest_supported_row', 'back', 'dumbbell', 'Chest-supported dumbbell row', 'Lie face down on an incline bench. Row the dumbbells up to your sides, lower slowly.', 'row'],
    ['single_arm_cable_row', 'back', 'cable', 'Single-arm cable row', 'One handle on a low pulley. Row it to your hip, slight twist allowed. Reps per side.', 'row'],
    ['deadlift', 'back', 'barbell', 'Barbell deadlift', 'Bar over mid-foot. Hinge down with a flat back, push the floor away and stand tall.', 'hinge'],
    ['back_extension', 'back', 'machine', 'Back extension (45 degree)', 'Hips on the pad. Lower your upper body with a flat back, rise until your body is in a line.', 'hinge'],
    // Biceps
    ['ez_curl', 'biceps', 'barbell', 'EZ-bar curl', 'Elbows at your sides. Curl the bar up to your chest, lower slowly.', 'curl'],
    ['cable_curl', 'biceps', 'cable', 'Cable curl', 'Straight bar on a low pulley. Curl up, elbows still, lower slowly.', 'curl'],
    ['rope_hammer_curl', 'biceps', 'cable', 'Rope hammer curl', 'Rope on a low pulley, palms facing. Curl up to your chest, lower slowly.', 'curl'],
    ['preacher_curl', 'biceps', 'barbell', 'Preacher curl', 'Upper arms flat on the pad. Curl the bar up, lower until your arms are almost straight.', 'curl'],
    ['machine_curl', 'biceps', 'machine', 'Machine biceps curl', 'Elbows on the pad, lined up with the machine. Curl up, lower slowly.', 'curl'],
    // Legs
    ['hack_squat', 'legs', 'machine', 'Hack squat (machine)', 'Back on the pad, feet shoulder width on the plate. Squat down until thighs are level, push back up.', 'squat'],
    ['smith_squat', 'legs', 'smith', 'Smith machine squat', 'Bar across your upper back, feet slightly forward. Squat down, push back up.', 'squat'],
    ['front_squat', 'legs', 'barbell', 'Barbell front squat', 'Bar across the front of your shoulders, elbows high. Squat down with a tall chest, stand up.', 'squat'],
    ['leg_extension', 'legs', 'machine', 'Leg extension (machine)', 'Pad on your lower shins. Straighten your legs, squeeze the thighs, lower slowly.', 'leg_ext'],
    ['seated_leg_curl', 'legs', 'machine', 'Seated leg curl (machine)', 'Pad above your heels. Curl your heels down and under, return slowly.', 'leg_curl'],
    ['lying_leg_curl', 'legs', 'machine', 'Lying leg curl (machine)', 'Face down, pad above your heels. Curl your heels towards your bum, lower slowly.', 'leg_curl'],
    ['walking_lunge', 'legs', 'dumbbell', 'Dumbbell walking lunge', 'Dumbbells at your sides. Step forward into a lunge, push up and step through with the other leg.', 'lunge'],
    ['bb_rdl', 'legs', 'barbell', 'Barbell Romanian deadlift', 'Bar at your thighs. Push your hips back with a flat back until you feel the hamstrings, stand up.', 'hinge'],
    ['seated_calf_raise', 'legs', 'machine', 'Seated calf raise (machine)', 'Pad on your knees, balls of feet on the step. Lift your heels high, lower all the way.', 'calf'],
    ['standing_calf_machine', 'legs', 'machine', 'Standing calf raise (machine)', 'Shoulders under the pads. Rise onto your toes, lower your heels below the step.', 'calf'],
    // Glutes
    ['hip_abduction', 'glutes', 'machine', 'Hip abduction (machine)', 'Sit tall, pads on the outside of your knees. Push your knees out, return slowly.', 'abduct'],
    ['cable_kickback', 'glutes', 'cable', 'Cable glute kickback', 'Ankle strap on a low pulley. Kick the leg back, squeeze your glute. Reps per side.', 'glute_kick'],
    ['bb_glute_bridge', 'glutes', 'barbell', 'Barbell glute bridge', 'Lying on the floor, bar across your hips. Drive your hips up, squeeze, lower slowly.', 'bridge'],
    // Core
    ['cable_crunch', 'core', 'cable', 'Kneeling cable crunch', 'Kneel facing a high pulley, rope by your head. Curl your chest down to your knees.', 'crunch'],
    ['hanging_knee_raise', 'core', 'bar', 'Hanging knee raise', 'Hang from a bar or use the arm-rest station. Lift your knees to your chest, lower slowly.', null],
    ['ab_machine', 'core', 'machine', 'Ab crunch machine', 'Hold the handles, curl your chest towards your hips, return slowly.', 'crunch'],
    ['cable_woodchop', 'core', 'cable', 'Cable woodchop', 'Pulley high, side on. Pull the handle down across your body, turning from your middle. Reps per side.', null],
  ];
  const GROUP_OF = { chest: 'push', shoulders: 'push', triceps: 'push', back: 'pull', biceps: 'pull', legs: 'legs', glutes: 'legs', core: 'core' };
  GYM_MORE.forEach(([id, muscle, equip, name, cue]) => {
    if (!EXERCISES.some(e => e.id === id)) EXERCISES.push({ id, group: GROUP_OF[muscle], muscle, kind: 'weights', equip, name, cue });
  });

  // Ready-made routines, by style.
  const ROUTINES = [
    // Bands at home
    { id: 'full_a', style: 'band', name: 'Full body A',       icon: '💪', minutes: 25, desc: 'Squat, push, pull and core.',
      exercises: ['squat', 'band_pushup', 'bent_row', 'overhead_press', 'glute_bridge', 'dead_bug'] },
    { id: 'full_b', style: 'band', name: 'Full body B',       icon: '🔥', minutes: 25, desc: 'Hinge, press, pull and arms.',
      exercises: ['rdl', 'chest_press', 'seated_row', 'reverse_lunge', 'biceps_curl', 'triceps_ext', 'bicycle'] },
    { id: 'full_c', style: 'band', name: 'Full body C',       icon: '🌟', minutes: 30, desc: 'New variations: sumo squats, upright rows, single-arm rows.',
      exercises: ['sumo_squat', 'upright_row', 'single_arm_row', 'split_squat', 'hammer_curl', 'overhead_triceps', 'donkey_kick', 'side_leg_raise'] },
    { id: 'upper',  style: 'band', name: 'Upper body',        icon: '🫸', minutes: 25, desc: 'Chest, back, shoulders and arms.',
      exercises: ['band_pushup', 'bent_row', 'overhead_press', 'pull_apart', 'lateral_raise', 'biceps_curl', 'triceps_ext'] },
    { id: 'lower',  style: 'band', name: 'Lower body & core', icon: '🦵', minutes: 25, desc: 'Legs, glutes and a strong middle.',
      exercises: ['squat', 'rdl', 'reverse_lunge', 'lateral_walk', 'glute_bridge', 'mountain_climber'] },
    { id: 'quick',  style: 'band', name: 'Quick 10',          icon: '⏱️', minutes: 10, desc: 'Short on time? Four band moves, two rounds.', sets: 2,
      exercises: ['squat', 'band_pushup', 'pull_apart', 'glute_bridge'] },

    // Gym and dumbbells
    { id: 'gym_push',   style: 'gym', name: 'Push day A', icon: '🏋️', minutes: 45, desc: 'Chest, shoulders and triceps with dumbbells.',
      exercises: ['db_bench_press', 'db_incline_press', 'db_fly', 'db_shoulder_press', 'db_lateral_raise', 'db_overhead_ext', 'db_kickback'] },
    { id: 'gym_pull',   style: 'gym', name: 'Pull day A', icon: '🧗', minutes: 45, desc: 'Back, rear shoulders and biceps.',
      exercises: ['db_row', 'lat_pulldown_m', 'cable_row', 'db_pullover', 'db_rear_fly', 'db_curl', 'db_hammer_curl'] },
    { id: 'gym_push_b', style: 'gym', name: 'Push day B', icon: '🏋️', minutes: 45, desc: 'Barbell bench, cables and new triceps moves.',
      exercises: ['bb_bench_press', 'cable_fly', 'arnold_press', 'db_front_raise', 'close_grip_press', 'skull_crusher', 'cable_pushdown'] },
    { id: 'gym_pull_b', style: 'gym', name: 'Pull day B', icon: '🧗', minutes: 45, desc: 'Barbell rows, pullovers and curl variations.',
      exercises: ['bb_row', 'lat_pulldown_m', 'cable_row', 'db_pullover', 'db_rear_fly', 'bb_curl', 'incline_curl'] },
    { id: 'gym_legs_a', style: 'gym', name: 'Leg day A', icon: '🦵', minutes: 45, desc: 'Goblet squats, deadlifts, lunges and hip thrusts.',
      exercises: ['goblet_squat', 'db_rdl', 'db_lunge', 'hip_thrust', 'leg_press', 'db_calf_raise'] },
    { id: 'gym_legs_b', style: 'gym', name: 'Leg day B', icon: '🦵', minutes: 45, desc: 'Barbell squats, split squats and step-ups.',
      exercises: ['bb_squat', 'bulgarian_split', 'db_step_up', 'db_rdl', 'db_calf_raise'] },
    // Balanced upper days for weeks with only one upper day, so chest and
    // back both get trained every week (push and pull days need two).
    { id: 'gym_upper_a', style: 'gym', name: 'Gym upper body A', icon: '🏋️', minutes: 45, desc: 'Chest, back, shoulders and arms in one session.',
      exercises: ['db_bench_press', 'db_row', 'db_shoulder_press', 'lat_pulldown_m', 'db_lateral_raise', 'db_curl', 'cable_pushdown'] },
    { id: 'gym_upper_b', style: 'gym', name: 'Gym upper body B', icon: '🧗', minutes: 45, desc: 'Incline press, rows, rear shoulders and arms.',
      exercises: ['db_incline_press', 'cable_row', 'arnold_press', 'db_pullover', 'db_rear_fly', 'db_hammer_curl', 'db_overhead_ext'] },
    { id: 'gym_full_a', style: 'gym', name: 'Gym full body A', icon: '💪', minutes: 40, desc: 'One move for every muscle, mostly dumbbells.',
      exercises: ['goblet_squat', 'db_bench_press', 'db_row', 'db_shoulder_press', 'db_rdl', 'db_curl', 'skull_crusher'] },
    { id: 'gym_full_b', style: 'gym', name: 'Gym full body B', icon: '🔥', minutes: 40, desc: 'Machines, barbell and cables.',
      exercises: ['leg_press', 'bb_bench_press', 'lat_pulldown_m', 'arnold_press', 'db_lunge', 'db_hammer_curl', 'cable_pushdown'] },
    { id: 'gym_arms',   style: 'gym', name: 'Arms day', icon: '💪', minutes: 30, desc: 'Biceps and triceps, three variations each.',
      exercises: ['db_curl', 'skull_crusher', 'incline_curl', 'db_overhead_ext', 'concentration_curl', 'db_kickback'] },

    // HIIT and core, no equipment
    { id: 'circuit_a', style: 'hiit', name: 'Fat-burn circuit A', icon: '⚡', minutes: 20, type: 'circuit', desc: 'Classic moves, rounds at your own pace.',
      exercises: ['jumping_jack', 'bw_squat', 'pushup', 'mountain_climber_bw', 'bw_lunge', 'plank', 'bicycle_crunch'] },
    { id: 'circuit_b', style: 'hiit', name: 'Fat-burn circuit B', icon: '🏃', minutes: 20, type: 'circuit', desc: 'Harder moves, rounds at your own pace.',
      exercises: ['high_knees', 'jump_squat', 'burpee', 'skater', 'side_plank', 'wide_pushup'],
      // Its own easier versions, so it doesn't repeat circuit A's moves.
      easier: { jump_squat: 'wall_sit', burpee: 'step_jack' } },
    { id: 'circuit_c', style: 'hiit', name: 'Fat-burn circuit C', icon: '🌀', minutes: 25, type: 'circuit', desc: 'Legs, core and push-up variations.',
      exercises: ['butt_kicks', 'bw_sumo_squat', 'incline_pushup', 'lateral_lunge', 'russian_twist', 'star_jump', 'bw_glute_bridge', 'wall_sit'] },
    { id: 'hiit_upper', style: 'hiit', name: 'No-equipment upper body', icon: '💥', minutes: 20, type: 'circuit', desc: 'Push-up variations, dips and pike push-ups.',
      exercises: ['pike_pushup', 'chair_dip', 'diamond_pushup', 'shoulder_tap', 'wide_pushup', 'superman', 'plank_jack'] },
    { id: 'cardio_home', style: 'cardio', name: 'Cardio at home', icon: '🚶', minutes: 30, type: 'cardio', desc: 'A steady walk, jog, cycle or stairs, in minutes. Swap to what you have.',
      exercises: ['brisk_walk'] },
    { id: 'cardio_gym', style: 'cardio', name: 'Gym cardio', icon: '🫀', minutes: 30, type: 'cardio', desc: 'Treadmill, bike, cross-trainer or rower, in minutes.',
      exercises: ['treadmill_walk'] },
    { id: 'hiit_quick', style: 'hiit', name: 'Quick HIIT 12', icon: '⏱️', minutes: 12, type: 'circuit', desc: 'Short on time? Six hard moves, sweat fast.',
      exercises: ['jumping_jack', 'burpee', 'mountain_climber_bw', 'jump_squat', 'high_knees', 'plank_jack'] },
    { id: 'core_blast', style: 'hiit', name: 'Core blast', icon: '🧱', minutes: 15, type: 'circuit', desc: 'Abs and core only, rounds at your own pace.',
      exercises: ['crunch', 'leg_raise', 'flutter_kick', 'heel_tap', 'russian_twist', 'plank', 'hollow_hold', 'reverse_crunch'] },
  ];

  // Coach profile choices.
  const GOALS = {
    strength: { name: 'Build strength', icon: '🏋️', reps: [8, 12],  rest: 75, desc: 'Heavier weight, fewer reps, longer rests. Few circuits.' },
    tone:     { name: 'Tone up & lose fat', icon: '🔥', reps: [12, 15], rest: 45, desc: 'More reps, short rests, and fat-burn circuits from 3 days a week.' },
    active:   { name: 'Stay fit & mobile', icon: '🌿', reps: [10, 15], rest: 60, desc: 'Steady sessions that keep you moving.' },
  };

  const LEVELS = {
    new:       { name: 'New to working out', sets: 2, desc: 'Easier versions and fewer moves first. Full workouts after about 20 sessions.' },
    returning: { name: 'Getting back into it', sets: 2, desc: 'Four easy sessions, then a build-up to full workouts.' },
    regular:   { name: 'Already training',   sets: 3, desc: 'Full workouts at your goal\'s intensity from day one.' },
  };

  // ---- Training program, like a personal trainer runs it ----
  // Everyone moves through three phases. Beginners start at Foundation,
  // people getting back into it start there too but move on faster, and
  // people already training start at Perform. `after` is how many workouts
  // (counted from the first) end each phase for each level.
  const PHASES = {
    foundation: { name: 'Foundation', icon: '🌱', moves: 5, circuit: 'new',
                  desc: 'Learn the moves with fewer exercises and lighter sets, and easier versions if you are new to training.' },
    build:      { name: 'Build',      icon: '🧱', moves: 6, circuit: 'returning',
                  desc: 'Full versions of every move, more sets, and weight or band going up.' },
    perform:    { name: 'Perform',    icon: '🔥', moves: 99, circuit: 'regular',
                  desc: 'Full workouts at your goal\'s intensity, with extra sets on the main lifts.' },
  };
  const PHASE_AFTER = {
    new:       { foundation: 8, build: 20 },
    returning: { foundation: 4, build: 12 },
    regular:   { foundation: 0, build: 0 },
  };
  // Sets, reps and rest for each goal in each phase. The first two moves of
  // a strength workout get `sets`; the rest get up to `accessorySets`.
  const PRESCRIPTION = {
    // rest: seconds between sets of smaller moves. restMain: seconds between
    // sets of the big multi-joint lifts (squats, presses, rows). Research:
    // more than 60s helps muscle growth a little, past about 90s adds little,
    // and heavy strength work needs about 2 minutes or more.
    strength: {
      foundation: { sets: 2, accessorySets: 2, reps: [10, 12], rest: 75, restMain: 90,  tempo: '3 seconds down, 1 up', effort: 'Stop with 3 reps left in the tank.' },
      build:      { sets: 3, accessorySets: 3, reps: [8, 12],  rest: 75, restMain: 120, tempo: '2 seconds down, 1 up', effort: 'The last 2 reps should feel hard.' },
      perform:    { sets: 4, accessorySets: 3, reps: [6, 10],  rest: 90, restMain: 150, tempo: 'Controlled down, strong up', effort: 'Finish each set with 1 good rep left.' },
    },
    tone: {
      foundation: { sets: 2, accessorySets: 2, reps: [12, 15], rest: 60, restMain: 90, tempo: '2 seconds down, 1 up', effort: 'Stop with 3 reps left in the tank.' },
      build:      { sets: 3, accessorySets: 3, reps: [12, 15], rest: 60, restMain: 90, tempo: 'Steady and smooth', effort: 'The last 3 reps should burn.' },
      perform:    { sets: 3, accessorySets: 3, reps: [15, 20], rest: 60, restMain: 90, tempo: 'Steady and smooth', effort: 'Finish each set with 1 or 2 reps left.' },
    },
    active: {
      foundation: { sets: 2, accessorySets: 2, reps: [10, 12], rest: 60, restMain: 90, tempo: '2 seconds down, 1 up', effort: 'Stop with 3 reps left in the tank.' },
      build:      { sets: 2, accessorySets: 2, reps: [10, 15], rest: 60, restMain: 90, tempo: 'Steady and smooth', effort: 'Work hard but stay comfortable.' },
      perform:    { sets: 3, accessorySets: 2, reps: [10, 15], rest: 60, restMain: 90, tempo: 'Steady and smooth', effort: 'Finish feeling better than when you started.' },
    },
  };
  // Training blocks: 4 weeks building, then 1 lighter week.
  const BLOCK = { weeks: 5, lighterSets: 0.5 };
  // Hard sets per muscle a week, by phase. The 2026 ACSM review links 10+
  // a week to muscle growth; beginners start lower and build up.
  const WEEKLY_SETS = { foundation: 6, build: 8, perform: 10 };
  // Upper limit of hard sets a week. Upper body is per muscle (chest, back,
  // shoulders); legs count quads, hamstrings, glutes and calves together.
  // Past about 20 sets a muscle a week, extra sets add little and slow
  // recovery (Schoenfeld 2017; Pelland 2025), less again for new lifters.
  const WEEKLY_MAX = { foundation: { upper: 14, legs: 28 }, build: { upper: 18, legs: 34 }, perform: { upper: 20, legs: 40 } };
  // Body cut-offs. Asian Indian: WHO 2004 action points (23, 27.5, 32.5)
  // and the Indian consensus (overweight 23, obese 25), waist 90 cm men,
  // 80 cm women. Global: WHO (25, 30, 35), waist 102 and 88 cm.
  const BODY_STD = {
    asian:  { name: 'Asian Indian', over: 23, obese: 25, low: 27.5, gentle: 32.5, waist: { m: 90, f: 80 } },
    global: { name: 'Global (WHO)', over: 25, obese: 30, low: 30, gentle: 35, waist: { m: 102, f: 88 } },
  };
  // Weekly minutes of moderate cardio. WHO and ACSM: 150 to 300 for health;
  // about 225 or more for meaningful weight loss (Donnelly et al. 2009).
  const CARDIO_WEEK = { health: 150, lose: 225, gain: 60, stepsBase: 5000, stepsPerMin: 100 };

  // Easier versions a trainer gives in the Foundation phase.
  const EASIER = {
    // Barbell hip thrusts take a setup new lifters haven't learned yet.
    hip_thrust: 'bw_glute_bridge',
    // Fast knee drives in a plank are hard on wrists and shoulders for new
    // or heavier people; a standing march works the same way.
    mountain_climber_bw: 'power_march',
    pushup: 'incline_pushup', wide_pushup: 'incline_pushup', diamond_pushup: 'incline_pushup', pike_pushup: 'incline_pushup',
    burpee: 'mountain_climber_bw', jump_squat: 'bw_squat', star_jump: 'jumping_jack', skater: 'lateral_lunge',
    plank_jack: 'shoulder_tap', hollow_hold: 'heel_tap', leg_raise: 'reverse_crunch', flutter_kick: 'heel_tap',
    bb_squat: 'goblet_squat', bulgarian_split: 'leg_press', bb_bench_press: 'db_bench_press', bb_row: 'db_row',
    skull_crusher: 'db_overhead_ext', close_grip_press: 'db_kickback', arnold_press: 'db_shoulder_press', bb_curl: 'db_curl',
  };

  // Circuit timing by level: seconds of work, seconds of rest, rounds.
  // Jump-free versions, used for anyone carrying extra weight or aged 55+
  // so knees and ankles don't take the pounding.
  const LOW_IMPACT = {
    jumping_jack: 'step_jack', star_jump: 'step_jack', burpee: 'step_jack',
    high_knees: 'power_march', butt_kicks: 'power_march',
    jump_squat: 'bw_squat', skater: 'lateral_lunge', plank_jack: 'shoulder_tap',
  };

  // Sore areas: moves that load each one, and a safer move for the same
  // muscles. Chains are followed (a swap that loads another sore area is
  // swapped again), so every target here must exist.
  const SORE_AREAS = {
    knees:     { name: 'Knees',      icon: '🦵' },
    back:      { name: 'Lower back', icon: '🔙' },
    shoulders: { name: 'Shoulders',  icon: '🤷' },
    wrists:    { name: 'Wrists',     icon: '✋' },
  };
  const JOINT_SWAPS = {
    knees: {
      squat: 'glute_bridge', sumo_squat: 'glute_bridge', split_squat: 'kickback', reverse_lunge: 'kickback',
      bw_squat: 'bw_glute_bridge', bw_sumo_squat: 'bw_glute_bridge', jump_squat: 'bw_glute_bridge', bw_lunge: 'bw_glute_bridge',
      lateral_lunge: 'bw_glute_bridge', wall_sit: 'bw_glute_bridge', skater: 'power_march', star_jump: 'step_jack',
      jumping_jack: 'step_jack', burpee: 'step_jack', high_knees: 'power_march', butt_kicks: 'power_march', plank_jack: 'shoulder_tap',
      goblet_squat: 'db_rdl', bb_squat: 'hip_thrust', db_lunge: 'db_rdl', bulgarian_split: 'hip_thrust', db_step_up: 'db_rdl',
      leg_press: 'hip_thrust', treadmill_run: 'bike', jog: 'cycling', skipping: 'cycling', stair_climber: 'bike', stair_climb: 'home_march',
    },
    back: {
      rdl: 'glute_bridge', good_morning: 'glute_bridge', db_rdl: 'hip_thrust', bb_squat: 'leg_press', bb_row: 'cable_row',
      bent_row: 'seated_row', single_arm_row: 'seated_row', db_row: 'cable_row', superman: 'heel_tap', leg_raise: 'heel_tap',
      flutter_kick: 'heel_tap', russian_twist: 'heel_tap', burpee: 'step_jack', jump_squat: 'bw_glute_bridge', woodchop: 'pallof_press',
      rower: 'bike', hollow_hold: 'heel_tap', db_kickback: 'cable_pushdown', band_kickback: 'triceps_ext', upright_row: 'lateral_raise',
    },
    shoulders: {
      overhead_press: 'chest_press', db_shoulder_press: 'machine_chest_press', arnold_press: 'machine_chest_press', pike_pushup: 'incline_pushup',
      upright_row: 'pull_apart', lat_pulldown: 'seated_row', lat_pulldown_m: 'cable_row', db_pullover: 'cable_row',
      chair_dip: 'incline_pushup', bb_bench_press: 'machine_chest_press', db_fly: 'machine_chest_press', cable_fly: 'machine_chest_press',
      band_fly: 'chest_press', skull_crusher: 'cable_pushdown', overhead_triceps: 'triceps_ext', db_overhead_ext: 'cable_pushdown',
      burpee: 'step_jack', diamond_pushup: 'incline_pushup', plank_jack: 'step_jack',
    },
    wrists: {
      band_pushup: 'chest_press', pushup: 'plank', wide_pushup: 'plank', diamond_pushup: 'plank', incline_pushup: 'plank',
      shoulder_tap: 'plank', mountain_climber_bw: 'plank', mountain_climber: 'dead_bug', plank_jack: 'step_jack', burpee: 'step_jack',
      pike_pushup: 'plank', chair_dip: 'superman', skull_crusher: 'cable_pushdown', bb_curl: 'db_hammer_curl', db_curl: 'db_hammer_curl',
      biceps_curl: 'hammer_curl', kickback: 'side_leg_raise', donkey_kick: 'side_leg_raise', bb_bench_press: 'machine_chest_press',
    },
  };
  // Gym library moves that load a sore area, and the safer swap.
  Object.assign(JOINT_SWAPS.knees, {
    hack_squat: 'hip_thrust', smith_squat: 'hip_thrust', front_squat: 'hip_thrust', leg_extension: 'seated_leg_curl',
    walking_lunge: 'db_rdl',
  });
  Object.assign(JOINT_SWAPS.back, {
    deadlift: 'hip_thrust', bb_rdl: 'hip_thrust', back_extension: 'bb_glute_bridge', tbar_row: 'chest_supported_row',
    smith_squat: 'leg_press', front_squat: 'leg_press', bb_overhead_press: 'machine_shoulder_press', hanging_knee_raise: 'ab_machine',
  });
  Object.assign(JOINT_SWAPS.shoulders, {
    bb_overhead_press: 'machine_chest_press', seated_db_press: 'machine_chest_press', machine_shoulder_press: 'machine_chest_press',
    smith_shoulder_press: 'machine_chest_press', db_upright_row: 'reverse_pec_deck', assisted_dip: 'machine_chest_press',
    machine_dip: 'rope_pushdown', overhead_cable_ext: 'rope_pushdown', ez_skull_crusher: 'rope_pushdown', decline_bench_press: 'machine_chest_press',
    incline_bb_press: 'incline_machine_press', smith_bench_press: 'machine_chest_press', assisted_pullup: 'machine_row',
    wide_grip_pulldown: 'machine_row', straight_arm_pulldown: 'machine_row', hanging_knee_raise: 'ab_machine',
  });
  Object.assign(JOINT_SWAPS.wrists, {
    ez_curl: 'rope_hammer_curl', preacher_curl: 'rope_hammer_curl', ez_skull_crusher: 'rope_pushdown', incline_bb_press: 'incline_machine_press',
    decline_bench_press: 'machine_chest_press', front_squat: 'goblet_squat', assisted_dip: 'machine_chest_press',
  });
  // A safer move for someone with these sore areas (null if no swap).
  function safeMove(id, areas) {
    let e = id;
    for (let k = 0; k < 4; k++) {
      const hit = (areas || []).find(a => JOINT_SWAPS[a] && JOINT_SWAPS[a][e]);
      if (!hit) break;
      e = JOINT_SWAPS[hit][e];
    }
    return e;
  }
  function loads(id, area) { return !!(JOINT_SWAPS[area] && JOINT_SWAPS[area][id]); }

  // Optional health check before training, in the spirit of the standard
  // pre-exercise questions gyms use. A yes keeps moves easy until a doctor
  // clears training. 'joint' points to sore areas instead.
  const HEALTH_QS = [
    { id: 'heart',   q: 'Has a doctor ever said you have a heart condition or high blood pressure?' },
    { id: 'chest',   q: 'Do you get chest pain at rest, in daily life or when you exercise?' },
    { id: 'dizzy',   q: 'In the last year, have you lost your balance from dizziness or passed out?' },
    { id: 'chronic', q: 'Do you have another long-term condition, like diabetes, asthma or a lung problem?' },
    { id: 'meds',    q: 'Do you take prescribed medicine for a long-term condition?' },
    { id: 'joint',   q: 'Do you have a bone, joint or muscle problem that exercise could make worse?' },
    { id: 'surgery', q: 'Have you had surgery or a serious injury in the last 6 months?' },
    { id: 'pregnant', q: 'Are you pregnant, or did you have a baby in the last 6 months?', sex: 'f' },
    { id: 'told',    q: 'Has a doctor said you should only exercise with medical supervision?' },
  ];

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
      fresh:     ['Your first session is the hardest one. Ten minutes counts. 🌱', 'Today is day one. Start small and just begin.'],
      planned:   ['Today is a training day. {routine} is ready for you.', 'Kit ready, {name}? {routine} today, about {minutes} minutes.'],
      doneToday: ['Workout done today. Rest and recover well. ✅', 'Done for today. This is how habits get built.'],
      rest:      ['Rest day. Muscles grow while you recover. 😌', 'No session planned today. A walk or a stretch is a nice bonus.'],
      away:      ['You marked today as away. Your streak is paused, not broken. ✈️', 'Away today. Enjoy it, your progress is safe.'],
      goalHit:   ['Weekly goal reached. Anything extra is a bonus. 🎯', 'Goal done for the week. Proud of this one.'],
      catchup:   ['{left} more to hit this week\'s goal. Today is a good day for one.', 'You can still make this week. {left} to go.'],
      gap:       ['It\'s been {days} days. A Quick 10 keeps the habit alive.', 'No guilt, just start small today. Even 10 minutes resets things.'],
      finished:  ['Nice work. That\'s {count} workouts logged. 💪', 'Session saved. Every one of these adds up.'],
      tomorrow:  ['Lay out your kit tonight and the hard part is done. 💪', 'Sleep well, {name}. Tomorrow\'s session is ready for you.', 'One more step for your streak tomorrow. You\'ve got this.'],
    },
    toughLove: {
      fresh:     ['Your workout is waiting. Day one starts now.', 'No more "tomorrow". 10 minutes. Go.'],
      planned:   ['Training day. {routine}. No negotiating.', '{name}, {routine} is on the plan. Get it done.'],
      doneToday: ['Done today. Don\'t get comfy, same again next time.', 'Box ticked. Recover and come back stronger.'],
      rest:      ['Rest day. Earned it? Then rest properly.', 'Recovery day. Sleep, eat, come back hungry.'],
      away:      ['Away today. Streak paused. Back to work when you\'re home.', 'Marked away. Enjoy it, then no excuses.'],
      goalHit:   ['Goal hit. Want to see what one more looks like?', 'Weekly goal done. Champions do one more.'],
      catchup:   ['{left} short this week. Today fixes that.', '{left} to go. The week isn\'t over. Move.'],
      gap:       ['{days} days off. That\'s enough rest.', '{days} days. Excuses don\'t build muscle. Today.'],
      finished:  ['Logged. That\'s {count} workouts in total. Keep stacking.', 'Good. Now do it again next session.'],
      tomorrow:  ['Tomorrow is decided. Just show up.', 'Plan\'s set, {name}. No thinking tomorrow, just doing.', 'Kit out tonight. No excuses in the morning.'],
    },
  };

  // Warm-up and cool-down moves. Not logged as sets: they run on a guided
  // timer before and after a workout. `for` lists the muscles each one
  // prepares or stretches; `sides` means switch sides halfway.
  const PREP = [
    // Warm-up: easy, moving, getting warm
    { id: 'march',        phase: 'warm', secs: 40, always: true, for: ['legs', 'cardio'], name: 'March on the spot', cue: 'Lift your knees and swing your arms. Easy pace, breathe deeply.' },
    { id: 'arm_circles',  phase: 'warm', secs: 30, for: ['shoulders', 'chest', 'triceps', 'biceps'], name: 'Arm circles', cue: 'Arms out to the sides. Small circles growing bigger. Reverse direction halfway.' },
    { id: 'arm_swings',   phase: 'warm', secs: 30, for: ['chest', 'back', 'shoulders'], name: 'Arm swings', cue: 'Swing both arms open wide, then hug them across your chest. Keep it loose and rhythmic.' },
    { id: 'cat_cow', stress: ['wrists','knees'],      phase: 'warm', secs: 40, for: ['back', 'core'], name: 'Cat-cow', cue: 'On hands and knees. Round your back up, then let your belly drop and lift your chest. Move with your breath.' },
    { id: 'torso_twist',  phase: 'warm', secs: 30, for: ['core', 'back'], name: 'Torso twists', cue: 'Feet wide, arms out. Turn your upper body side to side and let your heels pivot.' },
    { id: 'hip_circles',  phase: 'warm', secs: 30, for: ['glutes', 'legs', 'core'], name: 'Hip circles', cue: 'Hands on hips. Draw big slow circles with your hips. Switch direction halfway.' },
    { id: 'leg_swings', stress: ['back'],   phase: 'warm', secs: 40, sides: true, for: ['legs', 'glutes'], name: 'Leg swings', cue: 'Hold a wall or chair. Swing one leg forward and back, relaxed. Switch legs halfway.' },
    { id: 'warm_squat', stress: ['knees'],   phase: 'warm', secs: 40, for: ['legs', 'glutes'], name: 'Slow squats', cue: 'Sit back slowly to a comfortable depth and stand tall. Just waking the legs up.' },
    { id: 'inchworm', stress: ['wrists','back','shoulders'],     phase: 'warm', secs: 40, for: ['back', 'shoulders', 'chest', 'core', 'legs'], name: 'Inchworm', cue: 'Fold forward, walk your hands out to a plank, then walk them back and stand up.' },
    { id: 'easy_jacks', stress: ['knees','jump'],   phase: 'warm', secs: 30, for: ['cardio', 'legs', 'shoulders'], name: 'Easy jumping jacks', cue: 'Light and bouncy, half speed. Step side to side instead if you want no jumping.' },
    // Cool-down: still, held stretches. hold = seconds per side (or for
    // the whole stretch when it has no sides). ACSM: 10 to 30 seconds for
    // most adults, 30 to 60 for older adults, so 65+ get 15 seconds more.
    { id: 'chest_opener',     phase: 'cool', hold: 30, secs: 30, for: ['chest', 'shoulders', 'biceps'], name: 'Chest opener', cue: 'Clasp your hands behind your back, straighten your arms and lift your chest. Breathe slowly.' },
    { id: 'cross_arm',        phase: 'cool', hold: 30, secs: 40, sides: true, for: ['shoulders', 'back'], name: 'Cross-body shoulder stretch', cue: 'Pull one straight arm across your chest with the other hand. Switch arms halfway.' },
    { id: 'triceps_stretch',  phase: 'cool', hold: 30, secs: 40, sides: true, for: ['triceps', 'shoulders'], name: 'Overhead triceps stretch', cue: 'Reach one hand down your back and gently press that elbow with the other hand. Switch halfway.' },
    { id: 'biceps_stretch',   phase: 'cool', hold: 30, secs: 40, sides: true, for: ['biceps', 'chest'], name: 'Biceps wall stretch', cue: 'Palm flat on a wall behind you at shoulder height, arm straight. Turn your body away gently. Switch halfway.' },
    { id: 'childs_pose', stress: ['knees'],      phase: 'cool', hold: 45, secs: 40, for: ['back', 'shoulders', 'core'], name: "Child's pose", cue: 'Knees wide, sit back toward your heels and reach your arms forward on the floor. Breathe into your back.' },
    { id: 'cobra', stress: ['back'],            phase: 'cool', hold: 20, secs: 30, for: ['core'], name: 'Cobra stretch', cue: 'Lie face down, hands under your shoulders. Press up gently, hips stay on the floor.' },
    { id: 'quad_stretch', stress: ['knees'],     phase: 'cool', hold: 30, secs: 40, sides: true, for: ['legs'], name: 'Standing quad stretch', cue: 'Hold a wall, pull one heel toward your bum, knees together. Switch legs halfway.' },
    { id: 'hamstring_stretch',phase: 'cool', hold: 30, secs: 40, for: ['legs', 'back'], name: 'Seated hamstring stretch', cue: 'Sit with legs straight. Hinge forward from the hips and reach for your shins or toes.' },
    { id: 'hip_flexor', stress: ['knees'],       phase: 'cool', hold: 30, secs: 40, sides: true, for: ['legs', 'glutes', 'core'], name: 'Kneeling hip flexor stretch', cue: 'Kneel in a lunge, squeeze the back glute and ease your hips forward. Switch sides halfway.' },
    { id: 'figure_four',      phase: 'cool', hold: 30, secs: 40, sides: true, for: ['glutes'], name: 'Figure-four glute stretch', cue: 'Lie on your back, cross one ankle over the other knee and pull that leg in. Switch halfway.' },
    { id: 'calf_stretch',     phase: 'cool', hold: 30, secs: 40, sides: true, for: ['legs', 'cardio'], name: 'Calf stretch', cue: 'Hands on a wall, one leg back with the heel down and knee straight. Switch legs halfway.' },
  ];
  PREP.forEach(e => { e.unit = 'sec'; e.kind = 'prep'; });

  const EX_BY_ID = {};
  EXERCISES.forEach(e => { EX_BY_ID[e.id] = e; });
  PREP.forEach(e => { EX_BY_ID[e.id] = e; });
  function getExercise(id) { return EX_BY_ID[id] || null; }
  function getRoutine(id)  { return ROUTINES.find(r => r.id === id) || null; }
  function isTimed(id)     { const e = getExercise(id); return !!(e && e.unit === 'sec'); }
  function isBodyweight(id){ const e = getExercise(id); return !!(e && e.kind === 'bodyweight'); }
  // Gym moves are logged with a weight in kilograms instead of a band.
  function isWeights(id)   { const e = getExercise(id); return !!(e && e.kind === 'weights'); }
  function isCardio(id)    { const e = getExercise(id); return !!(e && e.kind === 'cardio'); }
  function styleOf(id)     { const e = getExercise(id); return !e ? 'band' : e.kind === 'weights' ? 'gym' : e.kind === 'bodyweight' ? 'hiit' : e.kind === 'cardio' ? 'cardio' : 'band'; }
  function unitOf(id)      { return isTimed(id) ? 'sec' : isCardio(id) ? 'min' : 'reps'; }
  // Cardio moves to offer: gym machines or home, jump-free first when the
  // body needs care.
  function cardioOptions(where, lowImpact) {
    return EXERCISES.filter(e => e.kind === 'cardio' && (!where || e.where === where) && !(lowImpact && e.impact === 'high')).map(e => e.id);
  }
  // Which muscles a move mainly works. Band moves use their group;
  // no-band moves are mapped here so tomorrow's plan can avoid them.
  const WORKS = {
    pushup: 'push', incline_pushup: 'push', wide_pushup: 'push', diamond_pushup: 'push', pike_pushup: 'push', chair_dip: 'push',
    crunch: 'core', leg_raise: 'core', reverse_crunch: 'core', heel_tap: 'core', flutter_kick: 'core', hollow_hold: 'core',
    bw_squat: 'legs', bw_sumo_squat: 'legs', jump_squat: 'legs', bw_lunge: 'legs', lateral_lunge: 'legs',
    calf_raise: 'legs', bw_glute_bridge: 'legs', skater: 'legs', wall_sit: 'legs',
    superman: 'pull', plank: 'core', side_plank: 'core', shoulder_tap: 'core', russian_twist: 'core',
    bicycle_crunch: 'core', star_jump: 'legs', mountain_climber_bw: 'core',
  };
  function muscleOf(id) { if (WORKS[id]) return WORKS[id]; const e = getExercise(id); return e ? e.group : 'cardio'; }
  // The main muscle, in finer detail, for browsing and swapping variations.
  const DETAIL = {
    squat: 'legs', rdl: 'legs', glute_bridge: 'glutes', reverse_lunge: 'legs', lateral_walk: 'glutes', kickback: 'glutes',
    clamshell: 'glutes', good_morning: 'legs', band_pushup: 'chest', chest_press: 'chest', overhead_press: 'shoulders',
    lateral_raise: 'shoulders', triceps_ext: 'triceps', bent_row: 'back', seated_row: 'back', pull_apart: 'back',
    face_pull: 'shoulders', lat_pulldown: 'back', biceps_curl: 'biceps', pallof_press: 'core', dead_bug: 'core',
    mountain_climber: 'core', bicycle: 'core', sumo_squat: 'legs', split_squat: 'legs', side_leg_raise: 'glutes',
    donkey_kick: 'glutes', front_raise: 'shoulders', upright_row: 'shoulders', overhead_triceps: 'triceps',
    hammer_curl: 'biceps', single_arm_row: 'back', woodchop: 'core',
    jumping_jack: 'cardio', high_knees: 'cardio', butt_kicks: 'cardio', star_jump: 'cardio', burpee: 'cardio', skater: 'cardio',
    plank_jack: 'cardio', mountain_climber_bw: 'core', plank: 'core', side_plank: 'core', shoulder_tap: 'core',
    russian_twist: 'core', bicycle_crunch: 'core', crunch: 'core', leg_raise: 'core', reverse_crunch: 'core',
    heel_tap: 'core', flutter_kick: 'core', hollow_hold: 'core', wall_sit: 'legs', pushup: 'chest',
    incline_pushup: 'chest', wide_pushup: 'chest', diamond_pushup: 'triceps', bw_squat: 'legs', bw_sumo_squat: 'legs',
    jump_squat: 'legs', bw_lunge: 'legs', lateral_lunge: 'legs', calf_raise: 'legs', bw_glute_bridge: 'glutes',
    superman: 'back', pike_pushup: 'shoulders', chair_dip: 'triceps',
  };
  function detailOf(id) { const e = getExercise(id); return (e && e.muscle) || DETAIL[id] || (e && e.group === 'core' ? 'core' : 'cardio'); }
  // Other moves for the same muscle, in any style: the gym ones first when
  // the move itself is a gym move, and so on.
  // Movement patterns: versions of one move (band, bodyweight, dumbbell,
  // barbell) count as the same move when checking for repeats.
  const PATTERNS = {
    squat: ['squat', 'sumo_squat', 'bw_squat', 'bw_sumo_squat', 'jump_squat', 'goblet_squat', 'bb_squat', 'leg_press', 'wall_sit'],
    lunge: ['reverse_lunge', 'split_squat', 'bw_lunge', 'db_lunge', 'bulgarian_split', 'db_step_up', 'lateral_lunge', 'skater'],
    hinge: ['rdl', 'good_morning', 'db_rdl'],
    bridge: ['glute_bridge', 'bw_glute_bridge', 'hip_thrust'],
    pushup: ['band_pushup', 'pushup', 'incline_pushup', 'wide_pushup', 'diamond_pushup'],
    chest_press: ['chest_press', 'band_incline_press', 'db_bench_press', 'db_incline_press', 'bb_bench_press', 'machine_chest_press', 'close_grip_press'],
    shoulder_press: ['overhead_press', 'db_shoulder_press', 'arnold_press', 'pike_pushup'],
    row: ['bent_row', 'seated_row', 'single_arm_row', 'db_row', 'bb_row', 'cable_row'],
    pulldown: ['lat_pulldown', 'lat_pulldown_m', 'db_pullover'],
    curl: ['biceps_curl', 'hammer_curl', 'band_conc_curl', 'db_curl', 'db_hammer_curl', 'concentration_curl', 'incline_curl', 'bb_curl'],
    triceps: ['triceps_ext', 'overhead_triceps', 'band_kickback', 'db_overhead_ext', 'db_kickback', 'skull_crusher', 'cable_pushdown', 'chair_dip'],
    raise: ['lateral_raise', 'db_lateral_raise', 'front_raise', 'db_front_raise'],
    glute_kick: ['kickback', 'donkey_kick'],
    climber: ['mountain_climber', 'mountain_climber_bw'],
    jack: ['jumping_jack', 'star_jump', 'step_jack', 'plank_jack'],
    crunch: ['bicycle', 'bicycle_crunch', 'crunch'],
    fly: ['db_fly', 'cable_fly', 'band_fly'],
    rear: ['db_rear_fly', 'pull_apart', 'face_pull'],
    leg_curl: [], leg_ext: [], calf: ['calf_raise', 'db_calf_raise'], dip: ['chair_dip'], pullover: [], upright: ['upright_row'], abduct: [],
  };
  // The gym library's moves join their movement pattern.
  GYM_MORE.forEach(([id, , , , , pat]) => { if (pat && PATTERNS[pat] && !PATTERNS[pat].includes(id)) PATTERNS[pat].push(id); });
  const PATTERN_OF = {};
  Object.keys(PATTERNS).forEach(k => PATTERNS[k].forEach(id => { PATTERN_OF[id] = k; }));
  function patternOf(id) { return PATTERN_OF[id] || null; }
  // Big multi-joint lifts get longer rest and stay the same for a whole block.
  const COMPOUND = new Set(['squat', 'lunge', 'hinge', 'bridge', 'pushup', 'chest_press', 'shoulder_press', 'row', 'pulldown']);
  function isCompound(id) { const e = getExercise(id); return !!e && e.kind !== 'cardio' && COMPOUND.has(patternOf(id)); }
  // Harder versions: the reverse of the easier swaps.
  function harderOf(id) { const k = Object.keys(EASIER).find(x => EASIER[x] === id); return k || null; }
  function variationsOf(id) {
    const m = detailOf(id), st = styleOf(id), wh = (getExercise(id) || {}).where;
    const rank = e => (styleOf(e.id) === st ? 0 : 2) + (e.where === wh ? 0 : 1);
    return EXERCISES.filter(e => e.id !== id && detailOf(e.id) === m)
      .sort((a, b) => rank(a) - rank(b)).map(e => e.id);
  }
  function routineStyle(r) { return (r && r.style) || 'band'; }
  // Reps to aim for in one round, by level.
  function targetReps(id, level) {
    const e = getExercise(id);
    if (!e || !e.target) return null;
    const i = level === 'new' ? 0 : level === 'regular' ? 2 : 1;
    return e.target[i];
  }
  // Seconds to aim for on a hold (plank, wall sit), by level.
  function holdSecs(id, level) {
    const e = getExercise(id);
    const h = (e && e.hold) || [20, 30, 40];
    return h[level === 'new' ? 0 : level === 'regular' ? 2 : 1];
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

  const WorkoutData = { BANDS, GROUPS, STYLES, MUSCLES, EQUIP, EXERCISES, PREP, ROUTINES, GOALS, LEVELS, FEELS, AWAY_REASONS, MILESTONES, MESSAGES, CIRCUIT,
                        PHASES, PHASE_AFTER, PRESCRIPTION, EASIER, LOW_IMPACT, SORE_AREAS, JOINT_SWAPS, HEALTH_QS, safeMove, loads, BLOCK, WEEKLY_SETS, WEEKLY_MAX, BODY_STD, CARDIO_WEEK,
                        getExercise, getRoutine, getBand, patternOf, isCompound, harderOf, message, isTimed, isBodyweight, isWeights, isCardio, cardioOptions, styleOf, unitOf, targetReps, holdSecs,
                        muscleOf, detailOf, variationsOf, routineStyle, circuitFor };

  if (typeof module !== 'undefined' && module.exports) module.exports = WorkoutData;
  else root.WorkoutData = WorkoutData;
})(typeof window !== 'undefined' ? window : globalThis);
