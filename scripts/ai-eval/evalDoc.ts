/**
 * docs/AI_EVAL.md holds one section per evaluation, between markers, and
 * hand-written notes under "## Notes" at the end. Each script rewrites only
 * its own section.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FILE = join(__dirname, '..', '..', 'docs', 'AI_EVAL.md');
const HEAD = '# AI evaluations\n\nEach feature is measured on examples with answers written by hand (made up, except the real public items for the outside watcher); each section below is rewritten by its own script (`npm run eval:paste`, `npm run eval:search`, `npm run eval:outside`). Notes written by hand are under "Notes" at the end and are kept.\n';
const ORDER = ['paste', 'search', 'outside'];

export function writeEvalSection(key: string, content: string): void {
  let before = '';
  try {
    before = readFileSync(FILE, 'utf8');
  } catch {
    before = '';
  }
  const at = before.indexOf('\n## Notes\n');
  const notes = at >= 0 ? before.slice(at) : '';
  const sections = new Map<string, string>();
  for (const k of ORDER) {
    const m = new RegExp(`<!-- eval:${k} -->\\n([\\s\\S]*?)\\n<!-- /eval:${k} -->`).exec(before);
    if (m) sections.set(k, m[1]);
  }
  sections.set(key, content.trim());
  const body = ORDER.filter((k) => sections.has(k))
    .map((k) => `<!-- eval:${k} -->\n${sections.get(k)}\n<!-- /eval:${k} -->`)
    .join('\n\n');
  writeFileSync(FILE, `${HEAD}\n${body}\n${notes}`);
}
