import { prisma } from '../../core/database/prisma.client.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../core/errors/AppError.js';
import { Prisma } from '@prisma/client';

export class PatientService {
  /**
   * Generates next sequence UHID: e.g. UHID-2026-0002
   */
  static async generateUHID(db: Prisma.TransactionClient = prisma): Promise<string> {
    const year = new Date().getFullYear();
    const count = await db.patient.count();
    const sequence = String(count + 1).padStart(4, '0');
    return `UHID-${year}-${sequence}`;
  }

  static async listPatients(query: { search?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: any = { isArchived: false };

    if (query.search && query.search.trim()) {
      const term = query.search.trim();
      where.OR = [
        { fullName: { contains: term } },
        { mobile: { contains: term } },
        { uhid: { contains: term } }
      ];
    }

    const [total, patients] = await Promise.all([
      prisma.patient.count({ where }),
      prisma.patient.findMany({
        where,
        skip,
        take: limit,
        orderBy: { lastVisitDate: 'desc' },
        include: {
          cases: {
            select: {
              id: true,
              billNumber: true,
              grossAmount: true,
              paidAmount: true,
              balanceDue: true,
              reportStatus: true,
              createdAt: true
            },
            take: 3,
            orderBy: { createdAt: 'desc' }
          }
        }
      })
    ]);

    return {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      patients
    };
  }

  static async getPatientById(id: string) {
    const patient = await prisma.patient.findUnique({
      where: { id },
      include: {
        cases: {
          orderBy: { createdAt: 'desc' },
          include: {
            items: true,
            payments: true,
            doctor: { select: { id: true, name: true, specialty: true } }
          }
        }
      }
    });

    if (!patient) throw new NotFoundError('Patient profile not found');
    return patient;
  }

  static async createPatient(data: any, db: Prisma.TransactionClient = prisma) {
    const cleanMobile = String(data.mobile || '').trim();
    // Check if patient with same mobile and exact name already exists
    if (cleanMobile.length >= 10) {
      const existing = await db.patient.findFirst({
        where: {
          mobile: cleanMobile,
          fullName: { equals: data.fullName }
        }
      });

      if (existing) {
        return existing;
      }
    }

    const requestedUhid = data.uhid ? String(data.uhid).trim() : '';
    if (requestedUhid) {
      const uhidOwner = await db.patient.findUnique({ where: { uhid: requestedUhid } });
      if (uhidOwner) {
        throw new ConflictError(`A patient with UHID "${requestedUhid}" already exists. Use UHID lookup to load that patient.`);
      }
    }
    const uhid = requestedUhid || (await this.generateUHID(db));

    const ageYears = data.ageYears !== undefined ? Number(data.ageYears) : (data.ageUnit === 'Years' ? Number(data.age) : 0);
    const ageMonths = data.ageMonths !== undefined ? Number(data.ageMonths) : (data.ageUnit === 'Months' ? Number(data.age) : 0);
    const ageDays = data.ageDays !== undefined ? Number(data.ageDays) : (data.ageUnit === 'Days' ? Number(data.age) : 0);
    let primaryAge = Number(data.age) || 0;
    let primaryUnit = data.ageUnit || 'Years';
    if (!primaryAge) {
      if (ageYears > 0) { primaryAge = ageYears; primaryUnit = 'Years'; }
      else if (ageMonths > 0) { primaryAge = ageMonths; primaryUnit = 'Months'; }
      else if (ageDays > 0) { primaryAge = ageDays; primaryUnit = 'Days'; }
    }

    return db.patient.create({
      data: {
        uhid,
        prefix: data.prefix || 'Mr.',
        fullName: data.fullName,
        age: primaryAge,
        ageYears,
        ageMonths,
        ageDays,
        ageUnit: primaryUnit,
        gender: data.gender || 'Male',
        mobile: cleanMobile || '',
        email: data.email || null,
        address: data.address || null,
        aadhaar: data.aadhaar || null,
        medicalHistory: data.medicalHistory || null,
        onlineReportRequested: data.onlineReportRequested !== undefined ? Boolean(data.onlineReportRequested) : true,
        bloodGroup: data.bloodGroup || null,
        totalVisits: 1,
        lastVisitDate: new Date()
      }
    });
  }

  static async lookupByUhid(uhid: string) {
    const clean = String(uhid || '').trim();
    if (!clean) throw new BadRequestError('UHID is required');

    const patient = await prisma.patient.findFirst({
      where: {
        uhid: { equals: clean },
        isArchived: false
      }
    });
    if (!patient) throw new NotFoundError('Patient not found.');
    return patient;
  }

  static async updatePatient(id: string, data: any) {
    const patient = await prisma.patient.findUnique({ where: { id } });
    if (!patient) throw new NotFoundError('Patient not found');

    const updateData = { ...data };
    if (updateData.uhid !== undefined) {
      const cleanUhid = String(updateData.uhid || '').trim();
      if (!cleanUhid) {
        delete updateData.uhid;
      } else if (cleanUhid !== patient.uhid) {
        const conflict = await prisma.patient.findUnique({ where: { uhid: cleanUhid } });
        if (conflict) {
          throw new ConflictError(`UHID "${cleanUhid}" is already assigned to another patient.`);
        }
        updateData.uhid = cleanUhid;
      } else {
        delete updateData.uhid;
      }
    }

    return prisma.patient.update({
      where: { id },
      data: updateData
    });
  }

  static async archivePatient(id: string) {
    const patient = await prisma.patient.findUnique({ where: { id } });
    if (!patient) throw new NotFoundError('Patient not found');

    return prisma.patient.update({
      where: { id },
      data: { isArchived: true }
    });
  }

  static async getMedicalHistory(id: string) {
    const patient = await prisma.patient.findUnique({
      where: { id },
      include: {
        cases: {
          orderBy: { createdAt: 'desc' },
          include: {
            doctor: true,
            items: true,
            clinicalResult: true,
            radiologyStudy: true,
            payments: true
          }
        }
      }
    });

    if (!patient) throw new NotFoundError('Patient not found');

    const totalSpent = patient.cases.reduce((sum, c) => sum + c.paidAmount, 0);
    const totalDue = patient.cases.reduce((sum, c) => sum + c.balanceDue, 0);

    return {
      patient: {
        id: patient.id,
        uhid: patient.uhid,
        fullName: `${patient.prefix} ${patient.fullName}`,
        age: `${patient.age} ${patient.ageUnit}`,
        gender: patient.gender,
        mobile: patient.mobile,
        bloodGroup: patient.bloodGroup || 'Not Recorded',
        totalVisits: patient.cases.length,
        totalSpent,
        totalDue
      },
      visits: patient.cases.map(c => ({
        billNumber: c.billNumber,
        date: c.createdAt,
        modality: c.modality,
        doctor: c.doctor.name,
        investigations: c.items.map(i => i.testName),
        gross: c.grossAmount,
        paid: c.paidAmount,
        balanceDue: c.balanceDue,
        reportStatus: c.reportStatus,
        paymentStatus: c.paymentStatus
      }))
    };
  }
}
