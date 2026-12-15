import { RecordModule } from '../records/RecordPage';
import { candidateDef } from './def';

/** Routes under /candidates. Management only: the route guard and the database both keep the team out. */
export function CandidatesModule() {
  return <RecordModule def={candidateDef} />;
}
