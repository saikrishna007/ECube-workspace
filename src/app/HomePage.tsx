import { useLocation } from 'react-router-dom';
import { Card, Page } from '../ui';
import { copy } from '../copy/en';

/** Home. Becomes the Today panel in Prompt 7. */
export function HomePage() {
  const location = useLocation();
  const blocked = (location.state as { blocked?: string } | null)?.blocked;
  return (
    <Page title={copy.home.title}>
      {blocked && (
        <p role="status" className="ui-message ui-message--info">
          {copy.auth.moduleBlocked(blocked)}
        </p>
      )}
      <Card>
        <p>{copy.modulePlaceholder}</p>
      </Card>
    </Page>
  );
}
