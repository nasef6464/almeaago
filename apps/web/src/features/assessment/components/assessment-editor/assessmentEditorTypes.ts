import type { BankDraftCommand } from '../../bankDraftCommand';
import type { AssessmentDetail } from '../../api/assessment-types';
import type { TaxonomyCore } from '../../../content/api/content-types';

export interface AssessmentEditorPanelProps {
  assessmentId?: string;
  bankDraftCommand?: BankDraftCommand;
  taxonomy: TaxonomyCore;
  initialPathId: string;
  initialSubjectId: string;
  isAdmin: boolean;
  lockScope: boolean;
  getCsrfToken: () => Promise<string>;
  onCancel: () => void;
  onSaved: () => void;
  onManagePlacements?: (assessment: AssessmentDetail) => void;
}
