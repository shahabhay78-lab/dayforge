/* ============================================
   splitter.js — Multi-day Task Splitting Logic
   ============================================ */

const Splitter = (() => {

  const SPLIT_THRESHOLD_MIN  = 4 * 60; // tasks > 4 hours trigger split logic

  const PRIORITY_CAPACITY_MIN = {
    high: 5 * 60,
    medium: 3 * 60,
    low: 90, // 1.5 hours
  };

  function getCapacity(priority) {
    return PRIORITY_CAPACITY_MIN[priority] || PRIORITY_CAPACITY_MIN.medium;
  }

  /* -----------------------------------------------
     Check if a task needs splitting
  ----------------------------------------------- */
  function needsSplit(task) {
    // Also consider it needs split if it's bigger than its daily capacity
    return task.estimateMinutes > getCapacity(task.priority);
  }

  /* -----------------------------------------------
     Calculate Minimum Required Days based on priority
  ----------------------------------------------- */
  function getRequiredDays(minutes, priority) {
    const dailyCap = getCapacity(priority);
    return Math.ceil(minutes / dailyCap);
  }

  /* -----------------------------------------------
     Calculate how many days are available until deadline
  ----------------------------------------------- */
  function daysUntilDeadline(deadlineStr) {
    const today    = new Date();
    today.setHours(0,0,0,0);
    const deadline = new Date(deadlineStr + 'T00:00:00');
    deadline.setHours(0,0,0,0);
    const diff = Math.floor((deadline - today) / (1000 * 60 * 60 * 24));
    return Math.max(1, diff + 1); // include today
  }

  /* -----------------------------------------------
     Generate split plan for a task
     Returns array of { date, minutes, dayLabel }
  ----------------------------------------------- */
  function generateSplitPlan(task, splitMode = 'equal') {
    if (!task.deadline) return null;

    const totalMins   = task.estimateMinutes;
    const daysLeft    = daysUntilDeadline(task.deadline);
    const capacity    = getCapacity(task.priority);
    const daysNeeded  = Math.ceil(totalMins / capacity);
    
    // If days needed is greater than days left, we cram it (though UI should prevent this)
    const useDays     = Math.max(daysNeeded, Math.min(daysNeeded, daysLeft));
    // Actually, we should split it across however many days they have left, 
    // OR exactly how many it needs if they have plenty of time.
    // If daysLeft < daysNeeded, the UI will warn them, but here we just try to fit it.
    const actualDays  = Math.max(1, Math.min(daysNeeded, daysLeft));

    if (actualDays <= 1 && totalMins <= capacity) return null; // fits in one day easily

    let plan = [];

    if (splitMode === 'equal') {
      const chunkMin = Math.ceil(totalMins / actualDays);
      let remaining  = totalMins;
      for (let i = 0; i < actualDays; i++) {
        const mins   = Math.min(chunkMin, remaining);
        const dateStr = offsetDate(i);
        plan.push({
          date:      dateStr,
          minutes:   mins,
          dayLabel:  i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : formatDateShort(dateStr),
          splitIndex: i + 1,
          splitTotal: actualDays,
        });
        remaining -= mins;
        if (remaining <= 0) break;
      }
    } else if (splitMode === 'front') {
      // Front-load: bigger chunks early
      let remaining = totalMins;
      for (let i = 0; i < actualDays; i++) {
        const fraction = i === 0 ? 0.5 : (1 / (actualDays - 1)) * 0.5;
        const mins     = i === actualDays - 1 ? remaining : Math.min(Math.round(totalMins * fraction), capacity, remaining);
        const dateStr  = offsetDate(i);
        plan.push({
          date:       dateStr,
          minutes:    mins,
          dayLabel:   i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : formatDateShort(dateStr),
          splitIndex: i + 1,
          splitTotal: actualDays,
        });
        remaining -= mins;
        if (remaining <= 0) break;
      }
    }

    return plan;
  }

  /* -----------------------------------------------
     Apply a split plan to tasks storage
     Returns array of sub-tasks (one per day)
  ----------------------------------------------- */
  function applySplit(originalTask, splitPlan) {
    const parentId = originalTask.id;
    return splitPlan.map((part, idx) => ({
      ...originalTask,
      id:             Storage.uuid(),
      parentId,
      estimateMinutes: part.minutes,
      scheduledDate:  part.date,
      splitIndex:     idx + 1,
      splitTotal:     splitPlan.length,
      splitPart:      `Part ${idx + 1}/${splitPlan.length}`,
      status:         'pending',
      name:           originalTask.name, // full name kept
    }));
  }

  /* -----------------------------------------------
     When user finishes a split part early,
     redistribute remaining time to future parts
  ----------------------------------------------- */
  function redistributeAfterEarlyFinish(originalTask, finishedDate, actualMinutesUsed) {
    const today         = Storage.toLocalDateStr(new Date());
    const remaining     = originalTask.estimateMinutes - actualMinutesUsed;
    if (remaining <= 0) return []; // fully done!

    // Get future split tasks from storage
    const allDates     = Storage.getWeekDates();
    const futureDates  = allDates.filter(d => d > finishedDate);
    if (futureDates.length === 0) return [];

    const newChunk = Math.ceil(remaining / futureDates.length);
    return futureDates.map((d, i) => ({
      date:    d,
      minutes: i === futureDates.length - 1 ? remaining - newChunk * i : newChunk,
    }));
  }

  // Helper: offset today by N days
  function offsetDate(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return Storage.toLocalDateStr(d);
  }

  function formatDateShort(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  }

  return {
    needsSplit,
    getRequiredDays,
    daysUntilDeadline,
    generateSplitPlan,
    applySplit,
    redistributeAfterEarlyFinish,
    SPLIT_THRESHOLD_MIN,
    PRIORITY_CAPACITY_MIN,
    getCapacity,
  };
})();
