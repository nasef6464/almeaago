import type { CourseSummary, LibrarySummary } from '../../content/api/content-types';
import type { AssessmentSummary } from '../../assessment/api/assessment-types';
import type { CommerceProduct } from '../../commerce/api/commerce-types';

type PathReadinessInput = {
  pathId:string;
  subjects:ReadonlyArray<{id:string;pathId?:string|null}>;
  courses:CourseSummary[];
  packages:CommerceProduct[]; // Already filtered by the commerce scope query.
  quizzes:AssessmentSummary[];
  libraryItems:LibrarySummary[];
};
export type PathReadinessSummary = { total:number; visible:number; hidden:number; subjects:number; packages:number };

export function buildPathReadinessSummary({pathId,subjects,courses,packages,quizzes,libraryItems}:PathReadinessInput):PathReadinessSummary {
  const scopedCourses = courses.filter(c => c.pathId === pathId);
  const scopedPackages = packages.filter(p => p.productType === 'package');
  const scopedQuizzes = quizzes.filter(q => q.pathId === pathId);
  const scopedLibrary = libraryItems.filter(l => l.pathId === pathId);
  const visiblePackages = scopedPackages.filter(p => p.status === 'active' && p.isVisible).length;
  const total = scopedCourses.length + scopedPackages.length + scopedQuizzes.length + scopedLibrary.length;
  const visible = scopedCourses.filter(c=>c.workflowStatus==='approved' && c.isVisible && c.isPublished).length
    + visiblePackages
    + scopedQuizzes.filter(q=>q.workflowStatus==='approved' && q.isPublished && q.isVisible!==false).length
    + scopedLibrary.filter(l=>l.workflowStatus==='approved' && l.isVisible).length;
  return {total,visible,hidden:total-visible,subjects:subjects.filter(s=>s.pathId===pathId).length,packages:visiblePackages};
}
