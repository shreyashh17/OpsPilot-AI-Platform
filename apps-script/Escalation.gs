/**
 * OpsPilot AI - SLA Overdue Monitoring, Manager Acknowledgement, & Leadership Escalation
 */

function checkOverdueTasks() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = getSpreadsheet_();
    const cfg = getSettingsMap_();
    const sla = getSlaMinutes_(cfg);
    const tasks = sheetToObjects_(SHEET_NAMES.TASK_MASTER);
    const cycles = sheetToObjects_(SHEET_NAMES.TASK_CYCLES);
    const alerts = sheetToObjects_(SHEET_NAMES.ALERT_LOG);
    const cycleSheet = ss.getSheetByName(SHEET_NAMES.TASK_CYCLES);
    const now = new Date();

    const taskMap = {};
    tasks.forEach((t) => { taskMap[t['Task ID']] = t; });

    cycles.forEach((c) => {
      if (c['Status'] === 'Completed') return;
      const task = taskMap[c['Task ID']];
      if (!task || String(task['Active Status']).toUpperCase() !== 'TRUE') return;

      const dueDate = new Date(c['Due Date']);
      if (now <= dueDate) return;

      const minsOverdue = (now.getTime() - dueDate.getTime()) / 60000;
      const delayHours = (minsOverdue / 60).toFixed(2);
      cycleSheet.getRange(c._rowNumber, 6).setValue('Overdue');
      cycleSheet.getRange(c._rowNumber, 11).setValue(Number(delayHours));

      const cycleId = c['Cycle ID'];
      const employeeEmail = task['Employee Email'] || '';
      const managerEmail = task['Manager Email'] || cfg.MANAGER_EMAIL;
      const leadershipEmail = task['Leadership Email'] || cfg.LEADERSHIP_EMAIL;

      // 0. Automated Manager-to-Employee Missed-Deadline Notice
      if (minsOverdue > 0 && employeeEmail) {
        sendManagerAlerts({
          alertKey: cycleId + '_EMPLOYEE_OVERDUE_NOTICE',
          alertType: 'EMPLOYEE_OVERDUE_NOTICE',
          cycleId: cycleId,
          taskName: task['Task Name'],
          employeeName: c['Assigned Employee'],
          dueDate: c['Due Date'],
          delayHours: delayHours,
          submittedProof: c['Ticket ID'] || c['Completion Proof'],
          managerEmail: managerEmail,
          recipients: [employeeEmail],
          subject: '[Action Required — From Manager] Missed Deadline: ' + task['Task Name'] + ' (' + cycleId + ')',
          nextAction: 'Your task deadline has passed. Submit your ' + (task['Proof Type'] || 'proof') + ' immediately in OpsPilot AI to prevent Leadership escalation.',
          ctaLabel: 'Submit Proof Now in Employee Portal'
        });
      }

      // 1. Manager First Alert (15 mins prod / 1 min demo)
      if (minsOverdue >= sla.managerAlertDelay) {
        sendManagerAlerts({
          alertKey: cycleId + '_MANAGER_FIRST_ALERT',
          alertType: 'MANAGER_FIRST_ALERT',
          cycleId: cycleId,
          taskName: task['Task Name'],
          employeeName: c['Assigned Employee'],
          dueDate: c['Due Date'],
          delayHours: delayHours,
          submittedProof: c['Ticket ID'] || c['Completion Proof'],
          managerEmail: managerEmail,
          recipients: [managerEmail],
          subject: '[OpsPilot Alert] Overdue: ' + task['Task Name'] + ' (' + cycleId + ')',
          nextAction: 'Acknowledge alert within ' + sla.managerAckSla + ' minutes and log corrective action.'
        });
      }

      // 2. Manager Acknowledgement SLA Breach -> Leadership Escalation (2h prod / 2 min demo)
      const firstAlert = alerts.find((a) => a['Alert Key'] === cycleId + '_MANAGER_FIRST_ALERT');
      if (firstAlert && firstAlert['Acknowledgement Status'] === 'Pending') {
        const alertTs = new Date(firstAlert['Alert Timestamp']);
        const minsSinceAlert = (now.getTime() - alertTs.getTime()) / 60000;
        if (minsSinceAlert >= sla.managerAckSla) {
          escalateToLeadership(c, task, delayHours, leadershipEmail, managerEmail, 'MANAGER_ACK_OVERDUE_ESCALATION');
        }
      }

      // 3. Unresolved Task Escalation SLA (4h prod / 4 min demo)
      if (minsOverdue >= sla.leadershipEscalationSla) {
        escalateToLeadership(c, task, delayHours, leadershipEmail, managerEmail, 'LEADERSHIP_ESCALATION');

        // 4. Consolidated 24h Reminder while unresolved
        const minsPastEsc = minsOverdue - sla.leadershipEscalationSla;
        if (minsPastEsc >= sla.reminderFrequency) {
          const bucket = Math.floor(minsPastEsc / sla.reminderFrequency);
          sendManagerAlerts({
            alertKey: cycleId + '_CONSOLIDATED_REMINDER_' + bucket,
            alertType: 'CONSOLIDATED_REMINDER',
            cycleId: cycleId,
            taskName: task['Task Name'],
            employeeName: c['Assigned Employee'],
            dueDate: c['Due Date'],
            delayHours: delayHours,
            submittedProof: c['Ticket ID'] || c['Completion Proof'],
            managerEmail: managerEmail,
            recipients: [leadershipEmail, managerEmail],
            subject: '[Consolidated Reminder #' + bucket + '] Unresolved: ' + task['Task Name'] + ' (' + cycleId + ')',
            nextAction: 'Reminders continue every cycle until employee submits valid completion.'
          });
        }
      }
    });

    refreshEmployeePortal();
    updateManagerDashboard();
  } finally {
    lock.releaseLock();
  }
}

function escalateToLeadership(cycle, task, delayHours, leadershipEmail, managerEmail, escType) {
  const cycleId = cycle['Cycle ID'];
  return sendManagerAlerts({
    alertKey: cycleId + '_' + escType,
    alertType: escType,
    cycleId: cycleId,
    taskName: task['Task Name'],
    employeeName: cycle['Assigned Employee'],
    dueDate: cycle['Due Date'],
    delayHours: delayHours,
    submittedProof: cycle['Ticket ID'] || cycle['Completion Proof'],
    managerEmail: managerEmail,
    recipients: [leadershipEmail, managerEmail],
    subject: '[CRITICAL ESCALATION] ' + escType + ': ' + task['Task Name'] + ' (' + cycleId + ')',
    nextAction: 'Leadership review required. Task remains open until valid employee completion.'
  });
}

function recordManagerAck(alertId, managerEmail, comment, correctiveAction, actionStatus, ackToken) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (ackToken && !verifyAckToken_(alertId, managerEmail, ackToken)) {
      throw new Error('Unauthorized: invalid manager acknowledgement token.');
    }

    const ss = getSpreadsheet_();
    const alerts = sheetToObjects_(SHEET_NAMES.ALERT_LOG);
    const alert = alerts.find((a) => a['Alert ID'] === alertId);
    if (!alert) throw new Error('Alert not found: ' + alertId);

    const sheet = ss.getSheetByName(SHEET_NAMES.ALERT_LOG);
    const r = alert._rowNumber;
    sheet.getRange(r, 7).setValue('Acknowledged (' + managerEmail + ' @ ' + formatIso_(new Date()) + ')');
    sheet.getRange(r, 8).setValue(comment || '');
    sheet.getRange(r, 9).setValue(correctiveAction || '');
    sheet.getRange(r, 10).setValue(actionStatus || 'Under Review');

    // Note: Manager acknowledgement NEVER marks the employee's Task_Cycles row Completed.
    updateManagerDashboard();
    return true;
  } finally {
    lock.releaseLock();
  }
}
