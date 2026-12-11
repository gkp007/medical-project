import PDFDocument from 'pdfkit';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { convert } from 'html-to-text';

const fontDir = join(dirname(createRequire(import.meta.url).resolve('dejavu-fonts-ttf/package.json')), 'ttf');

/** Generate from the saved report snapshot, not client-supplied clinical values. */
export async function createReportPdf(report: any): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
    doc.registerFont('Report', join(fontDir, 'DejaVuSans.ttf'));
    doc.registerFont('ReportBold', join(fontDir, 'DejaVuSans-Bold.ttf'));
    doc.registerFont('ReportMono', join(fontDir, 'DejaVuSansMono.ttf'));
    doc.font('Report');
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    const clean = (v: unknown) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim();
    const text = (v: unknown) => clean(v) || '-';
    const patient = report.patient || {};
    const caseInfo = report.case || {};
    doc.fontSize(16).text(text(report.clinic?.clinicName || 'Laboratory report'), { align: 'center' });
    doc.moveDown(0.4).fontSize(10).text(`Bill: ${text(caseInfo.billNumber)}    Patient: ${text(patient.fullName)}`);
    doc.text(`Age / sex: ${text(patient.age)} / ${text(patient.gender)}    Referrer: ${text(report.referringDoctor)}`);
    doc.text(`Status: ${report.isAuthorized ? 'Authorized' : 'Draft - not authorized'}`);
    const timestamp = (value: unknown) => {
      if (!value) return '-';
      const date = new Date(value as string);
      return Number.isNaN(date.getTime()) ? '-' : `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
    };
    doc.fontSize(8).text(`Collected: ${timestamp(caseInfo.collectedAt)}    Received: ${timestamp(caseInfo.receivedAt)}    Reported: ${timestamp(caseInfo.reportedAt)}`);
    doc.moveDown(0.7);
    const printSettings = report.printSettings || {};
    const testSettings = printSettings.tests || {};
    const visible = (Array.isArray(report.results) ? report.results : []).filter((result: any) => result.isIncluded !== false && (!result.testId || testSettings[result.testId]?.printReady !== false));
    let lastTest = '', lastGroup = '', lastTestId = '';
    for (const result of visible) {
      if (result.isIncluded === false) continue;
      const test = clean(result.testName);
      const group = clean(result.groupBy);
      const testId = clean(result.testId);
      if (test && (test !== lastTest || testId !== lastTestId)) {
        const previousSettings = testSettings[lastTestId] || {};
        const currentSettings = testSettings[testId] || {};
        if (lastTest && (previousSettings.pageBreakAfter || currentSettings.printFromNewPage)) doc.addPage();
        if (doc.y > 700) doc.addPage();
        doc.moveDown(0.4).font('ReportBold').fontSize(11).text(test);
        lastTest = test; lastTestId = testId; lastGroup = '';
      }
      if (group && group !== lastGroup) {
        if (doc.y > 650) doc.addPage();
        doc.font('ReportBold').fontSize(10).text(group);
      }
      lastGroup = group;
      if (doc.y > 690) {
        doc.addPage();
        if (group) doc.font('ReportBold').fontSize(10).text(group);
      }
      const indent = group ? 14 : 0;
      doc.font('ReportBold').fontSize(10).text(text(result.name), { indent });
      doc.font('Report').fontSize(9).text(`Result: ${text(result.value)}    Unit: ${text(result.unit)}    Reference: ${text(result.referenceInterval || result.displayRange)}`, { indent });
      if (result.flag && !['NORMAL', 'UNSPECIFIED'].includes(result.flag)) doc.text(`Flag: ${text(result.flag)}`, { indent });
      if (result.remark) doc.text(`Remark: ${text(result.remark)}`, { indent });
      doc.moveDown(0.35);
    }
    for (const [testId, notes] of Object.entries(printSettings.groupNotes || {}) as Array<[string, any]>) {
      if (!visible.some((row: any) => String(row.testId || '') === testId)) continue;
      for (const [key, label] of [['notes', 'Notes'], ['remarks', 'Remarks'], ['advice', 'Advice']]) {
        if (notes?.[key]) doc.moveDown(0.3).font('ReportBold').fontSize(9).text(`${label}:`, { continued: true }).font('Report').text(` ${clean(notes[key])}`);
      }
    }
    const visibleTestIds = [...new Set<string>(visible.map((row: any) => clean(row.testId)))];
    const skipInterpretation = visibleTestIds.length > 0 && visibleTestIds.every(id => testSettings[id]?.skipInterpretation);
    if (report.interpretation && !skipInterpretation) {
      const plain = convert(String(report.interpretation), { wordwrap: 90, selectors: [{ selector: 'table', format: 'dataTable', options: { maxColumnWidth: 27, colSpacing: 3 } }, { selector: 'a', options: { ignoreHref: true } }] });
      doc.moveDown().font('ReportBold').text('Interpretation');
      doc.font('ReportMono').fontSize(8).text(plain);
    }
    if (report.isAuthorized && report.authorizedBy) doc.moveDown().fontSize(9).text(`Authorized by: ${text(report.authorizedBy)}`);
    doc.end();
  });
}
