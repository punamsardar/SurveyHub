import test from 'node:test';
import assert from 'node:assert/strict';
import { SURVEY_UPLOAD_MAX_BYTES, validateSurveyFile } from './surveyFiles.js';

test('survey upload accepts only supported MIME types within the configured limit', () => {
  assert.equal(validateSurveyFile({ type: 'application/pdf', size: 100 }), '');
  assert.match(validateSurveyFile({ type: 'image/svg+xml', size: 100 }), /PNG, JPEG, or PDF/);
  assert.match(
    validateSurveyFile({ type: 'image/png', size: SURVEY_UPLOAD_MAX_BYTES + 1 }),
    /2 MB or smaller/
  );
  assert.match(validateSurveyFile({ type: 'image/png', size: 0 }), /2 MB or smaller/);
});
