/**
 * All wording shown to users, in one place. Plain words, no jargon.
 * Every error says what to do next.
 */
export const copy = {
  appName: 'ECube Workspace',
  tagline: 'Engage and Empower for ESG',

  modulePlaceholder: 'This module is being built.',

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
