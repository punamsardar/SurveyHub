import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Response from '../models/Response.js';
import Survey from '../models/Survey.js';
import { requireRole } from '../middleware/auth.js';
import {
  isQuestionVisible,
  validateResponseAnswers,
  validateSurvey,
  validateSurveyDraft
} from '../utils/validation.js';

const id = () => new mongoose.Types.ObjectId().toString();

test('legacy survey question types and response strings remain valid', () => {
  const questionId = id();
  const survey = validateSurvey({
    title: 'Customer feedback',
    questions: [
      { _id: questionId, questionText: 'How was it?', type: 'single-choice', options: ['Good', 'Bad'] }
    ]
  });
  const response = new Response({
    surveyId: id(),
    respondentId: id(),
    answers: [{ questionId, answer: 'Good' }]
  });

  assert.equal(survey.questions[0]._id, questionId);
  assert.equal(response.answers[0].answer, 'Good');
  assert.equal(response.validateSync(), undefined);
});

test('updating with a legacy payload keeps existing question IDs by position', () => {
  const questionId = id();
  const survey = validateSurvey({
    title: 'Updated legacy survey',
    questions: [
      { questionText: 'Updated question', type: 'short-text' }
    ]
  }, [{ _id: questionId }]);

  assert.equal(survey.questions[0]._id, questionId);
});

test('autosave validation accepts incomplete drafts while bounding persisted values', () => {
  const questionId = id();
  const draft = validateSurveyDraft({
    title: '',
    description: 'Working description',
    questions: [{
      _id: questionId,
      questionText: '',
      description: { legacy: true },
      type: 'single-choice',
      options: ['', ''],
      required: false
    }]
  });
  const survey = new Survey({ ...draft, createdBy: id() });

  assert.equal(draft.title, '');
  assert.equal(draft.description, 'Working description');
  assert.equal(draft.questions[0].questionText, '');
  assert.equal('description' in draft.questions[0], false);
  assert.equal(survey.validateSync(), undefined);
  assert.throws(() => validateSurveyDraft({
    title: 'Too many options',
    questions: [{
      questionText: '',
      type: 'single-choice',
      options: Array.from({ length: 26 }, (_, index) => String(index))
    }]
  }), /at most 25 options/);
});

test('Mongoose preserves embedded question IDs when updated with normalized data', () => {
  const creatorId = id();
  const original = new Survey({
    title: 'Existing survey',
    questions: [{ questionText: 'Old question', type: 'short-text' }],
    createdBy: creatorId
  });
  const questionId = original.questions[0]._id.toString();
  const updated = validateSurvey({
    title: 'Existing survey',
    questions: [{ _id: questionId, questionText: 'Updated question', type: 'short-text' }]
  }, original.questions);

  original.questions = updated.questions;
  assert.equal(original.questions[0]._id.toString(), questionId);
  assert.equal(original.validateSync(), undefined);
});

test('survey validation preserves IDs and accepts the two supported types with conditions', () => {
  const sourceId = id();
  const branchId = id();
  const survey = validateSurvey({
    title: 'Support feedback',
    questions: [
      { _id: sourceId, questionText: 'Was your issue resolved?', type: 'single-choice', options: ['Yes', 'No'] },
      {
        _id: branchId,
        questionText: 'Tell us more',
        type: 'short-text',
        condition: { questionId: sourceId, operator: 'equals', value: 'No' }
      },
      { _id: id(), questionText: 'Anything else?', type: 'short-text', required: true }
    ]
  });

  assert.equal(survey.questions[0]._id, sourceId);
  assert.equal(survey.questions[1].condition.questionId, sourceId);
  assert.equal(survey.questions[2].type, 'short-text');
});

test('survey validation accepts legacy descriptions without validating or returning them', () => {
  const legacyQuestions = [
    { _id: id(), questionText: 'Which product did you use?', type: 'dropdown', options: ['A', 'B'] },
    { _id: id(), questionText: 'Was it useful?', type: 'yes-no' },
    {
      _id: id(),
      questionText: 'Rate the experience',
      description: { legacy: true },
      type: 'linear-scale',
      scaleMin: 0,
      scaleMax: 10,
      scaleMinLabel: 'Not at all',
      scaleMaxLabel: 'Very much'
    },
    { _id: id(), questionText: 'When did you use it?', type: 'date' }
  ];
  const survey = validateSurvey({
    title: 'Product feedback',
    description: 'Main survey description is retained.',
    questions: legacyQuestions
  }, legacyQuestions.map(({ _id, type }) => ({ _id, type })));

  assert.deepEqual(survey.questions.map((question) => question.type), [
    'dropdown',
    'yes-no',
    'linear-scale',
    'date'
  ]);
  assert.deepEqual(survey.questions[1].options, ['Yes', 'No']);
  assert.equal('description' in survey.questions[2], false);
  assert.equal(survey.questions[2].scaleMax, 10);
  assert.equal(survey.description, 'Main survey description is retained.');
  assert.equal(survey.questions[2].scaleMinLabel, 'Not at all');
  assert.equal(survey.questions[2].scaleMaxLabel, 'Very much');
  const invalidScaleId = id();
  assert.throws(() => validateSurvey({
    title: 'Invalid label',
    questions: [{
      _id: invalidScaleId,
      questionText: 'Rate it',
      type: 'linear-scale',
      scaleMin: 0,
      scaleMax: 5,
      scaleMinLabel: 'x'.repeat(101)
    }]
  }, [{ _id: invalidScaleId, type: 'linear-scale' }]), /Linear scale labels must be text/);

  const savedLegacySurvey = new Survey({
    title: 'Saved legacy survey',
    questions: [{
      questionText: 'Old question',
      description: 'Previously saved description',
      type: 'short-text'
    }],
    createdBy: id()
  });
  assert.equal(savedLegacySurvey.questions[0].description, 'Previously saved description');
  assert.equal(savedLegacySurvey.validateSync(), undefined);
});

test('conditions must reference an earlier compatible question and valid option', () => {
  const sourceId = id();
  const targetId = id();
  const question = {
    _id: targetId,
    questionText: 'Follow-up',
    type: 'short-text',
    condition: { questionId: sourceId, operator: 'equals', value: 'A' }
  };

  assert.throws(() => validateSurvey({
    title: 'Invalid branch',
    questions: [
      question,
      { _id: sourceId, questionText: 'Choice', type: 'single-choice', options: ['A', 'B'] }
    ]
  }), /Conditions must reference an earlier question/);

  assert.throws(() => validateSurvey({
    title: 'Invalid branch',
    questions: [
      { _id: sourceId, questionText: 'Choice', type: 'single-choice', options: ['A', 'B'] },
      { ...question, condition: { questionId: sourceId, operator: 'equals', value: 'C' } }
    ]
  }), /Condition value must match/);
});

test('new surveys accept only Short Text and Single Choice while unchanged legacy questions remain editable', () => {
  for (const type of [
    'long-text', 'multiple-choice', 'dropdown', 'rating', 'nps', 'star-rating',
    'emoji-rating', 'ranking', 'matrix', 'slider', 'file-upload', 'linear-scale',
    'yes-no', 'date', 'date-picker'
  ]) {
    assert.throws(() => validateSurvey({
      title: 'Unsupported type',
      questions: [{ questionText: 'Unsupported question', type }]
    }), /Invalid question type/);
  }
  assert.throws(() => validateSurveyDraft({
    title: 'Unsupported type',
    questions: [{ questionText: 'Choose one', type: 'dropdown', options: ['A', 'B'] }]
  }), /Invalid question/);

  const legacyId = id();
  const preserved = validateSurvey({
    title: 'Legacy survey',
    questions: [{ _id: legacyId, questionText: 'Rate this', type: 'rating', required: true }]
  }, [{ _id: legacyId, type: 'rating' }]);
  assert.equal(preserved.questions[0].type, 'rating');
  const preservedDraft = validateSurveyDraft({
    title: 'Legacy draft',
    questions: [{ _id: legacyId, questionText: 'Rate this', type: 'rating', required: true }]
  }, [{ _id: legacyId, type: 'rating' }]);
  assert.equal(preservedDraft.questions[0].type, 'rating');
  assert.throws(() => validateSurvey({
    title: 'Legacy survey',
    questions: [{ _id: legacyId, questionText: 'Rate this', type: 'nps', required: true }]
  }, [{ _id: legacyId, type: 'rating' }]), /Invalid question type/);
});

test('condition groups support AND, OR, answer-state, and contains rules', () => {
  const firstId = id();
  const secondId = id();
  const targetId = id();
  const survey = validateSurvey({
    title: 'Grouped branching',
    questions: [
      { _id: firstId, questionText: 'Did you use the service?', type: 'short-text' },
      {
        _id: secondId,
        questionText: 'Which areas did you use?',
        type: 'short-text'
      },
      {
        _id: targetId,
        questionText: 'Tell us about support',
        type: 'short-text',
        conditionGroup: {
          logic: 'and',
          rules: [
            { questionId: firstId, operator: 'equals', value: 'Yes' },
            { questionId: secondId, operator: 'contains', value: 'Support' }
          ]
        }
      }
    ]
  });

  assert.equal(survey.questions[2].conditionGroup.logic, 'and');
  assert.equal(survey.questions[2].conditionGroup.rules.length, 2);
  const model = new Survey({
    title: survey.title,
    questions: survey.questions,
    createdBy: id()
  });
  assert.equal(model.validateSync(), undefined);
  assert.throws(() => validateSurvey({
    title: 'Invalid grouped branching',
    questions: [
      { _id: firstId, questionText: 'First question', type: 'short-text' },
      {
        _id: targetId,
        questionText: 'Follow-up question',
        type: 'short-text',
        conditionGroup: {
          logic: 'xor',
          rules: [{ questionId: firstId, operator: 'equals', value: 'Yes' }]
        }
      }
    ]
  }), /AND or OR/);

  assert.throws(() => validateSurvey({
    title: 'Circular grouped branching',
    questions: [
      {
        _id: targetId,
        questionText: 'Follow-up question',
        type: 'short-text',
        conditionGroup: {
          logic: 'and',
          rules: [{ questionId: firstId, operator: 'answered', value: '' }]
        }
      },
      { _id: firstId, questionText: 'Later question', type: 'short-text' }
    ]
  }), /earlier question/);
});

test('response validation supports conditional visibility and rejects hidden answers', () => {
  const sourceId = id();
  const branchId = id();
  const survey = {
    questions: [
      { _id: sourceId, type: 'single-choice', options: ['Yes', 'No'], required: true },
      {
        _id: branchId,
        type: 'multiple-choice',
        options: ['One', 'Two'],
        required: true,
        condition: { questionId: sourceId, operator: 'equals', value: 'Yes' }
      }
    ]
  };

  assert.deepEqual(validateResponseAnswers(survey, [
    { questionId: sourceId, answer: 'No' }
  ]), [{ questionId: sourceId, answer: 'No' }]);
  assert.throws(() => validateResponseAnswers(survey, [
    { questionId: sourceId, answer: 'No' },
    { questionId: branchId, answer: ['One'] }
  ]), /not visible/);
  assert.throws(() => validateResponseAnswers(survey, [
    { questionId: sourceId, answer: 'Yes' }
  ]), /Answer is required/);
});

test('response validation applies AND/OR groups to actual answers', () => {
  const yesNoId = id();
  const choiceId = id();
  const targetId = id();
  const survey = {
    questions: [
      { _id: yesNoId, type: 'yes-no', options: ['Yes', 'No'], required: true },
      { _id: choiceId, type: 'multiple-choice', options: ['Support', 'Billing'], required: false },
      {
        _id: targetId,
        type: 'short-text',
        required: true,
        conditionGroup: {
          logic: 'and',
          rules: [
            { questionId: yesNoId, operator: 'equals', value: 'Yes' },
            { questionId: choiceId, operator: 'contains', value: 'Support' }
          ]
        }
      }
    ]
  };

  assert.equal(validateResponseAnswers(survey, [
    { questionId: yesNoId, answer: 'Yes' },
    { questionId: choiceId, answer: ['Support'] },
    { questionId: targetId, answer: 'Helpful' }
  ]).length, 3);
  assert.throws(() => validateResponseAnswers(survey, [
    { questionId: yesNoId, answer: 'Yes' },
    { questionId: choiceId, answer: ['Billing'] },
    { questionId: targetId, answer: 'Helpful' }
  ]), /not visible/);

  survey.questions[2].conditionGroup.logic = 'or';
  survey.questions[2].conditionGroup.rules[1].value = 'Billing';
  assert.equal(validateResponseAnswers(survey, [
    { questionId: yesNoId, answer: 'No' },
    { questionId: choiceId, answer: ['Billing'] },
    { questionId: targetId, answer: 'Helpful' }
  ]).length, 3);
});

test('response validation checks arrays, ratings, duplicate answers, and unknown question IDs', () => {
  const choiceId = id();
  const ratingId = id();
  const survey = {
    questions: [
      { _id: choiceId, type: 'multiple-choice', options: ['A', 'B'], required: true },
      { _id: ratingId, type: 'rating', required: true }
    ]
  };

  assert.deepEqual(validateResponseAnswers(survey, [
    { questionId: choiceId, answer: ['A', 'B'] },
    { questionId: ratingId, answer: 5 }
  ]).map(({ answer }) => answer), [['A', 'B'], 5]);
  assert.throws(() => validateResponseAnswers(survey, [
    { questionId: choiceId, answer: ['A', 'A'] },
    { questionId: ratingId, answer: 5 }
  ]), /cannot contain duplicates/);
  assert.throws(() => validateResponseAnswers(survey, [
    { questionId: choiceId, answer: ['A'] },
    { questionId: choiceId, answer: ['B'] }
  ]), /Duplicate question answers/);
  assert.throws(() => validateResponseAnswers(survey, [
    { questionId: id(), answer: 'A' }
  ]), /unknown question/);
});

test('response validation accepts new choice, scale, and date answers and rejects invalid values', () => {
  const dropdownId = id();
  const yesNoId = id();
  const scaleId = id();
  const dateId = id();
  const survey = {
    questions: [
      { _id: dropdownId, type: 'dropdown', options: ['A', 'B'], required: true },
      { _id: yesNoId, type: 'yes-no', options: ['Yes', 'No'], required: true },
      { _id: scaleId, type: 'linear-scale', scaleMin: 0, scaleMax: 10, required: true },
      { _id: dateId, type: 'date', required: true }
    ]
  };
  const answers = [
    { questionId: dropdownId, answer: 'B' },
    { questionId: yesNoId, answer: 'Yes' },
    { questionId: scaleId, answer: 7 },
    { questionId: dateId, answer: '2025-02-28' }
  ];

  assert.deepEqual(validateResponseAnswers(survey, answers).map(({ answer }) => answer), [
    'B',
    'Yes',
    7,
    '2025-02-28'
  ]);
  assert.throws(() => validateResponseAnswers(survey, [
    ...answers.slice(0, 3),
    { questionId: dateId, answer: '2025-02-30' }
  ]), /Invalid date/);
  assert.throws(() => validateResponseAnswers(survey, [
    ...answers.slice(0, 2),
    { questionId: scaleId, answer: 11 },
    answers[3]
  ]), /must be from 0 to 10/);
});

test('legacy question types continue validating submitted answers', () => {
  const npsId = id();
  const rankId = id();
  const matrixId = id();
  const sliderId = id();
  const dateId = id();
  const fileId = id();
  const survey = {
    questions: [
      { _id: npsId, questionText: 'Recommend us?', type: 'nps', required: true },
      { _id: rankId, questionText: 'Rank these', type: 'ranking', options: ['A', 'B', 'C'], required: true },
      {
        _id: matrixId,
        questionText: 'Rate each feature',
        type: 'matrix',
        matrixRows: ['Speed', 'Support'],
        matrixColumns: ['Poor', 'Good'],
        required: true
      },
      { _id: sliderId, questionText: 'How much?', type: 'slider', scaleMin: 0, scaleMax: 10 },
      { _id: dateId, questionText: 'When?', type: 'date-picker' },
      { _id: fileId, questionText: 'Attach a file', type: 'file-upload' }
    ]
  };
  const fileBytes = Buffer.from('%PDF-test');
  const file = fileBytes.toString('base64');
  const answers = validateResponseAnswers(survey, [
    { questionId: npsId, answer: 0 },
    { questionId: rankId, answer: ['B', 'A', 'C'] },
    { questionId: matrixId, answer: { Speed: 'Good', Support: 'Poor' } },
    { questionId: sliderId, answer: 7 },
    { questionId: dateId, answer: '2025-01-30' },
    {
      questionId: fileId,
      answer: {
        name: 'feedback.pdf',
        type: 'application/pdf',
        size: fileBytes.length,
        data: `data:application/pdf;base64,${file}`
      }
    }
  ]);
  const persistedSurvey = new Survey({ title: 'Advanced feedback', ...survey, createdBy: id() });
  const persistedResponse = new Response({
    surveyId: id(),
    respondentId: id(),
    answers
  });
  assert.equal(persistedSurvey.validateSync(), undefined);
  assert.equal(persistedResponse.validateSync(), undefined);
  assert.deepEqual(answers.map(({ answer }) => answer).slice(0, 5), [
    0,
    ['B', 'A', 'C'],
    { Speed: 'Good', Support: 'Poor' },
    7,
    '2025-01-30'
  ]);
  assert.equal(answers[5].answer.name, 'feedback.pdf');
  assert.throws(() => validateResponseAnswers(survey, [
    { questionId: npsId, answer: 10 },
    { questionId: rankId, answer: ['B', 'A', 'C'] },
    { questionId: matrixId, answer: { Speed: 'Good', Support: 'Poor' } },
    { questionId: sliderId, answer: 7 },
    { questionId: dateId, answer: '2025-01-30' },
    {
      questionId: fileId,
      answer: {
        name: 'script.svg',
        type: 'image/svg+xml',
        size: fileBytes.length,
        data: `data:image/svg+xml;base64,${file}`
      }
    }
  ]), /PNG, JPEG, or PDF/);
  assert.throws(() => validateResponseAnswers(survey, [
    { questionId: npsId, answer: 10 },
    { questionId: rankId, answer: ['B', 'A'] },
    { questionId: matrixId, answer: { Speed: 'Good', Support: 'Poor' } },
    { questionId: sliderId, answer: 7 },
    { questionId: dateId, answer: '2025-01-30' }
  ]), /Rank every available option/);
});

test('legacy question types persist and continue accepting their configured answers', () => {
  const fileBytes = Buffer.from('%PDF-test');
  const fileData = `data:application/pdf;base64,${fileBytes.toString('base64')}`;
  const definitions = [
    { type: 'short-text', answer: 'Short answer' },
    { type: 'long-text', answer: 'Long answer' },
    { type: 'single-choice', options: ['A', 'B'], answer: 'A' },
    { type: 'multiple-choice', options: ['A', 'B'], answer: ['A', 'B'] },
    { type: 'dropdown', options: ['A', 'B'], answer: 'B' },
    { type: 'rating', answer: 4 },
    { type: 'nps', answer: 10 },
    { type: 'star-rating', answer: 5 },
    { type: 'emoji-rating', answer: 3 },
    { type: 'ranking', options: ['A', 'B'], answer: ['B', 'A'] },
    { type: 'matrix', matrixRows: ['Speed'], matrixColumns: ['Poor', 'Good'], answer: { Speed: 'Good' } },
    { type: 'slider', scaleMin: 0, scaleMax: 10, answer: 6 },
    {
      type: 'file-upload',
      answer: { name: 'feedback.pdf', type: 'application/pdf', size: fileBytes.length, data: fileData }
    },
    {
      type: 'linear-scale',
      scaleMin: -1,
      scaleMax: 5,
      scaleMinLabel: 'Not at all',
      scaleMaxLabel: 'Very much',
      answer: 2
    },
    { type: 'yes-no', answer: 'Yes' },
    { type: 'date', answer: '2025-01-30' },
    { type: 'date-picker', answer: '2025-02-28' }
  ];
  const questions = definitions.map((definition) => ({
    _id: id(),
    questionText: `Question for ${definition.type}`,
    type: definition.type,
    required: true,
    options: definition.type === 'yes-no' ? ['Yes', 'No'] : definition.options || [],
    ...(definition.matrixRows ? { matrixRows: definition.matrixRows } : {}),
    ...(definition.matrixColumns ? { matrixColumns: definition.matrixColumns } : {}),
    ...(definition.scaleMin != null ? { scaleMin: definition.scaleMin } : {}),
    ...(definition.scaleMax != null ? { scaleMax: definition.scaleMax } : {}),
    ...(definition.scaleMinLabel != null ? { scaleMinLabel: definition.scaleMinLabel } : {}),
    ...(definition.scaleMaxLabel != null ? { scaleMaxLabel: definition.scaleMaxLabel } : {})
  }));
  const survey = { questions };
  const answers = validateResponseAnswers(survey, survey.questions.map((question, index) => ({
    questionId: String(question._id),
    answer: definitions[index].answer
  })));
  const persistedSurvey = new Survey({ ...survey, createdBy: id() });
  const persistedResponse = new Response({
    surveyId: id(),
    respondentId: id(),
    answers
  });

  assert.deepEqual(survey.questions.map((question) => question.type), definitions.map(({ type }) => type));
  assert.equal(survey.questions[13].scaleMinLabel, 'Not at all');
  assert.equal(survey.questions[13].scaleMaxLabel, 'Very much');
  assert.equal(answers.length, 17);
  assert.equal(persistedSurvey.validateSync(), undefined);
  assert.equal(persistedResponse.validateSync(), undefined);
});

test('an unanswered condition source keeps its dependent question hidden', () => {
  const sourceId = id();
  assert.equal(isQuestionVisible({
    condition: { questionId: sourceId, operator: 'not-equals', value: 'Yes' }
  }, new Map()), false);
});

test('existing role guards continue allowing only the required role', () => {
  function runGuard(role, allowedRole) {
    let status;
    let body;
    let nextCalled = false;
    const response = {
      status(code) {
        status = code;
        return this;
      },
      json(value) {
        body = value;
        return this;
      }
    };

    requireRole(allowedRole)({ user: { role } }, response, () => {
      nextCalled = true;
    });
    return { status, body, nextCalled };
  }

  assert.deepEqual(runGuard('respondent', 'admin'), {
    status: 403,
    body: { message: 'You do not have permission for this action' },
    nextCalled: false
  });
  assert.equal(runGuard('admin', 'admin').nextCalled, true);
  assert.deepEqual(runGuard('admin', 'respondent').status, 403);
  assert.equal(runGuard('respondent', 'respondent').nextCalled, true);
});
