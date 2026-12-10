export function formatPatientAge(patient: { age?: number | null; ageUnit?: string | null; ageYears?: number | null; ageMonths?: number | null; ageDays?: number | null }): string {
  const parts = [[patient.ageYears, 'years'], [patient.ageMonths, 'months'], [patient.ageDays, 'days']] as const;
  const present = parts.filter(([value]) => typeof value === 'number' && value > 0).map(([value, unit]) => `${value} ${unit}`);
  if (present.length) return present.join(' ');
  return patient.age == null ? '' : `${patient.age} ${patient.ageUnit || 'Years'}`;
}
