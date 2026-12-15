import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { copy } from '../copy/en';
import { OfflineNotice } from './feedback';
import './layout.css';
import './print.css';

export interface NavItem {
  to: string;
  label: string;
}

export interface NavGroup {
  label: string;
  /** Short note on who can see this group, e.g. "All team". */
  audience?: string;
  items: NavItem[];
}

interface AppShellProps {
  groups: NavGroup[];
  user: { name: string; roleLabel: string };
  onSignOut: () => void;
  /** Slot in the top bar, e.g. global search later. */
  topBar?: ReactNode;
  children: ReactNode;
}

/** Sidebar navigation, top bar and content area. Collapses to a menu button on narrow screens. */
export function AppShell({ groups, user, onSignOut, topBar, children }: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  // Close the menu after navigating on a phone.
  useEffect(() => setMenuOpen(false), [location.pathname]);

  return (
    <div className="ui-shell" data-menu-open={menuOpen}>
      <a className="ui-skip" href="#main">
        {copy.ui.skipToContent}
      </a>
      <aside className="ui-sidebar" aria-label={copy.ui.mainMenu}>
        <div className="ui-brand">
          <BrandMark />
          <div>
            <div className="ui-brand__name">{copy.appName}</div>
            <div className="ui-brand__tagline">{copy.tagline}</div>
          </div>
        </div>
        <nav className="ui-nav">
          {groups.map((g) => (
            <div className="ui-nav__group" key={g.label}>
              <div className="ui-nav__heading">
                <span>{g.label}</span>
                {g.audience && <span className="ui-nav__audience">{g.audience}</span>}
              </div>
              <ul>
                {g.items.map((item) => (
                  <li key={item.to}>
                    <NavLink to={item.to} end={item.to === '/'} className="ui-nav__link">
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="ui-user">
          <div className="ui-avatar" aria-hidden="true">
            {initials(user.name)}
          </div>
          <div className="ui-user__text">
            <div className="ui-user__name" title={user.name}>
              {user.name}
            </div>
            <div className="ui-user__role">{user.roleLabel}</div>
          </div>
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--small ui-user__out" onClick={onSignOut}>
            {copy.auth.signOut}
          </button>
        </div>
      </aside>
      <div className="ui-main">
        <header className="ui-topbar">
          <button
            type="button"
            className="ui-btn ui-btn--ghost ui-menu-btn"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {copy.ui.menu}
          </button>
          <div className="ui-topbar__slot">{topBar}</div>
        </header>
        <OfflineNotice />
        <div id="main" className="ui-content" tabIndex={-1}>
          {children}
        </div>
      </div>
    </div>
  );
}

/** Page heading with an optional description and actions on the right. */
export function Page({
  title,
  description,
  actions,
  back,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** Link back to the parent list. */
  back?: { to: string; label: string };
  children?: ReactNode;
}) {
  return (
    <main className="ui-page">
      {back && (
        <Link to={back.to} className="ui-back">
          <span aria-hidden="true">← </span>
          {back.label}
        </Link>
      )}
      <div className="ui-page__head">
        <div>
          <h1>{title}</h1>
          {description && <p className="ui-page__desc">{description}</p>}
        </div>
        {actions && <div className="ui-page__actions">{actions}</div>}
      </div>
      {children}
    </main>
  );
}

/** A titled block on a page. */
export function Section({ title, actions, id, children }: { title?: string; actions?: ReactNode; id?: string; children: ReactNode }) {
  return (
    <section className="ui-section" id={id}>
      {(title || actions) && (
        <div className="ui-section__head">
          {title && <h2>{title}</h2>}
          {actions && <div className="ui-page__actions">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Label and value pairs, e.g. the details of a record. Empty values show a dash. */
export function DetailList({ items }: { items: { label: string; value: ReactNode; wide?: boolean }[] }) {
  return (
    <dl className="ui-details">
      {items.map((item) => (
        <div key={item.label} className={item.wide ? 'ui-details__row ui-details__row--wide' : 'ui-details__row'}>
          <dt>{item.label}</dt>
          <dd>{item.value === null || item.value === undefined || item.value === '' ? '—' : item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** White card surface. */
export function Card({ children, padded = true }: { children: ReactNode; padded?: boolean }) {
  return <div className={padded ? 'ui-card ui-card--padded' : 'ui-card'}>{children}</div>;
}

/** Centred card for sign-in and other pages outside the shell. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="ui-auth">
      <div className="ui-auth__card">
        <div className="ui-brand ui-brand--light">
          <BrandMark />
          <div>
            <div className="ui-brand__name">{copy.appName}</div>
            <div className="ui-brand__tagline">{copy.tagline}</div>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

function BrandMark() {
  return (
    <svg className="ui-brand__mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="2" y="2" width="28" height="28" rx="8" fill="var(--c-primary)" />
      <path d="M10 11h12M10 16h9M10 21h12" stroke="var(--c-on-primary)" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}
