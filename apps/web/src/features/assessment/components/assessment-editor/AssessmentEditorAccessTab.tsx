import type { AssessmentVersion } from '../../api/assessment-types';
import { PreparedQuizAdminPanel } from '../PreparedQuizAdminPanel';
import { useAssessmentEditorModel } from './AssessmentEditorContext';

export function AssessmentEditorAccessTab() {
  const { p, activeTab, detail, version, setVersion, effectiveId, isVisible, setIsVisible, visibilitySaving, changeApprovedVisibility } = useAssessmentEditorModel();

  return (
    <>
      {activeTab === 'access' ? (
        <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-gray-800">الصلاحيات والنشر</h2>
          <div>
            <label htmlFor="assessment-access-type" className="mb-2 block text-sm font-bold text-gray-700">نوع الوصول</label>
            <select
              id="assessment-access-type"
              aria-label="سياسة وصول الاختبار"
              value={version.accessType}
              disabled={Boolean(p.schoolDraftSchoolId) || detail?.workflowStatus === 'approved' || detail?.workflowStatus === 'archived'}
              onChange={(e) => setVersion((v) => ({ ...v, accessType: e.target.value as AssessmentVersion['accessType'] }))}
              className="w-full rounded-lg border border-gray-300 px-4 py-2 disabled:bg-gray-100"
            >
              <option value="free">مجاني للجميع</option>
              <option value="paid">ضمن باقة / يحتاج تفعيل</option>
              <option value="private">خاص وموجه</option>
              <option value="course_only">داخل الدورات فقط</option>
            </select>
            {version.accessType === 'private' ? <p className="mt-2 text-xs text-gray-600">لا يتاح الوصول المباشر لهذا الاختبار؛ يحتاج الطالب إلى تعيين موجه.</p> : null}
            {version.accessType === 'course_only' ? <p className="mt-2 text-xs text-gray-600">يفتح من موضع مرتبط بدورة مع تحقق صلاحية الوصول للدورة.</p> : null}
          </div>
          <label className="flex items-center gap-3 border-t border-gray-100 pt-4 text-sm font-bold text-gray-800">
            <input
              type="checkbox"
              checked={isVisible}
              disabled={Boolean(p.schoolDraftSchoolId) || visibilitySaving || detail?.workflowStatus === 'archived' || (detail?.workflowStatus === 'approved' && !p.isAdmin)}
              onChange={(e) => {
                if (detail?.workflowStatus === 'approved') void changeApprovedVisibility(e.target.checked);
                else setIsVisible(e.target.checked);
              }}
              className="h-4 w-4 accent-indigo-600"
            />
            إظهار الاختبار للطلاب
          </label>
          <p className="text-xs text-gray-600">{p.schoolDraftSchoolId ? 'تبقى هذه المسودة خاصة حتى تنشرها للفصول المسندة إليك من قائمة المسودات.' : detail?.workflowStatus === 'approved' ? 'تغيير الظهور يُحفظ فورًا ولا يغيّر حالة النشر. إخفاء الاختبار قد يمنع إتاحته في التعيينات والجلسات المرتبطة حتى إعادة إظهاره.' : 'تُحفظ إعدادات الظهور والوصول مع الاختبار؛ يلزم اعتماد الاختبار ونشره قبل إتاحته.'}</p>
          {detail?.workflowStatus === 'approved' || detail?.workflowStatus === 'archived' ? (
            <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800">لا يمكن تعديل نوع الوصول بالحفظ العادي بعد اعتماد الاختبار أو أرشفته.</p>
          ) : null}
          {p.isAdmin && effectiveId && version.kind === 'normal' && detail?.workflowStatus !== 'archived' && <PreparedQuizAdminPanel assessmentId={effectiveId} getCsrfToken={p.getCsrfToken} />}
        </section>
      ) : null}
    </>
  );
}
