export type MockAccessState =
  | { status: 'checking' }
  | { status: 'allowed'; reason: string }
  | { status: 'locked'; reason: string }
  | { status: 'error'; httpStatus?: number };

export interface MockDeniedCopy {
  message: string;
  upgrade: boolean;
}

const DENIED: Record<string, MockDeniedCopy> = {
  paid_required: { message: 'هذا النموذج يتطلب تفعيل باقة أو صلاحية.', upgrade: true },
  package_required: { message: 'هذا النموذج يتطلب تفعيل باقة أو صلاحية.', upgrade: true },
  directed_assignment_required: { message: 'هذا النموذج خاص بتكليف مباشر من مدرستك.', upgrade: false },
  course_context_required: { message: 'يُفتح هذا النموذج من داخل الدورة المرتبطة به.', upgrade: false },
  unavailable: { message: 'هذا النموذج غير متاح للبدء من هنا حاليًا.', upgrade: false },
};

export function deniedCopy(reason: string): MockDeniedCopy {
  return DENIED[reason] ?? { message: 'هذا النموذج غير متاح للبدء حاليًا.', upgrade: false };
}

export function mockPackagesURL(pathId: string, returnTo: string, subjectId = ''): string {
  const query = new URLSearchParams({ tab: 'packages', contentType: 'mock_exams', returnTo });
  if (subjectId) query.set('subjectId', subjectId);
  return `/category/${encodeURIComponent(pathId)}?${query.toString()}`;
}
