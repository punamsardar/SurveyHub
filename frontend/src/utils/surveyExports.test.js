import test from 'node:test';
import assert from 'node:assert/strict';
import {
  responseRows,
  serializeSurveyCsv,
  serializeSurveyExcel
} from './surveyExports.js';

const exportData = {
  survey: {
    title: 'Customer feedback',
    questions: [
      { id: 'choice', questionText: 'Which option, if any?' },
      { id: 'comment', questionText: 'Comment <details>' }
    ]
  },
  responses: [
    {
      responseId: 'resp-123',
      submittedAt: '2025-01-02T03:04:05.000Z',
      answers: [
        { questionId: 'choice', answer: ['First', 'Second'] },
        { questionId: 'comment', answer: '=SUM(A1:A2)' }
      ]
    }
  ]
};

test('response export rows preserve question order and combine multiple-choice answers', () => {
  assert.deepEqual(responseRows(exportData), [
    ['Customer feedback', 'resp-123', '2025-01-02T03:04:05.000Z', ['First', 'Second'], '=SUM(A1:A2)']
  ]);
});

test('CSV export quotes fields and neutralizes spreadsheet formulas', () => {
  const csv = serializeSurveyCsv(exportData);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"First; Second"'));
  assert.ok(csv.includes(`"'=SUM(A1:A2)"`));
  assert.ok(csv.includes('"Which option, if any?"'));
  assert.ok(csv.includes('"Customer feedback","resp-123"'));
});

test('Excel-compatible export escapes XML content and writes response cells as text', () => {
  const excel = serializeSurveyExcel(exportData);
  assert.ok(excel.includes('Comment &lt;details&gt;'));
  assert.ok(excel.includes('&apos;=SUM(A1:A2)'));
  assert.ok(excel.includes('ss:Type="String"'));
});
