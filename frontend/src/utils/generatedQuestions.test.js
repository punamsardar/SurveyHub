import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendGeneratedQuestions,
  assignUniqueQuestionIds,
  validateGeneratedQuestions
} from './generatedQuestions.js';

test('AI question validation supports short text, single choice, and mixed modes', () => {
  const shortText = [{
    questionText: 'What did you like?',
    questionType: 'short_text',
    required: true,
    options: []
  }];
  const choice = [{
    questionText: 'How was the visit?',
    questionType: 'single_choice',
    required: true,
    options: ['Excellent', 'Good', 'Fair', 'Poor']
  }];
  assert.equal(validateGeneratedQuestions(shortText, {
    count: 1,
    type: 'short-text'
  })[0].type, 'short-text');
  assert.equal(validateGeneratedQuestions(choice, {
    count: 1,
    type: 'single-choice'
  })[0].options.length, 4);
  assert.deepEqual(
    validateGeneratedQuestions([...shortText, ...choice], {
      count: 2,
      type: 'mixed'
    }).map((question) => question.type),
    ['short-text', 'single-choice']
  );
});

test('AI question validation rejects wrong types, malformed choices, and duplicates', () => {
  const valid = {
    questionText: 'How was the visit?',
    questionType: 'single_choice',
    required: true,
    options: ['Excellent', 'Good', 'Fair']
  };
  assert.throws(() => validateGeneratedQuestions([{ ...valid, questionType: 'rating' }], {
    count: 1,
    type: 'mixed'
  }), /outside the selected/);
  assert.throws(() => validateGeneratedQuestions([{
    ...valid,
    options: ['Yes', 'No']
  }], { count: 1, type: 'single-choice' }), /3–5/);
  assert.throws(() => validateGeneratedQuestions([{
    ...valid,
    questionType: 'short_text',
    options: []
  }], { count: 1, type: 'mixed' }), /both supported question types/);
  assert.throws(() => validateGeneratedQuestions([valid], {
    count: 1,
    type: 'single-choice',
    existingQuestions: [valid.questionText]
  }), /duplicate/);
});

test('generated questions append in sequence, preserve existing questions, and keep IDs unique', () => {
  let nextId = 0;
  const createId = () => `question-${++nextId}`;
  const existing = [
    { _id: 'existing-1', questionText: 'First', type: 'short-text', options: [] },
    { _id: 'existing-2', questionText: 'Second', type: 'short-text', options: [] }
  ];
  const generated = [
    { questionText: 'Third', type: 'short-text', required: true, options: [] },
    { questionText: 'Fourth', type: 'single-choice', required: true, options: ['A', 'B', 'C'] },
    { questionText: 'Fifth', type: 'short-text', required: true, options: [] }
  ];
  const afterFirstGeneration = appendGeneratedQuestions(existing, generated, createId);
  const afterSecondGeneration = appendGeneratedQuestions(
    afterFirstGeneration,
    [{ ...generated[0], questionText: 'Sixth' }, { ...generated[1], questionText: 'Seventh' }],
    createId
  );

  assert.deepEqual(afterSecondGeneration.map((question) => question.questionText), [
    'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'
  ]);
  assert.deepEqual(afterSecondGeneration.map((_, index) => index + 1), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(new Set(afterSecondGeneration.map((question) => question._id)).size, 7);
});

test('question ID assignment replaces collisions and removes all untouched empty placeholders', () => {
  const [assigned] = assignUniqueQuestionIds(
    [{ _id: 'existing', questionText: 'New' }],
    ['existing'],
    (() => {
      let next = 0;
      return () => `new-${++next}`;
    })()
  );
  assert.equal(assigned._id, 'new-1');

  const generated = [{ questionText: 'Generated', type: 'short-text', required: true, options: [] }];
  const replaced = appendGeneratedQuestions(
    [
      { _id: 'blank-1', questionText: ' ', type: 'short-text', options: ['', ''] },
      { _id: 'blank-2', questionText: '', type: 'short-text', options: [] },
      { _id: 'completed', questionText: 'Keep this question', type: 'short-text', options: [] },
      { _id: 'configured', questionText: '', type: 'single-choice', options: ['First', 'Second'] }
    ],
    generated,
    () => 'generated-id'
  );
  assert.deepEqual(replaced.map((question) => question.questionText), [
    'Keep this question',
    '',
    'Generated'
  ]);
  assert.equal(new Set(replaced.map((question) => question._id)).size, replaced.length);
});

test('five generated questions replace multiple blank placeholders and preserve completed questions', () => {
  let nextId = 0;
  const generated = Array.from({ length: 5 }, (_, index) => ({
    questionText: `Generated question ${index + 1}`,
    type: 'short-text',
    required: true,
    options: []
  }));
  const result = appendGeneratedQuestions([
    { _id: 'blank-1', questionText: '', type: 'short-text', options: ['', ''] },
    { _id: 'blank-2', questionText: '   ', type: 'short-text', options: [] },
    { _id: 'manual-1', questionText: 'Completed question one', type: 'short-text', options: [] },
    { _id: 'manual-2', questionText: 'Completed question two', type: 'short-text', options: [] }
  ], generated, () => `generated-${++nextId}`);

  assert.deepEqual(result.map((question) => question.questionText), [
    'Completed question one',
    'Completed question two',
    'Generated question 1',
    'Generated question 2',
    'Generated question 3',
    'Generated question 4',
    'Generated question 5'
  ]);
  assert.equal(new Set(result.map((question) => question._id)).size, 7);
});
