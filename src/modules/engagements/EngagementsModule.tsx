import { Route, Routes } from 'react-router-dom';
import { EngagementFormPage } from './EngagementFormPage';
import { EngagementPage } from './EngagementPage';
import { PipelinePage } from './PipelinePage';
import type { Track } from './rules';

/** Routes under /cb or /sem. */
export function EngagementsModule({ track }: { track: Track }) {
  return (
    <Routes>
      <Route index element={<PipelinePage track={track} />} />
      <Route path="new" element={<EngagementFormPage track={track} />} />
      <Route path=":id" element={<EngagementPage track={track} />} />
      <Route path=":id/edit" element={<EngagementFormPage track={track} />} />
    </Routes>
  );
}
