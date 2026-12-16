import PDFDocument from 'pdfkit';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { convert } from 'html-to-text';

const fontDir = join(dirname(createRequire(import.meta.url).resolve('dejavu-fonts-ttf/package.json')), 'ttf');

/** Generate from the saved report snapshot, not client-supplied clinical values. */
export async function createReportPdf(report: any): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const clinic = report.clinic || {};
    let lhCfg: Record<string, any> = {};
    try {
      lhCfg = clinic.letterheadConfig ? JSON.parse(clinic.letterheadConfig) : {};
    } catch {
      lhCfg = {};
    }

    const mmToPt = (mm: number) => Math.round(mm * 2.83465);
    const leftMargin = Math.max(24, mmToPt(Number(lhCfg.marginLeftCm ?? 1.2) * 10));
    const rightMargin = Math.max(24, mmToPt(Number(lhCfg.marginRightCm ?? 1.2) * 10));
    const topMargin = 32;
    const bottomMargin = 36;

    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: topMargin, bottom: bottomMargin, left: leftMargin, right: rightMargin },
      bufferPages: true,
    });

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
    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;
    const contentWidth = pageWidth - leftMargin - rightMargin;
    const bottomLimit = pageHeight - bottomMargin - 16;

    const ensureSpace = (neededPt: number, onNewPage?: () => void) => {
      if (doc.y + neededPt > bottomLimit) {
        doc.addPage();
        doc.y = topMargin;
        if (onNewPage) onNewPage();
      }
    };

    const patient = report.patient || {};
    const caseInfo = report.case || {};

    // 1. Clinic Header Banner (embedded data-URI letterhead header crop if available, else clean clinic text header)
    const lhImage = typeof lhCfg.imageUrl === 'string' && lhCfg.imageUrl.startsWith('data:image/')
      ? lhCfg.imageUrl
      : '';
    let drewBanner = false;
    if (lhImage) {
      try {
        const b64 = lhImage.split(',')[1];
        if (b64) {
          const imgBuf = Buffer.from(b64, 'base64');
          const headerPt = Math.max(54, Math.min(110, mmToPt(Number(lhCfg.headerHeightCm || 2.8) * 10)));
          doc.save();
          doc.rect(leftMargin, topMargin, contentWidth, headerPt).clip();
          doc.image(imgBuf, leftMargin, topMargin, { width: contentWidth });
          doc.restore();
          doc.y = topMargin + headerPt + 10;
          drewBanner = true;
        }
      } catch {
        drewBanner = false;
      }
    }

    if (!drewBanner) {
      doc.font('ReportBold').fontSize(15).fillColor('#0f172a')
        .text(text(clinic.clinicName || 'Laboratory Report').toUpperCase(), leftMargin, topMargin);
      if (clinic.tagline) {
        doc.font('ReportBold').fontSize(8.5).fillColor('#0284c7').text(clean(clinic.tagline));
      }
      const addrLine = [clinic.address, clinic.addressLine2, clinic.city, clinic.stateName, clinic.postalCode, clinic.phone, clinic.email]
        .map(clean).filter(Boolean).join(' • ');
      if (addrLine) {
        doc.font('Report').fontSize(8).fillColor('#475569').text(addrLine);
      }
      doc.y += 8;
    }

    // 2. Patient Demographics & Timestamps Block
    const formatDt = (value: unknown) => {
      if (!value) return '-';
      const d = new Date(value as string);
      if (Number.isNaN(d.getTime())) return '-';
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      const hh = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      return `${dd}/${mm}/${yyyy}, ${hh}:${min}`;
    };

    const demoTopY = doc.y;
    doc.moveTo(leftMargin, demoTopY).lineTo(leftMargin + contentWidth, demoTopY).lineWidth(1.2).strokeColor('#0f172a').stroke();
    const infoY = demoTopY + 8;

    const leftColX = leftMargin;
    const leftValX = leftMargin + 72;
    const rightColX = leftMargin + contentWidth * 0.58;
    const rightValX = rightColX + 70;

    const fullName = `${patient.prefix ? `${clean(patient.prefix)} ` : ''}${clean(patient.fullName || 'Patient')}`.toUpperCase();
    doc.font('ReportBold').fontSize(11).fillColor('#0f172a').text(fullName, leftColX, infoY, { width: contentWidth * 0.54 });

    let ly = doc.y + 3;
    const ageStr = `${text(patient.age)} ${clean(patient.ageUnit || 'Years')} / ${clean(patient.gender || '-').charAt(0).toUpperCase() || '-'}`;
    const leftRows: Array<[string, string]> = [
      ['Age / Sex', ageStr],
      ['Referred by', text(report.referringDoctor)],
      [`${clean(clinic.regNoAlias || 'BPC')} / Reg`, `#${text(caseInfo.billNumber)}`],
    ];
    for (const [k, v] of leftRows) {
      doc.font('Report').fontSize(8.5).fillColor('#475569').text(k, leftColX, ly, { width: 70 });
      doc.font('ReportBold').fontSize(8.5).fillColor('#0f172a').text(`: ${v}`, leftValX, ly, { width: contentWidth * 0.54 - 72 });
      ly = Math.max(ly + 13, doc.y + 2);
    }

    let ry = infoY;
    const rightRows: Array<[string, string]> = [
      ['Registered on', formatDt(caseInfo.createdAt)],
      ['Collected on', formatDt(caseInfo.collectedAt)],
      ['Received on', formatDt(caseInfo.receivedAt)],
      ['Reported on', formatDt(caseInfo.reportedAt)],
    ];
    for (const [k, v] of rightRows) {
      doc.font('Report').fontSize(8.5).fillColor('#475569').text(k, rightColX, ry, { width: 68 });
      doc.font('Report').fontSize(8.5).fillColor('#0f172a').text(`: ${v}`, rightValX, ry, { width: contentWidth - (rightValX - leftMargin) });
      ry += 13;
    }

    const demoBottomY = Math.max(ly, ry) + 6;
    doc.moveTo(leftMargin, demoBottomY).lineTo(leftMargin + contentWidth, demoBottomY).lineWidth(1.2).strokeColor('#0f172a').stroke();
    doc.y = demoBottomY + 12;

    // 3. Structured 5-Column Investigation Table
    const colW = {
      test: Math.round(contentWidth * 0.42),
      flag: Math.round(contentWidth * 0.10),
      value: Math.round(contentWidth * 0.14),
      unit: Math.round(contentWidth * 0.14),
      ref: contentWidth - Math.round(contentWidth * 0.42) - Math.round(contentWidth * 0.10) - Math.round(contentWidth * 0.14) - Math.round(contentWidth * 0.14),
    };
    const colX = {
      test: leftMargin,
      flag: leftMargin + colW.test,
      value: leftMargin + colW.test + colW.flag,
      unit: leftMargin + colW.test + colW.flag + colW.value,
      ref: leftMargin + colW.test + colW.flag + colW.value + colW.unit,
    };

    const drawTableHeader = () => {
      const y = doc.y;
      doc.moveTo(leftMargin, y).lineTo(leftMargin + contentWidth, y).lineWidth(0.9).strokeColor('#0f172a').stroke();
      const ty = y + 4;
      doc.font('ReportBold').fontSize(8).fillColor('#0f172a');
      doc.text('TEST', colX.test + 4, ty, { width: colW.test - 8 });
      doc.text('FLAG', colX.flag, ty, { width: colW.flag });
      doc.text('VALUE', colX.value, ty, { width: colW.value });
      doc.text('UNIT', colX.unit, ty, { width: colW.unit });
      doc.text('REFERENCE', colX.ref, ty, { width: colW.ref - 4 });
      const lineY = ty + 13;
      doc.moveTo(leftMargin, lineY).lineTo(leftMargin + contentWidth, lineY).lineWidth(0.9).strokeColor('#0f172a').stroke();
      doc.y = lineY + 4;
    };

    const printSettings = report.printSettings || {};
    const testSettings = printSettings.tests || {};
    const visible = (Array.isArray(report.results) ? report.results : []).filter(
      (result: any) => result.isIncluded !== false && (!result.testId || testSettings[result.testId]?.printReady !== false),
    );

    // Group visible results by testId / testName preserving order
    const panels: Array<{ testId: string; testName: string; department: string; rows: any[] }> = [];
    for (const row of visible) {
      const tId = clean(row.testId);
      const tName = clean(row.testName) || 'INVESTIGATION';
      const dept = clean(row.department || 'LABORATORY').toUpperCase();
      const existing = panels.find((p) => (tId && p.testId === tId) || (!tId && p.testName === tName));
      if (existing) {
        existing.rows.push(row);
      } else {
        panels.push({ testId: tId, testName: tName, department: dept, rows: [row] });
      }
    }

    const renderInterpretationBox = (title: string, htmlOrText: string) => {
      const plain = convert(String(htmlOrText), {
        wordwrap: 92,
        selectors: [
          { selector: 'table', format: 'dataTable', options: { maxColumnWidth: 27, colSpacing: 3 } },
          { selector: 'a', options: { ignoreHref: true } },
        ],
      }).trim();
      if (!plain) return;
      doc.font('Report').fontSize(8);
      const textH = doc.heightOfString(plain, { width: contentWidth - 20 });
      const boxH = textH + 26;
      ensureSpace(Math.min(boxH, 120));
      const boxY = doc.y + 4;
      const drawH = Math.min(boxH, bottomLimit - boxY);
      doc.save();
      doc.roundedRect(leftMargin, boxY, contentWidth, drawH, 4).fillAndStroke('#f8fafc', '#e2e8f0');
      doc.restore();
      doc.font('ReportBold').fontSize(8.5).fillColor('#0f172a').text(title, leftMargin + 10, boxY + 7, { width: contentWidth - 20 });
      doc.font('Report').fontSize(8).fillColor('#334155').text(plain, leftMargin + 10, boxY + 20, { width: contentWidth - 20 });
      doc.y = Math.max(boxY + drawH, doc.y) + 8;
    };

    const renderedInterpTestIds = new Set<string>();

    for (let pIdx = 0; pIdx < panels.length; pIdx++) {
      const panel = panels[pIdx];
      const curCfg = testSettings[panel.testId] || {};
      const prevCfg = pIdx > 0 ? testSettings[panels[pIdx - 1].testId] || {} : {};
      const deptChanged = pIdx > 0 && panels[pIdx - 1].department !== panel.department;

      if (pIdx > 0 && (prevCfg.pageBreakAfter || curCfg.printFromNewPage || (printSettings.printCategoriesFromNewPage && deptChanged))) {
        doc.addPage();
        doc.y = topMargin;
      } else {
        ensureSpace(75);
      }

      doc.font('ReportBold').fontSize(8.5).fillColor('#334155').text(panel.department, leftMargin, doc.y);
      doc.font('ReportBold').fontSize(10).fillColor('#0f172a').text(panel.testName.toUpperCase(), leftMargin, doc.y + 1);
      doc.y += 5;
      drawTableHeader();

      let lastGroup = '';
      for (const row of panel.rows) {
        const group = clean(row.groupBy);
        if (group && group !== lastGroup) {
          ensureSpace(22, drawTableHeader);
          doc.font('ReportBold').fontSize(8.5).fillColor('#0f172a').text(group.toUpperCase(), colX.test + 4, doc.y + 3, { width: contentWidth - 8 });
          doc.y += 4;
          lastGroup = group;
        }

        const paramName = text(row.name).toUpperCase();
        const indent = group ? 14 : 4;
        const valText = text(row.value);
        const unitText = clean(row.unit);
        const refText = clean(row.referenceInterval || row.displayRange) || 'Not specified';
        const remarkText = clean(row.remark);

        doc.font('ReportBold').fontSize(8.5);
        const nameH = doc.heightOfString(paramName, { width: colW.test - indent - 6 });
        doc.font('Report').fontSize(7.5);
        const remarkH = remarkText ? doc.heightOfString(remarkText, { width: colW.test - indent - 6 }) + 2 : 0;
        doc.font('Report').fontSize(8.5);
        const refH = doc.heightOfString(refText, { width: colW.ref - 6 });
        const rowH = Math.max(18, nameH + remarkH + 6, refH + 6);

        ensureSpace(rowH + 2, drawTableHeader);
        const ry2 = doc.y + 3;

        const flagRaw = clean(row.flag).toUpperCase();
        const isLow = flagRaw === 'LOW' || flagRaw === 'CRITICAL_LOW';
        const isHigh = flagRaw === 'HIGH' || flagRaw === 'CRITICAL_HIGH';
        const isAbnormal = flagRaw === 'ABNORMAL';

        doc.font(group ? 'Report' : 'ReportBold').fontSize(8.5).fillColor('#0f172a')
          .text(paramName, colX.test + indent, ry2, { width: colW.test - indent - 6 });
        if (remarkText) {
          doc.font('Report').fontSize(7.5).fillColor('#475569')
            .text(remarkText, colX.test + indent, ry2 + nameH + 1, { width: colW.test - indent - 6 });
        }

        if (isLow) {
          doc.font('ReportBold').fontSize(8.5).fillColor('#1d4ed8').text('L ↓', colX.flag, ry2, { width: colW.flag });
        } else if (isHigh) {
          doc.font('ReportBold').fontSize(8.5).fillColor('#dc2626').text('H ↑', colX.flag, ry2, { width: colW.flag });
        } else if (isAbnormal) {
          doc.font('ReportBold').fontSize(8).fillColor('#dc2626').text('Abn', colX.flag, ry2, { width: colW.flag });
        }

        const valColor = isLow ? '#1d4ed8' : (isHigh || isAbnormal) ? '#dc2626' : '#0f172a';
        doc.font(isLow || isHigh || isAbnormal ? 'ReportBold' : 'Report').fontSize(8.5).fillColor(valColor)
          .text(valText, colX.value, ry2, { width: colW.value - 4 });

        doc.font('Report').fontSize(8.5).fillColor('#475569')
          .text(unitText, colX.unit, ry2, { width: colW.unit - 4 });

        doc.font('Report').fontSize(8.5).fillColor('#334155')
          .text(refText, colX.ref, ry2, { width: colW.ref - 4 });

        const sepY = doc.y < ry2 + rowH - 3 ? ry2 + rowH - 3 : doc.y + 2;
        doc.moveTo(leftMargin, sepY).lineTo(leftMargin + contentWidth, sepY).lineWidth(0.4).strokeColor('#e2e8f0').stroke();
        doc.y = sepY + 1;
      }

      // Per-test notes & interpretation
      const notes = (printSettings.groupNotes || {})[panel.testId];
      if (notes) {
        for (const [key, label] of [['notes', 'Notes'], ['remarks', 'Remarks'], ['advice', 'Advice']] as const) {
          if (notes[key]) {
            ensureSpace(16);
            doc.moveDown(0.2).font('ReportBold').fontSize(8.5).fillColor('#0f172a')
              .text(`${label}: `, leftMargin, doc.y, { continued: true })
              .font('Report').fillColor('#334155').text(clean(notes[key]));
          }
        }
      }

      const perTestInterp = (printSettings.testInterpretations || {})[panel.testId];
      if (perTestInterp && !curCfg.skipInterpretation) {
        renderedInterpTestIds.add(panel.testId);
        renderInterpretationBox('Clinical Interpretation:', perTestInterp);
      }

      doc.y += 10;
    }

    // Legacy fallback interpretation if not rendered per-test
    const visibleTestIds = [...new Set<string>(visible.map((row: any) => clean(row.testId)))];
    const skipAllInterp = visibleTestIds.length > 0 && visibleTestIds.every((id) => testSettings[id]?.skipInterpretation);
    if (report.interpretation && renderedInterpTestIds.size === 0 && !skipAllInterp) {
      renderInterpretationBox('Clinical Interpretation:', String(report.interpretation));
    }

    // 4. End of Report & Authorization Footer
    ensureSpace(55);
    doc.moveDown(0.5).font('ReportBold').fontSize(8.5).fillColor('#64748b')
      .text('~~~ End of report ~~~', leftMargin, doc.y, { width: contentWidth, align: 'center' });
    doc.y += 10;

    if (report.isAuthorized) {
      doc.moveTo(leftMargin, doc.y).lineTo(leftMargin + contentWidth, doc.y).lineWidth(0.6).strokeColor('#cbd5e1').stroke();
      doc.font('Report').fontSize(8.5).fillColor('#0f172a')
        .text(report.authorizedBy ? `Authorized report • ${text(report.authorizedBy)}` : 'Authorized report', leftMargin, doc.y + 6);
      doc.y += 12;
    }

    doc.font('Report').fontSize(7.5).fillColor('#94a3b8')
      .text('Results pertain only to the specimen tested. Please correlate clinically.', leftMargin, doc.y + 4, {
        width: contentWidth,
        align: 'center',
      });

    doc.end();
  });
}
