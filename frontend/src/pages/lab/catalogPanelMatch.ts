export const normalizeCatalogName = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Resolve only exact names or explicit abbreviations, never partial names. */
export function findCatalogPanel<T extends { name: string }>(panels: T[], name: string): T | undefined {
  const key = normalizeCatalogName(name);
  if (!key) return undefined;
  const aliases: Record<string, string> = {
    cbc: 'complete blood count cbc',
    kft: 'kidney function test kft',
    lft: 'liver function test lft',
    tft: 'thyroid function test tft',
  };
  const target = aliases[key] || key;
  const matches = panels.filter(panel => normalizeCatalogName(panel.name) === target);
  return matches.length === 1 ? matches[0] : undefined;
}
