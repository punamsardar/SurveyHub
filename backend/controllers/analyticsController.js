import Survey from '../models/Survey.js';
import ResponseModel from '../models/Response.js';

const validPeriods = new Set([7, 30, 90]);

function dailySeries(days, counts) {
  const result = [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today);
    date.setUTCDate(today.getUTCDate() - offset);
    const key = date.toISOString().slice(0, 10);
    result.push({ date: key, responses: counts.get(key) || 0 });
  }
  return result;
}

export async function dashboardAnalytics(req, res) {
  const requestedDays = Number.parseInt(req.query.days, 10);
  const days = validPeriods.has(requestedDays) ? requestedDays : 30;
  const surveys = await Survey.find({ createdBy: req.user._id })
    .select('title status createdAt updatedAt')
    .sort({ updatedAt: -1 });
  const surveyIds = surveys.map((survey) => survey._id);

  if (!surveyIds.length) {
    return res.json({
      periodDays: days,
      totals: { surveys: 0, responses: 0, published: 0, drafts: 0, closed: 0, archived: 0 },
      responseTrend: dailySeries(days, new Map()),
      popularSurveys: [],
      recentActivity: []
    });
  }

  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCDate(since.getUTCDate() - days + 1);
  const [counts, trendRows, recentRows] = await Promise.all([
    ResponseModel.aggregate([
      { $match: { surveyId: { $in: surveyIds } } },
      { $group: { _id: '$surveyId', responseCount: { $sum: 1 } } }
    ]),
    ResponseModel.aggregate([
      { $match: { surveyId: { $in: surveyIds }, submittedAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$submittedAt', timezone: 'UTC' } },
          responses: { $sum: 1 }
        }
      }
    ]),
    ResponseModel.find({ surveyId: { $in: surveyIds } })
      .select('surveyId submittedAt')
      .sort({ submittedAt: -1 })
      .limit(8)
      .lean()
  ]);

  const responseCounts = new Map(counts.map((row) => [String(row._id), row.responseCount]));
  const surveyById = new Map(surveys.map((survey) => [String(survey._id), survey]));
  const totalResponses = counts.reduce((total, row) => total + row.responseCount, 0);
  const trendCounts = new Map(trendRows.map((row) => [row._id, row.responses]));

  res.json({
    periodDays: days,
    totals: {
      surveys: surveys.length,
      responses: totalResponses,
      published: surveys.filter((survey) => survey.status === 'published').length,
      drafts: surveys.filter((survey) => survey.status === 'draft').length,
      closed: surveys.filter((survey) => survey.status === 'closed').length,
      archived: surveys.filter((survey) => survey.status === 'archived').length
    },
    responseTrend: dailySeries(days, trendCounts),
    popularSurveys: surveys
      .map((survey) => ({
        id: survey._id,
        title: survey.title,
        status: survey.status,
        responseCount: responseCounts.get(String(survey._id)) || 0
      }))
      .sort((a, b) => b.responseCount - a.responseCount)
      .slice(0, 5),
    recentActivity: recentRows.map((row) => ({
      surveyId: row.surveyId,
      surveyTitle: surveyById.get(String(row.surveyId))?.title || 'Survey',
      submittedAt: row.submittedAt
    }))
  });
}
