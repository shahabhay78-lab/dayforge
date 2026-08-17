/* ============================================
   scheduler.js — Smart Day Scheduling Engine
   ============================================ */

const Scheduler = (() => {

  // Convert "HH:MM" to minutes since midnight
  function toMin(timeStr) {
    const [h, m] = timeStr.split(':').map(Number);
    return h * 60 + m;
  }

  // Convert minutes since midnight to "HH:MM"
  function fromMin(mins) {
    const h = Math.floor(mins / 60) % 24;
    const m = mins % 60;
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
  }

  // Format for display: "9:00 AM"
  function displayTime(timeStr) {
    const [h, m] = timeStr.split(':').map(Number);
    const ampm   = h >= 12 ? 'PM' : 'AM';
    const hr     = h % 12 || 12;
    return `${hr}:${String(m).padStart(2,'0')} ${ampm}`;
  }

  // Format duration nicely
  function displayDuration(mins) {
    if (mins < 60) return `${mins}m`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }

  /* -----------------------------------------------
     Build fixed blocks for a given date
     Returns array sorted by start time
  ----------------------------------------------- */
  function buildFixedBlocks(dateStr, dayConfig) {
    const {
      wakeTime,        // "07:00"
      exerciseToday,   // boolean
      energyLevel,     // 'low' | 'medium' | 'high'
    } = dayConfig;

    const wakeMin    = toMin(wakeTime);
    const blocks     = [];

    // Check if we already have a schedule for this day to preserve block statuses (e.g. if Shower is already 'done')
    const existingPlan = Storage.getDayPlan(dateStr);
    const existingSchedule = existingPlan ? existingPlan.schedule || [] : [];

    // Helper to push a block
    const push = (type, label, icon, startMin, dur, extra = {}) => {
      // Preserve existing status if the block was already generated
      const existing = existingSchedule.find(b => b.fixed && b.label === label && b.type === type);
      const status = existing ? existing.status : 'upcoming';

      blocks.push({
        id:        existing ? existing.id : Storage.uuid(),
        type,
        blockType: type,
        label,
        icon,
        startMin,
        endMin:    startMin + dur,
        startTime: fromMin(startMin),
        endTime:   fromMin(startMin + dur),
        durationMin: dur,
        status:    status,
        fixed:     true,
        ...extra,
      });
    };

    // 1. Morning routine (wake + water + coffee)
    push('routine', 'Wake up + Water 💧', '🌅', wakeMin, 10);
    push('routine', 'Black Coffee ☕',     '☕', wakeMin + 10, 10);

    // 2. Exercise block
    if (exerciseToday) {
      const exDur = 30; // Week 1-2 default; increases over time
      push('exercise', 'Exercise 🏋️', '💪', wakeMin + 20, exDur, { canSkip: true, taskId: 'exercise' });
    } else {
      // Rest slot
      push('routine', 'Morning Rest 😌', '😌', wakeMin + 20, 10);
    }

    // 3. Shower + freshen up
    const afterExercise = exerciseToday ? wakeMin + 50 : wakeMin + 30;
    push('routine', 'Shower & Freshen Up 🚿', '🚿', afterExercise, 25);

    // 4. Breakfast — around 10:00 AM
    const breakfastMin = Math.max(toMin('10:00'), afterExercise + 25);
    push('meal', 'Breakfast 🍳', '🍳', breakfastMin, 30);

    // 6. Lunch — 2:00 PM
    push('meal', 'Lunch 🍛', '🍛', toMin('14:00'), 45);

    // 7. Post-lunch walk/rest
    push('break', 'Walk & Digest 🚶', '🚶', toMin('14:45'), 10);

    // 8. Snacks — 6:00 PM
    push('meal', 'Snacks 🥗', '🥗', toMin('18:00'), 20);

    // 9. Dinner — push toward 8:30 PM (app nudges earlier over time)
    const dinnerMin = toMin('20:30');
    push('meal', 'Dinner 🍽️', '🍽️', dinnerMin, 40);

    // 10. Wind-down / couple time
    const windStart = dinnerMin + 40;
    push('break', 'Wind Down 🌙', '🌙', windStart, 30);

    // 11. Sleep
    const sleepMin   = dayConfig.sleepTime ? toMin(dayConfig.sleepTime) : windStart + 30;
    push('sleep', 'Sleep 😴', '😴', sleepMin, 30);

    // Sort by start time
    blocks.sort((a, b) => a.startMin - b.startMin);
    return blocks;
  }

  /* -----------------------------------------------
     Find free slots between fixed blocks
  ----------------------------------------------- */
  function findFreeSlots(fixedBlocks, wakeMin, sleepMin) {
    const slots = [];
    const newBreaks = [];
    let cursor  = wakeMin;
    const workEndMin = sleepMin - 60; // stop assigning 60 min before sleep

    // Ensure fixed blocks are strictly sorted before finding gaps
    fixedBlocks.sort((a, b) => a.startMin - b.startMin);

    for (const block of fixedBlocks) {
      if (block.startMin > cursor && cursor < workEndMin) {
        let slotEnd = Math.min(block.startMin, workEndMin);
        
        // If the free gap is > 90 mins, carve out 10-minute breaks to prevent overlapping tasks
        while (slotEnd - cursor >= 100) { // 90 min work + 10 min break
          slots.push({ startMin: cursor, endMin: cursor + 90, duration: 90 });
          cursor += 90;
          
          // Preserve existing break status if possible
          let existingStatus = 'upcoming';
          let existingId = Storage.uuid();
          // We can try to find an existing break at this exact time
          const existingPlan = Storage.getDayPlan(Storage.todayStr());
          if (existingPlan && existingPlan.schedule) {
            const ext = existingPlan.schedule.find(b => b.fixed && b.label === 'Short Break ☕' && b.startMin === cursor);
            if (ext) {
              existingStatus = ext.status;
              existingId = ext.id;
            }
          }

          // Insert a break directly into newBreaks
          newBreaks.push({
            id:          existingId,
            type:        'break',
            blockType:   'break',
            label:       'Short Break ☕',
            icon:        '☕',
            startMin:    cursor,
            endMin:      cursor + 10,
            startTime:   fromMin(cursor),
            endTime:     fromMin(cursor + 10),
            durationMin: 10,
            status:      existingStatus,
            fixed:       true,
          });
          cursor += 10;
        }

        // Remaining part of the slot
        if (slotEnd - cursor >= 15) {
          slots.push({ startMin: cursor, endMin: slotEnd, duration: slotEnd - cursor });
        }
      }
      cursor = Math.max(cursor, block.endMin);
    }

    if (cursor < workEndMin) {
      let slotEnd = workEndMin;
      while (slotEnd - cursor >= 100) {
        slots.push({ startMin: cursor, endMin: cursor + 90, duration: 90 });
        cursor += 90;
        newBreaks.push({
          id:          Storage.uuid(),
          type:        'break',
          blockType:   'break',
          label:       'Short Break ☕',
          icon:        '☕',
          startMin:    cursor,
          endMin:      cursor + 10,
          startTime:   fromMin(cursor),
          endTime:     fromMin(cursor + 10),
          durationMin: 10,
          status:      'upcoming',
          fixed:       true,
        });
        cursor += 10;
      }
      if (slotEnd - cursor >= 15) {
        slots.push({ startMin: cursor, endMin: slotEnd, duration: slotEnd - cursor });
      }
    }

    // Safely append all new breaks to fixedBlocks now that iteration is done
    fixedBlocks.push(...newBreaks);

    return slots;
  }

  /* -----------------------------------------------
     Determine if a time window is a "peak" slot
     Peak hours: 9am-12pm, 3pm-5pm
  ----------------------------------------------- */
  function isPeakSlot(startMin) {
    const h = startMin / 60;
    return (h >= 9 && h < 12) || (h >= 15 && h < 17);
  }

  /* -----------------------------------------------
     Assign tasks to free slots
  ----------------------------------------------- */
  function assignTasks(tasks, freeSlots, energyLevel) {
    const taskBlocks = [];

    // Sort tasks: high priority first, then by deadline, then by estimate
    const priorityOrder = { high: 0, medium: 1, low: 2 };
    const sorted = [...tasks].sort((a, b) => {
      if (priorityOrder[a.priority] !== priorityOrder[b.priority]) {
        return priorityOrder[a.priority] - priorityOrder[b.priority];
      }
      if (a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
      if (a.deadline)  return -1;
      if (b.deadline)  return 1;
      return b.estimateMinutes - a.estimateMinutes;
    });

    // If energy low, put high-priority tasks slightly later (let person warm up)
    // If energy high, front-load everything
    const slots = [...freeSlots];

    for (const task of sorted) {
      let remaining = task.estimateMinutes;

      for (let si = 0; si < slots.length && remaining > 0; si++) {
        const slot = slots[si];
        if (slot.duration < 15) continue; // too small

        // Prefer peak slots for high-priority tasks
        if (task.priority === 'high' && !isPeakSlot(slot.startMin) && slots.some(s => isPeakSlot(s.startMin) && s.duration >= 30)) {
          continue; // skip non-peak, save for high-priority
        }

        const take  = Math.min(remaining, slot.duration);
        const block = {
          id:          Storage.uuid(),
          type:        task.category || 'business',
          blockType:   'task',
          taskId:      task.id,
          label:       task.name,
          icon:        getCategoryIcon(task.category),
          startMin:    slot.startMin,
          endMin:      slot.startMin + take,
          startTime:   fromMin(slot.startMin),
          endTime:     fromMin(slot.startMin + take),
          durationMin: take,
          status:      task.status === 'completed' ? 'done' : 'upcoming',
          priority:    task.priority,
          fixed:       false,
          splitPart:   task.splitPart || null,
          splitTotal:  task.splitTotal || null,
        };

        taskBlocks.push(block);
        remaining        -= take;
        slot.startMin    += take;
        slot.duration    -= take;
      }

      if (remaining > 0) {
        // Mark task as overflowed
        task._overflow = remaining;
      }
    }

    return taskBlocks;
  }


  /* -----------------------------------------------
     Main scheduler: produces full day schedule
     Returns: { schedule, overflowTasks, totalWorkMin, freeMin }
  ----------------------------------------------- */
  function buildSchedule(dateStr, tasks, dayConfig) {
    const wakeMin  = toMin(dayConfig.wakeTime || '07:00');
    const sleepMin = dayConfig.sleepTime ? toMin(dayConfig.sleepTime) : toMin('23:30');

    // 1. Build fixed blocks
    const fixedBlocks = buildFixedBlocks(dateStr, dayConfig);

    // 1.5 Extract fixed-time tasks
    const flexibleTasks = [];
    tasks.forEach(t => {
      if (t.fixedTime) {
        const startMin = toMin(t.fixedTime);
        fixedBlocks.push({
          id:          t.id,
          taskId:      t.id,
          type:        t.category || 'business',
          blockType:   'task',
          label:       t.name,
          icon:        getCategoryIcon(t.category),
          startMin:    startMin,
          endMin:      startMin + t.estimateMinutes,
          startTime:   fromMin(startMin),
          endTime:     fromMin(startMin + t.estimateMinutes),
          durationMin: t.estimateMinutes,
          status:      t.status === 'completed' ? 'done' : 'upcoming',
          fixed:       true,
          notes:       '',
        });
      } else {
        flexibleTasks.push({ ...t });
      }
    });

    // 2. Find free slots (fixedBlocks now includes our fixed appointments)
    const freeSlots   = findFreeSlots(fixedBlocks, wakeMin, sleepMin);

    // 3. Assign tasks to slots
    const totalFreeMin = freeSlots.reduce((s, sl) => s + sl.duration, 0);
    const taskBlocks   = assignTasks(flexibleTasks, freeSlots, dayConfig.energyLevel);

    // Keep original tasks copy for overflow collection
    const tasksCopy = [...flexibleTasks];

    // 4. Merge and sort all blocks
    // (Note: break blocks were safely injected into fixedBlocks by findFreeSlots)
    const allBlocks = [...fixedBlocks, ...taskBlocks]
      .sort((a, b) => a.startMin !== b.startMin ? a.startMin - b.startMin : (a.fixed ? -1 : 1));

    // 6. Collect overflowed tasks
    const overflowTasks = tasksCopy.filter(t => t._overflow > 0);

    // 7. Stats
    const totalWorkMin = taskBlocks.reduce((s, b) => s + b.durationMin, 0);

    return {
      schedule: allBlocks,
      overflowTasks,
      totalWorkMin,
      totalFreeMin,
    };
  }

  /* -----------------------------------------------
     Get category icon
  ----------------------------------------------- */
  function getCategoryIcon(cat) {
    const icons = {
      business: '💼',
      learning: '📚',
      personal: '🧘',
      creative: '🎨',
      exercise: '💪',
    };
    return icons[cat] || '📋';
  }

  /* -----------------------------------------------
     Get the current active block in a schedule
  ----------------------------------------------- */
  function getCurrentBlock(schedule) {
    const now  = new Date();
    const nowM = now.getHours() * 60 + now.getMinutes();
    return schedule.find(b => b.startMin <= nowM && b.endMin > nowM) || null;
  }

  /* -----------------------------------------------
     Get blocks starting in the next N minutes
  ----------------------------------------------- */
  function getUpcomingBlocks(schedule, withinMinutes = 5) {
    const now  = new Date();
    const nowM = now.getHours() * 60 + now.getMinutes();
    return schedule.filter(b => b.startMin > nowM && b.startMin - nowM <= withinMinutes);
  }

  /* -----------------------------------------------
     Calculate completion score for a day (0-100)
  ----------------------------------------------- */
  function calcDayScore(schedule, exerciseDone) {
    const taskBlocks = schedule.filter(b => b.blockType === 'task');
    if (taskBlocks.length === 0) return exerciseDone ? 70 : 50;

    const done   = taskBlocks.filter(b => b.status === 'done').length;
    const total  = taskBlocks.length;
    const pct    = done / total;

    let score = Math.round(pct * 80);
    if (exerciseDone) score += 20;
    return Math.min(score, 100);
  }

  /* -----------------------------------------------
     Pixel height per minute (for timeline rendering)
  ----------------------------------------------- */
  const PX_PER_MIN = 2.5; // 1 hour = 150px

  function minToPixel(mins) {
    return mins * PX_PER_MIN;
  }

  return {
    buildSchedule,
    buildFixedBlocks,
    findFreeSlots,
    toMin,
    fromMin,
    displayTime,
    displayDuration,
    getCategoryIcon,
    getCurrentBlock,
    getUpcomingBlocks,
    calcDayScore,
    PX_PER_MIN,
    minToPixel,
  };
})();
