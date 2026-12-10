import jwt from 'jsonwebtoken';
import { prisma } from '../../core/database/prisma.client.js';
import { BadRequestError, NotFoundError } from '../../core/errors/AppError.js';
import { PathologyService } from './pathology.service.js';
import { createReportPdf } from '../../shared/clinical/reportPdf.js';

const issuer = 'aastha-lis-report-share';
const audience = 'patient-report-download';
function secret(): string {
  const value = process.env.REPORT_SHARE_SECRET || '';
  if (value.length < 32 || value === process.env.JWT_SECRET) throw new BadRequestError('Secure report sharing is not configured.');
  return value;
}
function publicOrigin(): URL {
  const configured = process.env.PUBLIC_REPORT_BASE_URL;
  if (!configured) throw new BadRequestError('Secure report sharing is not configured.');
  let url: URL;
  try { url = new URL(configured); } catch { throw new BadRequestError('Invalid report sharing configuration.'); }
  const isolated = process.env.NODE_ENV === 'test' && url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !isolated) || url.username || url.password || url.search || url.hash) throw new BadRequestError('Invalid report sharing configuration.');
  return url;
}

export class ReportShareService {
  static async create(caseId: string) {
    const key = secret();
    const base = publicOrigin();
    const result = await prisma.clinicalResult.findUnique({ where: { caseId }, select: { isAuthorized: true, qrVerificationId: true } });
    if (!result?.isAuthorized || !result.qrVerificationId) throw new BadRequestError('Only signed reports can be shared.');
    const token = jwt.sign({ snapshot: result.qrVerificationId }, key, { subject: caseId, issuer, audience, expiresIn: '15m', algorithm: 'HS256' });
    const link = new URL('/shared-report', base);
    link.hash = token;
    return { url: link.toString(), expiresInSeconds: 900 };
  }

  static async download(token: unknown): Promise<Buffer> {
    if (typeof token !== 'string' || token.length > 4096) throw new NotFoundError('Report link is invalid or expired.');
    let payload: jwt.JwtPayload;
    try {
      const decoded = jwt.verify(token, secret(), { issuer, audience, algorithms: ['HS256'] });
      if (typeof decoded === 'string' || typeof decoded.sub !== 'string' || typeof decoded.snapshot !== 'string') throw new Error('Invalid token');
      payload = decoded;
    } catch { throw new NotFoundError('Report link is invalid or expired.'); }
    const snapshot = await prisma.clinicalResult.findUnique({ where: { caseId: payload.sub! }, select: { isAuthorized: true, qrVerificationId: true } });
    if (!snapshot?.isAuthorized || snapshot.qrVerificationId !== payload.snapshot) throw new NotFoundError('Report link is invalid or expired.');
    return createReportPdf(await PathologyService.getNablReport(payload.sub!));
  }
}
