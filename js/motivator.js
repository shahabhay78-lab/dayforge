/* ============================================
   motivator.js — Quotes, Streaks, Rewards & Celebrations
   ============================================ */

const Motivator = (() => {

  // --- Motivational Quotes ---
  const QUOTES = [
    "The secret of getting ahead is getting started. 🚀",
    "Your business won't build itself. But you will. 💪",
    "One task at a time. One day at a time. One goal at a time.",
    "Every expert was once a beginner. Keep going! 🔥",
    "You didn't come this far to only come this far.",
    "Work hard in silence, let success make the noise. 🎯",
    "The best time to start was yesterday. The second best time is now.",
    "Small daily improvements lead to staggering long-term results.",
    "Your future self is watching you right now. Make them proud. 👑",
    "Done is better than perfect. Ship it!",
    "Focus on progress, not perfection.",
    "Build the business you wish existed.",
    "Each task completed is a brick in your empire. 🏛️",
    "Success is the sum of small efforts repeated day after day.",
    "You are capable of more than you know. Prove it today.",
    "The only bad workout is the one that didn't happen. 🏋️",
    "Discipline is choosing between what you want now and what you want most.",
    "Your routine determines your results.",
    "Every morning is a fresh opportunity. Use it.",
    "Champions aren't made in gyms. They're made from dedication. 🥇",
  ];

  // Two motivation styles, chosen by the user (Settings/onboarding), default
  // 'supportive'. 'toughLove' keeps the original tough/guilt-leaning copy —
  // opt-in only, for people who've said that kind of pressure works for them.
  const EXERCISE_MOTIVATIONS_TOUGH = [
    "2+ years is too long. Today you end the streak of NOT exercising! 💥",
    "Your gym-going past self misses you. Time to reconnect. 🏋️",
    "20 minutes. That's all. You've done harder things than this.",
    "Coffee → Exercise → Shower → CONQUER. It's that simple. ☕💪🚿",
    "You resigned to build something great. A healthy body powers a great mind.",
    "Every successful entrepreneur prioritizes their health. Be that person.",
    "The version of you that exercised at 6am was unstoppable. Bring him back.",
    "Your body kept your business ideas safe for 2 years. Now repay it. 💪",
    "Today's exercise is tomorrow's energy. Invest wisely.",
    "20 minutes of exercise = 4 hours of better focus. The math is clear.",
  ];

  const EXERCISE_MOTIVATIONS_SUPPORTIVE = [
    "20 minutes is all it takes. You've got this. 💪",
    "Small movement, real momentum. Just show up today.",
    "Your body will thank you later. One session at a time.",
    "No pressure — just progress. Let's get moving.",
    "Future-you is already grateful you're doing this. 🌱",
    "A short walk still counts. Meet yourself where you are today.",
    "Exercise now = clearer head later. Worth the 20 minutes.",
    "You don't have to be perfect, just consistent.",
  ];

  const EXERCISE_SKIP_TOUGH = [
    "That's okay... your body probably didn't want to be healthy today anyway. 😅",
    "Day {skip} of 'I'll start tomorrow'. How's that working out?",
    "Your 6am gym self from 2 years ago is very disappointed rn 😭",
    "Skipping again? Your future self is making notes...",
    "Fine. But tomorrow — NO EXCUSES. Deal? 🤝",
  ];

  const EXERCISE_SKIP_SUPPORTIVE = [
    "Rest is part of the process too. Tomorrow's a fresh start. 🌱",
    "One skipped day doesn't undo your progress. Be kind to yourself.",
    "Life happens — no guilt needed. Just aim for tomorrow.",
    "{skip} days off is okay. What matters is coming back, not being perfect.",
    "Take care of yourself today. We'll pick this back up tomorrow.",
  ];

  const CELEBRATION_MESSAGES = {
    allTasksDone: {
      icon: '🎉',
      title: 'ALL TASKS DONE!',
      msgs: [
        'You absolutely crushed it today! Every single task — DONE!',
        'Flawless execution! This is what separates builders from dreamers!',
        'Perfect day! Your business is getting closer to reality!',
      ]
    },
    exerciseDay1: {
      icon: '🏆',
      title: 'DAY 1 DONE!',
      msgs: [
        'You actually did it! Day 1 of exercise after 2 years! The hardest day is behind you now!',
        'The chains are broken! Day 1 complete! This is the moment everything changes!',
      ]
    },
    exerciseStreak7: {
      icon: '🔥',
      title: '7-DAY STREAK!',
      msgs: ['One full week of exercise! You\'re officially back in the game! BEAST MODE activated! 🦁'],
    },
    exerciseStreak30: {
      icon: '🦁',
      title: '30-DAY WARRIOR!',
      msgs: ['A WHOLE MONTH! You\'re not just building a business — you\'re building a legend!'],
    },
    highScore: {
      icon: '⭐',
      title: 'PERFECT DAY!',
      msgs: ['100% productivity score! This is what peak performance looks like!'],
    },
    firstSplit: {
      icon: '🧩',
      title: 'SMART PLANNING!',
      msgs: ['You just split your first big task! That\'s expert-level thinking!'],
    },
    weeklyGoal: {
      icon: '🎯',
      title: 'WEEKLY GOAL HIT!',
      msgs: ['You earned your reward this week! Go celebrate — you deserve it!'],
    },
  };

  // --- Weekly Reward System ---
  const REWARD_CATALOG = {
    pizza:    { icon: '🍕', name: 'Pizza Night',     desc: 'Order your favorite pizza!',         goal: 'Exercise 4+ days this week' },
    movie:    { icon: '🎬', name: 'Movie Night',     desc: 'Pick a movie and fully enjoy it!',   goal: 'Complete 75%+ of tasks this week' },
    shopping: { icon: '🛍️', name: 'Shopping Trip',  desc: 'Buy something you\'ve been eyeing!', goal: 'Exercise 4+ days AND 75%+ tasks' },
    game:     { icon: '🎮', name: 'Gaming Night',    desc: 'No guilt — pure gaming tonight!',    goal: 'Complete 80%+ of tasks this week' },
    dessert:  { icon: '🍰', name: 'Dessert Treat',   desc: 'Order your favorite dessert!',       goal: 'Exercise 3+ days this week' },
    outing:   { icon: '🌳', name: 'Nature Outing',   desc: 'Go for a walk or picnic!',           goal: 'Exercise 5+ days this week' },
  };

  // Custom rewards (user-added via "+ Add Reward") aren't in REWARD_CATALOG,
  // so they get this generic unlock goal instead of a catalog-specific one.
  const CUSTOM_REWARD_GOAL_PCT = 70;

  // Look up display info for either a catalog reward or a user-added custom
  // reward, so callers never have to special-case "not in REWARD_CATALOG".
  function getRewardInfo(key, customRewards) {
    const catalogEntry = REWARD_CATALOG[key];
    if (catalogEntry) return catalogEntry;
    const custom = (customRewards || []).find(r => r.id === key);
    if (!custom) return null;
    return {
      icon: '⭐',
      name: custom.name,
      desc: `Enjoy your reward: ${custom.name}!`,
      goal: `Complete ${CUSTOM_REWARD_GOAL_PCT}%+ of tasks this week`,
    };
  }

  // Check which weekly rewards are unlocked
  function checkWeeklyRewards(weekStats) {
    const { exerciseDays, taskCompletionPct, selectedRewards, customRewards } = weekStats;
    const unlocked = [];

    if (selectedRewards.includes('pizza') && exerciseDays >= 4) unlocked.push('pizza');
    if (selectedRewards.includes('movie') && taskCompletionPct >= 75) unlocked.push('movie');
    if (selectedRewards.includes('shopping') && exerciseDays >= 4 && taskCompletionPct >= 75) unlocked.push('shopping');
    if (selectedRewards.includes('game') && taskCompletionPct >= 80) unlocked.push('game');
    if (selectedRewards.includes('dessert') && exerciseDays >= 3) unlocked.push('dessert');
    if (selectedRewards.includes('outing') && exerciseDays >= 5) unlocked.push('outing');

    (customRewards || []).forEach(r => {
      if (selectedRewards.includes(r.id) && taskCompletionPct >= CUSTOM_REWARD_GOAL_PCT) {
        unlocked.push(r.id);
      }
    });

    return unlocked;
  }

  // Get weekly stats from storage
  function getWeekStats(weekDates) {
    let exerciseDays = 0;
    let totalTasks   = 0;
    let doneTasks    = 0;

    for (const d of weekDates) {
      const plan = Storage.getDayPlan(d);
      if (!plan) continue;
      
      const dayDone = plan.exerciseDone === true || (plan.schedule || []).some(b => b.type === 'exercise' && b.status === 'done');
      if (dayDone) exerciseDays++;
      
      const tasks = Storage.getTasks(d);
      totalTasks += tasks.length;
      doneTasks  += tasks.filter(t => t.status === 'completed').length;
    }

    const taskCompletionPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
    return { exerciseDays, totalTasks, doneTasks, taskCompletionPct };
  }

  // Daily mini-rewards (end of day)
  function getDailyReward(score, exerciseDone) {
    if (score >= 90 && exerciseDone) return { icon: '🍿', msg: 'Perfect day! Movie night fully approved! Enjoy!' };
    if (score >= 80 && exerciseDone) return { icon: '🎬', msg: 'Excellent day + exercise done! You earned a Netflix episode tonight!' };
    if (exerciseDone)                return { icon: '☕', msg: 'Exercise done! Treat yourself to something nice tonight!' };
    if (score >= 80)                 return { icon: '✨', msg: 'Great productive day! Take a relaxing evening break!' };
    if (score >= 60)                 return { icon: '🙂', msg: 'Solid day. Tomorrow we push harder!' };
    return { icon: '💪', msg: 'Every day is a new chance. Tomorrow, we start strong!' };
  }

  // --- Quote Rotation ---
  let quoteIndex = Math.floor(Math.random() * QUOTES.length);

  function getNextQuote() {
    const q = QUOTES[quoteIndex];
    quoteIndex = (quoteIndex + 1) % QUOTES.length;
    return q;
  }

  function getRandomQuote() {
    return QUOTES[Math.floor(Math.random() * QUOTES.length)];
  }

  // --- Exercise Messages ---
  function getExerciseMotivation(skipDays, motivationStyle = 'supportive') {
    const motivations = motivationStyle === 'toughLove' ? EXERCISE_MOTIVATIONS_TOUGH : EXERCISE_MOTIVATIONS_SUPPORTIVE;
    const skipBank     = motivationStyle === 'toughLove' ? EXERCISE_SKIP_TOUGH : EXERCISE_SKIP_SUPPORTIVE;
    if (skipDays === 0) return motivations[Math.floor(Math.random() * motivations.length)];
    const msg = skipBank[Math.min(skipDays - 1, skipBank.length - 1)];
    return msg.replace('{skip}', skipDays);
  }

  // --- Streak Messages ---
  function getStreakMessage(dailyStreak, exerciseStreak) {
    if (exerciseStreak === 1) return '🏆 Exercise Day 1 complete! The journey begins!';
    if (exerciseStreak === 7) return '🔥 7 days of exercise! You\'re on FIRE!';
    if (exerciseStreak === 30) return '👑 30-day exercise legend!';
    if (dailyStreak === 7)   return '📅 7-day planning streak! Consistency is key!';
    if (dailyStreak === 30)  return '🏅 30-day planning master!';
    if (exerciseStreak > 0)  return `💪 Exercise streak: ${exerciseStreak} day${exerciseStreak > 1 ? 's' : ''}! Keep going!`;
    return `🔥 Day ${dailyStreak} of your journey! You're building momentum!`;
  }

  // --- Confetti ---
  function launchConfetti(count = 80) {
    const layer  = document.getElementById('confetti-layer');
    if (!layer) return;
    layer.innerHTML = '';

    const colors = ['#FF6B6B','#00E676','#FFB347','#4FC3F7','#CE93D8','#667EEA','#FFD54F'];
    const shapes = ['●', '■', '▲', '★'];

    for (let i = 0; i < count; i++) {
      const piece    = document.createElement('div');
      piece.className = 'confetti-piece';
      piece.textContent = shapes[Math.floor(Math.random() * shapes.length)];
      piece.style.cssText = `
        left: ${Math.random() * 100}%;
        color: ${colors[Math.floor(Math.random() * colors.length)]};
        font-size: ${8 + Math.random() * 12}px;
        animation-duration: ${2 + Math.random() * 2}s, ${1 + Math.random() * 1}s;
        animation-delay: ${Math.random() * 0.5}s;
        opacity: 0;
      `;
      layer.appendChild(piece);
    }

    setTimeout(() => { layer.innerHTML = ''; }, 5000);
  }

  // --- Float Emoji ---
  function floatEmoji(emoji, x, y) {
    const el    = document.createElement('div');
    el.className = 'float-emoji';
    el.textContent = emoji;
    el.style.cssText = `left: ${x}px; top: ${y}px;`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  return {
    QUOTES,
    REWARD_CATALOG,
    CUSTOM_REWARD_GOAL_PCT,
    CELEBRATION_MESSAGES,
    getRewardInfo,
    checkWeeklyRewards,
    getWeekStats,
    getDailyReward,
    getNextQuote,
    getRandomQuote,
    getExerciseMotivation,
    getStreakMessage,
    launchConfetti,
    floatEmoji,
  };
})();
