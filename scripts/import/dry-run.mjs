#!/usr/bin/env node
// Offline dry run: checks a CSV file on this computer and prints a report.
// It reads the file only. It does not sign in, send anything or change any data.
// Checks that need the database (companies already there, stages, owners,
// close names) run on the import screen in the app, which also does the load.
//
// Usage: npm run import:check -- <companies|contacts|cb_engagements|sem_engagements> <file.csv>
// Exit code 0 when no row has a problem to fix, 1 when some do, 2 for wrong usage.

import { readFileSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { IMPORT_KINDS, MAX_FILE_BYTES, checkCsv, issueMessage } from '../../src/modules/import/rules.ts';

const [kind, file] = process.argv.slice(2);
if (!IMPORT_KINDS.includes(kind) || !file) {
  console.error(`Usage: npm run import:check -- <${IMPORT_KINDS.join('|')}> <file.csv>`);
  process.exit(2);
}
if (statSync(file).size > MAX_FILE_BYTES) {
  console.error('This file is larger than 2 MB. Split it into smaller files.');
  process.exit(1);
}

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const result = checkCsv(kind, readFileSync(file, 'utf8'), today);
const where = (i) => (i.row === 0 ? 'Whole file' : i.row === 1 ? `Header, ${i.field}` : `Row ${i.row}${i.field ? `, ${i.field}` : ''}`);

console.log(`Dry run: ${basename(file)} (${kind}). Nothing was changed.`);
console.log(`Rows: ${result.rows.length}. Problems to fix: ${result.errors.length}. Things to look at: ${result.warnings.length}.`);
for (const i of result.errors) console.log(`  MUST FIX  ${where(i)}: ${issueMessage(i)}`);
for (const i of result.warnings) console.log(`  LOOK AT   ${where(i)}: ${issueMessage(i)}`);
console.log(
  result.errors.length === 0
    ? 'The file is ready. Load it from Admin, Import in the workspace, which also checks it against the data already there.'
    : 'Fix the rows above in the spreadsheet, save as CSV again, and run this again.',
);
process.exit(result.errors.length === 0 ? 0 : 1);
