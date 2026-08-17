/* ============================================
   app.js — Main Application Controller
   ============================================ */

/* ================================================
   STATE
================================================ */
let AppState = {
  currentScreen:   'splash',
  currentDate:     null,
  viewingDate:     null,   // date user is viewing in timetable
  weekOffset:      0,      // 0 = current week
  todayPlan:       null,
  todaySchedule:   [],
  todayTasks:      [],
  pendingTasks:    [],     // from yesterday
  checkin: {
    energy:       'high',
    exerciseToday: true,
    sleepTime:    '23:00',
    tomorrowWake: '07:00',
  },
  taskModal: {
    mode:        'add',    // 'add' | 'edit'
    editingId:   null,
    priority:    'high',
    category:    'business',
  },
  blockModal: {
    block: null,
  },
  splitQueue: [],          // tasks needing split confirmation
  currentSplitTask: null,
  timelineInterval: null,
  quoteInterval:    null,
};

/* ================================================
   SCREEN NAVIGATION
================================================ */
function showScreen(id, direction = 'forward') {
  const current = document.querySelector('.screen.active');
  const next    = document.getElementById('screen-' + id);
  if (!next || current === next) return;

  if (current) {
    current.classList.add(direction === 'back' ? 'slide-out-right' : 'slide-out');
    setTimeout(() => current.classList.remove('active', 'slide-out', 'slide-out-right'), 300);
  }

  next.classList.add('active');
  AppState.currentScreen = id;

  // Screen-specific setup
  switch (id) {
    case 'day':     onEnterDay();     break;
    case 'week':    onEnterWeek();    break;
    case 'rewards': onEnterRewards(); break;
    case 'eod':     onEnterEOD();     break;
    case 'settings':onEnterSettings();break;
  }
}

function goToToday() {
  AppState.viewingDate = AppState.currentDate;
  if (AppState.currentScreen === 'day') {
    // Force re-render if already on the Day screen
    onEnterDay();
  } else {
    showScreen('day', 'back');
  }
}

/* ================================================
   APP INIT
================================================ */
async function init() {
  AppState.currentDate = Storage.todayStr();
  AppState.viewingDate = AppState.currentDate;

  // Apply theme on load
  const state = Storage.getState();
  applyTheme(state.theme || 'dark');

  // Keep the user's IANA timezone synced — the push-notification backend
  // has no other way to know their local day boundary/block times.
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (tz && state.timezone !== tz) Storage.setState({ timezone: tz });

  // Short splash delay
  await sleep(1500);

  // Setup Drawer Menu events early
  setupDrawerMenu();
  
  // Initialize block modal
  initBlockModal();

  if (!Storage.isSetupComplete()) {
    showScreen('onboarding');
    initOnboarding();
  } else {
    const state = Storage.getState();
    if (state.lastCheckinDate === AppState.currentDate) {
      // Already checked in today!
      proceedToTasks();
    } else {
      startMorningFlow();
    }
  }
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

/* ================================================
   ONBOARDING
================================================ */
function initOnboarding() {
  const steps   = ['onboard-step-1', 'onboard-step-2', 'onboard-step-3'];
  let stepIdx   = 0;

  function goTo(n) {
    document.getElementById(steps[stepIdx]).classList.remove('active');
    stepIdx = n;
    document.getElementById(steps[stepIdx]).classList.add('active');
  }

  document.getElementById('onboard-next-1').onclick = () => {
    const name = document.getElementById('onboard-name').value.trim() || 'Friend';
    Storage.setState({ name });
    goTo(1);
  };

  document.getElementById('onboard-next-2').onclick = () => {
    const wake  = document.getElementById('onboard-wake').value  || '07:00';
    const sleep = document.getElementById('onboard-sleep').value || '23:00';
    const weightCur = document.getElementById('onboard-weight-current').value;
    const weightTar = document.getElementById('onboard-weight-target').value;
    
    Storage.setState({ 
      defaultWakeTime: wake, 
      defaultSleepTime: sleep,
      currentWeight: weightCur ? Number(weightCur) : null,
      targetWeight: weightTar ? Number(weightTar) : null,
    });
    
    // Render custom rewards if any already exist (just in case)
    renderCustomRewardsPicker('onboard-reward-picker', 'onboard');
    goTo(2);
  };

  // Reward picker toggle
  document.getElementById('onboard-reward-picker').addEventListener('click', (e) => {
    if (e.target.classList.contains('reward-option')) {
      e.target.classList.toggle('selected');
    }
  });

  // Motivation style picker (single-select)
  document.getElementById('onboard-motivation-picker').addEventListener('click', (e) => {
    const btn = e.target.closest('.priority-btn');
    if (!btn) return;
    document.querySelectorAll('#onboard-motivation-picker .priority-btn').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    document.getElementById('onboard-motivation-hint').textContent = btn.dataset.style === 'toughLove'
      ? 'Includes some guilt-based nudges — pick this only if that kind of pressure genuinely motivates you.'
      : 'Encouraging nudges, no guilt-tripping. You can change this anytime in Settings.';
  });
  
  document.getElementById('onboard-add-reward').onclick = () => {
    const input = document.getElementById('onboard-custom-reward');
    if (input.value.trim()) addCustomReward(input.value.trim(), 'onboard');
    input.value = '';
  };

  document.getElementById('onboard-finish').onclick = () => {
    const selected = Array.from(document.querySelectorAll('#onboard-step-3 .reward-option.selected'))
                          .map(el => el.dataset.reward);
    const motivationBtn = document.querySelector('#onboard-motivation-picker .priority-btn.selected');
    Storage.setState({
      selectedRewards: selected.length > 0 ? selected : ['pizza','movie','shopping'],
      motivationStyle: motivationBtn ? motivationBtn.dataset.style : 'supportive',
      setupComplete:   true,
      lastCheckinDate: AppState.currentDate, // Count onboarding as a check-in
    });
    proceedToTasks();
  };
}

// Helper: Custom Rewards
function addCustomReward(name, context) {
  const state = Storage.getState();
  const custom = state.customRewards || [];
  const id = 'custom_' + Date.now();
  custom.push({ id, name });
  Storage.setState({ customRewards: custom });
  
  // Also auto-select it
  const sel = state.selectedRewards || [];
  sel.push(id);
  Storage.setState({ selectedRewards: sel });
  
  if (context === 'onboard') renderCustomRewardsPicker('onboard-reward-picker', 'onboard');
  if (context === 'settings') renderCustomRewardsPicker('settings-reward-picker', 'settings');
}

function renderCustomRewardsPicker(containerId, context) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const state = Storage.getState();
  const selected = state.selectedRewards || [];
  
  container.innerHTML = '';
  
  // Render default catalog
  Object.entries(Motivator.REWARD_CATALOG).forEach(([key, r]) => {
    const el = document.createElement('div');
    el.className = `reward-option ${selected.includes(key) ? 'selected' : ''}`;
    el.dataset.reward = key;
    el.textContent = `${r.icon} ${r.name}`;
    container.appendChild(el);
  });
  
  // Render custom rewards
  (state.customRewards || []).forEach(r => {
    const el = document.createElement('div');
    el.className = `reward-option custom-reward-opt ${selected.includes(r.id) ? 'selected' : ''}`;
    el.dataset.reward = r.id;
    el.textContent = `⭐ ${r.name}`;
    container.appendChild(el);
  });
  
  if (context === 'settings') {
    // Add event listeners for the new elements in settings
    Array.from(container.children).forEach(el => {
      el.addEventListener('click', () => el.classList.toggle('selected'));
    });
  }
}

/* ================================================
   DRAWER MENU LOGIC
================================================ */
function setupDrawerMenu() {
  const overlay = document.getElementById('drawer-menu');
  const closeBtn = document.getElementById('drawer-close');
  
  window.openDrawer = () => {
    overlay.classList.remove('hidden');
    const footerMsg = document.getElementById('drawer-footer-msg');
    if (footerMsg) footerMsg.textContent = `Stay consistent, ${Storage.getState().name}. 💪`;
  };
  window.closeDrawer = () => overlay.classList.add('hidden');
  
  closeBtn.onclick = window.closeDrawer;
  
  // Drawer navigation
  const navMap = {
    'drawer-nav-today':    goToToday,
    'drawer-nav-week':     () => showScreen('week'),
    'drawer-nav-rewards':  () => showScreen('rewards'),
    'drawer-nav-settings': () => showScreen('settings'),
  };
  
  Object.entries(navMap).forEach(([id, fn]) => {
    const btn = document.getElementById(id);
    if (btn) {
      btn.addEventListener('click', () => {
        window.closeDrawer();
        fn();
      });
    }
  });

  // Theme toggle in drawer
  const themeBtn = document.getElementById('drawer-theme-toggle');
  if (themeBtn) themeBtn.onclick = toggleTheme;

  // Firebase Auth Integration — wait for ES module to fully load
  const tryInitFirebase = (attempt = 0) => {
    if (window.FirebaseSync) {
      window.FirebaseSync.init((isLoggedIn, user) => {
        const authStatus = document.getElementById('auth-status');
        const btnLogin = document.getElementById('btn-login');
        const btnLogout = document.getElementById('btn-logout');
        
        if (!authStatus) return; // safeguard

        if (isLoggedIn) {
          authStatus.textContent = '✅ ' + user.email;
          authStatus.style.color = 'var(--color-exercise)';
          btnLogin.classList.add('hidden');
          btnLogout.classList.remove('hidden');
          // Push whatever accumulated locally before sign-in (timezone, any
          // pre-login usage) up to Firestore now — previously this only ever
          // happened if the user manually hit "Force Upload to Cloud".
          if (window.FirebaseSync.pushAllLocalData) {
            window.FirebaseSync.pushAllLocalData().catch(() => {});
          }
        } else {
          authStatus.textContent = 'Not logged in';
          authStatus.style.color = 'var(--text-secondary)';
          btnLogin.classList.remove('hidden');
          btnLogout.classList.add('hidden');
        }
      });
      
      const btnLogin = document.getElementById('btn-login');
      const btnLogout = document.getElementById('btn-logout');
      if (btnLogin) btnLogin.onclick = () => {
        window.FirebaseSync.login().catch(e => {
          if (e.code === 'auth/unauthorized-domain') {
            alert('Sign-in is only available on the live app at dayforge-gray.vercel.app — not locally.');
          }
        });
      };
      if (btnLogout) btnLogout.onclick = () => window.FirebaseSync.logout();
    } else if (attempt < 10) {
      setTimeout(() => tryInitFirebase(attempt + 1), 500);
    }
  };
  setTimeout(() => tryInitFirebase(), 1000);
}

/* ================================================
   THEME LOGIC
================================================ */
function applyTheme(theme) {
  if (theme === 'light') {
    document.body.classList.add('theme-light');
    if (document.getElementById('drawer-theme-icon')) document.getElementById('drawer-theme-icon').textContent = '☀️';
    if (document.getElementById('drawer-theme-text')) document.getElementById('drawer-theme-text').textContent = 'Light Mode';
    if (document.getElementById('settings-theme-toggle')) document.getElementById('settings-theme-toggle').textContent = 'Light Mode';
  } else {
    document.body.classList.remove('theme-light');
    if (document.getElementById('drawer-theme-icon')) document.getElementById('drawer-theme-icon').textContent = '🌙';
    if (document.getElementById('drawer-theme-text')) document.getElementById('drawer-theme-text').textContent = 'Dark Mode';
    if (document.getElementById('settings-theme-toggle')) document.getElementById('settings-theme-toggle').textContent = 'Dark Mode';
  }
}

function toggleTheme() {
  const current = Storage.getState().theme || 'dark';
  const newTheme = current === 'dark' ? 'light' : 'dark';
  Storage.setState({ theme: newTheme });
  applyTheme(newTheme);
}

/* ================================================
   MORNING CHECK-IN FLOW
================================================ */
function startMorningFlow() {
  const streaks = Storage.updateDailyStreak();
  const state   = Storage.getState();
  const streaks2 = Storage.getStreaks();

  // Request notifications
  Notifications.requestPermission();

  // Load pending tasks from yesterday
  const yesterday = Storage.offsetDateStr(-1);
  AppState.pendingTasks = Storage.getPendingFromDate(yesterday);

  // Update morning screen
  updateMorningGreeting(state.name);
  document.getElementById('streak-count').textContent       = streaks.daily || 1;
  document.getElementById('exercise-streak-num').textContent = streaks2.exercise || 0;

  // Exercise motivation message
  const skipDays = streaks2.exerciseSkippedDays || 0;
  document.getElementById('exercise-motivational-msg').textContent =
    Motivator.getExerciseMotivation(skipDays, state.motivationStyle);

  if (streaks2.exercise > 0) {
    document.querySelector('.exercise-streak-ring').classList.add('active');
  }

  // Set default times from state
  document.getElementById('today-sleep-time').value    = state.defaultSleepTime || '23:00';
  document.getElementById('tomorrow-wake-time').value  = state.defaultWakeTime  || '07:00';

  // Show morning screen
  showScreen('morning');
  initMorningSteps();
}

function updateMorningGreeting(name) {
  const h = new Date().getHours();
  let greeting = 'Good morning';
  if (h >= 12 && h < 17)  greeting = 'Good afternoon';
  else if (h >= 17)        greeting = 'Good evening';

  document.getElementById('morning-greeting').textContent = `${greeting}, ${name}! 🔥`;
  document.getElementById('morning-date').textContent     = Storage.formatDate(Storage.todayStr());
}

function initMorningSteps() {
  const h = new Date().getHours();
  // If it's 2 PM or later, we skip the exercise prompt for today
  let steps = ['step-energy', 'step-exercise', 'step-weight', 'step-sleep'];
  
  if (h >= 14) {
    steps = ['step-energy', 'step-weight', 'step-sleep'];
    AppState.checkin.exerciseToday = false;
  }

  let current = 0;

  function showStep(n) {
    // Hide all steps
    ['step-energy', 'step-exercise', 'step-weight', 'step-sleep'].forEach(s => {
      document.getElementById(s).classList.remove('active');
    });
    // Show new step
    current = n;
    document.getElementById(steps[current]).classList.add('active');
  }

  // Energy selection
  document.querySelectorAll('.energy-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.energy-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      AppState.checkin.energy = btn.dataset.energy;
    });
  });

  document.getElementById('energy-next').onclick = () => showStep(current + 1);

  // Exercise selection
  document.getElementById('exercise-yes').onclick = () => {
    document.getElementById('exercise-yes').classList.add('selected');
    document.getElementById('exercise-no').classList.remove('selected');
    document.getElementById('exercise-skip-reason').classList.add('hidden');
    AppState.checkin.exerciseToday = true;
  };

  document.getElementById('exercise-no').onclick = () => {
    document.getElementById('exercise-no').classList.add('selected');
    document.getElementById('exercise-yes').classList.remove('selected');
    document.getElementById('exercise-skip-reason').classList.remove('hidden');
    AppState.checkin.exerciseToday = false;
  };

  document.querySelectorAll('.skip-opt').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.skip-opt').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
  });

  document.getElementById('exercise-back').onclick = () => showStep(current - 1);
  document.getElementById('exercise-next').onclick = () => showStep(current + 1);
  
  // Weight selection
  const state = Storage.getState();
  if (state.currentWeight) document.getElementById('today-weight').value = state.currentWeight;
  
  document.getElementById('weight-back').onclick = () => showStep(current - 1);
  document.getElementById('weight-next').onclick = () => {
    const w = document.getElementById('today-weight').value;
    if (w) Storage.setState({ currentWeight: Number(w) });
    showStep(current + 1);
  };

  // Sleep & wake step
  document.getElementById('sleep-back').onclick = () => showStep(current - 1);
  document.getElementById('sleep-next').onclick  = () => {
    AppState.checkin.sleepTime    = document.getElementById('today-sleep-time').value;
    AppState.checkin.tomorrowWake = document.getElementById('tomorrow-wake-time').value;
    Storage.setState({ lastCheckinDate: AppState.currentDate });
    proceedToTasks();
  };
  
  showStep(0);

  // Sleep nudge — update dynamically
  document.getElementById('today-sleep-time').addEventListener('change', (e) => {
    const val   = e.target.value;
    const nudge = document.getElementById('sleep-nudge-msg');
    const [h]   = val.split(':').map(Number);
    if (h >= 23 || h === 0) {
      nudge.textContent = '⚠️ Sleeping past 11 PM reduces tomorrow\'s energy. Try 10:30 PM!';
      nudge.style.color = 'var(--color-business)';
    } else if (h < 22) {
      nudge.textContent = '✅ Great sleep time! You\'ll wake up refreshed.';
      nudge.style.color = 'var(--color-exercise)';
    } else {
      nudge.textContent = '💡 Goal: sleep by 10:30 PM for peak energy!';
      nudge.style.color = 'var(--color-meal)';
    }
  });
}

/* ================================================
   TASK SCREEN
================================================ */
function proceedToTasks() {
  AppState.todayTasks = Storage.getTasks(AppState.currentDate);

  // Show task screen
  document.getElementById('tasks-date-label').textContent = Storage.formatDateShort(AppState.currentDate);
  renderPendingSection();
  renderTodayTasksList();
  showScreen('tasks');
  initTaskScreen();
}

function renderPendingSection() {
  const section = document.getElementById('pending-section');
  const list    = document.getElementById('pending-tasks-list');

  if (!AppState.pendingTasks?.length) {
    section.classList.add('hidden');
    return;
  }

  section.classList.remove('hidden');
  list.innerHTML = '';
  AppState.pendingTasks.forEach(task => {
    const card = UI.renderTaskCard(task, {
      onCarry: (t) => carryTaskToToday(t),
      onDelete: (t) => {
        AppState.pendingTasks = AppState.pendingTasks.filter(p => p.id !== t.id);
        renderPendingSection();
      },
      onToggle: (t) => toggleTaskCompletion(t),
    });
    list.appendChild(card);
  });
}

function carryTaskToToday(task) {
  const modal = document.getElementById('modal-carry');
  const input = document.getElementById('carry-date-input');
  
  // Default to tomorrow
  const tmrw = new Date();
  tmrw.setDate(tmrw.getDate() + 1);
  input.value = Storage.toLocalDateStr(tmrw);
  
  modal.classList.remove('hidden');
  
  document.getElementById('carry-cancel').onclick = () => modal.classList.add('hidden');
  
  document.getElementById('carry-confirm').onclick = () => {
    const selectedDate = input.value;
    if (!selectedDate) return;
    
    const newTask = {
      ...task,
      id:     Storage.uuid(),
      status: 'pending',
      carried: true,
      originalDate: task.scheduledDate || Storage.offsetDateStr(-1),
      scheduledDate: selectedDate,
    };
    Storage.addTask(selectedDate, newTask);
    
    AppState.pendingTasks = AppState.pendingTasks.filter(p => p.id !== task.id);
    renderPendingSection();
    
    if (selectedDate === AppState.currentDate) {
      AppState.todayTasks = Storage.getTasks(AppState.currentDate);
      renderTodayTasksList();
    }
    
    modal.classList.add('hidden');
  };
}

function renderTodayTasksList() {
  const list = document.getElementById('today-tasks-list');
  const hint = document.getElementById('empty-tasks-hint');
  list.innerHTML = '';

  if (AppState.todayTasks.length === 0) {
    if (hint) hint.style.display = 'flex';
    return;
  }

  if (hint) hint.style.display = 'none';
  AppState.todayTasks.forEach(task => {
    const card = UI.renderTaskCard(task, {
      onEdit:   (t) => openTaskModal('edit', t),
      onDelete: (t) => deleteTask(t),
      onToggle: (t) => toggleTaskCompletion(t),
    });
    list.appendChild(card);
  });

  updateTasksProgress();
}

function updateTasksProgress() {
  const allTasks = [...(AppState.todayTasks || []), ...(AppState.pendingTasks || [])];
  const total = allTasks.length;
  const done  = allTasks.filter(t => t.status === 'completed').length;
  
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  
  const textEl = document.getElementById('tasks-daily-progress-text');
  const barEl  = document.getElementById('tasks-daily-progress-bar');
  if (textEl) textEl.textContent = `${done}/${total} tasks done`;
  if (barEl)  barEl.style.width  = `${pct}%`;
}

function updateWeekProgress() {
  const dates = Storage.getWeekDates(AppState.currentDate);
  let total = 0;
  let done = 0;
  
  dates.forEach(d => {
    const tasks = Storage.getTasks(d);
    total += tasks.length;
    done += tasks.filter(t => t.status === 'completed').length;
  });
  
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  
  const textEl = document.getElementById('week-progress-text');
  const barEl  = document.getElementById('week-progress-bar');
  if (textEl) textEl.textContent = `${done}/${total} tasks completed`;
  if (barEl)  barEl.style.width  = `${pct}%`;
}

function initTaskScreen() {
  document.getElementById('tasks-back').onclick  = () => showScreen('morning', 'back');
  document.getElementById('add-task-btn').onclick = () => openTaskModal('add');
  
  const dayAddBtn = document.getElementById('day-add-task-btn');
  if (dayAddBtn) dayAddBtn.onclick = () => openTaskModal('add');

  document.getElementById('tasks-generate').onclick = () => generateSchedule();

  // Task modal events
  document.getElementById('task-modal-close').onclick  = closeTaskModal;
  document.getElementById('task-modal-cancel').onclick = closeTaskModal;
  document.getElementById('task-modal-save').onclick   = saveTask;
  document.getElementById('modal-task').onclick = (e) => {
    if (e.target === document.getElementById('modal-task')) closeTaskModal();
  };

  // Priority picker
  document.querySelectorAll('.priority-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.priority-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      AppState.taskModal.priority = btn.dataset.priority;
    });
  });

  // Category picker
  document.querySelectorAll('.category-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.category-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      AppState.taskModal.category = btn.dataset.cat;
    });
  });

  // Estimate change → show size warning
  const checkSize = () => {
    const h    = parseInt(document.getElementById('task-hours').value   || '0');
    const m    = parseInt(document.getElementById('task-minutes').value || '0');
    const mins = h * 60 + m;
    const warn = document.getElementById('task-size-warning');
    if (warn) warn.classList.toggle('hidden', mins < Splitter.SPLIT_THRESHOLD_MIN);
  };

  document.getElementById('task-hours').addEventListener('input', checkSize);
  document.getElementById('task-minutes').addEventListener('change', checkSize);

  // Fixed Time Toggle
  const fixedCheck = document.getElementById('task-is-fixed');
  const fixedWrap  = document.getElementById('task-fixed-time-wrap');
  if (fixedCheck && fixedWrap) {
    fixedCheck.addEventListener('change', (e) => {
      fixedWrap.classList.toggle('hidden', !e.target.checked);
    });
  }
}

function openTaskModal(mode, task = null) {
  AppState.taskModal.mode = mode;
  AppState.taskModal.editingTask = task; // save reference

  if (mode === 'edit' && task) {
    AppState.taskModal.editingId  = task.id;
    AppState.taskModal.priority   = task.priority;
    AppState.taskModal.category   = task.category;
    document.getElementById('task-modal-title').textContent = 'Edit Task';
    document.getElementById('task-name').value    = task.name;
    document.getElementById('task-hours').value   = Math.floor(task.estimateMinutes / 60);
    document.getElementById('task-minutes').value = task.estimateMinutes % 60;
    document.getElementById('task-deadline').value = task.deadline || '';
    
    if (task.fixedTime) {
      document.getElementById('task-is-fixed').checked = true;
      document.getElementById('task-fixed-time-wrap').classList.remove('hidden');
      document.getElementById('task-fixed-time').value = task.fixedTime;
    } else {
      document.getElementById('task-is-fixed').checked = false;
      document.getElementById('task-fixed-time-wrap').classList.add('hidden');
      document.getElementById('task-fixed-time').value = '';
    }

    document.querySelectorAll('.priority-btn').forEach(b => {
      b.classList.toggle('selected', b.dataset.priority === task.priority);
    });
    document.querySelectorAll('.category-btn').forEach(b => {
      b.classList.toggle('selected', b.dataset.cat === task.category);
    });
  } else {
    AppState.taskModal.editingId = null;
    document.getElementById('task-modal-title').textContent = 'Add Task';
    document.getElementById('task-name').value    = '';
    document.getElementById('task-hours').value   = 1;
    document.getElementById('task-minutes').value = 0;
    document.getElementById('task-deadline').value = '';
    
    document.getElementById('task-is-fixed').checked = false;
    document.getElementById('task-fixed-time-wrap').classList.add('hidden');
    document.getElementById('task-fixed-time').value = '';
    
    AppState.taskModal.priority = 'high';
    AppState.taskModal.category = 'business';

    document.querySelectorAll('.priority-btn').forEach(b => b.classList.toggle('selected', b.dataset.priority === 'high'));
    document.querySelectorAll('.category-btn').forEach(b => b.classList.toggle('selected', b.dataset.cat === 'business'));
  }

  document.getElementById('task-size-warning').classList.add('hidden');
  document.getElementById('modal-task').classList.remove('hidden');
  document.getElementById('task-name').focus();
}

function closeTaskModal() {
  document.getElementById('modal-task').classList.add('hidden');
}

function saveTask() {
  const name    = document.getElementById('task-name').value.trim();
  if (!name)  { document.getElementById('task-name').focus(); return; }

  const hours   = parseInt(document.getElementById('task-hours').value   || '0');
  const mins    = parseInt(document.getElementById('task-minutes').value || '0');
  const estMin  = Math.max(hours * 60 + mins, 15);
  const deadline = document.getElementById('task-deadline').value || null;
  
  const isFixed = document.getElementById('task-is-fixed').checked;
  const fixedTime = isFixed ? (document.getElementById('task-fixed-time').value || null) : null;

  const task = {
    id:              AppState.taskModal.mode === 'edit' ? AppState.taskModal.editingId : Storage.uuid(),
    name,
    estimateMinutes: estMin,
    priority:        AppState.taskModal.priority,
    category:        AppState.taskModal.category,
    deadline,
    fixedTime,
    status:          'pending',
    scheduledDate:   AppState.viewingDate || AppState.currentDate,
    createdAt:       new Date().toISOString(),
    // Keep split metadata if it exists
    parentId:        AppState.taskModal.mode === 'edit' ? AppState.taskModal.editingTask?.parentId : undefined,
    splitIndex:      AppState.taskModal.mode === 'edit' ? AppState.taskModal.editingTask?.splitIndex : undefined,
    splitTotal:      AppState.taskModal.mode === 'edit' ? AppState.taskModal.editingTask?.splitTotal : undefined,
  };

  // --- Priority-Based Deadline Validation ---
  if (deadline && Splitter.needsSplit(task) && !task.splitTotal && !task.fixedTime) {
    const requiredDays = Splitter.getRequiredDays(estMin, task.priority);
    const availableDays = Splitter.daysUntilDeadline(deadline);
    
    if (availableDays < requiredDays) {
      // Too tight! Show extend modal.
      const capStr = Scheduler.displayDuration(Splitter.getCapacity(task.priority));
      document.getElementById('extend-modal-body').innerHTML = `
        <p style="margin-bottom:12px; color:var(--text-secondary)">
          You set this task as <strong style="color:var(--text-primary)">${task.priority.toUpperCase()} priority</strong>.
          That means you'll work on it max <strong>${capStr}</strong> per day to prevent burnout.
        </p>
        <p style="color:var(--color-business); margin-bottom: 12px;">
          At that pace, a ${Scheduler.displayDuration(estMin)} task requires <strong>${requiredDays} days</strong>, but your deadline is only <strong>${availableDays} day${availableDays === 1 ? '' : 's'}</strong> away!
        </p>
        <p>Please extend the deadline or cancel and increase the priority.</p>
      `;
      document.getElementById('modal-extend-deadline').classList.remove('hidden');
      
      document.getElementById('extend-cancel').onclick = () => {
        document.getElementById('modal-extend-deadline').classList.add('hidden');
      };
      
      document.getElementById('extend-confirm').onclick = () => {
        document.getElementById('modal-extend-deadline').classList.add('hidden');
        const newD = new Date();
        newD.setDate(newD.getDate() + requiredDays - 1);
        document.getElementById('task-deadline').value = Storage.toLocalDateStr(newD);
        saveTask(); // auto-save with new deadline
      };
      return; 
    }
  }

  const targetDate = task.scheduledDate;

  if (AppState.taskModal.mode === 'edit') {
    Storage.updateTask(targetDate, task.id, task);
  } else {
    Storage.addTask(targetDate, task);
  }

  if (targetDate === AppState.currentDate) {
    AppState.todayTasks = Storage.getTasks(AppState.currentDate);
    renderTodayTasksList();
  }

  // If schedule exists for this date, update it
  const existingPlan = Storage.getDayPlan(targetDate);
  if (existingPlan && existingPlan.schedule) {
    const tasks = Storage.getTasks(targetDate);
    const res = Scheduler.buildSchedule(targetDate, tasks, existingPlan);
    existingPlan.schedule = res.schedule;
    Storage.setDayPlan(targetDate, existingPlan);
    
    // Refresh if currently viewing
    if (AppState.currentScreen === 'day' && AppState.viewingDate === targetDate) {
      AppState.todaySchedule = res.schedule;
      UI.renderTimeline(res.schedule, existingPlan.wakeTime, existingPlan.sleepTime, openBlockModal);
      UI.updateDayProgress(res.schedule);
    }
  }

  closeTaskModal();

  // Check if this task needs splitting
  if (Splitter.needsSplit(task) && deadline) {
    AppState.splitQueue.push(task);
    setTimeout(showNextSplitDialog, 300);
  }
}

function deleteTask(task) {
  const targetDate = task.scheduledDate || AppState.currentDate;
  Storage.removeTask(targetDate, task.id);
  AppState.todayTasks = Storage.getTasks(AppState.currentDate);
  renderTodayTasksList();
}

function toggleTaskCompletion(task) {
  const targetDate = task.scheduledDate || AppState.currentDate;
  const newStatus  = task.status === 'completed' ? 'pending' : 'completed';
  Storage.updateTask(targetDate, task.id, { status: newStatus });

  // Update local state
  if (targetDate === AppState.currentDate) {
    AppState.todayTasks = Storage.getTasks(AppState.currentDate);
    renderTodayTasksList();
  } else {
    AppState.pendingTasks = AppState.pendingTasks.map(t =>
      t.id === task.id ? { ...t, status: newStatus } : t
    );
    renderPendingSection();
  }
  updateTasksProgress();
}

/* ================================================
   TASK SPLIT DIALOG
================================================ */
function showNextSplitDialog() {
  if (AppState.splitQueue.length === 0) return;
  const task = AppState.splitQueue.shift();
  AppState.currentSplitTask = task;

  const plan = Splitter.generateSplitPlan(task, 'equal');
  if (!plan || plan.length <= 1) return;

  const body = document.getElementById('split-modal-body');
  const days  = Splitter.daysUntilDeadline(task.deadline);
  body.innerHTML = `
    <div class="split-info-box">
      <p style="font-size:14px;margin-bottom:12px;color:var(--text-secondary)">
        <strong style="color:var(--text-primary)">"${UI.escHtml(task.name)}"</strong> needs
        <strong style="color:var(--color-business)">${Scheduler.displayDuration(task.estimateMinutes)}</strong>
        and your deadline is in <strong style="color:var(--color-meal)">${days} day${days !== 1 ? 's' : ''}</strong>.
        I'll split it like this:
      </p>
      <div>
        ${plan.map(p => `
          <div class="split-day-row">
            <span class="split-day-date">📅 ${p.dayLabel}</span>
            <span class="split-day-duration">⏱ ${Scheduler.displayDuration(p.minutes)}</span>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  document.getElementById('modal-split').classList.remove('hidden');

  document.getElementById('split-confirm').onclick = () => {
    const subTasks = Splitter.applySplit(task, plan);
    // Remove original task
    Storage.removeTask(AppState.currentDate, task.id);
    // Add today's portion
    const todayPart = subTasks.find(t => t.scheduledDate === AppState.currentDate);
    if (todayPart) Storage.addTask(AppState.currentDate, todayPart);
    // Add future portions
    subTasks.filter(t => t.scheduledDate !== AppState.currentDate).forEach(t => {
      Storage.addTask(t.scheduledDate, t);
    });
    AppState.todayTasks = Storage.getTasks(AppState.currentDate);
    renderTodayTasksList();
    document.getElementById('modal-split').classList.add('hidden');
    UI.celebrate('🧩', 'Smart Split Done!', 
      `"${task.name}" is now split across ${plan.length} days. You're thinking like a pro!`);
    showNextSplitDialog();
  };

  document.getElementById('split-keep-one').onclick = () => {
    document.getElementById('modal-split').classList.add('hidden');
    showNextSplitDialog();
  };
}

/* ================================================
   SCHEDULE GENERATION
================================================ */
function generateSchedule() {
  const state    = Storage.getState();
  const tasks    = Storage.getTasks(AppState.currentDate);

  if (tasks.length === 0) {
    // Allow empty day
  }

  const dayConfig = {
    wakeTime:      state.defaultWakeTime || '07:00',
    sleepTime:     AppState.checkin.sleepTime || state.defaultSleepTime || '23:00',
    energyLevel:   AppState.checkin.energy,
    exerciseToday: AppState.checkin.exerciseToday,
  };

  const result = Scheduler.buildSchedule(AppState.currentDate, tasks, dayConfig);
  const existingPlan = Storage.getDayPlan(AppState.currentDate);

  AppState.todaySchedule = result.schedule;

  // Save plan
  Storage.setDayPlan(AppState.currentDate, {
    date:          AppState.currentDate,
    wakeTime:      dayConfig.wakeTime,
    sleepTime:     dayConfig.sleepTime,
    energyLevel:   dayConfig.energyLevel,
    exercisePlanned: dayConfig.exerciseToday,
    exerciseDone:   existingPlan ? (existingPlan.exerciseDone || false) : false,
    schedule:      result.schedule,
    generatedAt:   new Date().toISOString(),
  });

  // Save tomorrow's wake time for pre-planning
  Storage.updateDayPlan(Storage.offsetDateStr(1), {
    wakeTime: AppState.checkin.tomorrowWake,
  });

  // Show preview
  showPreview(result);
}

function showPreview(result) {
  const tasks     = AppState.todaySchedule.filter(b => b.blockType === 'task');
  const breaks    = AppState.todaySchedule.filter(b => b.type === 'break');

  UI.renderPreviewStats({
    taskCount:  tasks.length,
    workHours:  Math.round(result.totalWorkMin / 60 * 10) / 10,
    breakCount: breaks.length,
  });

  UI.renderPreview(AppState.todaySchedule, result.overflowTasks);

  document.getElementById('preview-date-label').textContent =
    Storage.formatDateShort(AppState.currentDate);

  showScreen('preview');
  initPreviewScreen();
}

function initPreviewScreen() {
  document.getElementById('preview-back').onclick = () => showScreen('tasks', 'back');
  document.getElementById('preview-confirm').onclick = () => {
    // Schedule notifications
    Notifications.scheduleAll(AppState.todaySchedule);
    showScreen('day');
  };
}

/* ================================================
   DAY VIEW
================================================ */
function onEnterDay() {
  const state = Storage.getState();
  const plan  = Storage.getDayPlan(AppState.viewingDate);

  if (plan?.schedule) AppState.todaySchedule = plan.schedule;

  const isToday   = AppState.viewingDate === AppState.currentDate;
  document.getElementById('day-view-title').textContent =
    isToday ? `Good ${getTimeOfDay()}, ${state.name}! 🕐 ${getCurrentTimeStr()}` : 'Viewing Past Day';
  document.getElementById('day-view-date').textContent =
    Storage.formatDateShort(AppState.viewingDate);

  // Render timeline
  UI.renderTimeline(
    AppState.todaySchedule,
    plan?.wakeTime || state.defaultWakeTime || '07:00',
    plan?.sleepTime || state.defaultSleepTime || '23:00',
    openBlockModal
  );

  UI.updateDayProgress(AppState.todaySchedule);

  // Motivational quote
  updateQuote();

  // Re-schedule notification timers for the rest of today's blocks. Timers
  // are page-lifetime only (setTimeout), so without this, a page reload or
  // reopened tab silently kills all remaining alerts for the day — this is
  // what re-arms them whenever the day screen loads, not just right after
  // "Start My Day".
  if (isToday) Notifications.scheduleAll(AppState.todaySchedule);

  // Live updates every minute
  clearInterval(AppState.timelineInterval);
  if (isToday) {
    AppState.timelineInterval = setInterval(() => {
      const wakeMin = Scheduler.toMin(plan?.wakeTime || '07:00');
      UI.updateCurrentTimeLine(wakeMin);
      checkAutoCompleteBlocks();
      // Keep greeting time live
      document.getElementById('day-view-title').textContent =
        `Good ${getTimeOfDay()}, ${state.name}! 🕐 ${getCurrentTimeStr()}`;
    }, 60000);
  }

  // Quote rotation every 30 seconds
  clearInterval(AppState.quoteInterval);
  AppState.quoteInterval = setInterval(updateQuote, 30000);

  // Check if end of day
  checkEndOfDay();

  initDayScreen();
}

function getTimeOfDay() {
  const h = new Date().getHours();
  if (h >= 5  && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 21) return 'evening';
  return 'night'; // 9 PM – 5 AM
}

function getCurrentTimeStr() {
  const now = new Date();
  const h   = now.getHours();
  const m   = now.getMinutes();
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hr   = h % 12 || 12;
  return `${hr}:${String(m).padStart(2,'0')} ${ampm}`;
}

function updateQuote() {
  const el = document.getElementById('quote-text');
  if (el) el.textContent = Motivator.getNextQuote();
}

function initDayScreen() {
  document.getElementById('goto-week-btn').onclick = () => showScreen('week');
  document.getElementById('day-settings-btn').onclick = () => showScreen('settings');

  document.getElementById('nav-today').onclick   = goToToday;
  document.getElementById('nav-week').onclick    = () => showScreen('week');
  document.getElementById('nav-rewards').onclick = () => showScreen('rewards');
  document.getElementById('nav-settings').onclick= () => showScreen('settings');

  document.getElementById('day-menu-btn').onclick = () => {
    if (window.openDrawer) window.openDrawer();
  };
}

function checkEndOfDay() {
  const h = new Date().getHours();
  if (h >= 21) {
    // Show end-of-day hint
    document.getElementById('day-menu-btn').title = 'End of Day Summary';
  }
}

function checkAutoCompleteBlocks() {
  // Past blocks auto-marked as "missed" if still upcoming
  const nowM = new Date().getHours() * 60 + new Date().getMinutes();
  let changed = false;
  AppState.todaySchedule = AppState.todaySchedule.map(block => {
    if (block.blockType === 'task' && block.status === 'upcoming' && block.endMin < nowM - 30) {
      changed = true;
      return { ...block, status: 'missed' };
    }
    return block;
  });
  if (changed) {
    Storage.updateDayPlan(AppState.currentDate, { schedule: AppState.todaySchedule });
    UI.updateDayProgress(AppState.todaySchedule);
  }
}

/* ================================================
   BLOCK ACTION MODAL
================================================ */
function openBlockModal(block) {
  AppState.blockModal.block = block;
  document.getElementById('block-modal-title').textContent = block.label;
  document.getElementById('block-modal-time').textContent  =
    `${Scheduler.displayTime(block.startTime)} – ${Scheduler.displayTime(block.endTime)}`;

  const totalHours = (block.durationMin / 60).toFixed(1);
  document.getElementById('block-modal-duration').textContent = `Total: ${totalHours}h`;

  // Show progress section only for task blocks
  const progressSection = document.getElementById('block-progress-section');
  const hoursInput = document.getElementById('block-hours-done');
  const carryBtn = document.getElementById('block-carry-rem');
  if (block.blockType === 'task') {
    progressSection.classList.remove('hidden');
    carryBtn.style.display = 'block';
    const doneHrs = block.hoursDone || 0;
    hoursInput.value = doneHrs > 0 ? doneHrs : '';
    const pct = Math.min(Math.round((doneHrs / (block.durationMin / 60)) * 100), 100);
    document.getElementById('block-progress-bar').style.width = `${pct}%`;
    document.getElementById('block-hours-label').textContent = `/ ${totalHours}h total`;

    hoursInput.oninput = () => {
      const v = parseFloat(hoursInput.value) || 0;
      const p = Math.min(Math.round((v / parseFloat(totalHours)) * 100), 100);
      document.getElementById('block-progress-bar').style.width = `${p}%`;
      document.getElementById('block-hours-label').textContent = `${p}% done / ${totalHours}h total`;
    };
  } else {
    progressSection.classList.add('hidden');
    carryBtn.style.display = 'none';
  }

  const btnDone = document.getElementById('block-done');
  const btnSnooze = document.getElementById('block-snooze');
  const btnSkip = document.getElementById('block-skip');
  const btnUndo = document.getElementById('block-undo-done');

  if (block.status === 'done') {
    btnDone.classList.add('hidden');
    btnSnooze.classList.add('hidden');
    btnSkip.classList.add('hidden');
    if (btnUndo) btnUndo.classList.remove('hidden');
  } else {
    btnDone.classList.remove('hidden');
    btnSnooze.classList.remove('hidden');
    btnSkip.classList.remove('hidden');
    if (btnUndo) btnUndo.classList.add('hidden');
  }

  document.getElementById('block-notes').value = block.notes || '';
  document.getElementById('modal-block').classList.remove('hidden');
}

function closeBlockModal() {
  document.getElementById('modal-block').classList.add('hidden');
}

// Init block modal — called explicitly from init()
function initBlockModal() {
  const closeBtn = document.getElementById('block-modal-close');
  const overlay  = document.getElementById('modal-block');
  if (!closeBtn || !overlay) {
    console.error('Block modal elements not found!');
    return;
  }

  closeBtn.onclick = closeBlockModal;
  overlay.onclick  = (e) => { if (e.target === overlay) closeBlockModal(); };

  document.getElementById('block-done').onclick = () => {
    const block = AppState.blockModal.block;
    if (!block) return;

    updateBlockStatus(block.id, 'done');
    closeBlockModal();

    // Exercise done!
    if (block.type === 'exercise') {
      Storage.updateExerciseStreak(true);
      Storage.updateDayPlan(AppState.currentDate, { exerciseDone: true });
      const streaks = Storage.getStreaks();

      if (streaks.exercise === 1) {
        setTimeout(() => {
          Motivator.launchConfetti(150);
          UI.celebrate('🏆', 'EXERCISE DAY 1 DONE!',
            'You actually did it! After 2 years, Day 1 is COMPLETE! The hardest day is behind you forever! 💪');
        }, 500);
      } else if (streaks.exercise === 7) {
        setTimeout(() => {
          Motivator.launchConfetti(150);
          UI.celebrate('🔥', '7-DAY EXERCISE STREAK!',
            'ONE FULL WEEK! You\'re officially back in the game! BEAST MODE activated! 🦁');
        }, 500);
      } else {
        Motivator.launchConfetti(60);
        setTimeout(() => {
          UI.celebrate('💪', `Exercise Day ${streaks.exercise}!`,
            `Streak: ${streaks.exercise} day${streaks.exercise > 1 ? 's' : ''}! Every rep counts! 🔥`);
        }, 300);
      }
    }

    // Check if all tasks done
    const taskBlocks = AppState.todaySchedule.filter(b => b.blockType === 'task');
    const allDone    = taskBlocks.length > 0 && taskBlocks.every(b => b.status === 'done');
    if (allDone) {
      setTimeout(() => {
        Motivator.launchConfetti(200);
        UI.celebrate('🎉', 'ALL TASKS DONE!',
          'You crushed every single task today! This is what building a business looks like! 🚀');
      }, 1500);
    }

    // Float emoji at block position
    Motivator.floatEmoji('✅', window.innerWidth / 2, window.innerHeight / 2);
  };

  if (document.getElementById('block-undo-done')) {
    document.getElementById('block-undo-done').onclick = () => {
      const block = AppState.blockModal.block;
      if (!block) return;

      // Revert block status
      updateBlockStatus(block.id, 'upcoming');

      // If it was an exercise block, also unset exerciseDone and recompute streak
      if (block.type === 'exercise') {
        const date = AppState.viewingDate || AppState.currentDate;
        // Check if there are any OTHER done exercise blocks for this day
        const otherDoneExercise = AppState.todaySchedule.some(
          b => b.id !== block.id && b.type === 'exercise' && b.status === 'done'
        );
        if (!otherDoneExercise) {
          Storage.updateDayPlan(date, { exerciseDone: false });
        }
        // Always recompute from ground truth
        Storage.recomputeExerciseStreak();
      }

      closeBlockModal();
    };
  }

  document.getElementById('block-snooze').onclick = () => {
    const block = AppState.blockModal.block;
    if (!block) return;
    // Snooze = push start 15 min
    AppState.todaySchedule = AppState.todaySchedule.map(b => {
      if (b.id !== block.id) return b;
      const newStart = b.startMin + 15;
      const newEnd   = b.endMin   + 15;
      return { ...b, startMin: newStart, endMin: newEnd,
               startTime: Scheduler.fromMin(newStart), endTime: Scheduler.fromMin(newEnd) };
    });
    Storage.updateDayPlan(AppState.currentDate, { schedule: AppState.todaySchedule });
    const plan = Storage.getDayPlan(AppState.currentDate);
    UI.renderTimeline(AppState.todaySchedule, plan?.wakeTime || '07:00', plan?.sleepTime || '23:30', openBlockModal);
    closeBlockModal();
  };

  document.getElementById('block-skip').onclick = () => {
    const block = AppState.blockModal.block;
    if (!block) return;
    updateBlockStatus(block.id, 'skipped');
    closeBlockModal();
  };

  // Log partial progress
  document.getElementById('block-log-progress').onclick = () => {
    const block = AppState.blockModal.block;
    if (!block) return;
    const hrs = parseFloat(document.getElementById('block-hours-done').value) || 0;
    const notes = document.getElementById('block-notes').value;
    AppState.todaySchedule = AppState.todaySchedule.map(b =>
      b.id === block.id ? { ...b, hoursDone: hrs, notes } : b
    );
    Storage.updateDayPlan(AppState.viewingDate || AppState.currentDate, { schedule: AppState.todaySchedule });
    const plan = Storage.getDayPlan(AppState.viewingDate || AppState.currentDate);
    UI.renderTimeline(AppState.todaySchedule, plan?.wakeTime || '07:00', plan?.sleepTime || '23:30', openBlockModal);
    closeBlockModal();
  };

  // Carry Forward Remaining
  document.getElementById('block-carry-rem').onclick = () => {
    const block = AppState.blockModal.block;
    if (!block || block.blockType !== 'task') return;
    
    const hrs = parseFloat(document.getElementById('block-hours-done').value) || 0;
    const notes = document.getElementById('block-notes').value;
    const totalHrs = block.durationMin / 60;
    const remMins = Math.round((totalHrs - hrs) * 60);

    if (remMins <= 0) {
      updateBlockStatus(block.id, 'done');
      closeBlockModal();
      return;
    }

    // Mark current block as done for today (they finished their session)
    AppState.todaySchedule = AppState.todaySchedule.map(b =>
      b.id === block.id ? { ...b, hoursDone: hrs, notes, status: 'done' } : b
    );
    const date = AppState.viewingDate || AppState.currentDate;
    Storage.updateDayPlan(date, { schedule: AppState.todaySchedule });

    // Carry forward remaining to tomorrow
    if (block.taskId) {
      const originalTask = (Storage.getTasks(date) || []).find(t => t.id === block.taskId);
      if (originalTask) {
        const nextDate = Storage.offsetDateStr(1);
        const newTask = {
          ...originalTask,
          id: Storage.uuid(),
          status: 'pending',
          carried: true,
          estimateMinutes: remMins,
          originalDate: originalTask.scheduledDate || date,
          scheduledDate: nextDate,
        };
        Storage.addTask(nextDate, newTask);
      }
    }

    const plan = Storage.getDayPlan(date);
    UI.renderTimeline(AppState.todaySchedule, plan?.wakeTime || '07:00', plan?.sleepTime || '23:30', openBlockModal);
    closeBlockModal();
    
    // Float emoji feedback
    const emoji = document.createElement('div');
    emoji.textContent = '➡️';
    emoji.style.position = 'fixed';
    emoji.style.left = '50%';
    emoji.style.top = '50%';
    emoji.style.transform = 'translate(-50%, -50%)';
    emoji.style.fontSize = '48px';
    emoji.style.zIndex = '9999';
    emoji.style.animation = 'floatUp 1.5s ease-out forwards';
    document.body.appendChild(emoji);
    setTimeout(() => emoji.remove(), 1500);
  };

  // Delete the task from schedule and task list
  document.getElementById('block-delete').onclick = () => {
    const block = AppState.blockModal.block;
    if (!block) return;
    if (!confirm(`Remove "${block.label}" from today's schedule?`)) return;

    // Remove from schedule
    AppState.todaySchedule = AppState.todaySchedule.filter(b => b.id !== block.id);
    Storage.updateDayPlan(AppState.viewingDate || AppState.currentDate, { schedule: AppState.todaySchedule });

    // Also remove from tasks list if it has a taskId
    if (block.taskId) {
      const date = AppState.viewingDate || AppState.currentDate;
      Storage.removeTask(date, block.taskId);
      AppState.todayTasks = Storage.getTasks(AppState.currentDate);
    }

    const plan = Storage.getDayPlan(AppState.viewingDate || AppState.currentDate);
    UI.renderTimeline(AppState.todaySchedule, plan?.wakeTime || '07:00', plan?.sleepTime || '23:30', openBlockModal);
    UI.updateDayProgress(AppState.todaySchedule);
    closeBlockModal();
  };
}

function updateBlockStatus(blockId, status) {
  AppState.todaySchedule = AppState.todaySchedule.map(b =>
    b.id === blockId ? { ...b, status, notes: document.getElementById('block-notes')?.value || '' } : b
  );

  // Also update task status if it's a task block
  const block = AppState.todaySchedule.find(b => b.id === blockId);
  if (block?.taskId) {
    Storage.updateTask(AppState.currentDate, block.taskId, {
      status: status === 'done' ? 'completed' : status,
    });
  }

  Storage.updateDayPlan(AppState.currentDate, { schedule: AppState.todaySchedule });
  const plan = Storage.getDayPlan(AppState.currentDate);
  UI.renderTimeline(AppState.todaySchedule, plan?.wakeTime || '07:00', plan?.sleepTime || '23:30', openBlockModal);
  UI.updateDayProgress(AppState.todaySchedule);
}

/* ================================================
   WEEK VIEW
================================================ */
function onEnterWeek() {
  const weekDates = Storage.getWeekDates();
  document.getElementById('week-title').textContent =
    `${Storage.formatDateShort(weekDates[0])} – ${Storage.formatDateShort(weekDates[6])}`;

  UI.renderWeekGrid(weekDates, (dateStr) => {
    AppState.viewingDate = dateStr;
    const plan = Storage.getDayPlan(dateStr);
    if (plan?.schedule) {
      AppState.todaySchedule = plan.schedule;
    } else if (dateStr === AppState.currentDate) {
      // Generate if missing
    }
    showScreen('day');
  });

  updateWeekProgress();

  document.getElementById('week-settings-btn').onclick = () => showScreen('settings');
  document.getElementById('week-prev').onclick         = () => {
    AppState.weekOffset--;
    const dates = Storage.getWeekDates();
    const offset = dates.map((d, i) => {
      const dd = new Date(d + 'T00:00:00');
      dd.setDate(dd.getDate() + AppState.weekOffset * 7);
      return Storage.toLocalDateStr(dd);
    });
    UI.renderWeekGrid(offset, (dateStr) => {
      AppState.viewingDate = dateStr;
      showScreen('day');
    });
  };
  document.getElementById('week-next').onclick = () => {
    AppState.weekOffset++;
    const dates = Storage.getWeekDates();
    const offset = dates.map((d, i) => {
      const dd = new Date(d + 'T00:00:00');
      dd.setDate(dd.getDate() + AppState.weekOffset * 7);
      return Storage.toLocalDateStr(dd);
    });
    UI.renderWeekGrid(offset, (dateStr) => {
      AppState.viewingDate = dateStr;
      showScreen('day');
    });
  };

  // Bottom nav wiring
  const weekNavMap = {
    'week-nav-today':    goToToday,
    'week-nav-rewards':  () => showScreen('rewards'),
    'week-nav-settings': () => showScreen('settings'),
  };
  Object.entries(weekNavMap).forEach(([id, fn]) => {
    const btn = document.getElementById(id);
    if (btn) btn.onclick = fn;
  });
}

/* ================================================
   REWARDS
================================================ */
function onEnterRewards() {
  UI.renderRewards();
  
  // Render Fitness Progress
  const state = Storage.getState();
  const card = document.getElementById('fitness-goal-card');
  if (state.currentWeight && state.targetWeight) {
    card.style.display = 'block';
    // Assume start weight is max observed, or just calculate pct based on a reasonable start. 
    // Let's just do a simple absolute distance. Or if they are losing weight:
    // If target < current, progress is moving towards target.
    // For simplicity, let's just show current vs target raw, and if we have a starting weight we can do pct.
    // Assuming 0% is startWeight (we don't have it, let's assume current + 10 as a fake start if missing)
    let start = state.targetWeight > state.currentWeight ? state.targetWeight - 10 : state.targetWeight + 10; 
    let totalDrop = Math.abs(start - state.targetWeight);
    let curDrop = Math.abs(start - state.currentWeight);
    let pct = Math.min((curDrop / totalDrop) * 100, 100);
    if (pct < 0) pct = 0;
    
    document.getElementById('fitness-weight-text').textContent = `${state.currentWeight}kg → ${state.targetWeight}kg (${Math.round(pct)}%)`;
    document.getElementById('fitness-weight-bar').style.width = `${pct}%`;
  } else {
    card.style.display = 'none';
  }

  document.getElementById('rewards-back').onclick      = () => showScreen('day', 'back');
  document.getElementById('rew-nav-today').onclick     = goToToday;
  document.getElementById('rew-nav-week').onclick      = () => showScreen('week');
  document.getElementById('rew-nav-settings').onclick  = () => showScreen('settings');
}

/* ================================================
   END OF DAY
================================================ */
function onEnterEOD() {
  const plan     = Storage.getDayPlan(AppState.currentDate) || {};
  const schedule = plan.schedule || AppState.todaySchedule || [];

  const score    = Scheduler.calcDayScore(schedule, plan.exerciseDone);
  const taskBlks = schedule.filter(b => b.blockType === 'task');
  const done     = taskBlks.filter(b => b.status === 'done').length;
  const skipped  = taskBlks.filter(b => b.status === 'skipped' || b.status === 'missed').length;
  const workMin  = taskBlks.filter(b => b.status === 'done').reduce((s, b) => s + b.durationMin, 0);

  const reward   = Motivator.getDailyReward(score, plan.exerciseDone);
  const pending  = (Storage.getTasks(AppState.currentDate) || []).filter(t =>
    t.status === 'pending' || t.status === 'in_progress'
  );

  UI.renderEOD(score, {
    done,
    skipped,
    workHours: Math.round(workMin / 60 * 10) / 10,
    exercised: plan.exerciseDone,
  }, reward, pending);

  // Check weekly rewards
  const weekDates  = Storage.getWeekDates();
  const weekStats  = Motivator.getWeekStats(weekDates);
  const state      = Storage.getState();
  const unlocked   = Motivator.checkWeeklyRewards({ ...weekStats, selectedRewards: state.selectedRewards, customRewards: state.customRewards });

  if (unlocked.length > 0 && new Date().getDay() === 0) { // Sunday
    unlocked.forEach(key => {
      const r = Motivator.getRewardInfo(key, state.customRewards);
      if (!r) return;
      Storage.addWeekReward({ type: key });
      setTimeout(() => {
        Motivator.launchConfetti(150);
        UI.celebrate('🎉', 'WEEKLY REWARD UNLOCKED!',
          `${r.icon} ${r.name} — ${r.desc} You earned it! 🏆`);
      }, 2000);
    });
  }

  if (score >= 100) Motivator.launchConfetti(200);

  document.getElementById('eod-plan-tomorrow').onclick = () => {
    AppState.currentDate = Storage.offsetDateStr(1);
    AppState.viewingDate = AppState.currentDate;
    AppState.todayTasks  = [];
    AppState.todaySchedule = [];
    startMorningFlow();
  };
}

/* ================================================
   SETTINGS
================================================ */
function onEnterSettings() {
  const state = Storage.getState();
  document.getElementById('settings-name').value      = state.name || 'Friend';
  document.getElementById('settings-wake').value      = state.defaultWakeTime  || '07:00';
  document.getElementById('settings-sleep').value     = state.defaultSleepTime || '23:00';
  document.getElementById('settings-notif').checked   = state.notificationsOn  !== false;
  document.getElementById('settings-sound').checked   = state.soundOn === true;

  // Motivation style picker
  const motivationHint = document.getElementById('settings-motivation-hint');
  const setMotivationHint = (style) => {
    motivationHint.textContent = style === 'toughLove'
      ? 'Includes some guilt-based nudges — pick this only if that kind of pressure genuinely motivates you.'
      : 'Encouraging nudges, no guilt-tripping.';
  };
  document.querySelectorAll('#settings-motivation-picker .priority-btn').forEach(b => {
    b.classList.toggle('selected', b.dataset.style === (state.motivationStyle || 'supportive'));
  });
  setMotivationHint(state.motivationStyle || 'supportive');
  document.getElementById('settings-motivation-picker').onclick = (e) => {
    const btn = e.target.closest('.priority-btn');
    if (!btn) return;
    document.querySelectorAll('#settings-motivation-picker .priority-btn').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    setMotivationHint(btn.dataset.style);
  };

  // Theme toggle in settings
  const sThemeBtn = document.getElementById('settings-theme-toggle');
  if (sThemeBtn) {
    sThemeBtn.textContent = state.theme === 'light' ? 'Light Mode' : 'Dark Mode';
    sThemeBtn.onclick = toggleTheme;
  }

  if (state.currentWeight) document.getElementById('settings-weight-current').value = state.currentWeight;
  document.getElementById('settings-weight-target').value  = state.targetWeight || '';

  // Reward picker
  renderCustomRewardsPicker('settings-reward-picker', 'settings');
  
  document.getElementById('settings-add-reward').onclick = () => {
    const input = document.getElementById('settings-custom-reward');
    if (input.value.trim()) addCustomReward(input.value.trim(), 'settings');
    input.value = '';
  };

  document.getElementById('settings-back').onclick      = () => showScreen('day', 'back');
  document.getElementById('set-nav-today').onclick      = goToToday;
  document.getElementById('set-nav-week').onclick       = () => showScreen('week');
  document.getElementById('set-nav-rewards').onclick    = () => showScreen('rewards');

  document.getElementById('settings-save').onclick = () => {
    const selected = Array.from(document.querySelectorAll('#settings-reward-picker .reward-option.selected'))
                          .map(el => el.dataset.reward);
    const weightCur = document.getElementById('settings-weight-current').value;
    const weightTar = document.getElementById('settings-weight-target').value;
    const motivationBtn = document.querySelector('#settings-motivation-picker .priority-btn.selected');

    Storage.setState({
      name:            document.getElementById('settings-name').value.trim() || 'Friend',
      motivationStyle: motivationBtn ? motivationBtn.dataset.style : 'supportive',
      defaultWakeTime: document.getElementById('settings-wake').value,
      defaultSleepTime:document.getElementById('settings-sleep').value,
      notificationsOn: document.getElementById('settings-notif').checked,
      soundOn:         document.getElementById('settings-sound').checked,
      selectedRewards: selected,
      currentWeight:   weightCur ? Number(weightCur) : null,
      targetWeight:    weightTar ? Number(weightTar) : null,
    });

    if (document.getElementById('settings-notif').checked) {
      Notifications.requestPermission().then(granted => {
        if (granted) {
          Notifications.scheduleAll(AppState.todaySchedule);
          Notifications.sendTest();
        } else {
          alert('Please allow notifications in your browser settings to receive alerts.');
        }
      });
    }

    // Wipe future schedules so changes (like job end date) take effect immediately
    for (let i = 1; i <= 30; i++) {
      const d = Storage.offsetDateStr(i);
      const p = Storage.getDayPlan(d);
      if (p && p.schedule) {
        p.schedule = null; // force regenerate
        Storage.setDayPlan(d, p);
      }
    }

    showScreen('day', 'back');
  };

  document.getElementById('settings-force-sync').onclick = async () => {
    const btn = document.getElementById('settings-force-sync');
    if (!window.FirebaseSync || !window.FirebaseSync.pushAllLocalData) {
      alert('You must be logged in to sync data.');
      return;
    }
    const origText = btn.textContent;
    btn.textContent = 'Uploading...';
    try {
      await window.FirebaseSync.pushAllLocalData();
      btn.textContent = '✅ Synced to Cloud!';
    } catch (e) {
      btn.textContent = '❌ Sync Failed';
      alert('Sync Error: ' + (e.message || 'Network Timeout'));
    }
    setTimeout(() => { btn.textContent = origText; }, 3000);
  };

  document.getElementById('settings-reset').onclick = () => {
    if (confirm('Reset all data? This cannot be undone.')) {
      Storage.resetAll();
      location.reload();
    }
  };
}

/* ================================================
   Expose Scheduler.fromMin for use in ui.js
================================================ */
Scheduler.fromMin = Scheduler.fromMin || function(mins) {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
};

/* ================================================
   BOOTSTRAP & SYNC
================================================ */
window.addEventListener('dayforge-sync', () => {
  // Check which screen is currently visible
  const isDay = document.getElementById('screen-day').classList.contains('active');
  const isWeek = document.getElementById('screen-week').classList.contains('active');
  
  if (isDay) {
    // Re-fetch tasks and re-render the timeline in place without navigating to preview
    AppState.todayTasks = Storage.getTasks(AppState.viewingDate);
    
    // We must rebuild the schedule to incorporate new cloud tasks, 
    // but we can just update AppState and call onEnterDay() to refresh the UI in place.
    const dayConfig = Storage.getState();
    const result = Scheduler.buildSchedule(AppState.viewingDate, AppState.todayTasks, dayConfig);
    AppState.todaySchedule = result.schedule;
    
    onEnterDay();
  } else if (isWeek) {
    showScreen('week');
  }
});

window.addEventListener('DOMContentLoaded', init);
