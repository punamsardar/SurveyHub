import test from 'node:test';
import assert from 'node:assert/strict';
import Survey from '../models/Survey.js';
import ResponseModel from '../models/Response.js';
import Notification from '../models/Notification.js';
import {
  createSurveyAutosave,
  deleteSurvey,
  getSurveyExportData,
  updateSurveyAutosave
} from '../controllers/surveyController.js';
import {
  downloadResponseFile,
  submitResponse,
  surveyResults
} from '../controllers/responseController.js';
import { generateSurveyQuestions } from '../controllers/aiController.js';

function stub(target, name, implementation) {
  const descriptor = Object.getOwnPropertyDescriptor(target, name);
  target[name] = implementation;
  return () => {
    if (descriptor) Object.defineProperty(target, name, descriptor);
    else delete target[name];
  };
}

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test('autosave creates partial drafts and applies revision-guarded updates', async () => {
  const ownerId = '507f1f77bcf86cd799439011';
  const draftId = '507f1f77bcf86cd799439012';
  const requestId = 'request-12345678';
  const questionId = '507f1f77bcf86cd799439013';
  const payload = {
    draftId,
    requestId,
    expectedRevision: 0,
    title: '',
    description: '',
    questions: [{
      _id: questionId,
      questionText: '',
      description: '',
      type: 'short-text',
      options: [],
      required: false
    }]
  };
  const createdSurvey = { _id: draftId, autosaveRevision: 1 };
  const restoreFindById = stub(Survey, 'findById', async () => null);
  const restoreCreate = stub(Survey, 'create', async () => createdSurvey);
  try {
    const res = responseRecorder();
    await createSurveyAutosave({
      body: payload,
      user: { _id: ownerId, role: 'admin' }
    }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.survey.autosaveRevision, 1);
  } finally {
    restoreFindById();
    restoreCreate();
  }

  const ownedDraft = {
    _id: draftId,
    createdBy: { equals: (userId) => userId === ownerId },
    status: 'draft',
    autosaveRevision: 3,
    lastAutosaveRequestId: 'previous-request'
  };
  let updateFilter;
  const updatedSurvey = { _id: draftId, autosaveRevision: 4 };
  const restoreUpdateFind = stub(Survey, 'findById', async () => ownedDraft);
  const restoreFindOneAndUpdate = stub(Survey, 'findOneAndUpdate', async (filter) => {
    updateFilter = filter;
    return updatedSurvey;
  });
  try {
    const res = responseRecorder();
    await updateSurveyAutosave({
      params: { id: draftId },
      body: { ...payload, requestId: 'request-87654321', expectedRevision: 3 },
      user: { _id: ownerId, role: 'admin' }
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.survey.autosaveRevision, 4);
    assert.equal(updateFilter.autosaveRevision, 3);
    assert.equal(updateFilter.createdBy, ownerId);
  } finally {
    restoreUpdateFind();
    restoreFindOneAndUpdate();
  }
});

test('survey owners can delete any survey status and only its related records', async () => {
  const ownerId = '507f1f77bcf86cd799439011';
  const responseFilters = [];
  const notificationFilters = [];
  let selectedSurvey;
  const restoreFindById = stub(Survey, 'findById', async () => selectedSurvey);
  const restoreDeleteResponses = stub(ResponseModel, 'deleteMany', async (filter) => {
    responseFilters.push(filter);
  });
  const restoreDeleteNotifications = stub(Notification, 'deleteMany', async (filter) => {
    notificationFilters.push(filter);
  });

  try {
    for (const status of ['draft', 'published', 'closed', 'archived']) {
      let surveyDeleted = false;
      selectedSurvey = {
        _id: `survey-${status}`,
        status,
        createdBy: { equals: (userId) => userId === ownerId },
        deleteOne: async () => { surveyDeleted = true; }
      };
      const res = responseRecorder();
      await deleteSurvey({
        params: { id: selectedSurvey._id },
        user: { _id: ownerId, role: 'admin' }
      }, res);

      assert.equal(res.statusCode, 200);
      assert.equal(surveyDeleted, true);
    }

    assert.deepEqual(responseFilters, [
      { surveyId: 'survey-draft' },
      { surveyId: 'survey-published' },
      { surveyId: 'survey-closed' },
      { surveyId: 'survey-archived' }
    ]);
    assert.deepEqual(notificationFilters, responseFilters);

    selectedSurvey = {
      _id: 'another-owner-survey',
      status: 'published',
      createdBy: { equals: () => false },
      deleteOne: async () => assert.fail('must not delete a survey owned by someone else')
    };
    await assert.rejects(deleteSurvey({
      params: { id: selectedSurvey._id },
      user: { _id: 'another-admin', role: 'admin' }
    }, responseRecorder()), /permission/);
    assert.equal(responseFilters.length, 4);
    assert.equal(notificationFilters.length, 4);
  } finally {
    restoreFindById();
    restoreDeleteResponses();
    restoreDeleteNotifications();
  }
});

test('response export is owner-scoped, date-filtered, and excludes respondent identifiers', async () => {
  const ownerId = 'owner-id';
  const survey = {
    _id: 'survey-id',
    title: 'Customer feedback',
    createdBy: { equals: (userId) => userId === ownerId },
    questions: [{ _id: 'question-id', questionText: 'How was it?', type: 'short-text', options: [] }]
  };
  const exportRows = [{
    _id: 'response-id',
    submittedAt: new Date('2025-01-01T00:00:00.000Z'),
    answers: [{
      questionId: 'question-id',
      answer: { name: 'feedback.pdf', size: 12, data: 'data:application/pdf;base64,private-content' }
    }],
    respondentId: 'private-respondent-id'
  }];
  let responseFilter;
  const restoreFindById = stub(Survey, 'findById', async () => survey);
  const restoreFind = stub(ResponseModel, 'find', (filter) => {
    responseFilter = filter;
    return {
    select() { return this; },
    sort() { return this; },
    lean: async () => exportRows
    };
  });
  try {
    const res = responseRecorder();
    await getSurveyExportData({
      params: { id: 'survey-id' },
      query: { startDate: '2025-01-01', endDate: '2025-01-31' },
      user: { _id: ownerId, role: 'admin' }
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.responses[0].responseId, 'response-id');
    assert.equal(res.body.responses[0].answers[0].answer, 'feedback.pdf (12 bytes)');
    assert.equal('respondentId' in res.body.responses[0], false);
    assert.equal(JSON.stringify(res.body).includes('private-content'), false);
    assert.equal(responseFilter.submittedAt.$gte.toISOString(), '2025-01-01T00:00:00.000Z');
    assert.equal(responseFilter.submittedAt.$lt.toISOString(), '2025-02-01T00:00:00.000Z');

    await assert.rejects(getSurveyExportData({
      params: { id: 'survey-id' },
      query: { startDate: '2025-02-01', endDate: '2025-01-01' },
      user: { _id: ownerId, role: 'admin' }
    }, responseRecorder()), /on or before/);

    const forbidden = responseRecorder();
    await assert.rejects(getSurveyExportData({
      params: { id: 'survey-id' },
      user: { _id: 'another-owner', role: 'admin' }
    }, forbidden), /permission/);
  } finally {
    restoreFindById();
    restoreFind();
  }
});

test('survey result analytics rejects a non-owner admin', async () => {
  const restoreFindById = stub(Survey, 'findById', async () => ({
    _id: 'survey-id',
    createdBy: { toString: () => 'original-owner' },
    questions: []
  }));
  try {
    const res = responseRecorder();
    await surveyResults({
      params: { surveyId: 'survey-id' },
      user: { _id: 'other-admin', role: 'admin' }
    }, res);
    assert.equal(res.statusCode, 403);
    assert.match(res.body.message, /permission/);
  } finally {
    restoreFindById();
  }
});

test('new question analytics uses response data and exposes uploaded file metadata only', async () => {
  const ownerId = 'owner-id';
  const questionIds = ['nps-id', 'matrix-id', 'file-id'];
  const survey = {
    _id: 'survey-id',
    title: 'Advanced feedback',
    status: 'published',
    createdBy: { toString: () => ownerId },
    questions: [
      { _id: questionIds[0], questionText: 'Recommend?', type: 'nps' },
      {
        _id: questionIds[1],
        questionText: 'Rate features',
        type: 'matrix',
        matrixRows: ['Speed'],
        matrixColumns: ['Poor', 'Good']
      },
      { _id: questionIds[2], questionText: 'Attach a file', type: 'file-upload' }
    ]
  };
  const restoreFindById = stub(Survey, 'findById', async () => survey);
  const restoreFind = stub(ResponseModel, 'find', () => ({
    select() { return this; },
    sort() {
      return {
        lean: async () => [{
          _id: 'response-id',
          submittedAt: new Date('2025-01-01T00:00:00.000Z'),
          answers: [
            { questionId: questionIds[0], answer: 10 },
            { questionId: questionIds[1], answer: { Speed: 'Good' } },
            {
              questionId: questionIds[2],
              answer: { name: 'feedback.pdf', type: 'application/pdf', size: 12, data: 'data:application/pdf;base64,JVBERi0=' }
            }
          ]
        }]
      };
    }
  }));
  try {
    const res = responseRecorder();
    await surveyResults({
      params: { surveyId: 'survey-id' },
      user: { _id: ownerId, role: 'admin' }
    }, res);

    assert.equal(res.body.questionAnalytics[0].npsScore, 100);
    assert.equal(res.body.questionAnalytics[1].rows[0].options[1].count, 1);
    assert.equal(res.body.questionAnalytics[2].fileCount, 1);
    assert.deepEqual(res.body.uploadedFiles.map(({ name }) => name), ['feedback.pdf']);
    assert.equal(JSON.stringify(res.body).includes('JVBERi0='), false);
  } finally {
    restoreFindById();
    restoreFind();
  }
});

test('survey analytics handles submitted answers for all 17 question types', async () => {
  const ownerId = 'owner-id';
  const types = [
    ['short-text', {}],
    ['long-text', {}],
    ['single-choice', { options: ['A', 'B'] }],
    ['multiple-choice', { options: ['A', 'B'] }],
    ['dropdown', { options: ['A', 'B'] }],
    ['rating', {}],
    ['nps', {}],
    ['star-rating', {}],
    ['emoji-rating', {}],
    ['ranking', { options: ['A', 'B'] }],
    ['matrix', { matrixRows: ['Speed'], matrixColumns: ['Poor', 'Good'] }],
    ['slider', { scaleMin: 0, scaleMax: 10 }],
    ['file-upload', {}],
    ['linear-scale', { scaleMin: 0, scaleMax: 5 }],
    ['yes-no', { options: ['Yes', 'No'] }],
    ['date', {}],
    ['date-picker', {}]
  ];
  const questions = types.map(([type, config], index) => ({
    _id: `question-${index}`,
    questionText: `Question for ${type}`,
    type,
    ...config
  }));
  const answersByType = {
    'short-text': 'Short answer',
    'long-text': 'Long answer',
    'single-choice': 'A',
    'multiple-choice': ['A', 'B'],
    dropdown: 'B',
    rating: 4,
    nps: 10,
    'star-rating': 5,
    'emoji-rating': 3,
    ranking: ['B', 'A'],
    matrix: { Speed: 'Good' },
    slider: 6,
    'file-upload': { name: 'feedback.pdf', size: 12, data: 'data:application/pdf;base64,JVBERi0=' },
    'linear-scale': 2,
    'yes-no': 'Yes',
    date: '2025-01-30',
    'date-picker': '2025-02-28'
  };
  const response = {
    _id: 'response-id',
    submittedAt: new Date('2025-01-01T00:00:00.000Z'),
    answers: questions.map((question) => ({
      questionId: question._id,
      answer: answersByType[question.type]
    }))
  };
  const restoreFindById = stub(Survey, 'findById', async () => ({
    _id: 'survey-id',
    title: 'All question types',
    status: 'published',
    createdBy: { toString: () => ownerId },
    questions
  }));
  const restoreFind = stub(ResponseModel, 'find', () => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => [response]
  }));

  try {
    const res = responseRecorder();
    await surveyResults({
      params: { surveyId: 'survey-id' },
      user: { _id: ownerId, role: 'admin' }
    }, res);

    assert.deepEqual(
      res.body.questionAnalytics.map(({ type, answeredCount }) => [type, answeredCount]),
      types.map(([type]) => [type, 1])
    );
    assert.equal(res.body.questionAnalytics.find(({ type }) => type === 'file-upload').fileCount, 1);
    assert.equal(res.body.totalResponses, 1);
  } finally {
    restoreFindById();
    restoreFind();
  }
});

test('uploaded response files can only be downloaded by the survey owner', async () => {
  const ownerId = 'owner-id';
  const response = {
    surveyId: 'survey-id',
    answers: [{
      questionId: 'question-id',
      answer: {
        name: 'feedback.pdf',
        type: 'application/pdf',
        data: `data:application/pdf;base64,${Buffer.from('%PDF-').toString('base64')}`
      }
    }]
  };
  const restoreResponse = stub(ResponseModel, 'findById', () => ({
    lean: async () => response
  }));
  const restoreSurvey = stub(Survey, 'findById', async () => ({
    createdBy: { toString: () => ownerId }
  }));
  try {
    const forbidden = responseRecorder();
    await downloadResponseFile({
      params: { responseId: 'response-id', questionId: 'question-id' },
      user: { _id: 'another-admin', role: 'admin' }
    }, forbidden);
    assert.equal(forbidden.statusCode, 403);

    const sent = responseRecorder();
    sent.set = (key, value) => {
      sent.headers = { ...(sent.headers || {}), [key]: value };
      return sent;
    };
    sent.send = (body) => {
      sent.file = body;
      return sent;
    };
    await downloadResponseFile({
      params: { responseId: 'response-id', questionId: 'question-id' },
      user: { _id: ownerId, role: 'admin' }
    }, sent);
    assert.equal(sent.headers['Content-Type'], 'application/pdf');
    assert.equal(sent.headers['Content-Disposition'], 'attachment; filename="feedback.pdf"');
    assert.equal(sent.file.toString(), '%PDF-');
  } finally {
    restoreResponse();
    restoreSurvey();
  }
});

test('respondent cannot submit a second response to the same survey', async () => {
  const survey = { _id: 'survey-id', status: 'published', questions: [] };
  let createCalled = false;
  const restoreFindById = stub(Survey, 'findById', async () => survey);
  const restoreFindOne = stub(ResponseModel, 'findOne', async () => ({ _id: 'existing-response' }));
  const restoreCreate = stub(ResponseModel, 'create', async () => {
    createCalled = true;
    throw new Error('must not create a duplicate response');
  });
  try {
    const res = responseRecorder();
    await submitResponse({
      params: { surveyId: 'survey-id' },
      body: { answers: [] },
      user: { _id: 'respondent-id' }
    }, res);
    assert.equal(res.statusCode, 409);
    assert.match(res.body.message, /already submitted/);
    assert.equal(createCalled, false);
  } finally {
    restoreFindById();
    restoreFindOne();
    restoreCreate();
  }
});

test('AI question generation requests and returns the selected SurveyHub question type', async () => {
  const originalApiKey = process.env.GROQ_API_KEY;
  const originalFetch = global.fetch;
  process.env.GROQ_API_KEY = 'test-groq-key';
  let request;
  global.fetch = async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              questions: Array.from({ length: 5 }, (_, index) => ({
                questionText: `What do you think about service ${index + 1}?`,
                questionType: 'short_text',
                required: true,
                options: []
              }))
            })
          }
        }]
      })
    };
  };

  try {
    const res = responseRecorder();
    await generateSurveyQuestions({
      body: {
        topic: 'Customer Satisfaction',
        description: 'Recent service visit',
        count: 5,
        type: 'short_text',
        instructions: 'Keep questions neutral',
        existingQuestions: ['How satisfied are you?']
      }
    }, res);

    assert.equal(request.url, 'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(request.options.headers.Authorization, 'Bearer test-groq-key');
    assert.equal(JSON.parse(request.options.body).model, 'openai/gpt-oss-120b');
    assert.match(JSON.parse(request.options.body).messages[0].content, /exactly 5 questions/);
    assert.equal(JSON.parse(request.options.body).messages[1].content.includes('"numberOfQuestions":5'), true);
    assert.deepEqual(res.body.questions[0], {
      questionText: 'What do you think about service 1?',
      questionType: 'short_text',
      required: true,
      options: []
    });
    assert.equal(res.body.questions.length, 5);
    assert.match(request.options.body, /How satisfied are you\?/);
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalApiKey;
  }
});

test('AI generation returns exactly the requested number and safely rejects incomplete responses', async () => {
  const originalApiKey = process.env.GROQ_API_KEY;
  const originalFetch = global.fetch;
  process.env.GROQ_API_KEY = 'test-groq-key';
  let responseCount = 0;
  global.fetch = async (url, options) => {
    const requestedCount = JSON.parse(options.body).messages[1].content;
    const count = JSON.parse(requestedCount).numberOfQuestions;
    responseCount = count + 2;
    return {
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              questions: Array.from({ length: responseCount }, (_, index) => ({
                questionText: `What do you think about service ${index + 1}?`,
                questionType: 'short_text',
                required: true,
                options: []
              }))
            })
          }
        }]
      })
    };
  };

  try {
    for (const count of [3, 5, 8, 10]) {
      const res = responseRecorder();
      await generateSurveyQuestions({
        body: { topic: 'Customer Satisfaction', count, type: 'short-text' }
      }, res);
      assert.equal(res.body.questions.length, count);
    }

    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              questions: Array.from({ length: 2 }, (_, index) => ({
                questionText: `What do you think about service ${index + 1}?`,
                questionType: 'short_text',
                required: true,
                options: []
              }))
            })
          }
        }]
      })
    });
    await assert.rejects(
      generateSurveyQuestions({
        body: { topic: 'Customer Satisfaction', count: 3, type: 'short-text' }
      }, responseRecorder()),
      /fewer questions than requested/
    );
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalApiKey;
  }
});

test('AI question generation preserves valid single-choice options', async () => {
  const originalApiKey = process.env.GROQ_API_KEY;
  const originalFetch = global.fetch;
  process.env.GROQ_API_KEY = 'test-groq-key';
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      choices: [{
        message: {
          content: JSON.stringify({
            questions: Array.from({ length: 5 }, (_, index) => ({
              questionText: `How would you rate option ${index + 1}?`,
              questionType: 'single_choice',
              required: true,
              options: ['Very satisfied', 'Satisfied', 'Neutral', 'Dissatisfied']
            }))
          })
        }
      }]
    })
  });

  try {
    const res = responseRecorder();
    await generateSurveyQuestions({
      body: { topic: 'Customer Satisfaction', count: 5, type: 'single-choice' }
    }, res);

    assert.equal(res.body.questions[0].questionType, 'single_choice');
    assert.deepEqual(res.body.questions[0].options, [
      'Very satisfied',
      'Satisfied',
      'Neutral',
      'Dissatisfied'
    ]);
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalApiKey;
  }
});

test('AI mixed mode returns both supported question types with valid choice options', async () => {
  const originalApiKey = process.env.GROQ_API_KEY;
  const originalFetch = global.fetch;
  process.env.GROQ_API_KEY = 'test-groq-key';
  let prompt = '';
  global.fetch = async (url, options) => {
    prompt = JSON.parse(options.body).messages[0].content;
    return {
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              questions: [
                { questionText: 'What should we improve?', questionType: 'short_text', required: true, options: [] },
                { questionText: 'How often do you visit?', questionType: 'single_choice', required: true, options: ['Daily', 'Weekly', 'Monthly'] },
                { questionText: 'What do you value most?', questionType: 'short_text', required: true, options: [] },
                { questionText: 'How would you rate the service?', questionType: 'single_choice', required: true, options: ['Excellent', 'Good', 'Fair', 'Poor'] },
                { questionText: 'What else should we know?', questionType: 'short_text', required: true, options: [] }
              ]
            })
          }
        }]
      })
    };
  };

  try {
    const res = responseRecorder();
    await generateSurveyQuestions({
      body: { topic: 'Customer feedback', count: 5, type: 'mixed' }
    }, res);

    assert.match(prompt, /at least one short_text and one single_choice/);
    assert.deepEqual([...new Set(res.body.questions.map((question) => question.questionType))].sort(), [
      'short_text',
      'single_choice'
    ]);
    assert.equal(res.body.questions[0].options.length, 0);
    assert.equal(res.body.questions[1].options.length, 3);
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalApiKey;
  }
});

test('AI question generation rejects unsupported input and duplicate generated questions', async () => {
  const originalApiKey = process.env.GROQ_API_KEY;
  const originalFetch = global.fetch;
  process.env.GROQ_API_KEY = 'test-groq-key';
  let fetchCalled = false;
  global.fetch = async () => {
    fetchCalled = true;
    return {
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              questions: Array.from({ length: 5 }, () => ({
                questionText: 'Repeated question?',
                questionType: 'single_choice',
                required: true,
                options: ['First', 'Second', 'Third']
              }))
            })
          }
        }]
      })
    };
  };
  const input = {
    topic: 'Customer Satisfaction',
    count: 5,
    type: 'single-choice'
  };

  try {
    await assert.rejects(
      generateSurveyQuestions({ body: { ...input, count: 21 } }, responseRecorder()),
      /from 1 to 20/
    );
    await assert.rejects(
      generateSurveyQuestions({ body: { ...input, type: 'rating' } }, responseRecorder()),
      /Choose Short Text, Single Choice, or Mixed/
    );
    assert.equal(fetchCalled, false);

    await assert.rejects(
      generateSurveyQuestions({ body: input }, responseRecorder()),
      /duplicate/
    );
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalApiKey;
  }
});
