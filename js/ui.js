/* ============================================
   ui.js — DOM Rendering Helpers
   ============================================ */

const UI = (() => {

  /* -----------------------------------------------
     Show a celebration modal
  ----------------------------------------------- */
  function celebrate(icon, title, msg, onClose) {
    const modal = document.getElementById('modal-celebration');
    document.getElementById('celebration-icon').textContent = icon;
    document.getElementById('celebration-title').textContent = title;
    document.getElementById('celebration-msg').textContent  = msg;
    modal.classList.remove('hidden');
    document.getElementById('celebration-icon').classList.add('celebrating');
    Motivator.launchConfetti(120);

    const close = () => {
      modal.classList.add('hidden');
      document.getElementById('celebration-icon').classList.remove('celebrating');
      if (onClose) onClose();
    };

    document.getElementById('celebration-close').onclick = close;
    modal.onclick = (e) => { if (e.target === modal) close(); };
  }

  /* -----------------------------------------------
     Render task card (used in task input screen)
  ----------------------------------------------- */
  function renderTaskCard(task, opts = {}) {
    const { onEdit, onDelete, onCarry, isCarry } = opts;
    const div = document.createElement('div');
    div.className = `task-card ${task.category || 'business'}`;
    div.dataset.taskId = task.id;

    const hrs = Math.floor(task.estimateMinutes / 60);
    const min = task.estimateMinutes % 60;
    const dur = hrs > 0 ? (min > 0 ? `${hrs}h ${min}m` : `${hrs}h`) : `${min}m`;

    const priorityLabel = { high: '🔴 High', medium: '🟡 Med', low: '🟢 Low' }[task.priority] || '';
    const fixedBadge = task.fixedTime ? `<span class="fixed-time-badge">📌 ${task.fixedTime}</span>` : '';

    div.innerHTML = `
      <div class="task-check ${task.status === 'completed' ? 'checked' : ''}" data-id="${task.id}"></div>
      <div class="task-info">
        <div class="task-name ${task.status === 'completed' ? 'done' : ''}">${escHtml(task.name)}</div>
        <div class="task-meta">
          <span class="priority-pill ${task.priority}">${priorityLabel}</span>
          <span class="task-time-badge">⏱ ${dur}</span>
          ${fixedBadge}
          ${task.deadline ? `<span class="task-time-badge">📅 ${formatDeadline(task.deadline)}</span>` : ''}
          ${task.splitTotal ? `<span class="split-badge">Part ${task.splitIndex}/${task.splitTotal}</span>` : ''}
          ${isCarry ? '<span class="carry-badge">📌 Carried</span>' : ''}
        </div>
      </div>
      <div class="task-actions">
        ${onEdit ? `<button class="task-action-btn" data-action="edit" title="Edit">✏️</button>` : ''}
        ${onCarry ? `<button class="task-action-btn" data-action="carry" title="Carry to today">📌</button>` : ''}
        ${onDelete ? `<button class="task-action-btn" data-action="delete" title="Remove">🗑️</button>` : ''}
      </div>
    `;

    // Click checkbox to toggle
    const check = div.querySelector('.task-check');
    if (check) {
      check.addEventListener('click', (e) => {
        e.stopPropagation();
        if (opts.onToggle) opts.onToggle(task);
      });
    }

    // Click card to edit
    div.addEventListener('click', () => {
      if (onEdit) onEdit(task);
    });

    div.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = btn.dataset.action;
        if (action === 'edit'   && onEdit)   onEdit(task);
        if (action === 'delete' && onDelete) onDelete(task);
        if (action === 'carry'  && onCarry)  onCarry(task);
      });
    });

    return div;
  }

  /* -----------------------------------------------
     Render timeline for daily view
  ----------------------------------------------- */
  function renderTimeline(schedule, wakeTime, sleepTime, onBlockClick) {
    const container = document.getElementById('timeline-inner');
    if (!container) return;

    const wakeMin  = Scheduler.toMin(wakeTime || '07:00');
    const sleepMin = Scheduler.toMin(sleepTime || '23:30');
    const totalMin = sleepMin - wakeMin + 30; // a bit past sleep

    const PX = Scheduler.PX_PER_MIN;
    container.style.height = `${totalMin * PX + 80}px`;
    container.style.position = 'relative';

    // Clear previous content (but keep the current-time-line)
    Array.from(container.children).forEach(child => {
      if (!child.id || child.id !== 'current-time-line') child.remove();
    });

    // Hour labels & grid lines
    const labelsDiv = document.createElement('div');
    labelsDiv.className = 'tl-hour-labels';
    const linesDiv  = document.createElement('div');
    linesDiv.className = 'tl-hour-lines';
    const blocksDiv = document.createElement('div');
    blocksDiv.className = 'tl-blocks-area';

    const startHour = Math.floor(wakeMin / 60);
    const endHour   = Math.ceil((sleepMin + 30) / 60);

    for (let h = startHour; h <= endHour; h++) {
      const yMin = h * 60 - wakeMin;
      const y    = yMin * PX;

      const label = document.createElement('div');
      label.className = 'tl-hour-label';
      label.style.top = `${y}px`;
      const hr    = h % 12 || 12;
      const ampm  = h >= 12 ? 'pm' : 'am';
      label.textContent = `${hr}${ampm}`;
      labelsDiv.appendChild(label);

      const line = document.createElement('div');
      line.className = 'tl-hour-line';
      line.style.top = `${y}px`;
      linesDiv.appendChild(line);

      // Half-hour line
      const halfY = (h * 60 + 30 - wakeMin) * PX;
      if (halfY < totalMin * PX) {
        const halfLine = document.createElement('div');
        halfLine.className = 'tl-hour-line half';
        halfLine.style.top = `${halfY}px`;
        linesDiv.appendChild(halfLine);
      }
    }

    // Render schedule blocks
    schedule.forEach((block, idx) => {
      const topMin  = block.startMin - wakeMin;
      const dur     = block.endMin - block.startMin;
      if (topMin < 0 || dur <= 0) return;

      const blockEl = document.createElement('div');
      blockEl.className = `tl-block ${block.type} ${block.status === 'done' ? 'done' : ''} ${block.status === 'skipped' ? 'skipped' : ''} ${dur < 25 ? 'compact' : ''}`;
      blockEl.style.cssText = `
        top: ${topMin * PX}px;
        height: ${Math.max(dur * PX - 2, 22)}px;
        animation-delay: ${idx * 0.03}s;
      `;
      blockEl.dataset.blockId = block.id;
      if (block.priority) blockEl.dataset.priority = block.priority;

      // Check if this is the currently active block
      const now  = new Date();
      const nowM = now.getHours() * 60 + now.getMinutes();
      if (block.startMin <= nowM && block.endMin > nowM) {
        blockEl.classList.add('active-now');
      }

      const priorityIcon = block.blockType === 'task' ? ({ high: '🔴', medium: '🟡', low: '🟢' }[block.priority] || '') : '';

      if (dur < 25) {
        // Compact layout
        blockEl.innerHTML = `
          <span class="tl-block-icon">${block.icon || ''}</span>
          <span class="tl-block-title">${priorityIcon ? priorityIcon + ' ' : ''}${escHtml(block.label)}</span>
          <span class="tl-block-time">${Scheduler.displayTime(block.startTime)}</span>
        `;
      } else {
        blockEl.innerHTML = `
          <div class="tl-block-title">${escHtml(block.label)}</div>
          <div class="tl-block-time">${Scheduler.displayTime(block.startTime)} – ${Scheduler.displayTime(block.endTime)}</div>
          ${priorityIcon ? `<span class="tl-priority-chip">${priorityIcon}</span>` : ''}
          <span class="tl-block-icon">${block.icon || ''}</span>
        `;
      }

      if (block.blockType === 'task' && dur >= 25) {
        const totalHrs = block.durationMin / 60;
        const done = block.hoursDone || 0;
        const pct = Math.min(Math.round((done / totalHrs) * 100), 100);
        const isDone = block.status === 'done';
        const barBg = isDone ? 'rgba(255,255,255,0.25)' : 'var(--bg-tertiary)';
        const barFill = isDone ? 'rgba(255,255,255,0.8)' : 'var(--brand)';
        const textColor = isDone ? 'rgba(255,255,255,0.85)' : 'var(--text-primary)';
        blockEl.innerHTML += `
          <div style="position:absolute; bottom:8px; left:12px; right:40px; height:4px; background:${barBg}; border-radius:2px; overflow:hidden;">
            <div style="height:100%; width:${pct}%; background:${barFill};"></div>
          </div>
          <div style="position:absolute; bottom:3px; right:12px; font-size:9px; color:${textColor}; font-weight:600;">${pct}%</div>
        `;
      }

      // Make ALL blocks clickable (tasks, meals, wind down, etc.)
      blockEl.addEventListener('click', () => onBlockClick && onBlockClick(block));

      blocksDiv.appendChild(blockEl);
    });

    container.insertBefore(labelsDiv, container.firstChild);
    container.insertBefore(linesDiv,  container.firstChild);
    container.appendChild(blocksDiv);

    // Position current-time line
    updateCurrentTimeLine(wakeMin);
  }

  /* -----------------------------------------------
     Update the current-time indicator position
  ----------------------------------------------- */
  function updateCurrentTimeLine(wakeMin) {
    const line = document.getElementById('current-time-line');
    if (!line) return;
    const now  = new Date();
    const nowM = now.getHours() * 60 + now.getMinutes();
    const y    = (nowM - wakeMin) * Scheduler.PX_PER_MIN;
    line.style.top = `${Math.max(0, y)}px`;

    const label = document.getElementById('current-time-label');
    if (label) {
      const h    = now.getHours();
      const m    = now.getMinutes();
      const ampm = h >= 12 ? 'PM' : 'AM';
      const hr   = h % 12 || 12;
      label.textContent = `${hr}:${String(m).padStart(2,'0')} ${ampm}`;
    }

    // Scroll to current time on initial render
    const scroll = document.getElementById('timeline-scroll');
    if (scroll && y > 0) {
      scroll.scrollTop = Math.max(0, y - 200);
    }
  }

  /* -----------------------------------------------
     Render week grid
  ----------------------------------------------- */
  function renderWeekGrid(weekDates, onDayClick) {
    const grid = document.getElementById('week-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const todayStr = Storage.todayStr();
    const days     = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

    weekDates.forEach((dateStr, idx) => {
      const d        = new Date(dateStr + 'T00:00:00');
      const plan     = Storage.getDayPlan(dateStr);
      const tasks    = Storage.getTasks(dateStr);
      const schedule = plan?.schedule || [];
      const isToday  = dateStr === todayStr;
      const isPast   = dateStr < todayStr;

      const col = document.createElement('div');
      col.className = `week-day-col${isToday ? ' today' : ''}${isPast ? ' past' : ''}`;
      col.dataset.date = dateStr;

      // Completion badge
      const totalT = tasks.filter(t => t.blockType !== 'fixed').length;
      const doneT  = tasks.filter(t => t.status === 'completed').length;
      const pct    = totalT > 0 ? Math.round((doneT / totalT) * 100) : null;

      col.innerHTML = `
        <div class="week-day-header">
          <div class="week-day-label">${days[idx]}</div>
          <div class="week-day-num">${d.getDate()}</div>
        </div>
        <div class="week-completion-badge">
          ${isToday ? '▶ Today' : pct !== null ? `${pct}%` : plan ? '—' : ''}
        </div>
      `;

      // Mini blocks
      const wakeMin  = Scheduler.toMin(plan?.wakeTime || '07:00');
      const sleepMin = Scheduler.toMin(plan?.sleepTime || '23:30');
      const totalMin = sleepMin - wakeMin;
      const COL_PX   = 140; // approximate column height for the week grid

      schedule.forEach(block => {
        if (block.durationMin < 10) return; // skip tiny blocks
        const heightPct = Math.max((block.durationMin / totalMin) * 100, 1.5);
        const mini = document.createElement('div');
        mini.className = `week-mini-block cat-${block.type} ${block.status === 'done' ? 'done' : ''}`;
        mini.style.height = `${heightPct * 2}px`; // scale factor
        mini.title = `${block.label} (${Scheduler.displayTime(block.startTime)})`;
        const label = document.createElement('span');
        label.className = 'week-mini-block-label';
        label.textContent = block.label;
        mini.appendChild(label);

        if (block.blockType === 'task') {
          const totalHrs = block.durationMin / 60;
          const done = block.hoursDone || 0;
          const pct = Math.min(Math.round((done / totalHrs) * 100), 100);
          const prog = document.createElement('div');
          prog.style.cssText = `position:absolute; bottom:2px; left:4px; right:4px; height:2px; background:rgba(0,0,0,0.1); border-radius:1px; overflow:hidden;`;
          prog.innerHTML = `<div style="height:100%; width:${pct}%; background:var(--brand);"></div>`;
          mini.appendChild(prog);
        }

        col.appendChild(mini);
      });

      col.addEventListener('click', () => onDayClick && onDayClick(dateStr));
      grid.appendChild(col);
    });
  }

  /* -----------------------------------------------
     Render preview timeline (lighter version)
  ----------------------------------------------- */
  function renderPreview(schedule, overflowTasks) {
    const container = document.getElementById('preview-timeline');
    if (!container) return;
    container.innerHTML = '';

    schedule.forEach(block => {
      const el = document.createElement('div');
      el.className = 'preview-block';

      const dot = document.createElement('div');
      dot.className = `preview-block-dot cat-${block.type}`;

      el.innerHTML = `
        <span class="preview-block-time">${Scheduler.displayTime(block.startTime)}</span>
      `;
      el.appendChild(dot);
      el.innerHTML += `
        <span class="preview-block-name">${escHtml(block.label)}</span>
        <span class="preview-block-dur">${Scheduler.displayDuration(block.durationMin)}</span>
      `;
      container.appendChild(el);
    });

    // Overflow warning
    const warn  = document.getElementById('preview-overflow-warning');
    const wText = document.getElementById('overflow-text');
    if (overflowTasks && overflowTasks.length > 0 && warn && wText) {
      warn.classList.remove('hidden');
      const names = overflowTasks.map(t => t.name).join(', ');
      wText.textContent = `Not enough time for: ${names}. These will be carried to tomorrow.`;
    } else if (warn) {
      warn.classList.add('hidden');
    }
  }

  /* -----------------------------------------------
     Render preview stats
  ----------------------------------------------- */
  function renderPreviewStats(stats) {
    const container = document.getElementById('preview-stats');
    if (!container) return;
    container.innerHTML = `
      <div class="stat-card">
        <div class="stat-value">${stats.taskCount}</div>
        <div class="stat-label">Tasks</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${stats.workHours}h</div>
        <div class="stat-label">Work time</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${stats.breakCount}</div>
        <div class="stat-label">Breaks</div>
      </div>
    `;
  }

  /* -----------------------------------------------
     Render end-of-day screen
  ----------------------------------------------- */
  function renderEOD(score, stats, reward, carryTasks) {
    // Score ring
    const circle = document.getElementById('eod-score-circle');
    if (circle) {
      const circumference = 2 * Math.PI * 54; // 339.3
      const offset = circumference - (score / 100) * circumference;
      circle.style.strokeDashoffset = offset;
      circle.style.stroke = score >= 80 ? '#00E676' : score >= 60 ? '#FFB347' : '#FF6B6B';
    }

    document.getElementById('eod-score-num').textContent = score;

    // Title & subtitle
    const titleEl    = document.getElementById('eod-title');
    const subtitleEl = document.getElementById('eod-subtitle');
    if (score >= 90) { titleEl.textContent = '🔥 INCREDIBLE DAY!'; }
    else if (score >= 75) { titleEl.textContent = '⭐ Excellent Work!'; }
    else if (score >= 60) { titleEl.textContent = '👍 Solid Day!'; }
    else { titleEl.textContent = '💪 You Showed Up!'; }
    if (subtitleEl) subtitleEl.textContent = reward?.msg || '';

    // Stats
    const statsEl = document.getElementById('eod-stats');
    if (statsEl) {
      statsEl.innerHTML = `
        <div class="eod-stat-card">
          <div class="eod-stat-val" style="color:var(--color-exercise)">${stats.done}</div>
          <div class="eod-stat-label">Tasks Done ✅</div>
        </div>
        <div class="eod-stat-card">
          <div class="eod-stat-val" style="color:var(--color-business)">${stats.skipped}</div>
          <div class="eod-stat-label">Skipped 😬</div>
        </div>
        <div class="eod-stat-card">
          <div class="eod-stat-val" style="color:var(--color-meal)">${stats.workHours}h</div>
          <div class="eod-stat-label">Time Worked</div>
        </div>
        <div class="eod-stat-card">
          <div class="eod-stat-val" style="color:var(--color-learning)">${stats.exercised ? '✅' : '❌'}</div>
          <div class="eod-stat-label">Exercised 💪</div>
        </div>
      `;
    }

    // Reward reveal
    const rewardEl = document.getElementById('eod-reward-reveal');
    if (rewardEl && reward && reward.icon) {
      rewardEl.classList.remove('hidden');
      rewardEl.innerHTML = `
        <div style="font-size:48px;margin-bottom:12px">${reward.icon}</div>
        <h3 style="font-family:var(--font-heading);font-size:20px;margin-bottom:8px">Today's Reward!</h3>
        <p style="color:var(--text-secondary);font-size:14px">${reward.msg}</p>
      `;
    }

    // Carry tasks
    const carrySection = document.getElementById('eod-carry-section');
    const carryList    = document.getElementById('eod-carry-list');
    if (carryTasks?.length > 0 && carrySection && carryList) {
      carrySection.classList.remove('hidden');
      carryList.innerHTML = '';
      carryTasks.forEach(task => {
        carryList.appendChild(renderTaskCard(task, {
          onCarry: (t) => {
            // Mark as carried
            Storage.updateTask(Storage.todayStr(), t.id, { status: 'carried' });
            // Will be picked up by tomorrow's morning checkin
          },
        }));
      });
    }
  }

  /* -----------------------------------------------
     Render rewards screen
  ----------------------------------------------- */
  function renderRewards() {
    const state      = Storage.getState();
    const weekDates  = Storage.getWeekDates();
    const weekStats  = Motivator.getWeekStats(weekDates);
    const unlocked   = Motivator.checkWeeklyRewards({ ...weekStats, selectedRewards: state.selectedRewards, customRewards: state.customRewards });

    // Weekly goals
    const goalsEl = document.getElementById('weekly-goals-list');
    if (goalsEl) {
      const goals = [
        { label: '💪 Exercise days', progress: weekStats.exerciseDays, target: 4, icon: '🍕 Pizza' },
        { label: '✅ Task completion', progress: weekStats.taskCompletionPct, target: 75, icon: '🎬 Movie', suffix: '%' },
      ];

      goalsEl.innerHTML = goals.map(g => {
        const pct   = Math.min((g.progress / g.target) * 100, 100);
        const done  = g.progress >= g.target;
        return `
          <div class="goal-item">
            <div class="goal-info">
              <div class="goal-label">${g.label}</div>
              <div class="goal-progress-text">${g.progress}${g.suffix || ''}  / ${g.target}${g.suffix || ''} → ${g.icon}</div>
            </div>
            <div class="goal-bar-wrap">
              <div class="goal-bar" style="width:${pct}%;background:${done ? 'var(--grad-nature)' : 'var(--grad-brand)'}"></div>
            </div>
            <div class="goal-check">${done ? '✅' : '⬜'}</div>
          </div>
        `;
      }).join('');
    }

    // Unlocked rewards
    const unlockedEl = document.getElementById('rewards-unlocked-list');
    if (unlockedEl) {
      const selected = state.selectedRewards || [];
      unlockedEl.innerHTML = selected.map(key => {
        const r    = Motivator.getRewardInfo(key, state.customRewards);
        if (!r) return '';
        const isOn = unlocked.includes(key);
        return `
          <div class="reward-card ${isOn ? 'unlocked just-unlocked' : ''}">
            <div class="reward-card-icon">${r.icon}</div>
            <div class="reward-card-name">${escHtml(r.name)}</div>
            <div class="reward-card-desc">${escHtml(r.goal)}</div>
            ${!isOn ? '<div class="reward-locked-overlay">🔒</div>' : ''}
          </div>
        `;
      }).join('');
    }

    // History
    const historyEl = document.getElementById('rewards-history-list');
    const history   = Storage.getWeekRewards();
    if (historyEl) {
      if (history.length === 0) {
        historyEl.innerHTML = '<p style="color:var(--text-muted);font-size:14px;text-align:center;padding:16px">No rewards yet — keep building your streak! 🔥</p>';
      } else {
        historyEl.innerHTML = history.slice(-10).reverse().map(r => {
          const cat = Motivator.getRewardInfo(r.type, state.customRewards) || { icon: '🏆', name: r.type };
          return `
            <div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--bg-glass-border)">
              <span style="font-size:28px">${cat.icon}</span>
              <div>
                <div style="font-weight:600;font-size:14px">${escHtml(cat.name)}</div>
                <div style="font-size:12px;color:var(--text-secondary)">${escHtml(r.date)}</div>
              </div>
            </div>
          `;
        }).join('');
      }
    }
  }

  /* -----------------------------------------------
     Utility: escape HTML
  ----------------------------------------------- */
  function escHtml(str) {
    return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  /* -----------------------------------------------
     Utility: format deadline for display
  ----------------------------------------------- */
  function formatDeadline(deadlineStr) {
    const d = new Date(deadlineStr + 'T00:00:00');
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }

  /* -----------------------------------------------
     Update day progress bar & pill
  ----------------------------------------------- */
  function updateDayProgress(schedule) {
    const taskBlocks = schedule.filter(b => b.blockType === 'task');
    const done       = taskBlocks.filter(b => b.status === 'done').length;
    const total      = taskBlocks.length;

    const pill = document.getElementById('day-progress-pill');
    const bar  = document.getElementById('day-progress-bar');
    const doneEl  = document.getElementById('day-progress-done');
    const totalEl = document.getElementById('day-progress-total');

    if (pill && doneEl && totalEl) {
      doneEl.textContent  = done;
      totalEl.textContent = total;
    }

    if (bar) {
      const pct = total > 0 ? (done / total) * 100 : 0;
      bar.style.width = `${pct}%`;
    }
  }

  return {
    celebrate,
    renderTaskCard,
    renderTimeline,
    updateCurrentTimeLine,
    renderWeekGrid,
    renderPreview,
    renderPreviewStats,
    renderEOD,
    renderRewards,
    updateDayProgress,
    escHtml,
    formatDeadline,
  };
})();
