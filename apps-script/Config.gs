/**
 * OpsPilot AI - Configuration, Constants, PropertiesService, & Sheet Utilities
 * Allo Innoware AI Operations / Founder's Office
 */

const SHEET_NAMES = {
  TASK_MASTER: 'Task_Master',
  TASK_CYCLES: 'Task_Cycles',
  EMPLOYEE_PORTAL: 'Employee_Portal',
  COMPLETION_LOG: 'Completion_Log',
  MANAGER_DASHBOARD: 'Manager_Dashboard',
  ALERT_LOG: 'Alert_Log',
  SETTINGS: 'Settings'
};

const SHEET_HEADERS = {
  Task_Master: [
    'Task ID', 'Task Name', 'Description', 'Assigned Employee', 'Employee Email',
    'Frequency', 'Interval Days', 'Proof Type', 'Due Time', 'Working Days Only',
    'Grace Period', 'Manager Email', 'Leadership Email', 'Active Status', 'Recurrence Mode'
  ],
  Task_Cycles: [
    'Cycle ID', 'Task ID', 'Cycle Number', 'Due Date', 'Assigned Employee',
    'Status', 'Created Timestamp', 'Completion Timestamp', 'Ticket ID',
    'Completion Proof', 'Overdue Hours', 'Next Due Date', 'Validation Status'
  ],
  Employee_Portal: [
    'Cycle ID', 'Task ID', 'Task Name', 'Assigned Employee', 'Due Date',
    'Frequency', 'Status', 'Required Proof', 'Ticket ID Input',
    'Daily Update Input', 'Screenshot Upload', 'Submit Completion Action'
  ],
  Completion_Log: [
    'Completion ID', 'Cycle ID', 'Task ID', 'Employee Identity', 'Completion Timestamp',
    'Ticket ID', 'Proof URL', 'AI Validation Result', 'Final Status'
  ],
  Manager_Dashboard: [
    'Employee', 'Pending Tasks', 'Completed Tasks', 'Overdue Tasks',
    'Completion Percentage', 'Acknowledgement Status', 'Escalation Counts'
  ],
  Alert_Log: [
    'Alert ID', 'Cycle ID', 'Alert Key', 'Alert Type', 'Recipient Emails',
    'Alert Timestamp', 'Acknowledgement Status', 'Manager Comments',
    'Corrective Action', 'Action Status', 'Escalation Timestamp', 'Resolution Status'
  ],
  Settings: ['Setting Key', 'Setting Value', 'Description']
};

function getSpreadsheet_() {
  const ssId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (ssId) {
    return SpreadsheetApp.openById(ssId);
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function getProp_(key, fallback) {
  const val = PropertiesService.getScriptProperties().getProperty(key);
  return val !== null && val !== '' ? val : fallback;
}

function getSettingsMap_() {
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEET_NAMES.SETTINGS);
  const map = {
    MANAGER_EMAIL: 'manager@alloinnoware.com',
    LEADERSHIP_EMAIL: 'leadership@alloinnoware.com',
    WORKING_DAYS: 'Mon,Tue,Wed,Thu,Fri',
    HOLIDAYS: '2026-01-26,2026-08-15,2026-10-02,2026-12-25',
    TIMEZONE: 'Asia/Kolkata',
    DEFAULT_DUE_TIME: '18:00',
    GRACE_PERIOD_MINUTES: '15',
    MANAGER_ALERT_DELAY_MINUTES: '15',
    MANAGER_ACK_SLA_MINUTES: '120',
    LEADERSHIP_ESCALATION_SLA_MINUTES: '240',
    REMINDER_FREQUENCY_MINUTES: '1440',
    DEMO_MODE: 'FALSE',
    DEMO_MANAGER_ALERT_DELAY_MINUTES: '1',
    DEMO_MANAGER_ACK_SLA_MINUTES: '2',
    DEMO_LEADERSHIP_ESCALATION_SLA_MINUTES: '4',
    DEMO_REMINDER_FREQUENCY_MINUTES: '5',
    TICKET_ID_REGEX: '^(TKT|INC|REQ|OPS)-\\d{4}-\\d{3,6}$',
    DASHBOARD_BASE_URL: 'https://opspilot.alloinnoware.com'
  };
  if (!sheet || sheet.getLastRow() < 2) return map;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  rows.forEach(([k, v]) => {
    if (k) map[String(k).trim()] = String(v).trim();
  });
  return map;
}

function getSlaMinutes_(cfg) {
  const demo = String(cfg.DEMO_MODE).toUpperCase() === 'TRUE';
  if (demo) {
    return {
      managerAlertDelay: Number(cfg.DEMO_MANAGER_ALERT_DELAY_MINUTES || 1),
      managerAckSla: Number(cfg.DEMO_MANAGER_ACK_SLA_MINUTES || 2),
      leadershipEscalationSla: Number(cfg.DEMO_LEADERSHIP_ESCALATION_SLA_MINUTES || 4),
      reminderFrequency: Number(cfg.DEMO_REMINDER_FREQUENCY_MINUTES || 5)
    };
  }
  return {
    managerAlertDelay: Number(cfg.MANAGER_ALERT_DELAY_MINUTES || 15),
    managerAckSla: Number(cfg.MANAGER_ACK_SLA_MINUTES || 120),
    leadershipEscalationSla: Number(cfg.LEADERSHIP_ESCALATION_SLA_MINUTES || 240),
    reminderFrequency: Number(cfg.REMINDER_FREQUENCY_MINUTES || 1440)
  };
}

function sheetToObjects_(sheetName) {
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  return data.slice(1).map((row, idx) => {
    const obj = { _rowNumber: idx + 2 };
    headers.forEach((h, colIdx) => {
      obj[h] = row[colIdx];
    });
    return obj;
  });
}

function signAckToken_(alertId, managerEmail) {
  const secret = getProp_('ACK_SIGNING_SECRET', 'opspilot-apps-script-secret');
  const payload = alertId + '|' + managerEmail.toLowerCase();
  const sigBytes = Utilities.computeHmacSha256Signature(payload, secret);
  return Utilities.base64EncodeWebSafe(sigBytes);
}

function verifyAckToken_(alertId, managerEmail, token) {
  return signAckToken_(alertId, managerEmail) === token;
}

function formatIso_(dateObj) {
  return Utilities.formatDate(dateObj || new Date(), 'Asia/Kolkata', "yyyy-MM-dd'T'HH:mm:ssXXX");
}
