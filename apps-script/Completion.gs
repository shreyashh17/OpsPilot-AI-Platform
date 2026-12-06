/**
 * OpsPilot AI - Completion Submission, Drive Proof Storage, & Immutable Completion Log
 */

function uploadProofToDrive_(cycleId, fileName, base64Data, mimeType) {
  if (!base64Data) return '';
  const folderId = getProp_('PROOF_DRIVE_FOLDER_ID', '');
  const folder = folderId ? DriveApp.getFolderById(folderId) : DriveApp.getRootFolder();
  const cleanB64 = base64Data.indexOf(',') > -1 ? base64Data.split(',')[1] : base64Data;
  const decoded = Utilities.base64Decode(cleanB64);
  const blob = Utilities.newBlob(decoded, mimeType || 'image/png', cycleId + '_' + (fileName || 'proof.png'));
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getUrl();
}

function submitTaskCompletion(payload, authenticatedEmail) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = getSpreadsheet_();
    const cfg = getSettingsMap_();
    const cycleId = payload.cycleId;
    const callerEmail = String(authenticatedEmail || Session.getActiveUser().getEmail() || '').toLowerCase();

    const tasks = sheetToObjects_(SHEET_NAMES.TASK_MASTER);
    const cycles = sheetToObjects_(SHEET_NAMES.TASK_CYCLES);
    const completions = sheetToObjects_(SHEET_NAMES.COMPLETION_LOG);

    const cycle = cycles.find((c) => c['Cycle ID'] === cycleId);
    if (!cycle) {
      throw new Error('Cycle not found: ' + cycleId);
    }

    const task = tasks.find((t) => t['Task ID'] === cycle['Task ID']);
    if (!task) {
      throw new Error('Task_Master entry not found for ' + cycle['Task ID']);
    }

    // Server-side ownership check
    if (String(task['Employee Email']).toLowerCase() !== callerEmail) {
      throw new Error('Unauthorized: only assigned employee (' + task['Employee Email'] + ') may submit completion.');
    }

    // Duplicate submission protection
    if (cycle['Status'] === 'Completed' || completions.some((cl) => cl['Cycle ID'] === cycleId)) {
      throw new Error('Duplicate completion blocked: Cycle ' + cycleId + ' is already completed.');
    }

    // Proof validation via FastAPI / Gemini / deterministic rules
    const validation = validateProofWithAI({
      taskDescription: task['Description'],
      requiredProofType: task['Proof Type'],
      employeeSubmission: (payload.dailyUpdate || '') + ' ' + (payload.comments || ''),
      ticketId: payload.ticketId || '',
      proofReference: payload.proofReference || '',
      imageBase64: payload.screenshotBase64 || ''
    }, cfg);

    if (validation.validation_status === 'Invalid') {
      throw new Error('Proof validation failed: ' + (validation.missing_information || []).join('; '));
    }

    let proofUrl = payload.proofReference || payload.proofUrl || '';
    if (payload.screenshotBase64) {
      proofUrl = uploadProofToDrive_(cycleId, payload.screenshotFilename, payload.screenshotBase64, 'image/png');
    }

    const now = new Date();
    const dueDate = new Date(cycle['Due Date']);
    const overdueHours = Math.max(0, Number(((now.getTime() - dueDate.getTime()) / 3600000).toFixed(2)));
    const mode = task['Recurrence Mode'] || 'Completion_Based';
    const nextBase = mode === 'Fixed_Calendar' ? dueDate : now;
    const nextDue = calculateNextDueDate_(task, nextBase, cfg);

    const cycleSheet = ss.getSheetByName(SHEET_NAMES.TASK_CYCLES);
    const r = cycle._rowNumber;
    cycleSheet.getRange(r, 6).setValue('Completed');
    cycleSheet.getRange(r, 8).setValue(formatIso_(now));
    cycleSheet.getRange(r, 9).setValue((payload.ticketId || '').toUpperCase());
    cycleSheet.getRange(r, 10).setValue(proofUrl || payload.dailyUpdate || '');
    cycleSheet.getRange(r, 11).setValue(overdueHours);
    cycleSheet.getRange(r, 12).setValue(formatIso_(nextDue));
    cycleSheet.getRange(r, 13).setValue(validation.validation_status);

    // Append immutable Completion_Log record
    const completionId = 'CMP-' + cycleId + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    const compSheet = ss.getSheetByName(SHEET_NAMES.COMPLETION_LOG);
    compSheet.appendRow([
      completionId,
      cycleId,
      task['Task ID'],
      task['Assigned Employee'] + ' (' + callerEmail + ')',
      formatIso_(now),
      (payload.ticketId || '').toUpperCase(),
      proofUrl || 'Inline Update',
      validation.validation_status + ' (' + Math.round((validation.confidence_score || 0.8) * 100) + '%)',
      validation.validation_status === 'Needs Human Review' ? 'Completed (Flagged for Review)' : 'Completed'
    ]);

    // Mark any open alerts for this cycle as Resolved so reminders stop
    const alertSheet = ss.getSheetByName(SHEET_NAMES.ALERT_LOG);
    const alerts = sheetToObjects_(SHEET_NAMES.ALERT_LOG);
    alerts.forEach((a) => {
      if (a['Cycle ID'] === cycleId && a['Resolution Status'] !== 'Resolved') {
        alertSheet.getRange(a._rowNumber, 12).setValue('Resolved');
      }
    });

    // Generate next recurring cycle and refresh views
    const newCycles = generateTaskCycles();
    refreshEmployeePortal();
    updateManagerDashboard();

    return {
      completionId: completionId,
      closedCycleId: cycleId,
      nextDueDate: formatIso_(nextDue),
      newCyclesGenerated: newCycles,
      validation: validation
    };
  } finally {
    lock.releaseLock();
  }
}
