import type { CommerceContentType } from '../commerce/api/commerce-types';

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

export type TaxonomySubjectForm = {
  code: string;
  name: string;
  levelId: string;
  sortOrder: number;
  color: string;
  icon: string;
  iconUrl: string;
  iconStyle: string;
};

export type TaxonomySkillForm = {
  code: string;
  name: string;
  parentSkillId: string;
  description: string;
  kind: 'main' | 'sub';
  sortOrder: number;
};

export type TaxonomyPackageScope = {
  id: string;
  subjectId: string;
  contentTypes: CommerceContentType[];
};
export type TaxonomyPackageForm = {
  mode: 'create' | 'edit' | 'copy';
  expected?: {id:string;revision:number};
  copySource?: {id:string;revision:number};
  code: string;
  name: string;
  priceMinor: number;
  description: string;
  validityDays: number | null;
  isVisible: boolean;
  scopes: TaxonomyPackageScope[];
};

export type TaxonomyMockForm = {
  title: string;
  code: string;
  durationMinutes: number;
  passingScore: number;
};

export type TaxonomyLibraryForm = {
  title: string;
  url: string;
  description: string;
};
