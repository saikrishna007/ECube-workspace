import { useState, type ReactNode } from 'react';
import { copy } from '../copy/en';
import './board.css';

export type BoardTone = 'neutral' | 'primary' | 'info' | 'accent' | 'warning' | 'success';

export interface BoardColumn {
  id: string;
  title: string;
  tone?: BoardTone;
  /** Finished stages (e.g. Completed) are shown quieter. */
  muted?: boolean;
}

export interface BoardLane {
  id: string;
  title: string;
}

interface SwimLaneBoardProps<T> {
  label: string;
  columns: BoardColumn[];
  /** Leave out for a single board with no lanes. */
  lanes?: BoardLane[];
  items: T[];
  itemKey: (item: T) => string;
  columnOf: (item: T) => string;
  laneOf?: (item: T) => string;
  renderCard: (item: T) => ReactNode;
  onCardClick?: (item: T) => void;
  /** Optional figure under a column or lane heading, e.g. total value. */
  summarise?: (items: T[]) => string | null;
}

/**
 * Stage columns crossed with horizontal lanes. Each lane has a title bar with
 * its count, and can be collapsed. Column headings show the count (and an
 * optional total) across all lanes.
 */
export function SwimLaneBoard<T>({
  label,
  columns,
  lanes,
  items,
  itemKey,
  columnOf,
  laneOf,
  renderCard,
  onCardClick,
  summarise,
}: SwimLaneBoardProps<T>) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const laneList: BoardLane[] = lanes && laneOf ? lanes : [{ id: '__all', title: '' }];
  const showLaneHeads = Boolean(lanes && laneOf);

  const inLane = (lane: BoardLane) => (showLaneHeads && laneOf ? items.filter((i) => laneOf(i) === lane.id) : items);
  const style = { ['--board-cols' as string]: String(columns.length) };

  return (
    <div className="ui-board" role="region" aria-label={label} style={style}>
      <div className="ui-board__grid">
        {columns.map((col) => {
          const colItems = items.filter((i) => columnOf(i) === col.id);
          const summary = summarise?.(colItems);
          return (
            <div key={col.id} className={`ui-board__colhead tone-${col.tone ?? 'neutral'}`} data-muted={col.muted}>
              <span className="ui-board__coltitle">{col.title}</span>
              <span className="ui-board__count" aria-label={copy.ui.itemCount(colItems.length)}>
                {colItems.length}
              </span>
              {summary && <span className="ui-board__summary ui-num">{summary}</span>}
            </div>
          );
        })}

        {laneList.map((lane) => {
          const laneItems = inLane(lane);
          if (showLaneHeads && laneItems.length === 0) return null;
          const isCollapsed = Boolean(collapsed[lane.id]);
          const summary = showLaneHeads ? summarise?.(laneItems) : null;
          return (
            <div key={lane.id} className="ui-board__lane" role="group" aria-label={lane.title || label}>
              {showLaneHeads && (
                <div className="ui-board__lanehead">
                  <button
                    type="button"
                    className="ui-board__toggle"
                    aria-expanded={!isCollapsed}
                    onClick={() => setCollapsed((c) => ({ ...c, [lane.id]: !isCollapsed }))}
                  >
                    <span aria-hidden="true" className="ui-board__chev">
                      {isCollapsed ? '▸' : '▾'}
                    </span>
                    <span className="ui-board__lanetitle">{lane.title}</span>
                  </button>
                  <span className="ui-board__count">{laneItems.length}</span>
                  {summary && <span className="ui-board__summary ui-num">{summary}</span>}
                </div>
              )}
              {!isCollapsed &&
                columns.map((col) => {
                  const cellItems = laneItems.filter((i) => columnOf(i) === col.id);
                  return (
                    <ul
                      key={col.id}
                      className="ui-board__cell"
                      data-muted={col.muted}
                      aria-label={copy.ui.cellLabel(col.title, lane.title, cellItems.length)}
                    >
                      {cellItems.map((item) => (
                        <li key={itemKey(item)}>
                          {onCardClick ? (
                            <button type="button" className="ui-board__card" onClick={() => onCardClick(item)}>
                              {renderCard(item)}
                            </button>
                          ) : (
                            <div className="ui-board__card">{renderCard(item)}</div>
                          )}
                        </li>
                      ))}
                    </ul>
                  );
                })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Building blocks for card content, so modules do not style cards themselves. */
export function BoardCard({
  title,
  subtitle,
  meta,
  tags,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  meta?: ReactNode;
  tags?: ReactNode;
}) {
  return (
    <>
      <span className="ui-board__cardtitle">{title}</span>
      {subtitle && <span className="ui-board__cardsub">{subtitle}</span>}
      {(tags || meta) && (
        <span className="ui-board__cardfoot">
          <span className="ui-board__cardtags">{tags}</span>
          {meta && <span className="ui-board__cardmeta">{meta}</span>}
        </span>
      )}
    </>
  );
}
