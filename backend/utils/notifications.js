import Notification from '../models/Notification.js';
import ResponseModel from '../models/Response.js';
import User from '../models/User.js';

async function saveNotifications(notifications, context) {
  if (!notifications.length) return;
  try {
    await Notification.insertMany(notifications);
  } catch (error) {
    console.error(`Unable to save ${context} notification(s):`, error);
  }
}

export async function notifySurveyOwner(survey, type, message) {
  await saveNotifications([{
    userId: survey.createdBy,
    surveyId: survey._id,
    type,
    message
  }], `survey ${type}`);
}

export async function notifyRespondents(survey, type, message) {
  try {
    const respondentIds = type === 'closed'
      ? await ResponseModel.distinct('respondentId', { surveyId: survey._id })
      : await User.distinct('_id', { role: 'respondent' });
    await saveNotifications(respondentIds.map((userId) => ({
      userId,
      surveyId: survey._id,
      type,
      message
    })), `respondent survey ${type}`);
  } catch (error) {
    console.error(`Unable to find recipients for survey ${type} notification:`, error);
  }
}
