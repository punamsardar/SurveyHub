import mongoose from 'mongoose';
import Survey from '../models/Survey.js';
import ResponseModel from '../models/Response.js';
import Notification from '../models/Notification.js';
import { validateSurvey, validateSurveyDraft } from '../utils/validation.js';
import { notifyRespondents, notifySurveyOwner } from '../utils/notifications.js';

function ownerOrForbidden(survey, user) {
  if (!survey.createdBy.equals(user._id) || user.role !== 'admin') {
    const error = new Error('You do not have permission to manage this survey');
    error.status = 403;
    throw error;
  }
}

function validateAutosaveRequest(req) {
  const { draftId, requestId, expectedRevision } = req.body || {};
  if (!mongoose.Types.ObjectId.isValid(String(draftId || ''))) {
    const error = new Error('A valid draft ID is required');
    error.status = 400;
    throw error;
  }
  if (typeof requestId !== 'string' || requestId.length < 8 || requestId.length > 128) {
    const error = new Error('A valid autosave request ID is required');
    error.status = 400;
    throw error;
  }
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
    const error = new Error('A valid autosave revision is required');
    error.status = 400;
    throw error;
  }
  return { draftId, requestId, expectedRevision };
}

function conflictResponse(res, survey) {
  return res.status(409).json({
    message: 'This draft changed elsewhere. Your local edits are preserved; reload before saving again.',
    autosaveRevision: survey.autosaveRevision
  });
}

export async function createSurveyAutosave(req, res) {
  const { draftId, requestId, expectedRevision } = validateAutosaveRequest(req);
  const existing = await Survey.findById(draftId);
  if (existing) {
    ownerOrForbidden(existing, req.user);
    if (existing.status !== 'draft') {
      return res.status(409).json({ message: 'Only draft surveys can be autosaved' });
    }
    if (existing.lastAutosaveRequestId === requestId) {
      return res.json({ survey: existing });
    }
    return conflictResponse(res, existing);
  }
  if (expectedRevision !== 0) {
    return res.status(409).json({ message: 'The draft revision is no longer current' });
  }

  const data = validateSurveyDraft(req.body, []);
  try {
    const survey = await Survey.create({
      _id: draftId,
      ...data,
      createdBy: req.user._id,
      status: 'draft',
      autosaveRevision: 1,
      lastAutosaveRequestId: requestId
    });
    return res.status(201).json({ survey });
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const survey = await Survey.findById(draftId);
    if (survey?.createdBy.equals(req.user._id) &&
      survey.lastAutosaveRequestId === requestId) {
      return res.json({ survey });
    }
    return res.status(409).json({ message: 'This draft ID is already in use' });
  }
}

export async function updateSurveyAutosave(req, res) {
  const { draftId, requestId, expectedRevision } = {
    ...validateAutosaveRequest({ body: { ...req.body, draftId: req.params.id } }),
    draftId: req.params.id
  };
  const survey = await Survey.findById(draftId);
  if (!survey) return res.status(404).json({ message: 'Survey draft not found' });
  ownerOrForbidden(survey, req.user);
  if (survey.status !== 'draft') {
    return res.status(409).json({ message: 'Only draft surveys can be autosaved' });
  }
  if (survey.lastAutosaveRequestId === requestId) {
    return res.json({ survey });
  }
  if (survey.autosaveRevision !== expectedRevision) {
    return conflictResponse(res, survey);
  }

  const data = validateSurveyDraft(req.body, survey.questions);
  const revisionFilter = expectedRevision === 0
    ? {
        $or: [
          { autosaveRevision: 0 },
          { autosaveRevision: { $exists: false } }
        ]
      }
    : { autosaveRevision: expectedRevision };
  const updated = await Survey.findOneAndUpdate(
    {
      _id: survey._id,
      createdBy: req.user._id,
      status: 'draft',
      ...revisionFilter
    },
    {
      $set: { ...data, lastAutosaveRequestId: requestId },
      $inc: { autosaveRevision: 1 }
    },
    { new: true, runValidators: true }
  );
  if (!updated) {
    const latest = await Survey.findById(draftId);
    if (!latest) return res.status(404).json({ message: 'Survey draft not found' });
    if (latest.lastAutosaveRequestId === requestId) return res.json({ survey: latest });
    return conflictResponse(res, latest);
  }
  return res.json({ survey: updated });
}

export async function createSurvey(req, res) {
  const data = validateSurvey(req.body);
  const survey = await Survey.create({ ...data, createdBy: req.user._id, status: req.body.status === 'published' ? 'published' : 'draft' });
  if (survey.status === 'published') {
    await notifySurveyOwner(survey, 'published', `Survey published: ${survey.title}`);
    await notifyRespondents(survey, 'published', `New survey available: ${survey.title}`);
  }
  res.status(201).json({ survey });
}

export async function listSurveys(req, res) {
  const surveys = await Survey.find({ createdBy: req.user._id }).sort({ updatedAt: -1 });
  const withCounts = await Promise.all(surveys.map(async (survey) => {
    const count = await ResponseModel.countDocuments({ surveyId: survey._id });
    return { ...survey.toObject(), responseCount: count };
  }));
  res.json({ surveys: withCounts });
}

export async function availableSurveys(req, res) {
  const surveys = await Survey.find({ status: 'published' }).select('-createdBy').sort({ createdAt: -1 });
  res.json({ surveys });
}

export async function getSurvey(req, res) {
  const survey = await Survey.findById(req.params.id);
  if (!survey) return res.status(404).json({ message: 'Survey not found' });
  if (req.user.role === 'respondent' && survey.status !== 'published') {
    return res.status(403).json({ message: 'This survey is not available' });
  }
  if (req.user.role === 'admin') ownerOrForbidden(survey, req.user);
  res.json({ survey });
}

export async function updateSurvey(req, res) {
  const survey = await Survey.findById(req.params.id);
  if (!survey) return res.status(404).json({ message: 'Survey not found' });
  ownerOrForbidden(survey, req.user);
  if (survey.status !== 'draft') return res.status(400).json({ message: 'Only draft surveys can be edited' });
  const data = validateSurvey(req.body, survey.questions);
  Object.assign(survey, data);
  const publishedNow = req.body.status === 'published';
  if (publishedNow) survey.status = 'published';
  await survey.save();
  if (publishedNow) {
    await notifySurveyOwner(survey, 'published', `Survey published: ${survey.title}`);
    await notifyRespondents(survey, 'published', `New survey available: ${survey.title}`);
  }
  res.json({ survey });
}

export async function deleteSurvey(req, res) {
  const survey = await Survey.findById(req.params.id);
  if (!survey) return res.status(404).json({ message: 'Survey not found' });
  ownerOrForbidden(survey, req.user);
  await ResponseModel.deleteMany({ surveyId: survey._id });
  await Notification.deleteMany({ surveyId: survey._id });
  await survey.deleteOne();
  res.json({ message: 'Survey deleted' });
}

export async function duplicateSurvey(req, res) {
  const survey = await Survey.findById(req.params.id);
  if (!survey) return res.status(404).json({ message: 'Survey not found' });
  ownerOrForbidden(survey, req.user);

  const questionIds = new Map(
    survey.questions.map((question) => [
      String(question._id),
      new mongoose.Types.ObjectId()
    ])
  );
  const questions = survey.questions.map((question) => ({
    _id: questionIds.get(String(question._id)),
    questionText: question.questionText,
    type: question.type,
    options: question.options,
    scaleMin: question.scaleMin,
    scaleMax: question.scaleMax,
    scaleMinLabel: question.scaleMinLabel,
    scaleMaxLabel: question.scaleMaxLabel,
    matrixRows: question.matrixRows,
    matrixColumns: question.matrixColumns,
    required: question.required,
    ...(question.condition
      ? {
          condition: {
            questionId: questionIds.get(String(question.condition.questionId)),
            operator: question.condition.operator,
            value: question.condition.value
          }
        }
      : {}),
    ...(question.conditionGroup
      ? {
          conditionGroup: {
            logic: question.conditionGroup.logic,
            rules: question.conditionGroup.rules.map((rule) => ({
              questionId: questionIds.get(String(rule.questionId)),
              operator: rule.operator,
              value: rule.value
            }))
          }
        }
      : {})
  }));
  const copy = await Survey.create({
    title: `Copy of ${survey.title}`.slice(0, 120),
    description: survey.description,
    questions,
    createdBy: req.user._id,
    status: 'draft'
  });
  res.status(201).json({ survey: copy });
}

export async function publishSurvey(req, res) {
  const survey = await Survey.findById(req.params.id);
  if (!survey) return res.status(404).json({ message: 'Survey not found' });
  ownerOrForbidden(survey, req.user);
  if (survey.status === 'closed') return res.status(400).json({ message: 'A closed survey cannot be republished' });
  const data = validateSurvey(survey.toObject(), survey.questions);
  Object.assign(survey, data);
  survey.status = 'published';
  await survey.save();
  await notifySurveyOwner(survey, 'published', `Survey published: ${survey.title}`);
  await notifyRespondents(survey, 'published', `New survey available: ${survey.title}`);
  res.json({ survey });
}

export async function closeSurvey(req, res) {
  const survey = await Survey.findById(req.params.id);
  if (!survey) return res.status(404).json({ message: 'Survey not found' });
  ownerOrForbidden(survey, req.user);
  if (survey.status !== 'published') return res.status(400).json({ message: 'Only published surveys can be closed' });
  survey.status = 'closed';
  await survey.save();
  await notifySurveyOwner(survey, 'closed', `Survey closed: ${survey.title}`);
  await notifyRespondents(survey, 'closed', `Survey closed: ${survey.title}`);
  res.json({ survey });
}

export async function reopenSurvey(req, res) {
  const survey = await Survey.findById(req.params.id);
  if (!survey) return res.status(404).json({ message: 'Survey not found' });
  ownerOrForbidden(survey, req.user);
  if (survey.status !== 'closed') {
    return res.status(400).json({ message: 'Only closed surveys can be reopened' });
  }
  survey.status = 'published';
  await survey.save();
  await notifySurveyOwner(survey, 'reopened', `Survey reopened: ${survey.title}`);
  await notifyRespondents(survey, 'reopened', `Survey is available again: ${survey.title}`);
  res.json({ survey });
}

export async function archiveSurvey(req, res) {
  const survey = await Survey.findById(req.params.id);
  if (!survey) return res.status(404).json({ message: 'Survey not found' });
  ownerOrForbidden(survey, req.user);
  if (survey.status !== 'closed') {
    return res.status(400).json({ message: 'Only closed surveys can be archived' });
  }
  survey.status = 'archived';
  await survey.save();
  await notifySurveyOwner(survey, 'archived', `Survey archived: ${survey.title}`);
  res.json({ survey });
}

export async function getSurveyExportData(req, res) {
  const survey = await Survey.findById(req.params.id);
  if (!survey) return res.status(404).json({ message: 'Survey not found' });
  ownerOrForbidden(survey, req.user);

  const { startDate, endDate } = req.query || {};
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const parseDate = (value) => {
    if (!value) return null;
    const parsed = typeof value === 'string' && datePattern.test(value)
      ? new Date(`${value}T00:00:00.000Z`)
      : null;
    if (!parsed || !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== value) {
      const error = new Error('Dates must use the YYYY-MM-DD format');
      error.status = 400;
      throw error;
    }
    return parsed;
  };
  const start = parseDate(startDate);
  const end = parseDate(endDate);
  if (start && end && start > end) {
    const error = new Error('Start date must be on or before end date');
    error.status = 400;
    throw error;
  }
  const submittedAt = {};
  if (start) submittedAt.$gte = start;
  if (end) {
    const exclusiveEnd = new Date(end);
    exclusiveEnd.setUTCDate(exclusiveEnd.getUTCDate() + 1);
    submittedAt.$lt = exclusiveEnd;
  }
  const filter = {
    surveyId: survey._id,
    ...(Object.keys(submittedAt).length ? { submittedAt } : {})
  };
  const responses = await ResponseModel.find(filter)
    .select('_id answers submittedAt')
    .sort({ submittedAt: 1 })
    .lean();
  res.json({
    survey: {
      id: survey._id,
      title: survey.title,
      questions: survey.questions.map((question) => ({
        id: question._id,
        questionText: question.questionText,
        type: question.type,
        options: question.options,
        scaleMin: question.scaleMin,
        scaleMax: question.scaleMax
      }))
    },
    responses: responses.map((response) => ({
      responseId: response._id,
      submittedAt: response.submittedAt,
      answers: response.answers.map((answer) => ({
        questionId: answer.questionId,
        answer: answer.answer && typeof answer.answer === 'object' &&
          !Array.isArray(answer.answer) && answer.answer.data
          ? `${answer.answer.name} (${answer.answer.size} bytes)`
          : answer.answer && typeof answer.answer === 'object' &&
            !Array.isArray(answer.answer)
            ? Object.entries(answer.answer).map(([row, value]) => `${row}: ${value}`).join('; ')
            : answer.answer
      }))
    }))
  });
}
