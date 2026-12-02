import test from 'node:test';
import assert from 'node:assert/strict';
import { surveyValidationToastMessage } from './surveyValidationMessages.js';

test('survey validation issues map to actionable toast messages', () => {
  assert.equal(surveyValidationToastMessage('Survey title is required.'), 'Please enter a survey title.');
  assert.equal(
    surveyValidationToastMessage('Add at least one question.'),
    'Please add at least one question to your survey.'
  );
  assert.equal(
    surveyValidationToastMessage('Question 1 needs text.'),
    'Please enter the text for Question 1.'
  );
  assert.equal(
    surveyValidationToastMessage('Question 2 needs at least two non-empty options.'),
    'Please add answer options to Question 2.'
  );
  assert.equal(
    surveyValidationToastMessage('Question 3 needs a value for its branching condition.'),
    'Please provide a value for the branching condition.'
  );
  assert.equal(
    surveyValidationToastMessage('Question 4 needs a valid linear scale.'),
    'Please complete the required question settings.'
  );
});
