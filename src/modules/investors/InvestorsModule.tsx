import { RecordModule } from '../records/RecordPage';
import { investorDef } from './def';

/** Routes under /investors. Management only: the route guard and the database both keep the team out. */
export function InvestorsModule() {
  return <RecordModule def={investorDef} />;
}
