import { Prisma, PrismaClient } from '@prisma/client';

export type BaseWorkbookItem = { parameterId: string; testCode: string; parameter: string; unit: string; intervals: Array<{ gender: string; minAge: number; maxAge: number; lowerBound: number; upperBound: number; textualNormal: string }> };

/** Recheck identities and preserve existing ranges in one atomic import. */
export async function applyBaseWorkbookPlan(db: PrismaClient, plan: BaseWorkbookItem[]) {
  return db.$transaction(async tx => {
    let applied = 0, skipped = 0;
    for (const item of plan) {
      const parameter = await tx.testParameter.findUnique({ where: { id: item.parameterId }, include: { investigation: { select: { code: true } }, ranges: { select: { id: true } } } });
      if (!parameter || parameter.investigation.code !== item.testCode || parameter.name !== item.parameter || parameter.unit !== item.unit) throw new Error(`Parameter identity or unit changed: ${item.testCode}/${item.parameter}`);
      if (parameter.ranges.length) { skipped++; continue; }
      await tx.parameterRange.createMany({ data: item.intervals.map(interval => ({ ...interval, parameterId: parameter.id })) });
      applied++;
    }
    return { applied, skipped };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60000, maxWait: 10000 });
}
