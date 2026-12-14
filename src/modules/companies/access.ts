import type { CurrentUser } from '../../app/auth';

/** Mirrors the database rule: management, or the owner, may change a company and its contacts. */
export function canEditCompany(user: CurrentUser, company: { owner_id: string | null }): boolean {
  return user.role === 'management' || (company.owner_id !== null && company.owner_id === user.id);
}
