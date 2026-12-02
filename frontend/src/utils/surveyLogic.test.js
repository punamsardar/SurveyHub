import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getVisibleQuestions,
  validateQuestionAnswer,
  updateVisibleAnswers
} from './surveyLogic.js';

test('conditional questions respond to single and multiple-choice answers', () => {
  const questions = [
    { _id: 'first', type: 'single-choice' },
    {
      _id: 'second',
      condition: { questionId: 'first', operator: 'equals', value: 'No' }
    },
    {
      _id: 'third',
      condition: { questionId: 'first', operator: 'not-equals', value: 'No' }
    },
    { _id: 'fourth', condition: { questionId: 'first', operator: 'equals', value: 'Other' } }
  ];

  assert.deepEqual(
    getVisibleQuestions(questions, { first: 'No' }).map(({ _id }) => _id),
    ['first', 'second']
  );
  assert.deepEqual(
    getVisibleQuestions(questions, { first: ['Other', 'Yes'] }).map(({ _id }) => _id),
    ['first', 'third', 'fourth']
  );
});

test('changing a parent answer clears answers for questions that become hidden', () => {
  const questions = [
    { _id: 'first' },
    { _id: 'follow-up', condition: { questionId: 'first', operator: 'equals', value: 'Yes' } }
  ];

  assert.deepEqual(
    updateVisibleAnswers(questions, { first: 'Yes', 'follow-up': 'Details' }, 'first', 'No'),
    { first: 'No' }
  );
});

test('unanswered condition sources do not reveal dependent questions', () => {
  const questions = [
    { _id: 'first' },
    { _id: 'follow-up', condition: { questionId: 'first', operator: 'not-equals', value: 'Yes' } }
  ];

  assert.deepEqual(getVisibleQuestions(questions, {}).map(({ _id }) => _id), ['first']);
});

test('condition groups use AND/OR evaluation and support contains and answer-state rules', () => {
  const questions = [
    { _id: 'first', type: 'yes-no' },
    { _id: 'second', type: 'multiple-choice' },
    {
      _id: 'and-follow-up',
      conditionGroup: {
        logic: 'and',
        rules: [
          { questionId: 'first', operator: 'equals', value: 'Yes' },
          { questionId: 'second', operator: 'contains', value: 'Support' }
        ]
      }
    },
    {
      _id: 'or-follow-up',
      conditionGroup: {
        logic: 'or',
        rules: [
          { questionId: 'first', operator: 'equals', value: 'Yes' },
          { questionId: 'second', operator: 'contains', value: 'Billing' }
        ]
      }
    },
    {
      _id: 'unanswered-follow-up',
      conditionGroup: {
        logic: 'and',
        rules: [{ questionId: 'second', operator: 'unanswered', value: '' }]
      }
    }
  ];

  assert.deepEqual(
    getVisibleQuestions(questions, { first: 'No', second: ['Billing'] })
      .map(({ _id }) => _id),
    ['first', 'second', 'or-follow-up']
  );
  assert.deepEqual(
    getVisibleQuestions(questions, { first: 'Yes', second: ['Support'] })
      .map(({ _id }) => _id),
    ['first', 'second', 'and-follow-up', 'or-follow-up']
  );
});

test('required and optional question answers are validated by their configured type', () => {
  assert.equal(validateQuestionAnswer({ type: 'short-text', required: true }, ''), 'This question is required.');
  assert.equal(validateQuestionAnswer({ type: 'long-text', required: false }, ''), '');
  assert.equal(validateQuestionAnswer(
    { type: 'dropdown', required: true, options: ['A', 'B'] },
    'C'
  ), 'Select one of the available options.');
  assert.equal(validateQuestionAnswer(
    { type: 'multiple-choice', options: ['A', 'B'] },
    ['A', 'B']
  ), '');
  assert.equal(validateQuestionAnswer(
    { type: 'linear-scale', scaleMin: 0, scaleMax: 10 },
    11
  ), 'Choose a whole number from 0 to 10.');
  assert.equal(validateQuestionAnswer({ type: 'date' }, '2025-02-30'), 'Enter a valid date.');
  assert.equal(validateQuestionAnswer({ type: 'date' }, '2024-02-29'), '');
  assert.equal(validateQuestionAnswer({ type: 'unsupported' }, 'answer'), 'This question type is not supported.');
});

test('new scales, ranking, matrix and upload answers validate their configured values', () => {
  assert.equal(validateQuestionAnswer({ type: 'nps', required: true }, 0), '');
  assert.equal(validateQuestionAnswer({ type: 'nps' }, 11), 'Choose a whole number from 0 to 10.');
  assert.equal(validateQuestionAnswer({ type: 'star-rating' }, 5), '');
  assert.equal(validateQuestionAnswer({ type: 'emoji-rating' }, 0), 'Choose a whole number from 1 to 5.');
  assert.equal(validateQuestionAnswer(
    { type: 'ranking', required: true, options: ['A', 'B'] },
    ['B', 'A']
  ), '');
  assert.equal(validateQuestionAnswer(
    { type: 'matrix', required: true, matrixRows: ['Speed', 'Support'], matrixColumns: ['Poor', 'Good'] },
    { Speed: 'Good' }
  ), 'Select an answer for every row.');
  assert.equal(validateQuestionAnswer(
    { type: 'matrix', required: true, matrixRows: ['Speed'], matrixColumns: ['Poor', 'Good'] },
    { Speed: 'Good' }
  ), '');
  assert.equal(validateQuestionAnswer(
    { type: 'file-upload', required: true },
    {
      name: 'feedback.pdf',
      type: 'application/pdf',
      size: 12,
      data: 'data:application/pdf;base64,JVBERi0='
    }
  ), '');
  assert.match(validateQuestionAnswer(
    { type: 'file-upload' },
    { name: 'file.svg', type: 'image/svg+xml', size: 1, data: 'data:image/svg+xml;base64,AA==' }
  ), /valid PNG, JPEG, or PDF/);
});

test('respondent answer validation supports all 17 question types', () => {
  const questionsAndAnswers = [
    [{ type: 'short-text', required: true }, 'Short answer'],
    [{ type: 'long-text', required: true }, 'Long answer'],
    [{ type: 'single-choice', options: ['A', 'B'], required: true }, 'A'],
    [{ type: 'multiple-choice', options: ['A', 'B'], required: true }, ['A', 'B']],
    [{ type: 'dropdown', options: ['A', 'B'], required: true }, 'B'],
    [{ type: 'rating', required: true }, 4],
    [{ type: 'nps', required: true }, 10],
    [{ type: 'star-rating', required: true }, 5],
    [{ type: 'emoji-rating', required: true }, 3],
    [{ type: 'ranking', options: ['A', 'B'], required: true }, ['B', 'A']],
    [{
      type: 'matrix',
      matrixRows: ['Speed'],
      matrixColumns: ['Poor', 'Good'],
      required: true
    }, { Speed: 'Good' }],
    [{ type: 'slider', scaleMin: 0, scaleMax: 10, required: true }, 6],
    [{
      type: 'file-upload',
      required: true
    }, {
      name: 'feedback.pdf',
      type: 'application/pdf',
      size: 12,
      data: 'data:application/pdf;base64,JVBERi0='
    }],
    [{ type: 'linear-scale', scaleMin: -1, scaleMax: 5, required: true }, 2],
    [{ type: 'yes-no', required: true }, 'Yes'],
    [{ type: 'date', required: true }, '2025-01-30'],
    [{ type: 'date-picker', required: true }, '2025-02-28']
  ];

  for (const [question, answer] of questionsAndAnswers) {
    assert.equal(validateQuestionAnswer(question, answer), '', question.type);
  }
});
