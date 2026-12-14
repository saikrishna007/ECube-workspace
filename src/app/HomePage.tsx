import { useLocation } from 'react-router-dom';
import { copy } from '../copy/en';

/** Home. Becomes the Today panel in Prompt 7. */
export function HomePage() {
  const location = useLocation();
  const blocked = (location.state as { blocked?: string } | null)?.blocked;
  return (
    <main>
      <h1>{copy.home.title}</h1>
      {blocked && <p role="status">{copy.auth.moduleBlocked(blocked)}</p>}
      <p>{copy.modulePlaceholder}</p>
    </main>
  );
}
