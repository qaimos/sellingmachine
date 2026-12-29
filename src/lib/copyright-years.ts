export function copyrightYears(createdAt?: Date | null, now: Date = new Date()): string {
  const startYear = createdAt ? createdAt.getFullYear() : 2026;
  const endYear = Math.max(now.getFullYear(), 2027);
  return startYear === endYear ? String(endYear) : `${startYear}–${endYear}`;
}
