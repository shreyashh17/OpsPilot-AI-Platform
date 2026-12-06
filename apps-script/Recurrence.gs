/**
 * OpsPilot AI - Idempotent Recurring Task Cycle Generation Engine
 * Supports Completion_Based and Fixed_Calendar recurrence, Working Days Only, and Holidays.
 */

function isWorkingDay_(dateObj, workingDaysSet, holidaysSet) {
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dayCode = dayNames[dateObj.getDay()];
  const dateStr = Utilities.formatDate(dateObj, 'Asia/Kolkata', 'yyyy-MM-dd');
  return workingDaysSet.has(dayCode) && !holidaysSet.has(dateStr);
}

function calculateNextDueDate_(task, baseDate, cfg) {
  const interval = Math.max(1, Number(task['Interval Days'] || 1));
  const dueTime = String(task['Due Time'] || cfg.DEFAULT_DUE_TIME || '18:00').split(':');
  const hh = Number(dueTime[0] || 18);
  const mm = Number(dueTime[1] || 0);

  const workingDaysOnly = String(task['Working Days Only']).toUpperCase() === 'TRUE';
  const workingDaysSet = new Set(String(cfg.WORKING_DAYS || 'Mon,Tue,Wed,Thu,Fri').split(',').map((s) => s.trim()));
  const holidaysSet = new Set(String(cfg.HOLIDAYS || '').split(',').map((s) => s.trim()).filter(Boolean));

  const candidate = new Date(baseDate.getTime());
  if (workingDaysOnly) {
    let added = 0;
    let guard = 0;
    while (added < interval && guard < 400) {
      candidate.setDate(candidate.getDate() + 1);
      guard++;
      if (isWorkingDay_(candidate, workingDaysSet, holidaysSet)) {
        added++;
      }
    }
  } else {
    candidate.setDate(candidate.getDate() + interval);
  }

  candidate.setHours(hh, mm, 0, 0);
  return candidate;
}

function generateTaskCycles() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = getSpreadsheet_();
    const cfg = getSettingsMap_();
    const tasks = sheetToObjects_(SHEET_NAMES.TASK_MASTER);
    const cycles = sheetToObjects_(SHEET_NAMES.TASK_CYCLES);
    const cycleSheet = ss.getSheetByName(SHEET_NAMES.TASK_CYCLES);
    const now = new Date();
    const createdCycles = [];

    tasks.forEach((task) => {
      if (String(task['Active Status']).toUpperCase() !== 'TRUE') return;
      const taskId = task['Task ID'];
      const taskCycles = cycles.filter((c) => c['Task ID'] === taskId);

      // Idempotency: Do not generate if an open cycle already exists
      const hasOpen = taskCycles.some((c) => c['Status'] === 'Pending' || c['Status'] === 'Overdue');
      if (hasOpen) return;

      let nextNum = 1;
      let dueDate;

      if (taskCycles.length === 0) {
        dueDate = calculateNextDueDate_(task, now, cfg);
      } else {
        taskCycles.sort((a, b) => Number(a['Cycle Number']) - Number(b['Cycle Number']));
        const latest = taskCycles[taskCycles.length - 1];
        nextNum = Number(latest['Cycle Number']) + 1;
        if (latest['Next Due Date']) {
          dueDate = new Date(latest['Next Due Date']);
        } else {
          const mode = task['Recurrence Mode'] || 'Completion_Based';
          const base = mode === 'Fixed_Calendar'
            ? new Date(latest['Due Date'])
            : (latest['Completion Timestamp'] ? new Date(latest['Completion Timestamp']) : now);
          dueDate = calculateNextDueDate_(task, base, cfg);
        }
      }

      const cycleId = taskId + '-C' + String(nextNum).padStart(3, '0');
      if (cycles.some((c) => c['Cycle ID'] === cycleId)) return;

      const row = [
        cycleId,
        taskId,
        nextNum,
        formatIso_(dueDate),
        task['Assigned Employee'],
        'Pending',
        formatIso_(now),
        '',
        '',
        '',
        0,
        '',
        'Pending Submission'
      ];
      cycleSheet.appendRow(row);
      createdCycles.push(cycleId);
    });

    return createdCycles;
  } finally {
    lock.releaseLock();
  }
}
