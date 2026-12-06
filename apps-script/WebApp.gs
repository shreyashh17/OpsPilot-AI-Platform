/**
 * OpsPilot AI - Authenticated Google Apps Script Web App API
 */

function jsonResponse_(obj, statusCode) {
  return ContentService
    .createTextOutput(JSON.stringify({ status: statusCode || 200, data: obj }))
    .setMimeType(ContentService.MimeType.JSON);
}

function authorizeWebAppRequest_(e) {
  const expectedSecret = getProp_('APPS_SCRIPT_SHARED_SECRET', '');
  const providedSecret = (e && e.parameter && e.parameter.secret) || '';
  if (expectedSecret && providedSecret !== expectedSecret) {
    throw new Error('Unauthorized Web App request');
  }
}

function doGet(e) {
  try {
    authorizeWebAppRequest_(e);
    const action = (e.parameter && e.parameter.action) || 'snapshot';
    if (action === 'employee_portal') {
      const email = String(e.parameter.email || '').toLowerCase();
      const tasks = sheetToObjects_(SHEET_NAMES.TASK_MASTER);
      const ownedTaskIds = new Set(tasks.filter((t) => String(t['Employee Email']).toLowerCase() === email).map((t) => t['Task ID']));
      const rows = sheetToObjects_(SHEET_NAMES.EMPLOYEE_PORTAL).filter((r) => ownedTaskIds.has(r['Task ID']));
      return jsonResponse_({ rows: rows });
    }
    if (action === 'manager_dashboard') {
      return jsonResponse_({
        summary: sheetToObjects_(SHEET_NAMES.MANAGER_DASHBOARD),
        alerts: sheetToObjects_(SHEET_NAMES.ALERT_LOG),
        completions: sheetToObjects_(SHEET_NAMES.COMPLETION_LOG)
      });
    }
    return jsonResponse_({
      Task_Master: sheetToObjects_(SHEET_NAMES.TASK_MASTER),
      Task_Cycles: sheetToObjects_(SHEET_NAMES.TASK_CYCLES),
      Employee_Portal: sheetToObjects_(SHEET_NAMES.EMPLOYEE_PORTAL),
      Completion_Log: sheetToObjects_(SHEET_NAMES.COMPLETION_LOG),
      Manager_Dashboard: sheetToObjects_(SHEET_NAMES.MANAGER_DASHBOARD),
      Alert_Log: sheetToObjects_(SHEET_NAMES.ALERT_LOG)
    });
  } catch (err) {
    return jsonResponse_({ error: err.message }, 403);
  }
}

function doPost(e) {
  try {
    authorizeWebAppRequest_(e);
    const body = JSON.parse(e.postData.contents || '{}');
    const action = body.action;
    if (action === 'submit_completion') {
      return jsonResponse_(submitTaskCompletion(body.payload, body.authenticatedEmail));
    }
    if (action === 'manager_ack') {
      return jsonResponse_({
        acknowledged: recordManagerAck(
          body.alertId,
          body.managerEmail,
          body.comment,
          body.correctiveAction,
          body.actionStatus,
          body.ackToken
        )
      });
    }
    if (action === 'run_automation') {
      generateTaskCycles();
      checkOverdueTasks();
      return jsonResponse_({ executed: true });
    }
    return jsonResponse_({ error: 'Unknown action: ' + action }, 400);
  } catch (err) {
    return jsonResponse_({ error: err.message }, 400);
  }
}
