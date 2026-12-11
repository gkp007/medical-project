import { Response, NextFunction } from 'express';
import { PathologyService } from './pathology.service.js';
import { AuthenticatedRequest } from '../../core/middleware/authenticate.js';
import { createReportPdf } from '../../shared/clinical/reportPdf.js';
import { ReportShareService } from './reportShare.service.js';
import { referenceCapabilities } from '../../shared/clinical/referenceCapabilities.js';

export class PathologyController {
  static async refreshMissingSnapshotMembers(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new Error('Authenticated user identity is required');
      const result = await PathologyService.refreshMissingSnapshotMembers(req.params.caseId as string, { id: req.user.userId, username: req.user.username });
      res.status(200).json({ success: true, data: result });
    } catch (err) { next(err); }
  }
  static async updateSnapshotNormalValues(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new Error('Authenticated user identity is required');
      const result = await PathologyService.updateSnapshotNormalValues(req.params.caseId as string, req.params.parameterId as string, req.body, { id: req.user.userId, username: req.user.username });
      res.status(200).json({ success: true, data: result });
    } catch (err) { next(err); }
  }
  static async getReferenceCapabilities(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ success: true, data: referenceCapabilities(process.env.DATABASE_URL || '') });
    } catch (err) { next(err); }
  }
  static async getTodayWorklist(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const worklist = await PathologyService.getTodayWorklist(req.query as any);
      res.status(200).json({ success: true, data: worklist });
    } catch (err) {
      next(err);
    }
  }

  static async updateSampleStatus(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { sampleStatus, rejectionReason } = req.body;
      const updated = await PathologyService.updateSampleStatus(req.params.caseId as string, sampleStatus, rejectionReason);
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }

  static async getResultsWorksheet(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const worksheet = await PathologyService.getResultsWorksheet(req.params.caseId as string);
      res.status(200).json({ success: true, data: worksheet });
    } catch (err) {
      next(err);
    }
  }

  static async saveResults(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { parameters, interpretation, printSettings, timestamps } = req.body;
      const result = await PathologyService.saveResults(req.params.caseId as string, parameters, interpretation, printSettings, req.user ? { id: req.user.userId, username: req.user.username } : undefined, timestamps);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  static async getCaseContext(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const context = await PathologyService.getCaseContext(req.params.caseId as string);
      res.status(200).json({ success: true, data: context });
    } catch (err) { next(err); }
  }

  static async getAdjacentCases(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const cases = await PathologyService.getAdjacentCases(req.params.caseId as string);
      res.status(200).json({ success: true, data: cases });
    } catch (err) { next(err); }
  }

  static async markFinal(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await PathologyService.markFinal(req.params.caseId as string, req.user ? { id: req.user.userId, username: req.user.username } : undefined);
      res.status(200).json({ success: true, data: result });
    } catch (err) { next(err); }
  }

  static async authorizeReport(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const authorizedBy = req.user?.username;
      const actorId = req.user?.userId;
      if (!authorizedBy || !actorId) throw new Error('Authenticated user identity is required for report authorization');
      const { pathologistNotes } = req.body;
      const result = await PathologyService.authorizeReport(req.params.caseId as string, authorizedBy, actorId, pathologistNotes);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  static async getNablReport(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const report = await PathologyService.getNablReport(req.params.caseId as string);
      res.status(200).json({ success: true, data: report });
    } catch (err) {
      next(err);
    }
  }

  static async getReportPdf(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const report = await PathologyService.getNablReport(req.params.caseId as string);
      const pdf = await createReportPdf(report);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="lab-report.pdf"');
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(pdf);
    } catch (err) { next(err); }
  }

  static async createReportShare(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const data = await ReportShareService.create(req.params.caseId as string);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ success: true, data });
    } catch (err) { next(err); }
  }

  static async downloadSharedReport(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const pdf = await ReportShareService.download(req.body?.token);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="lab-report.pdf"');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(pdf);
    } catch (err) { next(err); }
  }

  static async getInterpretations(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const interpretations = await PathologyService.getInterpretations(req.query as any);
      res.status(200).json({ success: true, data: interpretations });
    } catch (err) {
      next(err);
    }
  }

  static async getTestCounts(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const counts = await PathologyService.getTestCounts(req.query as any);
      res.status(200).json({ success: true, data: counts });
    } catch (err) {
      next(err);
    }
  }

  static async createInterpretation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const created = await PathologyService.createInterpretation(req.body);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }

  static async updateInterpretation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const updated = await PathologyService.updateInterpretation(req.params.id as string, req.body);
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }

  static async deleteInterpretation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      await PathologyService.deleteInterpretation(req.params.id as string);
      res.status(200).json({ success: true, message: 'Clinical interpretation deleted' });
    } catch (err) {
      next(err);
    }
  }

  static async emailReport(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const caseId = req.params.caseId as string;
      const targetEmail = req.body?.email;
      const result = await PathologyService.emailReport(caseId, targetEmail);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  static async getSpecimenBarcode(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const caseId = req.params.caseId as string;
      const result = await PathologyService.getSpecimenBarcode(caseId);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
}


