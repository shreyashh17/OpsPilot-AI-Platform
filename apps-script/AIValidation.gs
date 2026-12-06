/**
 * OpsPilot AI - AI Proof Validation Client (FastAPI AI Service + Gemini API + Deterministic Fallback)
 */

function validateProofWithAI(proofPayload, cfg) {
  const aiServiceUrl = getProp_('AI_SERVICE_URL', '');
  const geminiKey = getProp_('GEMINI_API_KEY', '');
  const ticketRegex = new RegExp(cfg.TICKET_ID_REGEX || '^(TKT|INC|REQ|OPS)-\\d{4}-\\d{3,6}$');

  // 1. Prefer FastAPI AI Proof Validation Service when configured
  if (aiServiceUrl) {
    try {
      const resp = UrlFetchApp.fetch(aiServiceUrl + '/api/ai/validate-proof', {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({
          task_description: proofPayload.taskDescription || '',
          required_proof_type: proofPayload.requiredProofType || 'Ticket ID',
          employee_submission: proofPayload.employeeSubmission || '',
          ticket_id: proofPayload.ticketId || null,
          proof_reference: proofPayload.proofReference || null,
          image_base64: proofPayload.imageBase64 || null
        }),
        muteHttpExceptions: true
      });
      if (resp.getResponseCode() === 200) {
        return JSON.parse(resp.getContentText());
      }
    } catch (err) {
      Logger.log('AI Service unreachable, falling back: ' + err);
    }
  }

  // 2. Direct Gemini API call if GEMINI_API_KEY is stored in ScriptProperties
  if (geminiKey) {
    try {
      const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + geminiKey;
      const body = {
        contents: [{
          parts: [{
            text: 'Validate this recurring task proof and reply ONLY with JSON keys validation_status ("Valid"|"Invalid"|"Needs Human Review"), confidence_score (0..1), missing_information (array), explanation, suggested_action.\n'
              + JSON.stringify(proofPayload)
          }]
        }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
      };
      const gResp = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify(body),
        muteHttpExceptions: true
      });
      if (gResp.getResponseCode() === 200) {
        const parsed = JSON.parse(gResp.getContentText());
        const text = parsed.candidates[0].content.parts[0].text;
        return JSON.parse(text);
      }
    } catch (err) {
      Logger.log('Gemini direct call failed, using deterministic rules: ' + err);
    }
  }

  // 3. Deterministic validation fallback (AI assists only; deterministic rules enforce integrity)
  const proofType = String(proofPayload.requiredProofType || '').toLowerCase();
  const ticketId = String(proofPayload.ticketId || '').trim().toUpperCase();
  const submission = String(proofPayload.employeeSubmission || '').trim();

  if (proofType === 'ticket id') {
    if (!ticketId || !ticketRegex.test(ticketId)) {
      return {
        validation_status: 'Invalid',
        confidence_score: 0.95,
        missing_information: ['Valid Ticket ID (e.g., TKT-2026-1042) is required.'],
        explanation: 'Ticket ID is missing or fails format validation.',
        suggested_action: 'Enter a valid portal Ticket ID.'
      };
    }
    return {
      validation_status: 'Valid',
      confidence_score: 0.92,
      missing_information: [],
      explanation: 'Ticket ID format verified via deterministic rules.',
      suggested_action: 'Accept completion.'
    };
  }

  if (!submission && !proofPayload.imageBase64 && !proofPayload.proofReference) {
    return {
      validation_status: 'Invalid',
      confidence_score: 0.90,
      missing_information: ['Daily operational update or WhatsApp proof screenshot/reference is required.'],
      explanation: 'Required daily proof elements are missing.',
      suggested_action: 'Provide WhatsApp screenshot or reference and operational update.'
    };
  }

  return {
    validation_status: 'Valid',
    confidence_score: 0.82,
    missing_information: [],
    explanation: 'Submission meets deterministic proof checks.',
    suggested_action: 'Record completion.'
  };
}
