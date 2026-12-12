import { prisma } from '../../core/database/prisma.client.js';
import { NotFoundError, BadRequestError } from '../../core/errors/AppError.js';
import { PatientService } from '../patients/patient.service.js';
import { amountInWords } from '../../shared/financial/currencyInWords.js';
import { AuthUserPayload } from '../../core/middleware/authenticate.js';
import { parsePanelMemberReferences, resolvePanelMembers } from './panelMembership.js';
import { randomUUID } from 'node:crypto';

export class CaseService {
  static async updatePrintedStatus(caseId: string, isPrinted: boolean) {
    const record = await prisma.case.findUnique({ where: { id: caseId } });
    if (!record) throw new NotFoundError('Case not found');
    return prisma.case.update({
      where: { id: caseId },
      data: { isPrinted, printedAt: isPrinted ? new Date() : null },
    });
  }

  /**
   * Generates sequence Bill Number: e.g. BL-2026-0002
   */
  static async generateBillNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const count = await prisma.case.count();
    const sequence = String(count + 1).padStart(4, '0');
    return `BL-${year}-${sequence}`;
  }

  /**
   * Generates sequence Receipt Number: e.g. REC-2026-0002
   */
  static async generateReceiptNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const count = await prisma.paymentTransaction.count();
    const sequence = String(count + 1).padStart(4, '0');
    return `REC-${year}-${sequence}`;
  }

  /**
   * Generates Daily Sequential Code (L1, U1, X1, etc.) per modality per day
   */
  static async generateDailyCode(modality: string): Promise<string> {
    // Use IST (UTC+05:30) day boundaries so daily DCN resets at Indian midnight
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const nowIst = new Date(Date.now() + istOffsetMs);
    const startOfDay = new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate(), 0, 0, 0, 0) - istOffsetMs);
    const endOfDay = new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate(), 23, 59, 59, 999) - istOffsetMs);

    let prefix = 'L';
    const modUpper = (modality || '').toUpperCase();
    if (modUpper.includes('USG') || modUpper.includes('ULTRASOUND')) {
      prefix = 'U';
    } else if (modUpper.includes('XRAY') || modUpper.includes('X-RAY')) {
      prefix = 'X';
    } else if (modUpper.includes('CT')) {
      prefix = 'C';
    } else if (modUpper.includes('ECG')) {
      prefix = 'E';
    }

    const existing = await prisma.case.findMany({
      where: {
        createdAt: { gte: startOfDay, lte: endOfDay },
        dailyCode: { startsWith: prefix }
      },
      select: { dailyCode: true }
    });

    let maxNum = 0;
    const prefixRegex = new RegExp(`^${prefix}(\\d+)$`);
    for (const row of existing) {
      const m = row.dailyCode?.match(prefixRegex);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }

    return `${prefix}${maxNum + 1}`;
  }

  private static async buildCaseItems(investigations: any[], modality: string) {
    const testIds = investigations.map((i: any) => i.testId).filter(Boolean);
    const [tests, panels, packages] = await Promise.all([
      prisma.investigation.findMany({
        where: {
          isDeleted: false,
          isActiveInRatelist: true,
          OR: [
            { id: { in: testIds } },
            { code: { in: testIds } },
            { name: { in: testIds } }
          ]
        },
        include: { parameters: { include: { ranges: true } } }
      }),
      prisma.testPanel.findMany({
        where: {
          OR: [
            { id: { in: testIds } },
            { code: { in: testIds } },
            { name: { in: testIds } },
          ]
        }
      }),
      prisma.healthPackage.findMany({
        where: {
          isActive: true,
          isInRatelist: true,
          OR: [
            { id: { in: testIds } },
            { code: { in: testIds } },
            { name: { in: testIds } }
          ]
        }
      })
    ]);

    let grossAmount = 0;
    const caseItemsData: any[] = [];
    const orderedPanels: Record<string, { panelId?: string; packageId?: string; members: any[] }> = {};
    const selectedIdentities = new Set<string>();

    for (const selectedInfo of investigations) {
      const itemType = selectedInfo.itemType || 'test';
      const identifier = selectedInfo.testId;
      const matchedTest = itemType === 'test' ? (tests.find(t => t.id === identifier) || tests.find(t => t.code === identifier) || tests.find(t => t.name === identifier)) : undefined;
      if (matchedTest) {
        const key = `test:${matchedTest.id}`;
        if (selectedIdentities.has(key)) throw new BadRequestError(`${matchedTest.name} is already selected.`);
        selectedIdentities.add(key);
        const rate = modality === 'OUTSOURCE LAB' && matchedTest.b2bRate !== null
          ? matchedTest.b2bRate
          : matchedTest.rate;
        const discount = selectedInfo.discount || 0;
        if (discount > rate) throw new BadRequestError(`Item discount exceeds the price for ${matchedTest.name}.`);
        const netAmount = Math.max(0, rate - discount);
        grossAmount += rate;
        caseItemsData.push({
          testId: matchedTest.id,
          testCode: matchedTest.code,
          testName: matchedTest.name,
          department: matchedTest.department,
          specimen: matchedTest.specimen,
          rate,
          discount,
          netAmount,
          deliveryTime: new Date(Date.now() + matchedTest.tatHours * 60 * 60 * 1000)
        });
        continue;
      }

      const matchedPanel = itemType === 'panel' ? (panels.find(p => p.id === identifier) || panels.find(p => p.code === identifier) || panels.find(p => p.name === identifier)) : undefined;
      if (matchedPanel) {
        let members: any[] = [];
        try {
          const references = parsePanelMemberReferences(matchedPanel.testIds);
          if (references.length) {
            const candidates = await prisma.investigation.findMany({ where: { OR: [{ id: { in: references } }, { code: { in: references } }] }, include: { parameters: { include: { ranges: true }, orderBy: { sortOrder: 'asc' } } } });
            members = resolvePanelMembers(references, candidates).map(({ id, code, name, parameters }) => ({ id, code, name, parameters }));
          }
        } catch (error) {
          throw new BadRequestError(`Cannot bill panel ${matchedPanel.name}: ${error instanceof Error ? error.message : 'invalid membership'}`);
        }
        const key = `panel:${matchedPanel.id}`;
        if (selectedIdentities.has(key)) throw new BadRequestError(`${matchedPanel.name} is already selected.`);
        selectedIdentities.add(key);
        const rate = Number(matchedPanel.panelPrice);
        const discount = selectedInfo.discount || 0;
        if (discount > rate) throw new BadRequestError(`Item discount exceeds the price for ${matchedPanel.name}.`);
        const netAmount = Math.max(0, rate - discount);
        grossAmount += rate;
        const caseItemId = randomUUID();
        orderedPanels[caseItemId] = { panelId: matchedPanel.id, members };
        caseItemsData.push({
          id: caseItemId,
          testId: null,
          testCode: matchedPanel.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 24),
          testName: matchedPanel.name,
          department: matchedPanel.department || matchedPanel.category || 'Pathology',
          specimen: 'Blood / Panel',
          rate,
          discount,
          netAmount,
          deliveryTime: new Date(Date.now() + 6 * 60 * 60 * 1000)
        });
        continue;
      }

      const matchedPkg = itemType === 'package' ? (packages.find(pkg => pkg.id === identifier) || packages.find(pkg => pkg.code === identifier) || packages.find(pkg => pkg.name === identifier)) : undefined;
      if (matchedPkg) {
        let members: any[] = [];
        try {
          const refs = parsePanelMemberReferences(matchedPkg.testsIncluded);
          const panelRefs = parsePanelMemberReferences(matchedPkg.panelsIncluded || '[]');
          if (panelRefs.length) {
            const packagePanels = await prisma.testPanel.findMany({ where: { OR: [{ id: { in: panelRefs } }, { code: { in: panelRefs } }, { name: { in: panelRefs } }] } });
            const usedPanels = new Set<string>();
            for (const ref of panelRefs) {
              const matches = packagePanels.filter(panel => panel.id === ref || panel.code === ref || panel.name === ref);
              if (matches.length !== 1 || usedPanels.has(matches[0].id)) throw new Error(`Package panel identifier is missing, ambiguous or duplicated: ${ref}`);
              usedPanels.add(matches[0].id);
              refs.push(...parsePanelMemberReferences(matches[0].testIds));
            }
          }
          if (refs.length) {
            const candidates = await prisma.investigation.findMany({ where: { OR: [{ id: { in: refs } }, { code: { in: refs } }] }, include: { parameters: { include: { ranges: true }, orderBy: { sortOrder: 'asc' } } } });
            const seen = new Set<string>();
            for (const ref of refs) {
              const member = resolvePanelMembers([ref], candidates)[0];
              if (!seen.has(member.id)) { seen.add(member.id); members.push({ id: member.id, code: member.code, name: member.name, parameters: member.parameters }); }
            }
          }
        } catch (error) {
          throw new BadRequestError(`Cannot bill package ${matchedPkg.name}: ${error instanceof Error ? error.message : 'invalid membership'}`);
        }
        const key = `package:${matchedPkg.id}`;
        if (selectedIdentities.has(key)) throw new BadRequestError(`${matchedPkg.name} is already selected.`);
        selectedIdentities.add(key);
        const rate = Number(matchedPkg.packagePrice);
        const discount = selectedInfo.discount || 0;
        if (discount > rate) throw new BadRequestError(`Item discount exceeds the price for ${matchedPkg.name}.`);
        const netAmount = Math.max(0, rate - discount);
        grossAmount += rate;
        const caseItemId = randomUUID();
        orderedPanels[caseItemId] = { packageId: matchedPkg.id, members };
        caseItemsData.push({
          id: caseItemId,
          testId: null,
          testCode: matchedPkg.code,
          testName: matchedPkg.name,
          department: selectedInfo.department || 'Package',
          specimen: 'Multiple Specimens',
          rate,
          discount,
          netAmount,
          deliveryTime: new Date(Date.now() + 12 * 60 * 60 * 1000)
        });
        continue;
      }

      throw new BadRequestError(`The selected item "${selectedInfo.name || selectedInfo.testId}" is not available in the current test database`);
    }

    if (caseItemsData.length === 0) {
      throw new BadRequestError('No valid investigations found for the provided test IDs');
    }

    return { grossAmount, caseItemsData, orderedPanels, tests };
  }

  static async createCase(data: any, receivedBy: string = 'Front Desk', currentUser?: AuthUserPayload) {
    // 2. Fetch Investigations, Panels, and Packages to calculate gross and line items
    let { grossAmount, caseItemsData, orderedPanels, tests } = await this.buildCaseItems(data.investigations || [], data.modality || 'LAB');

    // 3. Resolve Doctor ID safely
    let doctorId = data.doctorId;
    if (doctorId === 'self' || doctorId === 'doc-self') {
      doctorId = 'doc-self';
    }
    const docExists = await prisma.doctor.findUnique({ where: { id: doctorId } });
    if (!docExists) {
      throw new BadRequestError('Selected referring doctor was not found.');
    }

    // 4. Calculate Overall Discounts
    grossAmount = Math.round(grossAmount * 100) / 100;
    const itemDiscount = Math.round(caseItemsData.reduce((sum, item) => sum + item.discount, 0) * 100) / 100;
    const afterItemDiscount = Math.round((grossAmount - itemDiscount) * 100) / 100;
    let overallDiscount = 0;
    if (data.discountType === 'percentage') {
      if (data.discountValue > 100) throw new BadRequestError('Percentage discount cannot exceed 100%.');
      overallDiscount = Math.round(afterItemDiscount * (data.discountValue || 0)) / 100;
    } else {
      overallDiscount = data.discountValue || 0;
    }
    if (overallDiscount > afterItemDiscount) throw new BadRequestError('Overall discount exceeds the remaining investigation amount.');
    const discountAmount = Math.round((itemDiscount + overallDiscount) * 100) / 100;

    // Role-based discount cap validation: Receptionist discount capped at 15%
    if (discountAmount > 0 && currentUser) {
      const discountPct = grossAmount > 0 ? (discountAmount / grossAmount) * 100 : 0;
      const isPrivileged = currentUser.role === 'SUPER_ADMIN' || currentUser.isOwner || currentUser.role === 'ADMIN';
      if (!isPrivileged && currentUser.role === 'RECEPTIONIST' && discountPct > 15) {
        throw new BadRequestError(`Receptionist discount cannot exceed 15% (attempted: ${discountPct.toFixed(1)}%). Supervisor approval required.`);
      }
    }

    // Discount reason defaults gracefully when omitted
    const resolvedDiscountReason = discountAmount > 0 ? (data.discountReason?.trim() || 'Centre Discount') : null;

    const collectionCharge = Math.max(0, Number(data.collectionCharge) || 0);
    const netPayable = Math.round(Math.max(0, grossAmount - discountAmount + collectionCharge) * 100) / 100;
    if ((data.paidAmount || 0) > netPayable) throw new BadRequestError('Amount received cannot exceed the amount payable.');
    const paidAmount = Math.max(0, data.paidAmount || 0);
    const balanceDue = Math.round(Math.max(0, netPayable - paidAmount) * 100) / 100;

    const noteParts: string[] = [];
    if (data.notes && String(data.notes).trim()) noteParts.push(String(data.notes).trim());
    if (data.sampleCollectedAt && String(data.sampleCollectedAt).trim()) noteParts.push(`Sample collected at: ${String(data.sampleCollectedAt).trim()}`);
    if (collectionCharge > 0) noteParts.push(`Collection charge: Rs. ${collectionCharge}`);
    const combinedNotes = noteParts.length > 0 ? noteParts.join(' | ') : null;

    // Explicit authorization required for outstanding dues
    if (balanceDue > 0 && !data.allowDue) {
      throw new BadRequestError('Outstanding due must be explicitly authorized. Set allowDue to true.');
    }

    let paymentStatus = 'Due';
    if (balanceDue === 0 && netPayable > 0) {
      paymentStatus = 'Paid';
    } else if (paidAmount > 0 && balanceDue > 0) {
      paymentStatus = 'Partial';
    } else if (netPayable === 0) {
      paymentStatus = 'Paid';
    }

    const [billNumber, dailyCode] = await Promise.all([
      this.generateBillNumber(),
      this.generateDailyCode(data.modality || 'LAB')
    ]);
    const parsedCollectionTime = data.collectionTime ? new Date(data.collectionTime) : null;
    const collectedAt = parsedCollectionTime && !Number.isNaN(parsedCollectionTime.getTime())
      ? parsedCollectionTime
      : null;

    // 5. Create Case, Items, and initial payment in transaction
    const newCase = await prisma.$transaction(async (tx) => {
      let patient;
      if (data.patient.id) {
        const existing = await tx.patient.findUnique({ where: { id: data.patient.id } });
        if (!existing) throw new NotFoundError('Selected patient ID not found');
        patient = await tx.patient.update({ where: { id: existing.id }, data: { totalVisits: { increment: 1 }, lastVisitDate: new Date() } });
      } else {
        patient = await PatientService.createPatient(data.patient, tx);
      }
      const createdCase = await tx.case.create({
        data: {
          billNumber,
          dailyCode,
          uhid: patient.uhid,
          patientId: patient.id,
          doctorId,
          agentId: data.agentId || null,
          branchId: data.branchId || 'main',
          modality: data.modality || 'LAB',
          isUrgent: Boolean(data.isUrgent),
          reportStatus: 'Registered',
          paymentStatus,
          sampleStatus: data.modality === 'LAB' ? 'Pending' : 'Collected',
          collectedAt,
          grossAmount,
          discountType: data.discountType || 'fixed',
          discountValue: data.discountValue || 0,
          discountAmount,
          discountReason: resolvedDiscountReason,
          netPayable,
          paidAmount,
          balanceDue,
          allowDue: Boolean(data.allowDue),
          paymentMode: data.paymentMode || 'Cash',
          notes: combinedNotes,
          items: {
            create: caseItemsData
          }
        },
        include: {
          items: true,
          patient: true,
          doctor: true
        }
      });

      // Record initial payment receipt if paidAmount > 0
      if (paidAmount > 0) {
        const receiptNumber = await this.generateReceiptNumber();
        await tx.paymentTransaction.create({
          data: {
            caseId: createdCase.id,
            receiptNumber,
            amount: paidAmount,
            mode: data.paymentMode || 'Cash',
            receivedBy,
            note: 'Initial billing settlement'
          }
        });
      }

      // Initialize empty ClinicalResult for Pathology
      if (data.modality === 'LAB') {
        const initialParameters: any[] = [];
        const billedTestIds = new Set(caseItemsData.map(item => item.testId).filter(Boolean));
        tests.filter(test => billedTestIds.has(test.id)).forEach(test => {
          test.parameters.forEach(param => {
            initialParameters.push({
              testId: test.id,
              testName: test.name,
              parameterId: param.id,
              code: param.code,
              name: param.name,
              unit: param.unit,
              formula: param.formula,
              isCalculated: param.isCalculated,
              groupBy: param.groupBy || '',
              isSubtest: Boolean(param.groupBy),
              value: '',
              flag: 'UNSPECIFIED',
              referenceInterval: '' // Selected from the patient's demographics when the worksheet is loaded.
            });
          });
        });

        await tx.clinicalResult.create({
          data: {
            caseId: createdCase.id,
            parameterValues: JSON.stringify(initialParameters),
            ...(Object.keys(orderedPanels).length ? { printSettings: JSON.stringify({ orderedPanels }) } : {})
          }
        });
      } else {
        // Initialize empty Radiology report
        await tx.radiologyReport.create({
          data: {
            caseId: createdCase.id,
            modality: data.modality,
            findings: JSON.stringify({}),
            impression: ''
          }
        });
      }

      return createdCase;
    }).catch((error: any) => {
      if (error?.code === 'P2003') throw new BadRequestError('The selected doctor or collection agent no longer exists. Reload and try again.');
      throw error;
    });

    return newCase;
  }

  static async listCases(query: {
    search?: string;
    modality?: string;
    paymentStatus?: string;
    reportStatus?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: any = {};

    if (query.modality && query.modality !== 'ALL' && query.modality !== 'undefined') {
      where.modality = query.modality;
    }
    if (query.paymentStatus && query.paymentStatus !== 'ALL' && query.paymentStatus !== 'undefined') {
      if (query.paymentStatus === 'OUTSTANDING') { where.balanceDue = { gt: 0 }; where.reportStatus = { not: 'Cancelled' }; }
      else where.paymentStatus = query.paymentStatus;
    }
    if (query.reportStatus && query.reportStatus !== 'ALL' && query.reportStatus !== 'undefined') {
      where.reportStatus = query.reportStatus;
    }

    if ((query.startDate && query.startDate !== 'undefined') || (query.endDate && query.endDate !== 'undefined')) {
      where.createdAt = {};
      if (query.startDate && query.startDate !== 'undefined') where.createdAt.gte = new Date(query.startDate);
      if (query.endDate && query.endDate !== 'undefined') {
        const end = new Date(query.endDate);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    if (query.search && query.search.trim() && query.search !== 'undefined') {
      const term = query.search.trim();
      where.OR = [
        { billNumber: { contains: term } },
        { dailyCode: { contains: term } },
        { uhid: { contains: term } },
        { patient: { fullName: { contains: term } } },
        { patient: { mobile: { contains: term } } }
      ];
    }

    const [total, cases] = await Promise.all([
      prisma.case.count({ where }),
      prisma.case.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          patient: true,
          doctor: true,
          items: true,
          payments: true
        }
      })
    ]);

    return {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      cases
    };
  }

  static async getCaseById(id: string) {
    const caseRecord = await prisma.case.findUnique({
      where: { id },
      include: {
        patient: true,
        doctor: true,
        agent: true,
        items: true,
        payments: { orderBy: { createdAt: 'desc' } },
        clinicalResult: true,
        radiologyStudy: true
      }
    });

    if (!caseRecord) throw new NotFoundError('Case not found');
    return caseRecord;
  }

  static async collectDue(caseId: string, amount: number, mode: string, receivedBy: string, note?: string, referenceNo?: string) {
    if (!amount || amount <= 0 || isNaN(amount)) {
      throw new BadRequestError('Payment amount must be greater than zero.');
    }

    const caseRecord = await prisma.case.findUnique({ where: { id: caseId } });
    if (!caseRecord) throw new NotFoundError('Case record not found');
    if (caseRecord.reportStatus === 'Cancelled') throw new BadRequestError('Cannot collect payment for a cancelled case.');

    if (caseRecord.balanceDue <= 0) {
      throw new BadRequestError('Case is already fully settled. No due balance remaining.');
    }

    if (amount > caseRecord.balanceDue) throw new BadRequestError('Payment exceeds the outstanding balance.');
    const payAmount = amount;
    const newPaidAmount = Math.round((caseRecord.paidAmount + payAmount) * 100) / 100;
    const newBalanceDue = Math.round(Math.max(0, caseRecord.balanceDue - payAmount) * 100) / 100;
    const newPaymentStatus = newBalanceDue === 0 ? 'Paid' : 'Partial';

    const receiptNumber = await this.generateReceiptNumber();

    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.case.updateMany({ where: { id: caseId, paidAmount: caseRecord.paidAmount, balanceDue: caseRecord.balanceDue, reportStatus: { not: 'Cancelled' } }, data: { paidAmount: newPaidAmount, balanceDue: newBalanceDue, paymentStatus: newPaymentStatus } });
      if (changed.count !== 1) throw new BadRequestError('The balance changed. Reload the bill before collecting payment.');
      await tx.paymentTransaction.create({
        data: {
          caseId,
          receiptNumber,
          amount: payAmount,
          mode,
          referenceNo: referenceNo?.trim() || null,
          receivedBy,
          note: note || 'Due balance collection'
        }
      });

      return tx.case.findUniqueOrThrow({
        where: { id: caseId },
        include: {
          patient: true,
          payments: { orderBy: { createdAt: 'desc' } }
        }
      });
    });

    return updated;
  }

  /**
   * Update case details, patient demographics, or referring doctor
   */
  static async updateCase(id: string, data: any, updatedBy: string) {
    const caseRecord = await prisma.case.findUnique({
      where: { id },
      include: { patient: true, doctor: true }
    });

    if (!caseRecord) {
      throw new NotFoundError('Case record not found');
    }

    if (caseRecord.reportStatus === 'Signed Off') {
      throw new BadRequestError('Cannot modify a case that has already been signed off');
    }

    return prisma.$transaction(async (tx) => {
      // 1. Update patient demographic details if provided
      if (data.patient) {
        const patient = data.patient;
        const hasAgeComponents = ['ageYears', 'ageMonths', 'ageDays'].some(key => patient[key] !== undefined);
        const replacingAge = patient.age !== undefined || patient.ageUnit !== undefined;
        const ageUnit = String(patient.ageUnit ?? caseRecord.patient.ageUnit ?? 'Years').toLowerCase();
        const age = Number(patient.age ?? caseRecord.patient.age);
        const maxAgeByUnit: Record<string, number> = { years: 130, months: 1560, days: 47450 };
        if (replacingAge && (!(ageUnit in maxAgeByUnit) || !Number.isInteger(age) || age < 0 || age > maxAgeByUnit[ageUnit])) throw new BadRequestError('Invalid patient age or age unit');
        for (const [key, max] of [['ageYears', 130], ['ageMonths', 11], ['ageDays', 31]] as const) {
          if (patient[key] !== undefined && (!Number.isInteger(patient[key]) || patient[key] < 0 || patient[key] > max)) throw new BadRequestError(`Invalid ${key}`);
        }
        const component = (key: 'ageYears' | 'ageMonths' | 'ageDays', unit: string) => {
          if (patient[key] !== undefined) return Number(patient[key]);
          if (hasAgeComponents) return undefined;
          return replacingAge ? (ageUnit.startsWith(unit) ? age : 0) : undefined;
        };
        await tx.patient.update({
          where: { id: caseRecord.patientId },
          data: {
            prefix: data.patient.prefix !== undefined ? data.patient.prefix : undefined,
            fullName: data.patient.fullName !== undefined ? data.patient.fullName : undefined,
            gender: data.patient.gender !== undefined ? data.patient.gender : undefined,
            age: data.patient.age !== undefined ? Number(data.patient.age) : undefined,
            ageYears: component('ageYears', 'year'),
            ageMonths: component('ageMonths', 'month'),
            ageDays: component('ageDays', 'day'),
            ageUnit: data.patient.ageUnit !== undefined ? data.patient.ageUnit : undefined,
            mobile: data.patient.mobile !== undefined ? data.patient.mobile : undefined,
            email: data.patient.email !== undefined ? data.patient.email : undefined,
            address: data.patient.address !== undefined ? data.patient.address : undefined,
            bloodGroup: data.patient.bloodGroup !== undefined ? data.patient.bloodGroup : undefined,
          }
        });
      }

      // 2. Doctor update if provided
      if (data.doctorId && data.doctorId !== caseRecord.doctorId) {
        const doctorExists = await tx.doctor.findUnique({ where: { id: data.doctorId } });
        if (!doctorExists) {
          throw new NotFoundError(`Doctor with ID ${data.doctorId} not found`);
        }
      }

      // 3. Update Investigations & Financial Totals if investigations provided
      let financialUpdate: Record<string, any> = {};
      if (Array.isArray(data.investigations) && data.investigations.length > 0) {
        const built = await this.buildCaseItems(data.investigations, data.modality || caseRecord.modality || 'LAB');
        const grossAmount = Math.round(built.grossAmount * 100) / 100;
        const itemDiscount = Math.round(built.caseItemsData.reduce((sum, item) => sum + item.discount, 0) * 100) / 100;
        const afterItemDiscount = Math.round((grossAmount - itemDiscount) * 100) / 100;
        let overallDiscount = 0;
        if (data.discountType === 'percentage') {
          if ((data.discountValue || 0) > 100) throw new BadRequestError('Percentage discount cannot exceed 100%.');
          overallDiscount = Math.round(afterItemDiscount * (data.discountValue || 0)) / 100;
        } else {
          overallDiscount = Number(data.discountValue) || 0;
        }
        if (overallDiscount > afterItemDiscount) throw new BadRequestError('Overall discount exceeds the remaining investigation amount.');
        const discountAmount = Math.round((itemDiscount + overallDiscount) * 100) / 100;
        const collectionCharge = Math.max(0, Number(data.collectionCharge) || 0);
        const netPayable = Math.round(Math.max(0, grossAmount - discountAmount + collectionCharge) * 100) / 100;
        const paidAmount = data.paidAmount !== undefined ? Math.max(0, Number(data.paidAmount) || 0) : caseRecord.paidAmount;
        if (paidAmount > netPayable) throw new BadRequestError('Amount received cannot exceed the amount payable.');
        const balanceDue = Math.round(Math.max(0, netPayable - paidAmount) * 100) / 100;
        let paymentStatus: 'Pending' | 'Partial' | 'Paid' = 'Pending';
        if (balanceDue === 0) paymentStatus = 'Paid';
        else if (paidAmount > 0) paymentStatus = 'Partial';

        await tx.caseItem.deleteMany({ where: { caseId: id } });
        for (const item of built.caseItemsData) {
          await tx.caseItem.create({ data: { ...item, caseId: id } });
        }

        if (Object.keys(built.orderedPanels).length > 0) {
          const existingRes = await tx.clinicalResult.findUnique({ where: { caseId: id } });
          let existingSettings: any = {};
          try { existingSettings = existingRes?.printSettings ? JSON.parse(existingRes.printSettings) : {}; } catch {}
          existingSettings.orderedPanels = built.orderedPanels;
          if (existingRes) {
            await tx.clinicalResult.update({ where: { caseId: id }, data: { printSettings: JSON.stringify(existingSettings) } });
          } else {
            await tx.clinicalResult.create({ data: { caseId: id, parameterValues: '[]', printSettings: JSON.stringify(existingSettings) } });
          }
        }

        financialUpdate = {
          grossAmount,
          discountAmount,
          discountReason: discountAmount > 0 ? (data.discountReason?.trim() || 'Centre Discount') : null,
          netPayable,
          paidAmount,
          balanceDue,
          paymentStatus,
        };
      }

      // 4. Update Case fields
      const updatedCase = await tx.case.update({
        where: { id },
        data: {
          doctorId: data.doctorId || undefined,
          agentId: data.agentId !== undefined ? data.agentId : undefined,
          isUrgent: data.isUrgent !== undefined ? Boolean(data.isUrgent) : undefined,
          notes: data.notes !== undefined ? data.notes : undefined,
          ...financialUpdate,
        },
        include: {
          patient: true,
          doctor: true,
          items: true,
          payments: true
        }
      });

      // 4. Audit Log
      const actorUser = await tx.user.findFirst({ where: { OR: [{ username: updatedBy }, { role: 'SUPER_ADMIN' }] } }) || await tx.user.findFirst();
      if (actorUser) {
        await tx.auditLog.create({
          data: {
            action: 'CASE_UPDATED',
            entityType: 'Case',
            entityId: id,
            actorId: actorUser.id,
            actorName: updatedBy,
            changes: JSON.stringify({
              updatedFields: Object.keys(data),
              billNumber: caseRecord.billNumber
            })
          }
        });
      }

      return updatedCase;
    });
  }

  /**
   * Update sample collection status (Pending -> Collected -> Rejected -> In Process)
   */
  static async updateSampleStatus(caseId: string, sampleStatus: string, rejectionReason?: string) {
    const caseRecord = await prisma.case.findUnique({ where: { id: caseId } });
    if (!caseRecord) throw new NotFoundError('Case not found');

    const validStatuses = ['Pending', 'Collected', 'Rejected', 'In Process'];
    if (!validStatuses.includes(sampleStatus)) {
      throw new BadRequestError(`Invalid sample status. Must be one of: ${validStatuses.join(', ')}`);
    }
    if (['Signed Off', 'Cancelled', 'Finalized'].includes(caseRecord.reportStatus)) throw new BadRequestError('Sample status cannot be changed after finalization or cancellation.');

    let reportStatus = caseRecord.reportStatus;
    if (sampleStatus === 'Collected' && caseRecord.reportStatus === 'Registered') {
      reportStatus = 'Sample Collected';
    } else if (sampleStatus === 'Rejected') {
      reportStatus = 'Sample Rejected';
    }

    const updated = await prisma.case.updateMany({
      where: { id: caseId, reportStatus: caseRecord.reportStatus },
      data: {
        sampleStatus,
        reportStatus,
        collectedAt: sampleStatus === 'Collected' ? new Date() : caseRecord.collectedAt,
        notes: rejectionReason
          ? `${caseRecord.notes || ''} | [Sample Rejected: ${rejectionReason}]`.trim()
          : caseRecord.notes
      }
    });
    if (updated.count !== 1) throw new BadRequestError('Case status changed. Reload before updating the sample.');
    return prisma.case.findUniqueOrThrow({ where: { id: caseId }, include: { patient: true, doctor: true } });
  }

  static async cancelCase(caseId: string, reason: string, cancelledBy: string, refundConfirmed = false, expectedRefundAmount?: number) {
    const caseRecord = await prisma.case.findUnique({ where: { id: caseId } });
    if (!caseRecord) throw new NotFoundError('Case not found');

    if (['Signed Off', 'Cancelled'].includes(caseRecord.reportStatus)) {
      throw new BadRequestError('A signed or already cancelled case cannot be cancelled.');
    }
    if (refundConfirmed && (caseRecord.paidAmount <= 0 || expectedRefundAmount !== caseRecord.paidAmount)) throw new BadRequestError('The refund amount has changed. Reload the bill before confirming.');

    return prisma.$transaction(async (tx) => {
      const changed = await tx.case.updateMany({
        where: { id: caseId, reportStatus: caseRecord.reportStatus, paidAmount: caseRecord.paidAmount, balanceDue: caseRecord.balanceDue },
        data: { reportStatus: 'Cancelled', paymentStatus: refundConfirmed ? 'Refunded' : caseRecord.paidAmount > 0 ? 'Refund Pending' : 'Cancelled', balanceDue: 0, notes: `Cancelled by ${cancelledBy}. Reason: ${reason}` }
      });
      if (changed.count !== 1) throw new BadRequestError('The case or its balance changed. Reload before cancelling.');
      // This records a cashier-confirmed refund; it does not transfer money.
      if (caseRecord.paidAmount > 0 && refundConfirmed) {
        const refundReceipt = await this.generateReceiptNumber();
        await tx.paymentTransaction.create({
          data: {
            caseId,
            receiptNumber: `REF-${refundReceipt}`,
            amount: -caseRecord.paidAmount,
            mode: caseRecord.paymentMode,
            receivedBy: cancelledBy,
            note: `Refund for cancellation: ${reason}`,
            isRefund: true,
            refundReason: reason
          }
        });
      }

      return tx.case.findUniqueOrThrow({ where: { id: caseId } });
    });
  }

  static async recordRefund(caseId: string, amount: number, mode: string, recordedBy: string, referenceNo?: string) {
    const caseRecord = await prisma.case.findUnique({ where: { id: caseId } });
    if (!caseRecord) throw new NotFoundError('Case record not found');
    if (caseRecord.reportStatus !== 'Cancelled' || caseRecord.paymentStatus !== 'Refund Pending' || amount !== caseRecord.paidAmount || amount <= 0) throw new BadRequestError('Refund is not pending for this amount. Reload the bill.');
    const receiptNumber = await this.generateReceiptNumber();
    return prisma.$transaction(async tx => {
      const changed = await tx.case.updateMany({ where: { id: caseId, reportStatus: 'Cancelled', paymentStatus: 'Refund Pending', paidAmount: amount }, data: { paymentStatus: 'Refunded' } });
      if (changed.count !== 1) throw new BadRequestError('Refund status changed. Reload the bill.');
      const refund = await tx.paymentTransaction.create({ data: { caseId, receiptNumber: `REF-${receiptNumber}`, amount: -amount, mode, referenceNo: referenceNo?.trim() || null, receivedBy: recordedBy, note: 'Cashier recorded a completed refund', isRefund: true } });
      return { refund, paymentStatus: 'Refunded' };
    });
  }

  static async getPrintableBill(caseId: string, layout: string = 'A4') {
    const [caseRecord, clinic] = await Promise.all([
      this.getCaseById(caseId),
      prisma.clinicSetting.findUnique({ where: { id: 'clinic_default' }, select: { clinicName: true, tagline: true, address: true, addressLine2: true, city: true, stateName: true, postalCode: true, phone: true, email: true, registrationNo: true, gstin: true, logoUrl: true } })
    ]);

    const itemsSummary = caseRecord.items.map(item => ({
      testCode: item.testCode,
      testName: item.testName,
      department: item.department,
      specimen: item.specimen,
      rate: item.rate,
      discount: item.discount,
      netAmount: item.netAmount
    }));

    return {
      clinic,
      layout, // 'A4' | 'A5' | 'thermal'
      case: caseRecord,
      items: itemsSummary,
      financialSummary: {
        grossAmount: caseRecord.grossAmount,
        discountType: caseRecord.discountType,
        discountValue: caseRecord.discountValue,
        discountAmount: caseRecord.discountAmount,
        collectionCharge: Math.max(0, Math.round((caseRecord.netPayable - caseRecord.grossAmount + caseRecord.discountAmount) * 100) / 100),
        discountReason: caseRecord.discountReason,
        netPayable: caseRecord.netPayable,
        paidAmount: caseRecord.paidAmount,
        balanceDue: caseRecord.balanceDue,
        paymentStatus: caseRecord.paymentStatus,
        paymentMode: caseRecord.paymentMode
      },
      amountInWords: amountInWords(caseRecord.paidAmount),
      balanceDueInWords: caseRecord.balanceDue > 0 ? amountInWords(caseRecord.balanceDue) : null,
      generatedAt: new Date().toISOString()
    };
  }

  static async getBarcodes(caseId: string) {
    const caseRecord = await prisma.case.findUnique({
      where: { id: caseId },
      include: {
        patient: true,
        items: {
          include: {
            test: true
          }
        }
      }
    });

    if (!caseRecord) throw new NotFoundError('Case not found');

    // Group items by specimen container
    const containerMap = new Map<string, {
      specimen: string;
      container: string;
      department: string;
      tests: string[];
    }>();

    for (const item of caseRecord.items) {
      const container = item.test?.container || 'Standard Vial';
      const specimen = item.specimen || 'Whole Blood';
      const key = `${specimen}__${container}`;

      if (!containerMap.has(key)) {
        containerMap.set(key, {
          specimen,
          container,
          department: item.department,
          tests: [item.testName]
        });
      } else {
        containerMap.get(key)!.tests.push(item.testName);
      }
    }

    // Generate sticker payloads
    let tubeIndex = 1;
    const barcodes = Array.from(containerMap.values()).map(c => {
      const barcodeValue = `${caseRecord.billNumber}-T${tubeIndex++}`;
      return {
        barcode: barcodeValue,
        billNumber: caseRecord.billNumber,
        dailyCode: caseRecord.dailyCode,
        uhid: caseRecord.patient.uhid,
        patientName: caseRecord.patient.fullName,
        patientAgeGender: `${caseRecord.patient.ageYears}Y / ${caseRecord.patient.gender}`,
        specimen: c.specimen,
        container: c.container,
        department: c.department,
        tests: c.tests,
        collectedAt: caseRecord.collectedAt || caseRecord.createdAt,
        tubeColor: c.container.toLowerCase().includes('edta') ? 'PURPLE' :
                   c.container.toLowerCase().includes('fluoride') ? 'GREY' :
                   c.container.toLowerCase().includes('citrate') ? 'BLUE' :
                   c.container.toLowerCase().includes('heparin') ? 'GREEN' :
                   c.container.toLowerCase().includes('serum') ? 'RED' : 'YELLOW'
      };
    });

    return {
      billNumber: caseRecord.billNumber,
      dailyCode: caseRecord.dailyCode,
      totalTubes: barcodes.length,
      barcodes
    };
  }

  // --- Public Self-Service APIs (Patient Portal) ---
  static async publicTrackCase(query: string) {
    if (!query) throw new BadRequestError('Search query (Bill #, UHID, or Mobile) is required');
    const clean = query.trim();

    const caseRecord = await prisma.case.findFirst({
      where: {
        OR: [
          { billNumber: { equals: clean } },
          { dailyCode: { equals: clean } },
          { uhid: { equals: clean } },
          { patient: { mobile: { contains: clean } } }
        ]
      },
      include: {
        patient: true,
        doctor: true,
        items: true
      },
      orderBy: { createdAt: 'desc' }
    });

    if (!caseRecord) {
      throw new NotFoundError('No diagnostic records found matching this Bill # or Mobile');
    }

    let currentStage = 1;
    const sStatus = (caseRecord.sampleStatus || '').toLowerCase();
    const rStatus = (caseRecord.reportStatus || '').toLowerCase();

    if (sStatus.includes('collected') || sStatus.includes('received')) {
      currentStage = 2;
    }
    if (rStatus.includes('progress') || rStatus.includes('review') || rStatus.includes('testing')) {
      currentStage = 3;
    }
    if (rStatus.includes('signed') || rStatus.includes('final') || rStatus.includes('completed')) {
      currentStage = 4;
    }

    return {
      caseId: caseRecord.id,
      billNumber: caseRecord.billNumber,
      dailyCode: caseRecord.dailyCode,
      uhid: caseRecord.uhid,
      patientName: caseRecord.patient?.fullName || 'Walk-in Patient',
      patientGender: caseRecord.patient?.gender || 'Male',
      patientAge: caseRecord.patient?.age || 30,
      doctorName: caseRecord.doctor?.name || 'Self / Direct Walk-in',
      registeredAt: caseRecord.createdAt,
      modality: caseRecord.modality,
      reportStatus: caseRecord.reportStatus,
      sampleStatus: caseRecord.sampleStatus,
      paymentStatus: caseRecord.paymentStatus,
      currentStage,
      isReady: currentStage === 4,
      items: caseRecord.items.map(item => ({
        testCode: item.testCode,
        testName: item.testName,
        department: item.department,
        rate: item.rate
      }))
    };
  }

  static async publicBookAppointment(data: {
    fullName: string;
    mobile: string;
    age?: number;
    gender?: string;
    serviceType: string;
    address?: string;
    preferredDate?: string;
    preferredTime?: string;
    doctorName?: string;
    tests?: string[];
    totalAmount?: number;
    notes?: string;
  }) {
    if (!data.fullName || !data.mobile) {
      throw new BadRequestError('Patient full name and mobile number are required');
    }

    let patient = await prisma.patient.findFirst({
      where: { mobile: data.mobile.trim() }
    });

    if (!patient) {
      const year = new Date().getFullYear();
      const patientCount = await prisma.patient.count();
      const uhid = `UHID-${year}-${String(patientCount + 1).padStart(4, '0')}`;
      patient = await prisma.patient.create({
        data: {
          uhid,
          fullName: data.fullName.trim(),
          mobile: data.mobile.trim(),
          age: Number(data.age) || 30,
          gender: data.gender || 'Male',
          address: data.address || null
        }
      });
    }

    const refNumber = `ASTH-${Math.floor(100000 + Math.random() * 900000)}`;

    try {
      await prisma.notificationLog.create({
        data: {
          recipient: data.mobile,
          channel: 'WHATSAPP',
          subject: 'APPOINTMENT_REQUEST',
          content: `Booking ${refNumber} for ${data.fullName}: ${data.serviceType} on ${data.preferredDate || 'Earliest Slot'}. Tests: ${(data.tests || []).join(', ') || 'Diagnostic Profile'}`
        }
      });
    } catch {
      // non-blocking
    }

    return {
      referenceNumber: refNumber,
      patientId: patient.id,
      uhid: patient.uhid,
      fullName: data.fullName,
      mobile: data.mobile,
      serviceType: data.serviceType,
      preferredDate: data.preferredDate || 'Earliest Available Slot',
      preferredTime: data.preferredTime || 'Morning Slot',
      tests: data.tests || [],
      totalAmount: data.totalAmount || 0,
      createdAt: new Date().toISOString()
    };
  }
}
