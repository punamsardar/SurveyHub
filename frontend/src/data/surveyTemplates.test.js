import test from 'node:test';
import assert from 'node:assert/strict';
import { surveyTemplates } from './surveyTemplates.js';

test('survey templates use only supported question types and valid single-choice options', () => {
  for (const template of surveyTemplates) {
    for (const question of template.questions) {
      assert.ok(['short-text', 'single-choice'].includes(question.type));
      if (question.type === 'single-choice') {
        assert.ok(question.options.length >= 2);
      }
    }
  }
});
