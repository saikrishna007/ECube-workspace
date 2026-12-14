import { EmptyState, Page } from '../ui';
import { copy } from '../copy/en';

/** Empty page used until each module is built. */
export function ModulePlaceholder({ title }: { title: string }) {
  return (
    <Page title={title}>
      <EmptyState title={title} body={copy.modulePlaceholder} />
    </Page>
  );
}
