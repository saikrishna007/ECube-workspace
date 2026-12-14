import { z } from 'zod';
import { copy } from '../../copy/en';

/** Feedback text and the page it came from. Pure, no React. */

export const feedbackInput = z
  .string()
  .transform((s) => s.trim())
  .pipe(z.string().min(1, copy.feedback.required).max(2000, copy.feedback.tooLong));

/** The page address sent with feedback: path and filters, capped to the database limit. */
export function pageAddress(pathname: string, search: string): string {
  return `${pathname}${search}`.slice(0, 500) || '/';
}
