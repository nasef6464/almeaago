export type TaxonomyPathForm = {
  code: string;
  name: string;
  parentPathId: string;
  description: string;
  sortOrder: number;
  color: string;
  icon: string;
  iconUrl: string;
  iconStyle: string;
  showInHome: boolean;
  showInNavbar: boolean;
  showSubjectCards: boolean;
  showMockExamCard: boolean;
  showPackageCard: boolean;
  stageLabel: string;
  stageSelection: string;
};

export type TaxonomyLevelForm = {
  code: string;
  name: string;
  sortOrder: number;
  icon: string;
  iconUrl: string;
};
