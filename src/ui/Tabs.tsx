import { Link } from 'react-router-dom';
import './tabs.css';

/** Tabs that are links, so each tab has its own address. The caller says which is active. */
export interface TabItem {
  key: string;
  label: string;
  to: string;
  active: boolean;
  count?: number;
}

export function Tabs({ items, label }: { items: TabItem[]; label: string }) {
  return (
    <nav className="ui-tabs" aria-label={label}>
      {items.map((t) => (
        <Link key={t.key} to={t.to} className="ui-tabs__tab" aria-current={t.active ? 'page' : undefined} replace>
          {t.label}
          {t.count !== undefined && t.count > 0 && <span className="ui-tabs__count">{t.count}</span>}
        </Link>
      ))}
    </nav>
  );
}
