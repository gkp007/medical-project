import { Router } from 'express';
import { PaymentController } from './payment.controller.js';
import { authenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validateRequest } from '../../core/middleware/validateRequest.js';
import { paymentCollectSchema } from '../cases/case.validation.js';

const router = Router();

router.use(authenticate);

// Due collection endpoint
router.post('/collect-due', requirePermission('canBilling'), validateRequest({ body: paymentCollectSchema }), PaymentController.collectDue);

// Transaction queries and updates
router.get('/transactions', PaymentController.getTransactions);
router.put('/transactions/:id', requirePermission('canBilling'), PaymentController.updateTransaction);

// Cashier drawer shifts
router.post('/cashier-shift/start', requirePermission('canBilling'), PaymentController.startShift);
router.post('/cashier-shift/close', requirePermission('canBilling'), PaymentController.closeShift);

export default router;
