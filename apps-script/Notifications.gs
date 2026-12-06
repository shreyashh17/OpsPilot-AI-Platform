/**
 * OpsPilot AI - Email Notifications & Duplicate Alert Prevention
 */

function preventDuplicateAlerts_(alertKey) {
  const alerts = sheetToObjects_(SHEET_NAMES.ALERT_LOG);
  return alerts.some((a) => a['Alert Key'] === alertKey);
}

function sendManagerAlerts(params) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (preventDuplicateAlerts_(params.alertKey)) {
      return null;
    }

    const ss = getSpreadsheet_();
    const cfg = getSettingsMap_();
    const alertSheet = ss.getSheetByName(SHEET_NAMES.ALERT_LOG);
    const existing = sheetToObjects_(SHEET_NAMES.ALERT_LOG);
    const alertId = 'ALT-' + String(existing.length + 1).padStart(4, '0');
    const now = new Date();

    const ackToken = signAckToken_(alertId, params.managerEmail);
    const baseUrl = cfg.DASHBOARD_BASE_URL || 'https://opspilot.alloinnoware.com';
    const ackUrl = baseUrl
      + '/manager/acknowledge?alertId=' + encodeURIComponent(alertId)
      + '&token=' + encodeURIComponent(ackToken);
    const actionUrl = params.ctaUrl || (
      params.alertType === 'EMPLOYEE_OVERDUE_NOTICE'
        ? baseUrl + '/employee/tasks/' + encodeURIComponent(params.cycleId)
        : ackUrl
    );
    const ctaLabel = params.ctaLabel || (
      params.alertType === 'EMPLOYEE_OVERDUE_NOTICE'
        ? 'Submit Proof Now in Employee Portal'
        : 'Open Acknowledgement Console'
    );

    alertSheet.appendRow([
      alertId,
      params.cycleId,
      params.alertKey,
      params.alertType,
      params.recipients.join(', '),
      formatIso_(now),
      params.alertType === 'MANAGER_FIRST_ALERT' ? 'Pending' : 'N/A',
      '',
      '',
      'Open',
      params.alertType.indexOf('ESCALATION') > -1 ? formatIso_(now) : '',
      'Unresolved'
    ]);

    const htmlBody = [
      '<div style="font-family:Inter,Arial,sans-serif;color:#0F172A;max-width:640px;border:1px solid #E2E8F0;border-radius:8px;padding:20px;">',
      '<h2 style="color:#1E3A8A;margin-top:0;">OpsPilot AI — ' + params.alertType + '</h2>',
      '<p><strong>Employee:</strong> ' + params.employeeName + '</p>',
      '<p><strong>Task:</strong> ' + params.taskName + ' (<code>' + params.cycleId + '</code>)</p>',
      '<p><strong>Due Date:</strong> ' + params.dueDate + '</p>',
      '<p><strong>Delay Duration:</strong> ' + params.delayHours + ' hours</p>',
      '<p><strong>Submitted Ticket / Proof:</strong> ' + (params.submittedProof || 'Not yet submitted') + '</p>',
      '<p><strong>Acknowledgement Status:</strong> ' + (params.alertType === 'MANAGER_FIRST_ALERT' ? 'Pending' : 'Escalated') + '</p>',
      '<p><strong>Required Next Action:</strong> ' + params.nextAction + '</p>',
      '<p style="margin-top:20px;"><a href="' + actionUrl + '" style="background:#2563EB;color:#FFFFFF;padding:10px 18px;border-radius:6px;text-decoration:none;">' + ctaLabel + '</a></p>',
      '</div>'
    ].join('');

    try {
      MailApp.sendEmail({
        to: params.recipients.join(','),
        replyTo: params.managerEmail,
        subject: params.subject,
        htmlBody: htmlBody
      });
    } catch (mailErr) {
      Logger.log('MailApp send skipped/failed: ' + mailErr);
    }

    return alertId;
  } finally {
    lock.releaseLock();
  }
}
