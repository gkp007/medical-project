import { z } from 'zod';

export const saveResultsSchema = z.object({
  parameters: z.array(z.object({
    parameterId: z.string().optional(),
    code: z.string().optional(),
    name: z.string().optional(),
    value: z.union([z.number(), z.string()]),
    unit: z.string().optional(),
    unitConfirmed: z.boolean().optional(),
    method: z.string().optional(),
    referenceInterval: z.string().optional(),
    flag: z.string().optional(),
    testId: z.string().optional(),
    testName: z.string().optional(),
    isIncluded: z.boolean().optional(),
    isSubtest: z.boolean().optional(),
    isCalculated: z.boolean().optional(),
    remark: z.string().optional(),
    groupBy: z.string().optional()
  })),
  interpretation: z.string().optional(),
  printSettings: z.any().optional(),
  timestamps: z.object({
    collectedAt: z.string().nullable().optional(),
    receivedAt: z.string().nullable().optional(),
    reportedAt: z.string().nullable().optional(),
  }).strict().optional()
});

export const authorizeReportSchema = z.object({
  pathologistNotes: z.string().optional()
});

export const updateSampleStatusSchema = z.object({
  sampleStatus: z.enum(['Pending', 'Collected', 'Received', 'Rejected']),
  rejectionReason: z.string().optional()
});
