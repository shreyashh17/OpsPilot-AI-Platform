/**
 * OpsPilot AI - Employee_Portal Refresh, Manager_Dashboard Aggregation, & Daily Manager Report
 */

function refreshEmployeePortal() {
  const ss = getSpreadsheet_();
  const portalSheet = ss.getSheetByName(SHEET_NAMES.EMPLOYEE_PORTAL);
  const tasks = sheetToObjects_(SHEET_NAMES.TASK_MASTER);
  const cycles = sheetToObjects_(SHEET_NAMES.TASK_CYCLES);

  const taskMap = {};
  tasks.forEach((t) => { taskMap[t['Task ID']] = t; });

  const rows = cycles.map((c) => {
    const t = taskMap[c['Task ID']] || {};
    return [
      c['Cycle ID'],
      c['Task ID'],
      t['Task Name'] || c['Task ID'],
      c['Assigned Employee'],
      c['Due Date'],
      t['Frequency'] || '',
      c['Status'],
      t['Proof Type'] || 'Ticket ID',
      c['Ticket ID'] || '',
      '',
      c['Completion Proof'] || '',
      c['Status'] === 'Completed' ? 'Completed' : 'Submit Completion'
    ];
  });

  if (portalSheet.getLastRow() > 1) {
    portalSheet.getRange(2, 1, portalSheet.getLastRow() - 1, SHEET_HEADERS.Employee_Portal.length).clearContent();
  }
  if (rows.length > 0) {
    portalSheet.getRange(2, 1, rows.length, SHEET_HEADERS.Employee_Portal.length).setValues(rows);
  }
}

function updateManagerDashboard() {
  const ss = getSpreadsheet_();
  const mgrSheet = ss.getSheetByName(SHEET_NAMES.MANAGER_DASHBOARD);
  const tasks = sheetToObjects_(SHEET_NAMES.TASK_MASTER);
  const cycles = sheetToObjects_(SHEET_NAMES.TASK_CYCLES);
  const alerts = sheetToObjects_(SHEET_NAMES.ALERT_LOG);

  const employees = Array.from(new Set(tasks.map((t) => t['Assigned Employee'])));
  const rows = employees.map((emp) => {
    const empCycles = cycles.filter((c) => c['Assigned Employee'] === emp);
    const empCycleIds = new Set(empCycles.map((c) => c['Cycle ID']));
    const empAlerts = alerts.filter((a) => empCycleIds.has(a['Cycle ID']));

    const pending = empCycles.filter((c) => c['Status'] === 'Pending').length;
    const completed = empCycles.filter((c) => c['Status'] === 'Completed').length;
    const overdue = empCycles.filter((c) => c['Status'] === 'Overdue').length;
    const total = empCycles.length;
    const pct = total > 0 ? Number(((completed / total) * 100).toFixed(1)) : 0;

    const unacked = empAlerts.filter(
      (a) => a['Alert Type'] === 'MANAGER_FIRST_ALERT' && a['Acknowledgement Status'] === 'Pending' && a['Resolution Status'] !== 'Resolved'
    ).length;
    const escalations = empAlerts.filter((a) => String(a['Alert Type']).indexOf('ESCALATION') > -1).length;

    return [
      emp,
      pending,
      completed,
      overdue,
      pct + '%',
      unacked > 0 ? unacked + ' Pending Ack' : 'All Acknowledged',
      escalations
    ];
  });

  if (mgrSheet.getLastRow() > 1) {
    mgrSheet.getRange(2, 1, mgrSheet.getLastRow() - 1, SHEET_HEADERS.Manager_Dashboard.length).clearContent();
  }
  if (rows.length > 0) {
    mgrSheet.getRange(2, 1, rows.length, SHEET_HEADERS.Manager_Dashboard.length).setValues(rows);
  }
}

function generateDailyReport() {
  const cfg = getSettingsMap_();
  const tasks = sheetToObjects_(SHEET_NAMES.TASK_MASTER);
  const cycles = sheetToObjects_(SHEET_NAMES.TASK_CYCLES);
  const completions = sheetToObjects_(SHEET_NAMES.COMPLETION_LOG);
  const alerts = sheetToObjects_(SHEET_NAMES.ALERT_LOG);

  const today = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  const activeCount = tasks.filter((t) => String(t['Active Status']).toUpperCase() === 'TRUE').length;
  const completedToday = completions.filter((c) => String(c['Completion Timestamp']).indexOf(today) === 0).length;
  const pendingCount = cycles.filter((c) => c['Status'] === 'Pending').length;
  const overdueCount = cycles.filter((c) => c['Status'] === 'Overdue').length;
  const unackedCount = alerts.filter(
    (a) => a['Alert Type'] === 'MANAGER_FIRST_ALERT' && a['Acknowledgement Status'] === 'Pending' && a['Resolution Status'] !== 'Resolved'
  ).length;
  const escalationsCount = alerts.filter(
    (a) => String(a['Alert Type']).indexOf('ESCALATION') > -1 && a['Resolution Status'] !== 'Resolved'
  ).length;

  const summaryMetrics = {
    report_date: today,
    total_active_tasks: activeCount,
    tasks_completed_today: completedToday,
    tasks_still_pending: pendingCount,
    overdue_tasks: overdueCount,
    unacknowledged_manager_alerts: unackedCount,
    leadership_escalations: escalationsCount
  };

  let aiObservations = 'All metrics computed directly from Google Sheets records.';
  const geminiKey = getProp_('GEMINI_API_KEY', '');
  if (geminiKey) {
    try {
      const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + geminiKey;
      const gResp = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({
          contents: [{ parts: [{ text: 'Summarize these exact daily metrics for Allo Innoware operations manager without altering any numbers: ' + JSON.stringify(summaryMetrics) }] }]
        }),
        muteHttpExceptions: true
      });
      if (gResp.getResponseCode() === 200) {
        aiObservations = JSON.parse(gResp.getContentText()).candidates[0].content.parts[0].text;
      }
    } catch (e) {
      Logger.log('Gemini daily summary skipped: ' + e);
    }
  }

  const managerEmail = cfg.MANAGER_EMAIL || 'manager@alloinnoware.com';
  const html = '<h3>OpsPilot AI Daily Manager Report (' + today + ')</h3>'
    + '<ul>'
    + '<li>Total Active Tasks: <b>' + activeCount + '</b></li>'
    + '<li>Completed Today: <b>' + completedToday + '</b></li>'
    + '<li>Pending: <b>' + pendingCount + '</b></li>'
    + '<li>Overdue: <b>' + overdueCount + '</b></li>'
    + '<li>Unacknowledged Manager Alerts: <b>' + unackedCount + '</b></li>'
    + '<li>Leadership Escalations: <b>' + escalationsCount + '</b></li>'
    + '</ul><p><strong>AI Observations:</strong> ' + aiObservations + '</p>';

  try {
    MailApp.sendEmail({ to: managerEmail, subject: '[OpsPilot Daily Report] ' + today, htmlBody: html });
  } catch (err) {
    Logger.log('Daily report email skipped: ' + err);
  }
  return summaryMetrics;
}
