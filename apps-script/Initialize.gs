/**
 * OpsPilot AI - Sheet Initialization, Seeding, and Time-Driven Trigger Installer
 */

function initializeSheets() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = getSpreadsheet_();
    Object.keys(SHEET_HEADERS).forEach((name) => {
      let sheet = ss.getSheetByName(name);
      if (!sheet) {
        sheet = ss.insertSheet(name);
      }
      const headers = SHEET_HEADERS[name];
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length)
        .setBackground('#0F172A')
        .setFontColor('#FFFFFF')
        .setFontWeight('bold');
      sheet.setFrozenRows(1);
    });

    seedDummyData_();
    generateTaskCycles();
    refreshEmployeePortal();
    updateManagerDashboard();
  } finally {
    lock.releaseLock();
  }
}

function seedDummyData_() {
  const ss = getSpreadsheet_();
  const tmSheet = ss.getSheetByName(SHEET_NAMES.TASK_MASTER);
  if (tmSheet.getLastRow() < 2) {
    const dummyTasks = [
      [
        'T001', 'Daily Operations Update',
        'Share daily operational status summary in WhatsApp Operations group and upload proof screenshot.',
        'Employee A', 'employee.a@alloinnoware.com', 'Daily', 1, 'WhatsApp Proof',
        '18:00', true, 15, 'manager@alloinnoware.com', 'leadership@alloinnoware.com', true, 'Fixed_Calendar'
      ],
      [
        'T002', 'Portal Task A',
        'Submit weekly vendor reconciliation on the company portal and record the Ticket ID.',
        'Employee B', 'employee.b@alloinnoware.com', '7-Day', 7, 'Ticket ID',
        '18:00', false, 15, 'manager@alloinnoware.com', 'leadership@alloinnoware.com', true, 'Completion_Based'
      ],
      [
        'T003', 'Portal Task B',
        'Execute bi-weekly inventory & SLA audit on the operations portal and attach the Ticket ID.',
        'Employee C', 'employee.c@alloinnoware.com', '15-Day', 15, 'Ticket ID',
        '18:00', false, 15, 'manager@alloinnoware.com', 'leadership@alloinnoware.com', true, 'Fixed_Calendar'
      ],
      [
        'T004', 'Portal Task C',
        'Complete monthly financial & statutory filing verification in the enterprise portal and submit Ticket ID.',
        'Employee D', 'employee.d@alloinnoware.com', '30-Day', 30, 'Ticket ID',
        '18:00', false, 15, 'manager@alloinnoware.com', 'leadership@alloinnoware.com', true, 'Fixed_Calendar'
      ]
    ];
    tmSheet.getRange(2, 1, dummyTasks.length, dummyTasks[0].length).setValues(dummyTasks);
  }

  const settingsSheet = ss.getSheetByName(SHEET_NAMES.SETTINGS);
  if (settingsSheet.getLastRow() < 2) {
    const defaultSettings = [
      ['EMPLOYEE_EMAIL_MAP', '{"Employee A":"employee.a@alloinnoware.com","Employee B":"employee.b@alloinnoware.com","Employee C":"employee.c@alloinnoware.com","Employee D":"employee.d@alloinnoware.com"}', 'JSON mapping of employee names to authorized emails'],
      ['MANAGER_EMAIL', 'manager@alloinnoware.com', 'Operations Manager email for SLA alerts'],
      ['LEADERSHIP_EMAIL', 'leadership@alloinnoware.com', 'Founder Office / Leadership email for escalations'],
      ['WORKING_DAYS', 'Mon,Tue,Wed,Thu,Fri', 'Company working days'],
      ['HOLIDAYS', '2026-01-26,2026-08-15,2026-10-02,2026-12-25', 'Comma-separated YYYY-MM-DD holidays'],
      ['TIMEZONE', 'Asia/Kolkata', 'Operational timezone'],
      ['DEFAULT_DUE_TIME', '18:00', 'Default task deadline (HH:mm)'],
      ['GRACE_PERIOD_MINUTES', '15', 'Default grace period minutes'],
      ['MANAGER_ALERT_DELAY_MINUTES', '15', 'Minutes after deadline before manager first alert'],
      ['MANAGER_ACK_SLA_MINUTES', '120', 'Minutes allowed for manager acknowledgement (2 hours)'],
      ['LEADERSHIP_ESCALATION_SLA_MINUTES', '240', 'Minutes after deadline before leadership escalation (4 hours)'],
      ['REMINDER_FREQUENCY_MINUTES', '1440', 'Consolidated reminder cadence (24 hours)'],
      ['DEMO_MODE', 'FALSE', 'Set TRUE for shortened demo SLA timers'],
      ['DEMO_MANAGER_ALERT_DELAY_MINUTES', '1', 'Demo mode manager alert delay'],
      ['DEMO_MANAGER_ACK_SLA_MINUTES', '2', 'Demo mode manager ack SLA'],
      ['DEMO_LEADERSHIP_ESCALATION_SLA_MINUTES', '4', 'Demo mode leadership escalation SLA'],
      ['DEMO_REMINDER_FREQUENCY_MINUTES', '5', 'Demo mode reminder cadence'],
      ['TICKET_ID_REGEX', '^(TKT|INC|REQ|OPS)-\\d{4}-\\d{3,6}$', 'Authorized Ticket ID validation pattern'],
      ['AI_PROOF_VALIDATION_ENABLED', 'TRUE', 'Enable Gemini / FastAPI proof validation']
    ];
    settingsSheet.getRange(2, 1, defaultSettings.length, 3).setValues(defaultSettings);
  }
}

function installTriggers() {
  // Remove existing OpsPilot triggers to prevent duplicate schedules
  const triggers = ScriptApp.getProjectTriggers();
  const managedHandlers = new Set([
    'generateTaskCycles',
    'refreshEmployeePortal',
    'checkOverdueTasks',
    'generateDailyReport'
  ]);
  triggers.forEach((t) => {
    if (managedHandlers.has(t.getHandlerFunction())) {
      ScriptApp.deleteTrigger(t);
    }
  });

  // 1. Recurring task cycle generation (every 15 mins + daily morning)
  ScriptApp.newTrigger('generateTaskCycles')
    .timeBased()
    .everyMinutes(15)
    .create();

  // 2. Employee Portal refresh (every 15 mins)
  ScriptApp.newTrigger('refreshEmployeePortal')
    .timeBased()
    .everyMinutes(15)
    .create();

  // 3. Overdue task monitoring, Manager alerts, Ack SLA monitoring, & Leadership Escalation (every 5 mins)
  ScriptApp.newTrigger('checkOverdueTasks')
    .timeBased()
    .everyMinutes(5)
    .create();

  // 4. AI-generated Daily Manager Report (daily at 19:00 IST)
  ScriptApp.newTrigger('generateDailyReport')
    .timeBased()
    .atHour(19)
    .everyDays(1)
    .create();
}
