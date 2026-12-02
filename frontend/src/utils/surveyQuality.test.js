import test from 'node:test';
import assert from 'node:assert/strict';
import { assessSurveyQuality } from './surveyQuality.js';

test('quality score identifies missing title, questions, and optional description', () => {
  const report = assessSurveyQuality({ title: '', description: '', questions: [] });
  assert.equal(report.score, 35);
  assert.equal(report.errors.length, 2);
  assert.equal(report.warnings.length, 0);
});

test('quality checker flags duplicate and unclear wording with deterministic advice', () => {
  const report = assessSurveyQuality({
    title: 'Feedback',
    description: 'Tell us about your experience.',
    questions: [
      { _id: '1', questionText: 'Is it good?', type: 'yes-no', required: true },
      { _id: '2', questionText: 'Is it good', type: 'yes-no', required: true }
    ]
  });
  assert.equal(report.warnings.length, 3);
  assert.ok(report.warnings.some((warning) => warning.includes('duplicates')));
  assert.ok(report.score < 100);
});

test('quality checker catches invalid branch order and missing choices', () => {
  const report = assessSurveyQuality({
    title: 'Feedback',
    description: 'Description',
    questions: [
      {
        _id: 'follow-up',
        questionText: 'Please explain your answer in detail',
        type: 'long-text',
        condition: { questionId: 'later', operator: 'equals', value: 'Yes' }
      },
      { _id: 'later', questionText: 'Pick an option', type: 'single-choice', options: ['Only one'] }
    ]
  });
  assert.ok(report.errors.some((error) => error.includes('at least two')));
  assert.ok(report.errors.some((error) => error.includes('earlier question')));
});

test('quality checker validates branching values against linear scale bounds', () => {
  const report = assessSurveyQuality({
    title: 'Product feedback',
    description: 'Help us improve the product.',
    questions: [
      {
        _id: 'scale',
        questionText: 'How easy was it to complete your main task?',
        type: 'linear-scale',
        scaleMin: 1,
        scaleMax: 7
      },
      {
        _id: 'follow-up',
        questionText: 'What made this difficult or straightforward?',
        type: 'long-text',
        condition: { questionId: 'scale', operator: 'equals', value: '8' }
      }
    ]
  });
  assert.ok(report.errors.some((error) => error.includes('outside its source scale')));
});

test('quality checker validates dropdown choices and accepts yes-no branch values', () => {
  const report = assessSurveyQuality({
    title: 'Service feedback',
    description: 'Tell us about your service experience.',
    questions: [
      {
        _id: 'dropdown',
        questionText: 'Which service did you use today?',
        type: 'dropdown',
        options: ['']
      },
      {
        _id: 'yes-no',
        questionText: 'Was your issue resolved during the visit?',
        type: 'yes-no'
      },
      {
        _id: 'follow-up',
        questionText: 'What would help us resolve this for you?',
        type: 'long-text',
        condition: { questionId: 'yes-no', operator: 'equals', value: 'No' }
      }
    ]
  });
  assert.ok(report.errors.some((error) => error.includes('at least two answer options')));
  assert.ok(!report.errors.some((error) => error.includes('source options')));
});

test('quality checker validates all conditions in AND/OR groups', () => {
  const report = assessSurveyQuality({
    title: 'Customer feedback',
    description: 'Help us improve our service.',
    questions: [
      { _id: 'service', questionText: 'Did you contact support today?', type: 'yes-no' },
      {
        _id: 'follow-up',
        questionText: 'What could support improve for your next visit?',
        type: 'long-text',
        conditionGroup: {
          logic: 'and',
          rules: [
            { questionId: 'service', operator: 'equals', value: 'Yes' },
            { questionId: 'missing', operator: 'answered', value: '' }
          ]
        }
      }
    ]
  });

  assert.ok(report.errors.some((error) => error.includes('earlier question')));
  assert.ok(report.score < 100);
});
