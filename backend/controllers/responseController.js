import Survey from '../models/Survey.js';
import ResponseModel from '../models/Response.js';
import { validateResponseAnswers } from '../utils/validation.js';
import { notifySurveyOwner } from '../utils/notifications.js';

function responseTrend(responses, days = 30) {
  const dailyCounts = new Map();
  for (const response of responses) {
    const date = new Date(response.submittedAt).toISOString().slice(0, 10);
    dailyCounts.set(date, (dailyCounts.get(date) || 0) + 1);
  }

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(today);
    date.setUTCDate(today.getUTCDate() - days + index + 1);
    const key = date.toISOString().slice(0, 10);
    return { date: key, responses: dailyCounts.get(key) || 0 };
  });
}

function questionAnalytics(question, answerMaps) {
  const questionId = String(question._id);
  const answers = answerMaps
    .map((answerMap) => answerMap.get(questionId))
    .filter((answer) => answer !== undefined && answer !== null &&
      !(typeof answer === 'string' && !answer.trim()) &&
      !(Array.isArray(answer) && answer.length === 0));
  const result = {
    questionId: question._id,
    questionText: question.questionText,
    type: question.type,
    answeredCount: answers.length,
    responseCount: answers.length
  };

  if (['single-choice', 'dropdown', 'yes-no', 'multiple-choice'].includes(question.type)) {
    const counts = Object.fromEntries(question.options.map((option) => [option, 0]));
    for (const answer of answers) {
      const selectedOptions = Array.isArray(answer) ? answer : [answer];
      for (const option of selectedOptions) {
        if (Object.prototype.hasOwnProperty.call(counts, option)) counts[option] += 1;
      }
    }
    result.options = question.options.map((label) => ({
      label,
      count: counts[label],
      percentage: answers.length ? Math.round((counts[label] / answers.length) * 100) : 0
    }));
  } else if (question.type === 'ranking') {
    const rankTotals = new Map(question.options.map((option) => [option, 0]));
    for (const answer of answers) {
      if (Array.isArray(answer)) {
        answer.forEach((option, index) => {
          if (rankTotals.has(option)) rankTotals.set(option, rankTotals.get(option) + index + 1);
        });
      }
    }
    result.options = question.options.map((label) => {
      const totalRank = rankTotals.get(label);
      return {
        label,
        averageRank: answers.length ? Math.round((totalRank / answers.length) * 10) / 10 : null
      };
    });
  } else if (question.type === 'matrix') {
    result.rows = question.matrixRows.map((row) => {
      const counts = Object.fromEntries(question.matrixColumns.map((column) => [column, 0]));
      for (const answer of answers) {
        if (answer && typeof answer === 'object' && counts[answer[row]] !== undefined) {
          counts[answer[row]] += 1;
        }
      }
      return {
        label: row,
        options: question.matrixColumns.map((label) => ({
          label,
          count: counts[label]
        }))
      };
    });
  } else if (['rating', 'linear-scale', 'nps', 'star-rating', 'emoji-rating', 'slider'].includes(question.type)) {
    const min = ['rating', 'star-rating', 'emoji-rating'].includes(question.type)
      ? 1
      : question.type === 'nps' ? 0 : question.scaleMin;
    const max = ['rating', 'star-rating', 'emoji-rating'].includes(question.type)
      ? 5
      : question.type === 'nps' ? 10 : question.scaleMax;
    const counts = new Map();
    for (let value = min; value <= max; value += 1) counts.set(value, 0);
    for (const answer of answers) {
      if (Number.isInteger(answer) && counts.has(answer)) {
        counts.set(answer, counts.get(answer) + 1);
      }
    }
    result.options = [...counts].map(([value, count]) => ({
      label: String(value),
      count,
      percentage: answers.length ? Math.round((count / answers.length) * 100) : 0
    }));
    result.average = answers.length
      ? Math.round((answers.reduce((sum, value) => sum + value, 0) / answers.length) * 10) / 10
      : null;
    if (question.type === 'nps' && answers.length) {
      const promoters = answers.filter((value) => value >= 9).length;
      const detractors = answers.filter((value) => value <= 6).length;
      result.npsScore = Math.round(((promoters - detractors) / answers.length) * 100);
    }
  } else if (question.type === 'file-upload') {
    result.fileCount = answers.filter((answer) => answer?.data).length;
  }

  return result;
}

export async function submitResponse(req, res) {
  const survey = await Survey.findById(req.params.surveyId);
  if (!survey) return res.status(404).json({ message: 'Survey not found' });
  if (survey.status !== 'published') return res.status(400).json({ message: 'Only published surveys accept responses' });

  const answers = validateResponseAnswers(survey, req.body.answers);

  const existing = await ResponseModel.findOne({ surveyId: survey._id, respondentId: req.user._id });
  if (existing) return res.status(409).json({ message: 'You have already submitted this survey' });

  const response = await ResponseModel.create({
    surveyId: survey._id,
    respondentId: req.user._id,
    answers
  });
  await notifySurveyOwner(survey, 'response', `New response received: ${survey.title}`);
  res.status(201).json({ message: 'Response submitted successfully', responseId: response._id });
}

export async function checkResponse(req, res) {
  const response = await ResponseModel.findOne({ surveyId: req.params.surveyId, respondentId: req.user._id });
  res.json({ submitted: Boolean(response) });
}

export async function downloadResponseFile(req, res) {
  const response = await ResponseModel.findById(req.params.responseId).lean();
  if (!response) return res.status(404).json({ message: 'Response not found' });
  const survey = await Survey.findById(response.surveyId);
  if (!survey) return res.status(404).json({ message: 'Survey not found' });
  if (survey.createdBy.toString() !== req.user._id.toString() || req.user.role !== 'admin') {
    return res.status(403).json({ message: 'You do not have permission to download this file' });
  }

  const fileAnswer = response.answers.find((item) =>
    String(item.questionId) === req.params.questionId && item.answer?.data
  )?.answer;
  const match = typeof fileAnswer?.data === 'string'
    ? fileAnswer.data.match(/^data:(image\/jpeg|image\/png|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/)
    : null;
  if (!match || match[1] !== fileAnswer.type) {
    return res.status(404).json({ message: 'Uploaded file not found' });
  }

  const fileBytes = Buffer.from(match[2], 'base64');
  const safeName = String(fileAnswer.name || 'survey-upload')
    .replace(/[^\w.-]/g, '_')
    .slice(0, 120);
  res.set('Content-Type', fileAnswer.type);
  res.set('Content-Length', String(fileBytes.length));
  res.set('Content-Disposition', `attachment; filename="${safeName}"`);
  return res.send(fileBytes);
}

export async function myResponses(req, res) {
  const responses = await ResponseModel.find({ respondentId: req.user._id })
    .select('surveyId submittedAt')
    .sort({ submittedAt: -1 })
    .lean();
  const surveyIds = [...new Set(responses.map((response) => String(response.surveyId)))];
  const surveys = surveyIds.length
    ? await Survey.find({ _id: { $in: surveyIds } }).select('title status').lean()
    : [];
  const surveysById = new Map(surveys.map((survey) => [String(survey._id), survey]));

  res.json({
    responses: responses.map((response) => {
      const survey = surveysById.get(String(response.surveyId));
      return {
        surveyId: response.surveyId,
        surveyTitle: survey?.title || 'Survey unavailable',
        surveyStatus: survey?.status || 'unavailable',
        submittedAt: response.submittedAt
      };
    })
  });
}

export async function surveyResults(req, res) {
  const survey = await Survey.findById(req.params.surveyId);
  if (!survey) return res.status(404).json({ message: 'Survey not found' });
  if (survey.createdBy.toString() !== req.user._id.toString() || req.user.role !== 'admin') {
    return res.status(403).json({ message: 'You do not have permission to view these results' });
  }

  const responses = await ResponseModel.find({ surveyId: survey._id })
    .select('_id answers submittedAt')
    .sort({ submittedAt: 1 })
    .lean();
  const answerMaps = responses.map((response) => new Map(
    response.answers.map((answer) => [String(answer.questionId), answer.answer])
  ));
  const analytics = survey.questions.map((question) => questionAnalytics(question, answerMaps));
  const questionsById = new Map(
    survey.questions.map((question) => [String(question._id), question.questionText])
  );
  const uploadedFiles = responses.flatMap((response) =>
    response.answers.flatMap((answer) => answer.answer?.data
      ? [{
          responseId: response._id,
          questionId: answer.questionId,
          questionText: questionsById.get(String(answer.questionId)) || 'File upload',
          name: answer.answer.name,
          size: answer.answer.size,
          submittedAt: response.submittedAt
        }]
      : [])
  );
  const choiceQuestions = survey.questions
    .filter((question) => question.type === 'single-choice')
    .map((question) => {
      const results = analytics.find((item) => String(item.questionId) === String(question._id));
      return {
        questionId: question._id,
        questionText: question.questionText,
        options: results.options
      };
    });

  res.json({
    survey: { id: survey._id, title: survey.title, status: survey.status },
    totalResponses: responses.length,
    uploadedFiles,
    choiceQuestions,
    questionAnalytics: analytics,
    responseTrend: responseTrend(responses)
  });
}
