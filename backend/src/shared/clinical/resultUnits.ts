export const normalizedUnit = (value: unknown) => String(value ?? '').trim().toLowerCase().replace(/\s+/g, '').replace(/[µμ]/g, 'u');

export function savedResultUnitConflict(saved: { unit?: string | null; value?: unknown } | null | undefined, currentUnit: string) {
  return saved && String(saved.value ?? '').trim() !== '' && normalizedUnit(saved.unit) !== normalizedUnit(currentUnit)
    ? { savedUnit: String(saved.unit || ''), currentUnit } : null;
}
