import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { generateSurveyQuestions } from '../controllers/aiController.js';
import {
  createSurvey, listSurveys, availableSurveys, getSurvey, updateSurvey,
  deleteSurvey, publishSurvey, closeSurvey, duplicateSurvey, reopenSurvey, archiveSurvey,
  getSurveyExportData, createSurveyAutosave, updateSurveyAutosave
} from '../controllers/surveyController.js';
import { surveyResults } from '../controllers/responseController.js';

const router = Router();
router.use(authenticate);
router.post('/generate-questions', requireRole('admin'), generateSurveyQuestions);
router.post('/autosave', requireRole('admin'), createSurveyAutosave);
router.post('/', requireRole('admin'), createSurvey);
router.get('/', requireRole('admin'), listSurveys);
router.get('/available', requireRole('respondent'), availableSurveys);
router.get('/:surveyId/results', requireRole('admin'), surveyResults);
router.get('/:id/export-data', requireRole('admin'), getSurveyExportData);
router.post('/:id/duplicate', requireRole('admin'), duplicateSurvey);
router.get('/:id', getSurvey);
router.put('/:id', requireRole('admin'), updateSurvey);
router.delete('/:id', requireRole('admin'), deleteSurvey);
router.patch('/:id/publish', requireRole('admin'), publishSurvey);
router.patch('/:id/close', requireRole('admin'), closeSurvey);
router.patch('/:id/reopen', requireRole('admin'), reopenSurvey);
router.patch('/:id/archive', requireRole('admin'), archiveSurvey);
router.patch('/:id/autosave', requireRole('admin'), updateSurveyAutosave);
export default router;
