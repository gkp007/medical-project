/** Resolve stored panel member IDs or codes without guessing by name. */
export interface PanelMemberCandidate {
  id: string;
  code: string;
  name: string;
  isDeleted: boolean;
}

export function parsePanelMemberReferences(serialized: string): string[] {
  let value: unknown;
  try { value = JSON.parse(serialized); } catch { throw new Error('Panel membership is not valid JSON'); }
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string' || !item.trim())) throw new Error('Panel membership must be a list of non-empty identifiers');
  return value.map(item => item.trim());
}

export function resolvePanelMembers<T extends PanelMemberCandidate>(references: string[], candidates: T[]): T[] {
  const seen = new Set<string>();
  return references.map(reference => {
    const matches = candidates.filter(item => !item.isDeleted && (item.id === reference || item.code === reference));
    if (matches.length !== 1) throw new Error(`Panel member identifier is missing or ambiguous: ${reference}`);
    const member = matches[0];
    if (seen.has(member.id)) throw new Error(`Panel member is duplicated: ${member.name}`);
    seen.add(member.id);
    return member;
  });
}
