import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import {
  submitResponse,
  checkResponse,
  myResponses,
  downloadResponseFile
} from '../controllers/responseController.js';

const router = Router();
router.use(authenticate);
router.get('/mine', requireRole('respondent'), myResponses);
router.get('/:responseId/files/:questionId', requireRole('admin'), downloadResponseFile);
router.post('/:surveyId', requireRole('respondent'), submitResponse);
router.get('/check/:surveyId', requireRole('respondent'), checkResponse);
export default router;
