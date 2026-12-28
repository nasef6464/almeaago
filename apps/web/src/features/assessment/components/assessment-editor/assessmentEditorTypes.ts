import type { BankDraftCommand } from '../../bankDraftCommand';
import type { AssessmentDetail, AssessmentVersion } from '../../api/assessment-types';
import type { TaxonomyCore } from '../../../content/api/content-types';

export interface AssessmentEditorPanelProps {
  assessmentId?: string;
  bankDraftCommand?: BankDraftCommand;
  taxonomy: TaxonomyCore;
  initialPathId: string;
  initialSubjectId: string;
  initialCode?: string;
  lockCode?: boolean;
  initialSubjectMock?: boolean;
  initialNormalMode?: 'practice' | 'exam';
  initialAccessType?: AssessmentVersion['accessType'];
  embedded?: boolean;
  isAdmin: boolean;
  lockScope: boolean;
  schoolDraftSchoolId?: string;
  getCsrfToken: () => Promise<string>;
  onCancel: () => void;
  onSaved: (assessment: AssessmentDetail) => void;
  onPersisted?: (assessment: AssessmentDetail) => void;
  onUncertainCreate?: (code: string) => void;
  onManagePlacements?: (assessment: AssessmentDetail) => void;
}
