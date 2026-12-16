import { prisma } from '../../core/database/prisma.client.js';
import { NotFoundError, BadRequestError } from '../../core/errors/AppError.js';
import { BiologicalRangeEvaluator, patientAgeForEvaluation, formatPatientAge, parseNumericResult } from '../../shared/clinical/rangeEvaluator.js';
import { ClinicalFormulaEngine } from '../../shared/clinical/formulaEngine.js';
import { EmailService } from '../../shared/email/email.service.js';
import { QrCodeService } from '../../shared/clinical/qrCodeService.js';
import { BarcodeService } from '../../shared/clinical/barcodeService.js';
import { createReportPdf } from '../../shared/clinical/reportPdf.js';
import { randomUUID } from 'node:crypto';
import { normalizedUnit, savedResultUnitConflict } from '../../shared/clinical/resultUnits.js';
import { validateNormalValues } from '../../shared/clinical/validateNormalValues.js';

export class PathologyService {
  static async refreshMissingSnapshotMembers(caseId: string, actor: { id: string; username: string }) {
    return prisma.$transaction(async tx => {
      const record = await tx.case.findUnique({ where: { id: caseId }, include: { clinicalResult: true, items: true } });
      if (!record?.clinicalResult) throw new NotFoundError('Report not found');
      if (record.clinicalResult.isAuthorized || ['Signed Off', 'Cancelled'].includes(record.reportStatus)) throw new BadRequestError('Cannot update a signed or cancelled report');
      let settings: any, values: any[];
      try { settings = JSON.parse(record.clinicalResult.printSettings || '{}'); values = JSON.parse(record.clinicalResult.parameterValues || '[]'); } catch { throw new BadRequestError('Saved report data cannot be read'); }
      if (!Array.isArray(values)) throw new BadRequestError('Saved results cannot be read');
      const changes: Array<{ itemId: string; memberId: string; parameterIds: string[] }> = [];
      for (const item of record.items) {
        const snapshot = settings.orderedPanels?.[item.id];
        if (!Array.isArray(snapshot?.members)) continue;
        for (const member of snapshot.members) {
          if (Array.isArray(member.parameters) && member.parameters.length) continue;
          const master = await tx.investigation.findUnique({ where: { id: member.id }, include: { parameters: { include: { ranges: true }, orderBy: { sortOrder: 'asc' } } } });
          if (!master || master.isDeleted || master.code !== member.code || !master.parameters.length) continue;
          const legacyValues = values.filter(v => (v.testId === item.id || v.testId === item.testCode) && !String(v.parameterId || '').startsWith(`${item.id}:`) && String(v.value ?? '').trim());
          if (legacyValues.length) throw new BadRequestError(`Existing catalog-only results for ${item.testName} need review before member definitions can be refreshed.`);
          member.parameters = master.parameters;
          changes.push({ itemId: item.id, memberId: member.id, parameterIds: master.parameters.map(p => p.id) });
        }
      }
      if (!changes.length) throw new BadRequestError('No missing member definitions are available to refresh.');
      const updated = await tx.clinicalResult.updateMany({ where: { caseId, isAuthorized: false, updatedAt: record.clinicalResult.updatedAt }, data: { printSettings: JSON.stringify(settings) } });
      if (updated.count !== 1) throw new BadRequestError('Report changed; reload before refreshing members');
      const caseUpdate = await tx.case.updateMany({ where: { id: caseId, reportStatus: { notIn: ['Signed Off', 'Cancelled'] } }, data: { reportStatus: 'Results Entered' } });
      if (caseUpdate.count !== 1) throw new BadRequestError('Report changed; reload before refreshing members');
      await tx.auditLog.create({ data: { action: 'SNAPSHOT_MEMBERS_REFRESHED', entityType: 'Case', entityId: caseId, actorId: actor.id, actorName: actor.username, changes: JSON.stringify({ members: changes }) } });
      return { refreshed: changes.length };
    });
  }
  static async updateSnapshotNormalValues(caseId: string, parameterId: string, data: any, actor: { id: string; username: string }) {
    const ranges = validateNormalValues(data);
    return prisma.$transaction(async tx => {
      const record = await tx.case.findUnique({ where: { id: caseId }, include: { patient: true, clinicalResult: true } });
      if (!record?.clinicalResult) throw new NotFoundError('Report not found');
      if (record.clinicalResult.isAuthorized || ['Signed Off', 'Cancelled'].includes(record.reportStatus)) throw new BadRequestError('Cannot edit references on a signed or cancelled report');
      let settings: any;
      try { settings = JSON.parse(record.clinicalResult.printSettings || '{}'); } catch { throw new BadRequestError('Report settings cannot be read'); }
      const entries = Object.entries(settings.orderedPanels || {}) as Array<[string, any]>;
      const matches = entries.flatMap(([itemId, panel]) => (panel.members || []).flatMap((member: any) => (member.parameters || []).filter((p: any) => `${itemId}:${p.id}` === parameterId)));
      if (matches.length !== 1) throw new NotFoundError('Snapshot parameter not found');
      const param = matches[0];
      const prior = Array.isArray(param.ranges) ? param.ranges : [];
      param.ranges = data.selectType === 'text' ? [{ id: randomUUID(), gender: 'All', minAge: 0, maxAge: 120, lowerBound: 0, upperBound: 0, panicLower: null, panicUpper: null, textualNormal: data.textualNormal.trim() }] : ranges.map((r: any) => {
        let previous: any = {};
        try { previous = JSON.parse(prior.find((p: any) => p.id === r.id)?.textualNormal || '{}'); } catch {}
        const displayRange = String(r.displayRange || '').trim() || (r.lowerOperator === 'none' ? `${r.upperOperator === 'lt' ? '<' : '≤'} ${r.upperBound}` : r.upperOperator === 'none' ? `${r.lowerOperator === 'gt' ? '>' : '≥'} ${r.lowerBound}` : `${r.lowerBound} - ${r.upperBound}`);
        return { id: randomUUID(), gender: r.gender, minAge: Number(r.minAge), maxAge: Number(r.maxAge), lowerBound: Number(r.lowerBound), upperBound: Number(r.upperBound), panicLower: r.panicLower ?? null, panicUpper: r.panicUpper ?? null, textualNormal: JSON.stringify({ ...previous, selectType: 'numeric_range', minAgeUnit: r.minAgeUnit, maxAgeUnit: r.maxAgeUnit, lowerOperator: r.lowerOperator || 'gte', upperOperator: r.upperOperator || 'lte', clinicalContext: r.clinicalContext || 'any', displayRange }) };
      });
      let values: any[];
      try { values = JSON.parse(record.clinicalResult.parameterValues || '[]'); } catch { throw new BadRequestError('Saved results cannot be read'); }
      if (!Array.isArray(values)) throw new BadRequestError('Saved results cannot be read');
      const mapped = param.ranges.map((r: any) => { let meta: any = {}; try { meta = JSON.parse(r.textualNormal || '{}'); } catch { meta = { selectType: 'text', textualNormal: r.textualNormal }; } return { ...r, ...meta, criticalLow: r.panicLower ?? undefined, criticalHigh: r.panicUpper ?? undefined, textualNormal: meta.textualNormal }; });
      const age = patientAgeForEvaluation(record.patient);
      const context = ['pregnant', 'non_pregnant'].includes(settings.pregnancyContext) ? settings.pregnancyContext : undefined;
      for (const value of values.filter(v => v.parameterId === parameterId)) {
        const result = BiologicalRangeEvaluator.evaluate(value.value, mapped, age.age, record.patient.gender || '', age.unit, context);
        Object.assign(value, { flag: result.flag, referenceInterval: result.referenceIntervalText, displayRange: result.referenceIntervalText, isAbnormal: result.isAbnormal, isPanicCritical: result.isPanicCritical });
      }
      const changed = await tx.clinicalResult.updateMany({ where: { caseId, isAuthorized: false, updatedAt: record.clinicalResult.updatedAt }, data: { printSettings: JSON.stringify(settings), parameterValues: JSON.stringify(values) } });
      if (changed.count !== 1) throw new BadRequestError('Report changed; reload before editing references');
      const changedCase = await tx.case.updateMany({ where: { id: caseId, reportStatus: { notIn: ['Signed Off', 'Cancelled'] } }, data: { reportStatus: 'Results Entered' } });
      if (changedCase.count !== 1) throw new BadRequestError('Report changed; reload before editing references');
      await tx.auditLog.create({ data: { action: 'SNAPSHOT_REFERENCE_UPDATED', entityType: 'Case', entityId: caseId, actorId: actor.id, actorName: actor.username, changes: JSON.stringify({ parameterId, before: prior, after: param.ranges }) } });
      return { success: true };
    });
  }
  /**
   * Real-time bench reports queue for selected date with statistics summary
   */
  static async getTodayWorklist(query: {
    date?: string;
    status?: string;
    department?: string;
    search?: string;
  }) {
    const targetDate = query.date ? new Date(query.date) : new Date();
    const startOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 0, 0, 0, 0);
    const endOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 23, 59, 59, 999);

    const where: any = {
      modality: 'LAB',
      reportStatus: { not: 'Cancelled' },
      createdAt: { gte: startOfDay, lte: endOfDay }
    };

    if (query.status && query.status !== 'ALL') {
      where.reportStatus = query.status;
    }

    if (query.search && query.search.trim()) {
      const term = query.search.trim();
      where.OR = [
        { billNumber: { contains: term } },
        { uhid: { contains: term } },
        { patient: { fullName: { contains: term } } }
      ];
    }

    const [cases, allDayCases] = await Promise.all([
      prisma.case.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          patient: true,
          doctor: true,
          items: true,
          clinicalResult: true
        }
      }),
      prisma.case.findMany({
        where: {
          modality: 'LAB',
          reportStatus: { not: 'Cancelled' },
          createdAt: { gte: startOfDay, lte: endOfDay }
        },
        select: {
          sampleStatus: true,
          reportStatus: true,
          isUrgent: true
        }
      })
    ]);

    // Compute stats
    let totalCases = allDayCases.length;
    let pendingSample = 0;
    let inProcess = 0;
    let resultsEntered = 0;
    let signedOff = 0;
    let urgentStat = 0;

    for (const c of allDayCases) {
      if (c.isUrgent) urgentStat++;
      if (c.sampleStatus === 'Pending') pendingSample++;
      if (c.reportStatus === 'In Process' || c.reportStatus === 'Sample Collected') inProcess++;
      else if (c.reportStatus === 'Results Entered') resultsEntered++;
      else if (c.reportStatus === 'Signed Off') signedOff++;
    }

    const formattedCases = cases.map(c => ({
      id: c.id,
      billNumber: c.billNumber,
      dailyCode: c.dailyCode,
      uhid: c.uhid,
      isUrgent: c.isUrgent,
      registeredAt: c.createdAt,
      patient: {
        fullName: `${c.patient.prefix || 'Mr.'} ${c.patient.fullName}`,
        age: `${c.patient.age || c.patient.ageYears} ${c.patient.ageUnit || 'Years'}`,
        gender: c.patient.gender,
        mobile: c.patient.mobile
      },
      doctor: {
        name: c.doctor.name,
        degree: c.doctor.degree
      },
      testsCount: c.items.length,
      tests: c.items.map(i => i.testName),
      sampleStatus: c.sampleStatus,
      reportStatus: c.reportStatus,
      paymentStatus: c.paymentStatus,
      balanceDue: c.balanceDue
    }));

    return {
      selectedDate: startOfDay.toISOString().split('T')[0],
      stats: {
        totalCases,
        pendingSample,
        inProcess,
        resultsEntered,
        signedOff,
        urgentStat
      },
      cases: formattedCases
    };
  }

  static async updateSampleStatus(caseId: string, status: string, rejectionReason?: string) {
    const caseRecord = await prisma.case.findUnique({ where: { id: caseId } });
    if (!caseRecord) throw new NotFoundError('Case not found');
    await this.assertWithinModificationWindow(caseRecord.createdAt);
    if (['Signed Off', 'Cancelled', 'Finalized'].includes(caseRecord.reportStatus)) throw new BadRequestError('Sample status cannot be changed after finalization or cancellation.');

    const updateData: any = { sampleStatus: status };
    if (status === 'Collected') {
      updateData.collectedAt = new Date();
      if (caseRecord.reportStatus === 'Registered') {
        updateData.reportStatus = 'Sample Collected';
      }
    } else if (status === 'Received') {
      updateData.reportStatus = 'In Process';
    } else if (status === 'Rejected') {
      updateData.notes = rejectionReason ? `Sample Rejected: ${rejectionReason}` : 'Sample Rejected - Redraw requested';
    }

    const updated = await prisma.case.updateMany({ where: { id: caseId, reportStatus: caseRecord.reportStatus }, data: updateData });
    if (updated.count !== 1) throw new BadRequestError('Case status changed. Reload before updating the sample.');
    return prisma.case.findUniqueOrThrow({ where: { id: caseId } });
  }

  static async getResultsWorksheet(caseId: string) {
    const caseRecord = await prisma.case.findUnique({
      where: { id: caseId },
      include: {
        patient: true,
        doctor: true,
        items: {
          include: {
            test: {
              include: {
                parameters: {
                  include: { ranges: true },
                  orderBy: { sortOrder: 'asc' }
                }
              }
            }
          }
        },
        clinicalResult: true
      }
    });

    if (!caseRecord) throw new NotFoundError('Case not found');
    await this.assertWithinModificationWindow(caseRecord.createdAt);

    // Existing saved parameters map
    let savedParams: any[] = [];
    if (caseRecord.clinicalResult?.parameterValues) {
      try {
        savedParams = JSON.parse(caseRecord.clinicalResult.parameterValues);
      } catch {
        savedParams = [];
      }
    }

    // Historical results within 90 days for Delta Check
    const ninetyDaysAgo = new Date(caseRecord.createdAt.getTime() - 90 * 24 * 60 * 60 * 1000);
    const previousCases = await prisma.case.findMany({
      where: {
        uhid: caseRecord.uhid,
        id: { not: caseId },
        reportStatus: 'Signed Off',
        createdAt: { gte: ninetyDaysAgo, lt: caseRecord.createdAt }
      },
      orderBy: { createdAt: 'desc' },
      take: 1,
      include: { clinicalResult: true }
    });

    let previousValues: any[] = [];
    if (previousCases[0]?.clinicalResult?.parameterValues) {
      try {
        const prevList = JSON.parse(previousCases[0].clinicalResult.parameterValues);
        previousValues = Array.isArray(prevList) ? prevList : [];
      } catch {
        previousValues = [];
      }
    }
    const currentCodeCounts = new Map<string, number>();
    for (const item of caseRecord.items) for (const parameter of item.test?.parameters || []) {
      if (parameter.code) currentCodeCounts.set(parameter.code, (currentCodeCounts.get(parameter.code) || 0) + 1);
    }

    const patientAge = caseRecord.patient.age ?? caseRecord.patient.ageYears ?? NaN;
    const patientGender = caseRecord.patient.gender || '';
    const patientAgeUnit = caseRecord.patient.ageUnit || 'Years';
    const evaluationAge = patientAgeForEvaluation(caseRecord.patient);
    let parsedPrintSettings: any = null;
    try { parsedPrintSettings = caseRecord.clinicalResult?.printSettings ? JSON.parse(caseRecord.clinicalResult.printSettings) : null; } catch {}
    const authorizedDemographics = caseRecord.clinicalResult?.isAuthorized ? parsedPrintSettings?.authorizedDemographics : null;
    const worksheetPatient = authorizedDemographics?.patient || caseRecord.patient;
    const patientContext = ['pregnant', 'non_pregnant'].includes(parsedPrintSettings?.pregnancyContext) ? parsedPrintSettings.pregnancyContext : undefined;

    // Hydrate formula/code/optional/defaultResult metadata from live TestParameter master for unsigned panel snapshots
    const liveSnapshotParamMap = new Map<string, { code: string; inputType: string | null; isCalculated: boolean; formula: string | null; isOptional: boolean; defaultResult: string | null }>();
    if (!caseRecord.clinicalResult?.isAuthorized && parsedPrintSettings?.orderedPanels) {
      const snapIds: string[] = [];
      for (const panel of Object.values(parsedPrintSettings.orderedPanels) as any[]) {
        for (const member of (Array.isArray(panel?.members) ? panel.members : [])) {
          for (const p of (Array.isArray(member?.parameters) ? member.parameters : [])) {
            if (p?.id) snapIds.push(String(p.id));
          }
        }
      }
      if (snapIds.length > 0) {
        const liveRows = await prisma.testParameter.findMany({
          where: { id: { in: [...new Set(snapIds)] } },
          select: { id: true, code: true, inputType: true, isCalculated: true, formula: true, isOptional: true, defaultResult: true },
        });
        for (const r of liveRows) liveSnapshotParamMap.set(r.id, { code: r.code, inputType: r.inputType, isCalculated: r.isCalculated, formula: r.formula, isOptional: r.isOptional, defaultResult: r.defaultResult });
      }
    }

    // Structure tests with parameters, ranges and 90-day delta check
    const structuredTests = caseRecord.items.map(originalItem => {
      const panel = parsedPrintSettings?.orderedPanels?.[originalItem.id];
      const panelMembers = Array.isArray(panel?.members) ? panel.members : [];
      const missingMembers: string[] = panelMembers.filter((m: any) => !Array.isArray(m.parameters) || m.parameters.length === 0).map((m: any) => String(m.name || m.code || m.id));
      const canExpand = panelMembers.some((m: any) => Array.isArray(m.parameters) && m.parameters.length > 0);
      const prefix = `P${originalItem.id.replace(/[^a-zA-Z0-9]/g, '')}_`;
      const panelParameters = canExpand ? panelMembers.flatMap((member: any) => (member.parameters || []).map((p: any) => {
        const live = liveSnapshotParamMap.get(String(p.id));
        const baseCode = live?.code || p.code;
        const baseInputType = live?.inputType || p.inputType || 'Single Line';
        const baseIsCalc = live !== undefined ? live.isCalculated : Boolean(p.isCalculated);
        const baseFormula = live !== undefined ? live.formula : p.formula;
        const baseIsOptional = live !== undefined ? live.isOptional : Boolean(p.isOptional);
        const baseDefaultResult = live !== undefined ? live.defaultResult : (p.defaultResult || null);
        return { ...p, id: `${originalItem.id}:${p.id}`, code: `${prefix}${baseCode}`, inputType: baseInputType, isCalculated: baseIsCalc, isOptional: baseIsOptional, defaultResult: baseDefaultResult, formula: baseFormula ? String(baseFormula).replace(/[a-zA-Z_][a-zA-Z0-9_]*/g, (token: string) => `${prefix}${token}`) : null, groupBy: p.groupBy || (member.parameters.length > 1 ? member.name : null) };
      })) : [];
      const item = canExpand ? { ...originalItem, test: { id: originalItem.id, code: originalItem.testCode, name: originalItem.testName, department: originalItem.department, specimen: originalItem.specimen, parameters: panelParameters } } : originalItem;
      const belongsToItem = (p: any) => p.testId ? (p.testId === item.testId || p.testId === item.testCode || p.testId === item.id) : Boolean(p.testName && p.testName.toLowerCase() === item.testName.toLowerCase());
      const hasAuthorizedSnapshot = Boolean(caseRecord.clinicalResult?.isAuthorized && savedParams.some(belongsToItem));
      if (!item.test || item.test.parameters.length === 0 || hasAuthorizedSnapshot) {
        const fallbackTestId = item.testId || (canExpand ? item.id : item.testCode) || item.id;
        const catalogSavedParams = savedParams
          .filter(belongsToItem)
          .map((p: any) => ({
            id: p.parameterId || p.code || p.name,
            code: p.code || p.name,
            name: p.name || p.code,
            unit: p.unit || '',
            method: p.method || '',
            value: p.value ?? '',
            flag: p.flag || '',
            displayRange: p.referenceInterval || p.displayRange || '',
            referenceInterval: p.referenceInterval || p.displayRange || '',
            isIncluded: p.isIncluded !== false,
            isSubtest: Boolean(p.isSubtest),
            isCalculated: Boolean(p.isCalculated),
            remark: p.remark || '',
            groupBy: p.groupBy || '',
            ranges: []
          }));
        return {
          testId: fallbackTestId,
          testCode: item.testCode,
          testName: item.testName,
          department: item.department || 'Laboratory',
          specimen: item.specimen || 'Serum',
          allowsCatalogFallback: !item.test || item.test.parameters.length === 0,
          missingMembers,
          snapshotNeedsSave: false,
          parameters: catalogSavedParams
        };
      }
      const params = item.test.parameters.map((param: any) => {
        const saved = savedParams.find(p => p.parameterId === param.id) || savedParams.find(p => !p.parameterId && p.code === param.code);
        const currentValue = saved ? saved.value : (!param.isOptional && param.defaultResult ? param.defaultResult : '');
        const unitConflict = savedResultUnitConflict(saved, param.unit);
        const idMatches = previousValues.filter(p => p.parameterId && p.parameterId === param.id);
        const codeMatches = previousValues.filter(p => p.code && p.code === param.code);
        const previous = idMatches.length === 1 ? idMatches[0] : idMatches.length === 0 && codeMatches.length === 1 && !codeMatches[0].parameterId && currentCodeCounts.get(param.code) === 1 ? codeMatches[0] : undefined;
        const candidatePrevious = previous ? { value: previous.value, unit: previous.unit, date: previousCases[0].createdAt } : undefined;
        const prevEntry = candidatePrevious && normalizedUnit(candidatePrevious.unit) === normalizedUnit(param.unit) ? candidatePrevious : undefined;
        const prevValue = prevEntry ? prevEntry.value : null;

        let deltaPercentage: number | null = null;
        let deltaAlert = false;

        if (currentValue && prevValue) {
          const curNum = parseNumericResult(currentValue);
          const prevNum = parseNumericResult(prevValue);
          if (curNum !== null && prevNum !== null && prevNum > 0) {
            deltaPercentage = Math.round((Math.abs(curNum - prevNum) / prevNum) * 10000) / 100;
            if (deltaPercentage > 25) {
              deltaAlert = true;
            }
          }
        }

        // Map demographic ranges & extract JSON metadata
        const mappedRanges = param.ranges.map((r: any) => {
          let displayRange: string | undefined;
          let minAgeUnit: string | undefined;
          let maxAgeUnit: string | undefined;
          let selectType: string | undefined;
          let referenceOnly: boolean | undefined;
          let lowerOperator: any; let upperOperator: any; let clinicalContext: string | undefined;
          let rawTextual = r.textualNormal;
          if (r.textualNormal && !r.textualNormal.startsWith('{')) selectType = 'text';
          if (r.textualNormal && r.textualNormal.startsWith('{')) {
            try {
              const meta = JSON.parse(r.textualNormal);
              displayRange = meta.displayRange;
              minAgeUnit = meta.minAgeUnit;
              maxAgeUnit = meta.maxAgeUnit;
              selectType = meta.selectType;
              referenceOnly = meta.referenceOnly === true;
              lowerOperator = meta.lowerOperator; upperOperator = meta.upperOperator; clinicalContext = meta.clinicalContext;
              rawTextual = meta.textualNormal;
            } catch {}
          }
          return {
            id: r.id,
            minAge: r.minAge,
            minAgeUnit,
            maxAge: r.maxAge,
            maxAgeUnit,
            gender: r.gender,
            lowerBound: r.lowerBound,
            upperBound: r.upperBound,
            lowerOperator, upperOperator, clinicalContext,
            displayRange,
            criticalLow: r.panicLower ?? undefined,
            criticalHigh: r.panicUpper ?? undefined,
            textualNormal: rawTextual || undefined,
            selectType, referenceOnly
          };
        });

        // Find reference interval for patient demographics
        const evalResult = BiologicalRangeEvaluator.evaluate(
          currentValue,
          mappedRanges,
          evaluationAge.age,
          patientGender,
          evaluationAge.unit,
          patientContext
        );

        return {
          id: param.id,
          snapshotParameter: canExpand,
          code: param.code,
          name: param.name,
          unit: param.unit,
          method: param.method,
          inputType: param.inputType,
          formula: param.formula,
          isCalculated: param.isCalculated,
          isOptional: Boolean(param.isOptional),
          defaultResult: param.defaultResult || '',
          groupBy: param.groupBy || saved?.groupBy || ((['CBC', 'CBC_01'].includes(item.test!.code) && param.unit === '%' && ['NEUT', 'NEUTROPHILS', 'LYMPH', 'LYMPHOCYTES', 'EOS', 'EOSINOPHILS', 'MONO', 'MONOCYTES', 'BASO', 'BASOPHILS'].includes(param.code.toUpperCase())) ? 'Differential Leucocyte Count' : ''),
          isSubtest: Boolean(param.groupBy || saved?.groupBy),
          value: currentValue,
          previousValue: prevValue,
          previousDate: prevEntry?.date || null,
          deltaPercentage,
          deltaAlert,
          flag: unitConflict ? 'UNSPECIFIED' : caseRecord.clinicalResult?.isAuthorized && saved ? (saved.flag || 'UNSPECIFIED') : evalResult.flag,
          displayRange: unitConflict ? 'Unit requires review' : caseRecord.clinicalResult?.isAuthorized && saved ? (saved.referenceInterval || saved.displayRange || 'Not specified') : evalResult.referenceIntervalText,
          referenceInterval: unitConflict ? 'Unit requires review' : caseRecord.clinicalResult?.isAuthorized && saved ? (saved.referenceInterval || saved.displayRange || 'Not specified') : evalResult.referenceIntervalText,
          isIncluded: saved ? saved.isIncluded !== false : true,
          remark: saved?.remark || '',
          selectType: mappedRanges[0]?.selectType || 'numeric_range',
          ranges: mappedRanges,
          unitConflict,
          interpretationStale: Boolean(saved && !caseRecord.clinicalResult?.isAuthorized && !unitConflict && (
            (saved.flag || 'UNSPECIFIED') !== evalResult.flag ||
            (saved.referenceInterval || saved.displayRange || 'Not specified') !== evalResult.referenceIntervalText ||
            Boolean(saved.isAbnormal) !== evalResult.isAbnormal ||
            Boolean(saved.isPanicCritical) !== evalResult.isPanicCritical
          )),
          unitReview: saved?.unitReview || null,
          matchedRange: unitConflict ? null : BiologicalRangeEvaluator.matchRange(mappedRanges, evaluationAge.age, patientGender, evaluationAge.unit, patientContext) || null
        };
      });

      // Preserve saved ordering while inserting new master rows beside their
      // section or nearest master neighbour. Old partial drafts retain the
      // natural master order when no custom order was ever saved.
      const savedOrder = new Map(savedParams.map((p, index) => [p.parameterId, index]));
      if (params.every((p: any) => savedOrder.has(p.id))) {
        params.sort((a: any, b: any) => savedOrder.get(a.id)! - savedOrder.get(b.id)!);
      } else if (savedParams.length > 0 && parsedPrintSettings?.hasCustomParameterOrder?.[item.test.id]) {
        const original = params.slice();
        const merged = params.filter((p: any) => savedOrder.has(p.id)).sort((a: any, b: any) => savedOrder.get(a.id)! - savedOrder.get(b.id)!);
        for (const [originalIndex, row] of original.entries()) {
          if (savedOrder.has(row.id)) continue;
          let at = row.groupBy ? merged.findLastIndex((p: any) => p.groupBy === row.groupBy) : -1;
          if (at < 0) {
            const previous = original.slice(0, originalIndex).reverse().find((p: any) => merged.includes(p));
            at = previous ? merged.indexOf(previous) : -1;
            if (at >= 0 && previous.groupBy) while (at + 1 < merged.length && merged[at + 1].groupBy === previous.groupBy) at++;
          }
          merged.splice(at + 1, 0, row);
        }
        params.splice(0, params.length, ...merged);
      }
      return {
        testId: item.test.id,
        testCode: item.test.code,
        testName: item.test.name,
        department: item.test.department,
        specimen: item.test.specimen,
        allowsCatalogFallback: false,
        missingMembers,
        snapshotNeedsSave: canExpand && panelParameters.some((p: any) => !savedParams.some(saved => saved.parameterId === p.id)),
        parameters: params
      };
    });

    let defaultPanelInterpretation = '';
    const defaultPanelNotesByItemId = new Map<string, string>();
    if (!caseRecord.clinicalResult?.isAuthorized && parsedPrintSettings?.orderedPanels) {
      const panelEntries = Object.entries(parsedPrintSettings.orderedPanels)
        .filter(([, p]: [string, any]) => typeof p?.panelId === 'string' && p.panelId.length > 0);
      const panelIds = panelEntries.map(([, p]: [string, any]) => p.panelId as string);
      if (panelIds.length > 0) {
        const panelRows = await prisma.testPanel.findMany({
          where: { id: { in: [...new Set(panelIds)] } },
          select: { id: true, subheadings: true },
        });
        const noteByPanelId = new Map<string, string>();
        for (const row of panelRows) {
          try {
            const meta = row.subheadings ? JSON.parse(row.subheadings) : {};
            if (typeof meta?.noteHtml === 'string' && meta.noteHtml.trim()) {
              noteByPanelId.set(row.id, meta.noteHtml.trim());
            }
          } catch {}
        }
        const notes: string[] = [];
        for (const [caseItemId, panelObj] of panelEntries as Array<[string, any]>) {
          const note = noteByPanelId.get(panelObj.panelId);
          if (note) {
            defaultPanelNotesByItemId.set(caseItemId, note);
            notes.push(note);
          }
        }
        if (!caseRecord.clinicalResult?.interpretation) {
          defaultPanelInterpretation = notes.join('<br/>');
        }
      }
    }

    const categories = await prisma.testCategory.findMany({
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
      select: { name: true, department: true, displayOrder: true },
    });
    const categoryOrderMap = new Map<string, number>();
    categories.forEach((cat, idx) => {
      const orderVal = cat.displayOrder > 0 ? cat.displayOrder : idx + 1;
      const n1 = String(cat.name || '').trim().toLowerCase();
      const n2 = String(cat.department || '').trim().toLowerCase();
      if (n1 && !categoryOrderMap.has(n1)) categoryOrderMap.set(n1, orderVal);
      if (n2 && !categoryOrderMap.has(n2)) categoryOrderMap.set(n2, orderVal);
    });

    const allInterpRows = !caseRecord.clinicalResult?.isAuthorized
      ? await prisma.clinicalInterpretation.findMany({
          select: { testCode: true, title: true, content: true },
        })
      : [];
    const interpByNormTitle = new Map<string, string>();
    for (const row of allInterpRows) {
      const key = String(row.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (key && row.content && !interpByNormTitle.has(key)) {
        interpByNormTitle.set(key, row.content.trim());
      }
    }

    const enrichedStructuredTests = structuredTests
      .map((t: any, originalIndex: number) => {
        const panelNote = defaultPanelNotesByItemId.get(t.testId) || '';
        const normName = String(t.testName || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const fallbackNote = panelNote || interpByNormTitle.get(normName) || '';
        return {
          ...t,
          defaultInterpretation: fallbackNote,
          _originalIndex: originalIndex,
        };
      })
      .sort((a: any, b: any) => {
        const orderA = categoryOrderMap.get(String(a.department || '').trim().toLowerCase()) ?? 9999;
        const orderB = categoryOrderMap.get(String(b.department || '').trim().toLowerCase()) ?? 9999;
        if (orderA !== orderB) return orderA - orderB;
        return a._originalIndex - b._originalIndex;
      })
      .map(({ _originalIndex, ...rest }: any) => rest);

    return {
      case: {
        id: caseRecord.id,
        billNumber: caseRecord.billNumber,
        dailyCode: caseRecord.dailyCode,
        uhid: caseRecord.uhid,
        registeredAt: caseRecord.createdAt,
        collectedAt: caseRecord.collectedAt,
        receivedAt: caseRecord.receivedAt,
        reportedAt: caseRecord.reportedAt,
        reportStatus: caseRecord.reportStatus,
        isAuthorized: caseRecord.clinicalResult?.isAuthorized || false,
        authorizedBy: caseRecord.clinicalResult?.authorizedBy,
        authorizedAt: caseRecord.clinicalResult?.authorizedAt,
        resultUpdatedAt: caseRecord.clinicalResult?.updatedAt || null,
        interpretation: caseRecord.clinicalResult?.interpretation || defaultPanelInterpretation || '',
        printSettings: parsedPrintSettings
      },
      printSettings: parsedPrintSettings,
      patient: {
        id: caseRecord.patient.id,
        updatedAt: caseRecord.patient.updatedAt,
        uhid: caseRecord.patient.uhid,
        fullName: [worksheetPatient.prefix, worksheetPatient.fullName].filter(Boolean).join(' '),
        age: worksheetPatient.age ?? patientAge,
        ageUnit: worksheetPatient.ageUnit || 'Years',
        ageYears: worksheetPatient.ageYears,
        ageMonths: worksheetPatient.ageMonths,
        ageDays: worksheetPatient.ageDays,
        gender: worksheetPatient.gender || ''
      },
      doctor: authorizedDemographics?.doctorName || caseRecord.doctor.name,
      tests: enrichedStructuredTests
    };
  }

  static async getAdjacentCases(caseId: string) {
    const current = await prisma.case.findUnique({ where: { id: caseId }, select: { id: true, createdAt: true, branchId: true, modality: true } });
    if (!current) throw new NotFoundError('Case not found');
    const common = { branchId: current.branchId, modality: current.modality, reportStatus: { not: 'Cancelled' } };
    const select = { id: true, billNumber: true, dailyCode: true };
    const [newer, older] = await Promise.all([
      prisma.case.findFirst({ where: { ...common, OR: [{ createdAt: { gt: current.createdAt } }, { createdAt: current.createdAt, id: { gt: current.id } }] }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select }),
      prisma.case.findFirst({ where: { ...common, OR: [{ createdAt: { lt: current.createdAt } }, { createdAt: current.createdAt, id: { lt: current.id } }] }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select }),
    ]);
    return { newer, older };
  }

  static async getCaseContext(caseId: string) {
    const current = await prisma.case.findUnique({ where: { id: caseId }, select: { id: true, patientId: true, branchId: true, createdAt: true } });
    if (!current) throw new NotFoundError('Case not found');
    const [priorReports, activities] = await Promise.all([
      prisma.case.findMany({
        where: { patientId: current.patientId, branchId: current.branchId, id: { not: current.id }, createdAt: { lt: current.createdAt }, reportStatus: 'Signed Off', clinicalResult: { is: { isAuthorized: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 20,
        select: { id: true, billNumber: true, createdAt: true, items: { select: { testName: true } } },
      }),
      prisma.auditLog.findMany({
        where: { entityType: 'Case', entityId: current.id, action: { in: ['CASE_CREATED', 'RESULTS_SAVED', 'RESULTS_FINALIZED', 'RESULTS_AUTHORIZED', 'REPORT_TIMESTAMPS_UPDATED', 'SNAPSHOT_MEMBERS_REFRESHED', 'SNAPSHOT_REFERENCE_UPDATED', 'RESULT_UNIT_REVIEWED'] } },
        orderBy: [{ timestamp: 'desc' }, { id: 'desc' }], take: 100,
        select: { id: true, action: true, timestamp: true, actorName: true },
      }),
    ]);
    return { priorReports, activities };
  }

  private static async assertWithinModificationWindow(registeredAt: Date | string) {
    const setting = await prisma.clinicSetting.findUnique({
      where: { id: 'clinic_default' },
      select: { reportModificationWindow: true }
    });
    const windowStr = setting?.reportModificationWindow || '1 month';
    const windowDaysMap: Record<string, number> = {
      '3 days': 3,
      '1 week': 7,
      '15 days': 15,
      '1 month': 30,
      '3 months': 90,
      '1 year': 365,
      '3 years': 1095,
      '5 years': 1825,
    };
    const days = Math.min(1825, windowDaysMap[windowStr] ?? 30);
    const createdMs = new Date(registeredAt).getTime();
    if (!Number.isNaN(createdMs)) {
      const ageDays = (Date.now() - createdMs) / (1000 * 60 * 60 * 24);
      if (ageDays > days) {
        throw new BadRequestError(`Lab policy restricts modifying reports older than ${windowStr} (max 5 years).`);
      }
    }
  }

  static async saveResults(caseId: string, inputParameters: any[], interpretation?: string, printSettings?: any, actor?: { id: string; username: string }, timestamps?: unknown) {
    const timestampChanges: Partial<Record<'collectedAt' | 'receivedAt' | 'reportedAt', Date | null>> = {};
    if (timestamps !== undefined) {
      if (!timestamps || typeof timestamps !== 'object' || Array.isArray(timestamps)) throw new BadRequestError('Invalid report timestamps.');
      for (const [key, value] of Object.entries(timestamps)) {
        if (!['collectedAt', 'receivedAt', 'reportedAt'].includes(key)) throw new BadRequestError('Invalid report timestamp field.');
        if (value !== null && (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) || Number.isNaN(new Date(value).getTime()) || new Date(value).toISOString() !== value)) throw new BadRequestError(`Invalid ${key} timestamp.`);
        timestampChanges[key as keyof typeof timestampChanges] = value === null ? null : new Date(value as string);
      }
    }
    const worksheet = await this.getResultsWorksheet(caseId);
    const requestedOrder = printSettings?.parameterOrder;
    const { parameterOrder: _parameterOrder, ...otherPrintSettings } = printSettings || {};
    const effectivePrintSettings = printSettings === undefined ? worksheet.printSettings : { ...(worksheet.printSettings || {}), ...otherPrintSettings, orderedPanels: worksheet.printSettings?.orderedPanels, hasCustomParameterOrder: worksheet.printSettings?.hasCustomParameterOrder };
    const evaluationAge = patientAgeForEvaluation(worksheet.patient);

    if (worksheet.case.isAuthorized) {
      throw new BadRequestError('Cannot modify results for a report that has already been signed off by a pathologist.');
    }
    await this.assertWithinModificationWindow(worksheet.case.registeredAt);

    // Flatten all parameters from worksheet tests for dependency resolution
    const allWorksheetParams: any[] = [];
    worksheet.tests.forEach(test => {
      test.parameters.forEach((p: any) => {
        allWorksheetParams.push({ ...p, testId: test.testId, testName: test.testName });
      });
    });

    const codeCounts = new Map<string, number>();
    for (const param of allWorksheetParams) if (param.code) codeCounts.set(param.code, (codeCounts.get(param.code) || 0) + 1);
    for (const supplied of inputParameters) {
      if (!supplied.parameterId && supplied.code && (codeCounts.get(supplied.code) || 0) > 1) {
        throw new BadRequestError(`Result code ${supplied.code} is ambiguous; provide the parameter ID.`);
      }
      const known = supplied.parameterId ? allWorksheetParams.find(p => p.id === supplied.parameterId) : allWorksheetParams.find(p => p.code === supplied.code);
      if (known) {
        if (supplied.testId && supplied.testId !== known.testId && !worksheet.tests.some(test => test.testId === known.testId && test.testCode === supplied.testId)) throw new BadRequestError('Result parameter does not belong to the selected test.');
        continue;
      }
      const fallback = supplied.testId && worksheet.tests.find(test => test.allowsCatalogFallback && (test.testId === supplied.testId || test.testCode === supplied.testId));
      if (!fallback || !supplied.parameterId || !supplied.name) throw new BadRequestError('Result parameter does not belong to a billed test.');
    }

    for (const param of allWorksheetParams) {
      if (!param.unitConflict) continue;
      const supplied = inputParameters.find(p => p.parameterId === param.id) || inputParameters.find(p => !p.parameterId && p.code === param.code);
      if (!supplied || (String(supplied.value ?? '').trim() !== '' && (supplied.unitConfirmed !== true || normalizedUnit(supplied.unit) !== normalizedUnit(param.unit)))) {
        throw new BadRequestError(`Review the saved unit for ${param.name}: the prior value used ${param.unitConflict.savedUnit || 'an unspecified unit'}, and the current unit is ${param.unitConflict.currentUnit || 'unspecified'}.`);
      }
    }

    // Calculated inputs are never trusted as prerequisites. Duplicate codes
    // cannot identify a unique result and must not feed another calculation.
    const formulaContext: Record<string, number> = {};
    for (const param of allWorksheetParams) {
      if ((param.isCalculated && param.formula) || !param.code || codeCounts.get(param.code) !== 1) continue;
      const supplied = inputParameters.find(p => p.parameterId === param.id) || inputParameters.find(p => !p.parameterId && p.code === param.code);
      const numericValue = parseNumericResult(supplied ? supplied.value : param.value);
      if (numericValue !== null) formulaContext[param.code] = numericValue;
    }

    // Topological sort of parameters to ensure formula dependencies are satisfied
    const sortedParams = ClinicalFormulaEngine.resolveEvaluationOrder(allWorksheetParams as any);

    // Evaluate parameters in topological dependency order
    const evaluatedParametersMap = new Map<string, any>();

    sortedParams.forEach((param: any) => {
      const userInput = inputParameters.find(p => p.parameterId === param.id) || inputParameters.find(p => !p.parameterId && p.code === param.code);
      let finalValue = userInput ? userInput.value : param.value;

      // Auto-calculate formula if applicable
      if (param.isCalculated && param.formula) {
        const calculated = ClinicalFormulaEngine.calculate(param.formula, formulaContext);
        finalValue = calculated ?? '';
        if (calculated !== null && codeCounts.get(param.code) === 1) formulaContext[param.code] = calculated;
      }

      // Delta check evaluation against 90-day history on save
      let deltaPercentage: number | null = null;
      let deltaAlert = false;
      const prevValue = param.previousValue;
      if (finalValue && prevValue) {
        const curNum = parseNumericResult(finalValue);
        const prevNum = parseNumericResult(prevValue);
        if (curNum !== null && prevNum !== null && prevNum > 0) {
          deltaPercentage = Math.round((Math.abs(curNum - prevNum) / prevNum) * 10000) / 100;
          if (deltaPercentage > 25) {
            deltaAlert = true;
          }
        }
      }

      const mappedRanges = (param.ranges || []).map((r: any) => {
        let displayRange = r.displayRange;
        let minAgeUnit = r.minAgeUnit;
        let maxAgeUnit = r.maxAgeUnit;
        let selectType = r.selectType;
        let referenceOnly = r.referenceOnly;
        let rawTextual = r.textualNormal;
        if (r.textualNormal && typeof r.textualNormal === 'string' && r.textualNormal.startsWith('{')) {
          try {
            const meta = JSON.parse(r.textualNormal);
            displayRange = meta.displayRange || displayRange;
            minAgeUnit = meta.minAgeUnit || minAgeUnit;
            maxAgeUnit = meta.maxAgeUnit || maxAgeUnit;
            selectType = meta.selectType || selectType;
            referenceOnly = meta.referenceOnly === true;
            rawTextual = meta.textualNormal || rawTextual;
          } catch {}
        }
        return {
          minAge: r.minAge,
          minAgeUnit,
          maxAge: r.maxAge,
          maxAgeUnit,
          gender: r.gender,
          lowerBound: r.lowerBound,
          upperBound: r.upperBound,
          lowerOperator: r.lowerOperator, upperOperator: r.upperOperator, clinicalContext: r.clinicalContext,
          displayRange,
          criticalLow: r.panicLower ?? r.criticalLow ?? undefined,
          criticalHigh: r.panicUpper ?? r.criticalHigh ?? undefined,
          textualNormal: rawTextual || undefined,
          selectType, referenceOnly
        };
      });

      const evalResult = BiologicalRangeEvaluator.evaluate(
        finalValue,
        mappedRanges,
        evaluationAge.age,
        worksheet.patient.gender,
        evaluationAge.unit,
        ['pregnant', 'non_pregnant'].includes(effectivePrintSettings?.pregnancyContext) ? effectivePrintSettings.pregnancyContext : undefined
      );

      evaluatedParametersMap.set(param.id, {
        parameterId: param.id,
        testId: param.testId,
        testName: param.testName,
        groupBy: param.groupBy || '',
        isSubtest: Boolean(param.groupBy),
        code: param.code,
        name: param.name,
        unit: param.unit,
        unitReview: param.unitConflict ? { previousUnit: param.unitConflict.savedUnit, currentUnit: param.unit, reviewedBy: actor?.username || null, reviewedAt: new Date().toISOString(), action: String(finalValue ?? '').trim() === '' ? 'cleared' : 'confirmed' } : param.unitReview || null,
        method: param.method,
        value: finalValue,
        previousValue: prevValue || null,
        previousDate: param.previousDate || null,
        deltaPercentage,
        deltaAlert,
        deltaWarning: deltaAlert ? `Delta alert: ${deltaPercentage}% variance from previous result within 90 days. Please verify specimen integrity.` : null,
        flag: evalResult.flag,
        referenceInterval: evalResult.referenceIntervalText,
        displayRange: evalResult.referenceIntervalText,
        isIncluded: userInput?.isIncluded === undefined ? param.isIncluded !== false : userInput.isIncluded,
        remark: userInput?.remark === undefined ? (param.remark || '') : userInput.remark,
        isAbnormal: evalResult.isAbnormal,
        isPanicCritical: evalResult.isPanicCritical
      });
    });

    // Reconstruct evaluatedParameters in presentation order (grouped by tests)
    const evaluatedParameters: any[] = [];
    const seenKeys = new Set<string>();
    worksheet.tests.forEach(test => {
      test.parameters.forEach((p: any) => {
        const evaluated = evaluatedParametersMap.get(p.id);
        if (evaluated) {
          evaluatedParameters.push(evaluated);
          seenKeys.add(p.id);
          if (p.code) seenKeys.add(p.code);
          if (p.name) seenKeys.add(p.name);
        }
      });
    });

    // Preserve catalog-only / client-resolved parameters that are not in InvestigationParameter table
    inputParameters.forEach((p: any) => {
      const keyId = p.parameterId || p.code || p.name;
      if (keyId && seenKeys.has(keyId)) {
        return;
      }
      const billedTest = worksheet.tests.find(test => test.allowsCatalogFallback && (test.testId === p.testId || test.testCode === p.testId));
      if (!billedTest) throw new BadRequestError('Result parameter does not belong to a billed test.');
      evaluatedParameters.push({
        parameterId: p.parameterId || p.code || p.name,
        code: p.code || p.name,
        name: p.name || p.code,
        unit: p.unit || '',
        method: p.method || '',
        value: p.value ?? '',
        // Catalog-only input has no server-verified demographic reference.
        flag: 'UNSPECIFIED',
        referenceInterval: 'Not specified',
        displayRange: 'Not specified',
        testId: billedTest.testId,
        testName: billedTest.testName,
        isIncluded: p.isIncluded !== false,
        isSubtest: Boolean(p.isSubtest),
        isCalculated: Boolean(p.isCalculated),
        remark: p.remark || '',
        groupBy: p.groupBy || '',
        isAbnormal: false
      });
    });

    if (requestedOrder !== undefined) {
      if (!requestedOrder || typeof requestedOrder !== 'object' || Array.isArray(requestedOrder)) throw new BadRequestError('Invalid parameter order.');
      for (const [testId, order] of Object.entries(requestedOrder)) {
        if (!worksheet.tests.some(test => test.testId === testId) || !Array.isArray(order) || order.some(id => typeof id !== 'string')) throw new BadRequestError('Invalid test parameter order.');
        const positions = evaluatedParameters.map((parameter, index) => parameter.testId === testId ? index : -1).filter(index => index >= 0);
        const rows = positions.map(index => evaluatedParameters[index]);
        const byId = new Map(rows.map(row => [row.parameterId, row]));
        if (byId.size !== rows.length || order.length !== rows.length || new Set(order).size !== order.length || order.some(id => !byId.has(id))) throw new BadRequestError('Parameter order must contain every result in the test exactly once.');
        const orderedRows = order.map(id => byId.get(id)!);
        const finishedGroups = new Set<string>();
        let previousGroup = '';
        for (const row of orderedRows) {
          const group = row.groupBy || '';
          if (group !== previousGroup) {
            if (previousGroup) finishedGroups.add(previousGroup);
            if (group && finishedGroups.has(group)) throw new BadRequestError('Nested parameters must remain together.');
            previousGroup = group;
          }
        }
        positions.forEach((position, index) => { evaluatedParameters[position] = orderedRows[index]; });
        effectivePrintSettings.hasCustomParameterOrder = { ...(effectivePrintSettings.hasCustomParameterOrder || {}), [testId]: true };
      }
    }

    const serializedPrintSettings = printSettings !== undefined ? JSON.stringify(effectivePrintSettings) : undefined;

    // Update ClinicalResult and Case status
    await prisma.$transaction(async (tx) => {
      const existing = await tx.clinicalResult.findUnique({ where: { caseId }, select: { id: true } });
      if (existing) {
        const changed = await tx.clinicalResult.updateMany({ where: { caseId, isAuthorized: false, ...(worksheet.case.resultUpdatedAt ? { updatedAt: worksheet.case.resultUpdatedAt } : {}) }, data: {
          parameterValues: JSON.stringify(evaluatedParameters),
          ...(interpretation !== undefined ? { interpretation: interpretation || null } : {}),
          ...(serializedPrintSettings !== undefined ? { printSettings: serializedPrintSettings } : {})
        } });
        if (changed.count !== 1) throw new BadRequestError('Cannot modify an authorized report.');
      } else {
        await tx.clinicalResult.create({ data: {
          caseId,
          parameterValues: JSON.stringify(evaluatedParameters),
          interpretation: interpretation || null,
          ...(serializedPrintSettings !== undefined ? { printSettings: serializedPrintSettings } : {})
        } });
      }

      const updatedCase = await tx.case.updateMany({
        where: { id: caseId, reportStatus: { notIn: ['Signed Off', 'Cancelled'] } },
        data: {
          reportStatus: 'Results Entered',
          ...timestampChanges
        }
      });
      if (updatedCase.count !== 1) throw new BadRequestError('Cannot save results for a signed off or cancelled case.');
      if (actor) {
        await tx.auditLog.create({ data: { action: 'RESULTS_SAVED', entityType: 'Case', entityId: caseId, actorId: actor.id, actorName: actor.username } });
        if (Object.keys(timestampChanges).length) await tx.auditLog.create({ data: { action: 'REPORT_TIMESTAMPS_UPDATED', entityType: 'Case', entityId: caseId, actorId: actor.id, actorName: actor.username, changes: JSON.stringify(timestampChanges) } });
        const reviews = allWorksheetParams.filter(p => p.unitConflict).map(p => ({ parameterId: p.id, parameter: p.name, previousUnit: p.unitConflict.savedUnit, currentUnit: p.unit }));
        if (reviews.length) await tx.auditLog.create({ data: { action: 'RESULT_UNIT_REVIEWED', entityType: 'Case', entityId: caseId, actorId: actor.id, actorName: actor.username, changes: JSON.stringify({ reviews }) } });
      }
    });

    return {
      success: true,
      parameters: evaluatedParameters
    };
  }

  static async markFinal(caseId: string, actor?: { id: string; username: string }) {
    const worksheet = await this.getResultsWorksheet(caseId);
    await this.assertWithinModificationWindow(worksheet.case.registeredAt);
    if (worksheet.tests.some(test => test.missingMembers.length)) throw new BadRequestError('Panel or package members are missing parameter definitions; configure them and refresh the bill before finalizing.');
    if (worksheet.tests.some(test => test.snapshotNeedsSave)) throw new BadRequestError('Save the refreshed panel or package results before finalizing.');
    if (worksheet.tests.some(test => test.parameters.some((p: any) => p.unitConflict))) throw new BadRequestError('Review and save changed result units before finalizing.');
    if (worksheet.tests.some(test => test.parameters.some((p: any) => p.interpretationStale))) throw new BadRequestError('Patient information or reference ranges changed. Review and save results again before finalizing.');
    await prisma.$transaction(async tx => {
      const changed = await tx.case.updateMany({
        where: { id: caseId, reportStatus: { notIn: ['Signed Off', 'Cancelled'] }, clinicalResult: { is: { isAuthorized: false, ...(worksheet.case.resultUpdatedAt ? { updatedAt: worksheet.case.resultUpdatedAt } : {}) } } },
        data: { reportStatus: 'Finalized' }
      });
      if (changed.count !== 1) throw new BadRequestError('A saved, unsigned report is required to mark this case final.');
      if (actor) await tx.auditLog.create({ data: { action: 'RESULTS_FINALIZED', entityType: 'Case', entityId: caseId, actorId: actor.id, actorName: actor.username } });
    });
    return { reportStatus: 'Finalized' };
  }

  static async authorizeReport(caseId: string, authorizedBy: string, actorId: string, pathologistNotes?: string) {
    const caseRecord = await prisma.case.findUnique({
      where: { id: caseId },
      include: {
        clinicalResult: true,
        patient: true,
        doctor: true
      }
    });

    if (!caseRecord) throw new NotFoundError('Case not found');
    await this.assertWithinModificationWindow(caseRecord.createdAt);

    if (!caseRecord.clinicalResult || caseRecord.clinicalResult.isAuthorized || caseRecord.reportStatus === 'Cancelled') {
      throw new BadRequestError('A saved, unsigned report is required for sign-off.');
    }

    const worksheet = await this.getResultsWorksheet(caseId);
    if (worksheet.tests.some(test => test.missingMembers.length)) throw new BadRequestError('Panel or package members are missing parameter definitions; configure them and refresh the bill before signing off.');
    if (worksheet.tests.some(test => test.snapshotNeedsSave)) throw new BadRequestError('Save the refreshed panel or package results before signing off.');
    if (worksheet.tests.some(test => test.parameters.some((p: any) => p.unitConflict))) throw new BadRequestError('Review and save changed result units before signing off.');
    if (worksheet.tests.some(test => test.parameters.some((p: any) => p.interpretationStale))) throw new BadRequestError('Patient information or reference ranges changed. Review and save results again before signing off.');
    if (caseRecord.patient.updatedAt.getTime() !== worksheet.patient.updatedAt.getTime()) throw new BadRequestError('Patient information changed. Reload and review the report before signing off.');

    const qrVerificationId = `QR-${randomUUID()}`;
    let signoffPrintSettings: Record<string, any> = {};
    try {
      const parsed = JSON.parse(caseRecord.clinicalResult.printSettings || '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) signoffPrintSettings = parsed;
    } catch { throw new BadRequestError('Report settings are invalid. Reload and save the report before signing off.'); }
    // Demographics on an authorized report must not change when the shared
    // patient or doctor record is edited for a later visit.
    signoffPrintSettings.authorizedDemographics = {
      patient: {
        prefix: caseRecord.patient.prefix, fullName: caseRecord.patient.fullName,
        age: caseRecord.patient.age, ageYears: caseRecord.patient.ageYears,
        ageMonths: caseRecord.patient.ageMonths, ageDays: caseRecord.patient.ageDays,
        ageUnit: caseRecord.patient.ageUnit, gender: caseRecord.patient.gender,
      },
      doctorName: caseRecord.doctor.name,
    };

    // Check for critical panic values
    let hasCriticalPanic = false;
    let panicDetails: string[] = [];
    if (caseRecord.clinicalResult?.parameterValues) {
      try {
        const params = JSON.parse(caseRecord.clinicalResult.parameterValues);
        params.forEach((p: any) => {
          if (p.isPanicCritical || p.flag === 'CRITICAL_LOW' || p.flag === 'CRITICAL_HIGH') {
            hasCriticalPanic = true;
            panicDetails.push(`${p.name} = ${p.value} ${p.unit || ''}`);
          }
        });
      } catch {}
    }

    await prisma.$transaction(async (tx) => {
      // Hold the patient row until sign-off commits, so a concurrent demographic
      // edit cannot invalidate the evaluation or the captured report snapshot.
      const patients = await tx.$queryRaw<Array<{ updatedAt: Date }>>`SELECT "updatedAt" FROM "Patient" WHERE "id" = ${caseRecord.patientId} FOR UPDATE`;
      if (!patients[0] || patients[0].updatedAt.getTime() !== worksheet.patient.updatedAt.getTime()) throw new BadRequestError('Patient information changed. Reload and review the report before signing off.');
      const authorized = await tx.clinicalResult.updateMany({
        where: {
          caseId, isAuthorized: false, updatedAt: caseRecord.clinicalResult!.updatedAt,
          parameterValues: caseRecord.clinicalResult!.parameterValues,
          interpretation: caseRecord.clinicalResult!.interpretation,
          printSettings: caseRecord.clinicalResult!.printSettings,
        },
        data: {
          isAuthorized: true,
          authorizedBy,
          authorizedAt: new Date(),
          pathologistNotes: pathologistNotes || null,
          qrVerificationId,
          printSettings: JSON.stringify(signoffPrintSettings),
        }
      });
      if (authorized.count !== 1) throw new BadRequestError('Report changed or was authorized by another user. Reload it before signing off.');

      const updatedCase = await tx.case.updateMany({
        where: { id: caseId, reportStatus: { notIn: ['Cancelled', 'Signed Off'] } },
        data: {
          reportStatus: 'Signed Off',
          reportedAt: caseRecord.reportedAt || new Date(),
          signedOffBy: authorizedBy
        }
      });
      if (updatedCase.count !== 1) throw new BadRequestError('Case cannot be signed off in its current state.');

      await tx.auditLog.create({ data: { action: 'RESULTS_AUTHORIZED', entityType: 'Case', entityId: caseId, actorId, actorName: authorizedBy, changes: JSON.stringify({ reportVersion: caseRecord.clinicalResult!.updatedAt.toISOString(), hasCriticalPanic }) } });

      // Record the critical alert; these records do not represent provider delivery.
      if (hasCriticalPanic) {
          await tx.auditLog.create({
            data: {
              action: 'CRITICAL_PANIC_ALERT',
              entityType: 'Case',
              entityId: caseId,
              actorId,
              actorName: authorizedBy,
              changes: JSON.stringify({
                alert: `STAT CRITICAL VALUE ALERT for patient ${caseRecord.patient.fullName}: ${panicDetails.join(', ')}`,
                doctorToNotify: caseRecord.doctor.name,
                doctorMobile: caseRecord.doctor.mobile
              })
            }
          });
        const alertMessage = `STAT CRITICAL PANIC ALERT: Patient ${caseRecord.patient.fullName} (UHID: ${caseRecord.uhid}, Bill: ${caseRecord.billNumber}) has critical panic values: ${panicDetails.join(', ')}. Please review immediately. Authorized by: ${authorizedBy}.`;

        if (caseRecord.doctor.mobile) {
          // No SMS/WhatsApp provider is invoked in this transaction.
          await tx.notificationLog.create({
            data: {
              channel: 'SMS',
              recipient: caseRecord.doctor.mobile,
              subject: 'STAT Panic Range Alert',
              content: alertMessage,
              status: 'FAILED',
              metadata: JSON.stringify({ caseId, patientId: caseRecord.patientId, doctorId: caseRecord.doctorId, panicDetails, reason: 'Provider dispatch not configured' })
            }
          });

          await tx.notificationLog.create({
            data: {
              channel: 'WHATSAPP',
              recipient: caseRecord.doctor.mobile,
              subject: 'STAT Panic Range Alert',
              content: alertMessage,
              status: 'FAILED',
              metadata: JSON.stringify({ caseId, patientId: caseRecord.patientId, doctorId: caseRecord.doctorId, panicDetails, reason: 'Provider dispatch not configured' })
            }
          });
        }
      }
    });

    return {
      success: true,
      message: `Report successfully authorized and digitally signed off by ${authorizedBy}`,
      authorizedAt: new Date(),
      qrVerificationId,
      hasCriticalPanic,
      panicAlertDispatched: null,
      panicAlertStatus: hasCriticalPanic ? 'NOT_SENT' : null
    };
  }

  static async getNablReport(caseId: string) {
    const [caseRecord, clinic, signature] = await Promise.all([
      prisma.case.findUnique({
        where: { id: caseId },
        include: {
          patient: true,
          doctor: true,
          items: true,
          clinicalResult: true
        }
      }),
      prisma.clinicSetting.findUnique({ where: { id: 'clinic_default' }, select: { clinicName: true, tagline: true, address: true, addressLine2: true, city: true, stateName: true, postalCode: true, phone: true, email: true, registrationNo: true, nablAccreditationNo: true } }),
      prisma.digitalSignature.findFirst({
        where: { modality: 'PATHOLOGY', isDefault: true }
      })
    ]);

    if (!caseRecord) throw new NotFoundError('Case not found');
    await this.assertWithinModificationWindow(caseRecord.createdAt);

    let parameters: any[] = [];
    if (caseRecord.clinicalResult?.parameterValues) {
      try {
        parameters = JSON.parse(caseRecord.clinicalResult.parameterValues);
      } catch {
        parameters = [];
      }
    }
    let printSettings: any = null;
    try { printSettings = caseRecord.clinicalResult?.printSettings ? JSON.parse(caseRecord.clinicalResult.printSettings) : null; } catch {}
    const snapshot = caseRecord.clinicalResult?.isAuthorized ? printSettings?.authorizedDemographics : null;
    const reportPatient = snapshot?.patient || caseRecord.patient;

    // There is no configured verification endpoint; never emit a third-party URL.
    const verifyUrl = null;
    const qrCodeDataUrl = null;

    return {
      clinic,
      case: {
        billNumber: caseRecord.billNumber,
        dailyCode: caseRecord.dailyCode,
        uhid: caseRecord.uhid,
        registeredAt: caseRecord.createdAt,
        collectedAt: caseRecord.collectedAt,
        receivedAt: caseRecord.receivedAt,
        reportedAt: caseRecord.reportedAt,
        reportStatus: caseRecord.reportStatus,
        modality: caseRecord.modality
      },
      patient: {
        uhid: caseRecord.patient.uhid,
        fullName: [reportPatient.prefix, reportPatient.fullName].filter(Boolean).join(' '),
        age: formatPatientAge(reportPatient),
        gender: reportPatient.gender,
        mobile: caseRecord.patient.mobile
      },
      referringDoctor: snapshot?.doctorName || caseRecord.doctor.name,
      investigations: caseRecord.items.map(i => ({
        testName: i.testName,
        department: i.department,
        specimen: i.specimen
      })),
      results: parameters,
      printSettings,
      interpretation: caseRecord.clinicalResult?.interpretation || null,
      pathologistNotes: caseRecord.clinicalResult?.pathologistNotes || null,
      isAuthorized: caseRecord.clinicalResult?.isAuthorized || false,
      authorizedBy: caseRecord.clinicalResult?.authorizedBy || null,
      authorizedAt: caseRecord.clinicalResult?.authorizedAt,
      qrVerificationId: caseRecord.clinicalResult?.qrVerificationId || null,
      qrVerificationUrl: verifyUrl,
      qrCodeDataUrl,
      signatureStamp: caseRecord.clinicalResult?.isAuthorized ? signature : null
    };
  }

  /**
   * Generates specimen barcode sticker data URI for vacutainer tube labeling
   */
  static async getSpecimenBarcode(caseId: string) {
    const caseRecord = await prisma.case.findUnique({
      where: { id: caseId },
      include: { patient: true, items: true }
    });

    if (!caseRecord) throw new NotFoundError('Case not found');
    await this.assertWithinModificationWindow(caseRecord.createdAt);

    const barcodeBase64 = await BarcodeService.generateBarcodeBase64(
      caseRecord.billNumber,
      `${caseRecord.uhid} | ${caseRecord.billNumber}`
    );

    return {
      caseId: caseRecord.id,
      billNumber: caseRecord.billNumber,
      dailyCode: caseRecord.dailyCode,
      uhid: caseRecord.uhid,
      patientName: caseRecord.patient.fullName,
      gender: caseRecord.patient.gender,
      age: caseRecord.patient.age || caseRecord.patient.ageYears,
      registeredAt: caseRecord.createdAt,
      barcodeBase64,
      tubes: caseRecord.items.map(item => ({
        testName: item.testName,
        department: item.department,
        specimen: item.specimen
      }))
    };
  }

  static async getInterpretations(query?: { search?: string; department?: string; testCode?: string }) {
    const where: any = {};
    if (query?.testCode) where.testCode = query.testCode;
    if (query?.department) where.department = query.department;
    if (query?.search && query.search.trim()) {
      where.OR = [
        { title: { contains: query.search.trim() } },
        { content: { contains: query.search.trim() } },
        { testCode: { contains: query.search.trim() } }
      ];
    }
    return prisma.clinicalInterpretation.findMany({
      where,
      orderBy: { title: 'asc' }
    });
  }

  static async createInterpretation(data: {
    title: string;
    testCode: string;
    department: string;
    content: string;
  }) {
    if (!data.title || !data.testCode || !data.content) {
      throw new BadRequestError('Title, testCode, and content are required for clinical interpretation template');
    }

    return prisma.clinicalInterpretation.create({
      data: {
        title: data.title,
        testCode: data.testCode,
        department: data.department || 'Biochemistry',
        content: data.content
      }
    });
  }

  static async updateInterpretation(id: string, data: any) {
    const existing = await prisma.clinicalInterpretation.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Clinical interpretation template not found');

    return prisma.clinicalInterpretation.update({
      where: { id },
      data
    });
  }

  static async deleteInterpretation(id: string) {
    const existing = await prisma.clinicalInterpretation.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Clinical interpretation template not found');

    return prisma.clinicalInterpretation.delete({ where: { id } });
  }

  static async getTestCounts(query?: { startDate?: string; endDate?: string }) {
    const where: any = {};
    if (query?.startDate || query?.endDate) {
      where.createdAt = {};
      if (query.startDate) where.createdAt.gte = new Date(query.startDate);
      if (query.endDate) {
        const end = new Date(query.endDate);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    const items = await prisma.caseItem.findMany({
      where,
      select: {
        testCode: true,
        testName: true,
        department: true,
        rate: true
      }
    });

    const countsMap = new Map<string, { code: string; name: string; department: string; count: number; revenue: number }>();
    for (const item of items) {
      if (!countsMap.has(item.testCode)) {
        countsMap.set(item.testCode, {
          code: item.testCode,
          name: item.testName,
          department: item.department,
          count: 1,
          revenue: Number(item.rate || 0)
        });
      } else {
        const current = countsMap.get(item.testCode)!;
        current.count++;
        current.revenue += Number(item.rate || 0);
      }
    }

    return Array.from(countsMap.values()).sort((a, b) => b.count - a.count);
  }

  static async emailReport(caseId: string, customEmail?: string) {
    const caseRecord = await prisma.case.findUnique({
      where: { id: caseId },
      include: { patient: true, items: true, clinicalResult: true }
    });

    if (!caseRecord) throw new NotFoundError('Case not found');
    await this.assertWithinModificationWindow(caseRecord.createdAt);
    const recipient = customEmail || caseRecord.patient.email;
    if (!recipient) throw new BadRequestError('No recipient email available for patient');
    if (!caseRecord.clinicalResult?.isAuthorized) throw new BadRequestError('Only authorized reports can be emailed.');
    const report = await this.getNablReport(caseId);
    const pdf = await createReportPdf(report);
    await EmailService.sendReportAttachment(recipient, 'lab-report.pdf', pdf);
    return { success: true, message: 'Report accepted by the mail server', recipient };
  }
}

