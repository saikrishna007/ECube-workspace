/**
 * All wording shown to users, in one place. Plain words, no jargon.
 * Every error says what to do next.
 */
export const copy = {
  appName: 'ECube Workspace',
  tagline: 'Engage and Empower for ESG',

  modulePlaceholder: 'This module is being built.',

  auth: {
    checking: 'Checking your sign-in…',
    signInTitle: 'Sign in to ECube Workspace',
    signInBody: 'Use the Gmail account that ECube added to the Workspace.',
    signInButton: 'Sign in with Google',
    signingIn: 'Opening Google…',
    signOut: 'Sign out',
    notConfigured: 'Sign-in is not set up on this copy of the app yet. Add the Supabase address and public key to the .env file.',
    errors: {
      'not-allowed': 'This Google account is not on the ECube Workspace list. Ask a Workspace admin to add your Gmail address, then try again.',
      cancelled: 'Google sign-in was cancelled. Click Sign in with Google to try again.',
      other: 'Sign-in did not complete. Try again. If it keeps failing, tell a Workspace admin.',
      start: 'Could not open Google sign-in. Check the internet connection and try again.',
    },
    notAllowedTitle: 'No access',
    notAllowedBody: (email: string) =>
      `${email} is signed in but is not on the ECube Workspace list, or was removed from it. Ask a Workspace admin if you need access.`,
    roleError: 'Could not check your access. Check the internet connection and reload the page.',
    moduleBlocked: (title: string) => `${title} is for management only. You have been taken to your home page.`,
  },

  home: {
    title: 'Today',
  },

  roles: {
    management: 'Management',
    team: 'Team',
  },

  nav: {
    workspace: 'Workspace',
    management: 'Management',
    personal: 'My work',
    home: 'Today',
    audienceAll: 'All team',
    audienceManagement: 'Management only',
    audienceOwn: 'Only you',
  },

  ui: {
    skipToContent: 'Skip to content',
    mainMenu: 'Main menu',
    menu: 'Menu',
    loading: 'Loading…',
    saving: 'Saving…',
    retry: 'Try again',
    cancel: 'Cancel',
    required: '(required)',
    currency: 'Currency',
    noRate: 'No USD to INR rate is set yet, so a rupee value cannot be shown.',
    offline: 'You are offline. You can read what is on screen, but changes cannot be saved until the connection is back.',
    filters: 'Filters',
    all: 'All',
    from: 'from',
    to: 'to',
    clearFilters: (n: number) => (n === 1 ? 'Clear 1 filter' : `Clear ${n} filters`),
    pages: 'Pages',
    previous: 'Previous',
    next: 'Next',
    showing: (from: number, to: number, total: number) => `Showing ${from}–${to} of ${total}`,
    itemCount: (n: number) => (n === 1 ? '1 item' : `${n} items`),
    cellLabel: (column: string, lane: string, n: number) =>
      `${column}${lane ? `, ${lane}` : ''}: ${n === 1 ? '1 item' : `${n} items`}`,
    showArchived: 'Show archived',
    archive: 'Archive',
    restore: 'Restore',
    archiveTitle: (label: string) => `Archive ${label}?`,
    restoreTitle: (label: string) => `Restore ${label}?`,
    archiveBody: 'It will be hidden from lists. Nothing is deleted, and management can restore it at any time.',
    restoreBody: 'It will appear in lists again.',
    archived: (label: string) => `${label} archived`,
    restored: (label: string) => `${label} restored`,
  },

  health: {
    title: 'System health',
    version: 'App version',
    database: 'Database',
    checking: 'Checking…',
    notConfigured: 'Not set up yet. Add the Supabase address and public key to the .env file.',
    ok: (ms: number) => `Answering (${ms} ms)`,
    error: (message: string) => `Not answering: ${message}. Check the internet connection, then check whether the Supabase project is paused.`,
  },

  notFound: {
    title: 'Page not found',
    body: 'This address does not match any page. Use the menu to find what you need.',
    home: 'Go to the home page',
  },
} as const;
