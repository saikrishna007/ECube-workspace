import { RecordModule } from '../records/RecordPage';
import { complianceDef } from './def';

/** Routes under /compliance. Management only: the route guard and the database both keep the team out. */
export function ComplianceModule() {
  return <RecordModule def={complianceDef} />;
}
