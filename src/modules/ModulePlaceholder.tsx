import { copy } from '../copy/en';

/** Empty page used until each module is built. */
export function ModulePlaceholder({ title }: { title: string }) {
  return (
    <main>
      <h1>{title}</h1>
      <p>{copy.modulePlaceholder}</p>
    </main>
  );
}
