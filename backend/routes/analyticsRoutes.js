import { Router } from 'express';
import { dashboardAnalytics } from '../controllers/analyticsController.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(authenticate, requireRole('admin'));
router.get('/dashboard', dashboardAnalytics);
export default router;
