import { describe, expect, it } from 'vitest';
import { canSee, visibleModules } from './access';
import { MODULES } from './registry';
import { parseSignInError } from '../lib/authErrors';

describe('canSee', () => {
  it('lets every member open the workspace modules and their own tasks', () => {
    for (const id of ['cb', 'sem', 'companies', 'financials', 'tasks'] as const) {
      expect(canSee(id, 'team')).toBe(true);
      expect(canSee(id, 'management')).toBe(true);
    }
  });

  it('keeps the eight management modules from team users', () => {
    const mgmtOnly = ['weekly', 'meetings', 'accounts', 'investors', 'compliance', 'candidates', 'ei', 'dashboard'] as const;
    for (const id of mgmtOnly) {
      expect(canSee(id, 'team')).toBe(false);
      expect(canSee(id, 'management')).toBe(true);
    }
  });

  it('shows nothing without a role', () => {
    expect(visibleModules(null)).toEqual([]);
    expect(canSee('cb', undefined)).toBe(false);
  });

  it('gives management all twelve modules plus the Monday review, and team five', () => {
    expect(visibleModules('management')).toHaveLength(13);
    expect(visibleModules('team').map((m) => m.id)).toEqual(['cb', 'sem', 'companies', 'financials', 'tasks']);
  });

  it('has unique ids and paths', () => {
    expect(new Set(MODULES.map((m) => m.id)).size).toBe(MODULES.length);
    expect(new Set(MODULES.map((m) => m.path)).size).toBe(MODULES.length);
  });
});

describe('parseSignInError', () => {
  it('returns null when there is no error', () => {
    expect(parseSignInError('', '')).toBeNull();
    expect(parseSignInError('?code=abc', '')).toBeNull();
  });

  it('recognises a refused email in the query or the hash', () => {
    expect(parseSignInError('?error=server_error&error_description=Database+error+saving+new+user', '')).toBe('not-allowed');
    expect(parseSignInError('', '#error=server_error&error_description=ECUBE_EMAIL_NOT_ALLOWED')).toBe('not-allowed');
  });

  it('recognises a cancelled Google sign-in', () => {
    expect(parseSignInError('?error=access_denied&error_description=The+user+denied', '')).toBe('cancelled');
  });

  it('falls back to other', () => {
    expect(parseSignInError('?error=server_error&error_description=Unexpected', '')).toBe('other');
  });
});
