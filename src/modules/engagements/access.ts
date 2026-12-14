import type { CurrentUser } from '../../app/auth';

/** Mirrors the database rule: management, or the owner, may change an engagement and add to its trail. */
export function canEditEngagement(user: CurrentUser, engagement: { owner_id: string }): boolean {
  return user.role === 'management' || engagement.owner_id === user.id;
}
