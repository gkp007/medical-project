import { Router } from 'express';
import { PathologyController } from './pathology.controller.js';
import { validateRequest } from '../../core/middleware/validateRequest.js';
import { saveResultsSchema, authorizeReportSchema, updateSampleStatusSchema } from './pathology.validation.js';
import { authenticate, requirePermission } from '../../core/middleware/authenticate.js';
import rateLimit from 'express-rate-limit';

const router = Router();

const sharedReportLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false });
router.post('/shared-report', sharedReportLimiter, PathologyController.downloadSharedReport);
router.use(authenticate);
router.get('/reference-capabilities', requirePermission('canAuditMaster'), PathologyController.getReferenceCapabilities);

// Worklists
router.get('/today', PathologyController.getTodayWorklist);
router.get('/worklist/today', PathologyController.getTodayWorklist);

// Sample status
router.patch(
  '/cases/:caseId/sample-status',
  requirePermission('canResultsEntry'),
  validateRequest({ body: updateSampleStatusSchema }),
  PathologyController.updateSampleStatus
);

// Parameter entry grid
router.get('/cases/:caseId/worksheet', PathologyController.getResultsWorksheet);
router.get('/cases/:caseId/params', PathologyController.getResultsWorksheet);
router.get('/cases/:caseId/adjacent', PathologyController.getAdjacentCases);
router.get('/cases/:caseId/context', requirePermission('canResultsEntry'), PathologyController.getCaseContext);
router.put('/cases/:caseId/snapshot-normal-values/:parameterId', requirePermission('canAuditMaster'), PathologyController.updateSnapshotNormalValues);
router.post('/cases/:caseId/refresh-missing-members', requirePermission('canAuditMaster'), PathologyController.refreshMissingSnapshotMembers);

// Draft / Results Entry
router.post(
  '/cases/:caseId/results',
  requirePermission('canResultsEntry'),
  validateRequest({ body: saveResultsSchema }),
  PathologyController.saveResults
);
router.post(
  '/cases/:caseId/draft',
  requirePermission('canResultsEntry'),
  validateRequest({ body: saveResultsSchema }),
  PathologyController.saveResults
);

// Sign-off / Authorization
router.post('/cases/:caseId/final', requirePermission('canResultsEntry'), PathologyController.markFinal);
router.post(
  '/cases/:caseId/authorize',
  requirePermission('canAuthorize'),
  validateRequest({ body: authorizeReportSchema }),
  PathologyController.authorizeReport
);
router.post(
  '/cases/:caseId/signoff',
  requirePermission('canAuthorize'),
  validateRequest({ body: authorizeReportSchema }),
  PathologyController.authorizeReport
);

// Medical Report (NABL Compliant) & Specimen Barcode
router.get('/cases/:caseId/report', PathologyController.getNablReport);
router.get('/cases/:caseId/report-pdf', PathologyController.getReportPdf);
router.post('/cases/:caseId/share-link', requirePermission('canAuthorize'), PathologyController.createReportShare);
router.get('/cases/:caseId/barcode', PathologyController.getSpecimenBarcode);
router.post('/cases/:caseId/email-report', requirePermission('canAuthorize'), PathologyController.emailReport);

// Clinical Interpretations & Test statistics
router.get('/interpretations', PathologyController.getInterpretations);
router.post('/interpretations', PathologyController.createInterpretation);
router.put('/interpretations/:id', PathologyController.updateInterpretation);
router.delete('/interpretations/:id', PathologyController.deleteInterpretation);
router.get('/test-counts', PathologyController.getTestCounts);

export default router;
