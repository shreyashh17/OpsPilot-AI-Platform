/**
 * OpsPilot AI - Apps Script Verification Harness
 */

function runAppsScriptVerification() {
  initializeSheets();
  const generated = generateTaskCycles();
  Logger.log('Initial cycles generated: ' + JSON.stringify(generated));

  // Verify idempotency: running generateTaskCycles() again produces 0 duplicates
  const duplicateRun = generateTaskCycles();
  if (duplicateRun.length !== 0) {
    throw new Error('Idempotency check failed: duplicate cycles generated!');
  }

  checkOverdueTasks();
  const report = generateDailyReport();
  Logger.log('Verification passed. Daily report snapshot: ' + JSON.stringify(report));
}
