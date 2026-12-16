import { z } from 'zod';

const money = z.number().finite().min(0).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, 'Use at most two decimal places');

export const createCaseSchema = z.object({
  patient: z.object({
    id: z.string().optional().nullable(),
    uhid: z.string().trim().max(64).optional().nullable().or(z.literal('')),
    prefix: z.string().default('Mr'),
    fullName: z.string().min(2),
    age: z.number().int().min(0).max(130),
    ageYears: z.number().int().min(0).max(130).optional().nullable(),
    ageMonths: z.number().int().min(0).max(11).optional().nullable(),
    ageDays: z.number().int().min(0).max(31).optional().nullable(),
    ageUnit: z.string().default('Years'),
    gender: z.string().default('Male'),
    mobile: z.string().optional().nullable().or(z.literal('')),
    email: z.string().optional().nullable().or(z.literal('')),
    address: z.string().optional().nullable().or(z.literal('')),
    aadhaar: z.string().optional().nullable().or(z.literal('')),
    medicalHistory: z.string().optional().nullable().or(z.literal('')),
    onlineReportRequested: z.boolean().optional(),
    bloodGroup: z.string().optional().nullable().or(z.literal(''))
  }),
  doctorId: z.string(),
  agentId: z.string().optional().nullable(),
  branchId: z.string().min(1).optional(),
  modality: z.string().default('LAB'),
  isUrgent: z.boolean().optional().default(false),
  collectionTime: z.string().optional().nullable(),
  sampleCollectedAt: z.string().optional().nullable(),
  investigations: z.array(z.object({
    testId: z.string(),
    itemType: z.enum(['test', 'panel', 'package']).optional().default('test'),
    name: z.string().optional(),
    rate: money.optional(),
    department: z.string().optional(),
    discount: money.default(0)
  })).min(1, 'At least one investigation must be selected'),
  discountType: z.enum(['percentage', 'fixed']).default('fixed'),
  discountValue: money.default(0),
  discountReason: z.string().optional().nullable(),
  collectionCharge: money.optional().default(0),
  paidAmount: money.default(0),
  paymentMode: z.string().default('Cash'),
  allowDue: z.boolean().optional().default(false),
  sendSms: z.boolean().optional().default(false),
  sendWhatsapp: z.boolean().optional().default(false),
  notes: z.string().optional().nullable()
});

export const collectDueSchema = z.object({
  amount: money.refine(value => value > 0, 'Payment amount must be greater than zero'),
  paymentMode: z.enum(['Cash', 'UPI', 'Card', 'Cheque']),
  note: z.string().optional(),
  referenceNo: z.string().max(120).optional()
});

export const paymentCollectSchema = z.object({ caseId: z.string().min(1), amount: money.refine(value => value > 0, 'Payment amount must be greater than zero'), mode: z.enum(['Cash', 'UPI', 'Card', 'Cheque']).default('Cash'), note: z.string().optional(), referenceNo: z.string().max(120).optional() });

export const cancelCaseSchema = z.object({
  reason: z.string().min(3, 'Cancellation reason is mandatory'),
  refundConfirmed: z.boolean().optional().default(false),
  expectedRefundAmount: money.optional()
});

export const recordRefundSchema = z.object({ amount: money.refine(value => value > 0, 'Refund amount must be greater than zero'), mode: z.enum(['Cash', 'UPI', 'Card', 'Cheque']), referenceNo: z.string().max(120).optional() }).refine(value => value.mode === 'Cash' || Boolean(value.referenceNo?.trim()), { path: ['referenceNo'], message: 'A transaction reference is required for non-cash refunds' });
