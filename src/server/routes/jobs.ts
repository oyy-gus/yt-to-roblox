import { Router } from 'express';
import {
  createJobHandler,
  getJobHandler,
  cancelJobHandler,
  resumeJobHandler,
  sseJobEventsHandler
} from '../controllers/jobsController.js';

const router = Router();

router.post('/', createJobHandler);
router.get('/:jobId', getJobHandler);
router.get('/:jobId/events', sseJobEventsHandler);
router.post('/:jobId/cancel', cancelJobHandler);
router.post('/:jobId/resume', resumeJobHandler);

export default router;
