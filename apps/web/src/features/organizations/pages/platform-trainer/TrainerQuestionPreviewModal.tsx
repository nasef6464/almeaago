import {useState} from 'react';
import {useAuth} from '../../../auth/state/AuthProvider';
import {QuestionReviewContent} from '../../../questionbank/components/QuestionReviewContent';
import {QuestionContentEditor} from '../../../questionbank/components/QuestionContentEditor';
import {QuestionPresentationEditor} from '../../../questionbank/components/QuestionPresentationEditor';
import {QuestionImageZoomModal} from '../../../assessment/components/QuestionImageZoomModal';
import {QuestionRichContent} from '../../../../shared/components/QuestionRichContent';
import {optionLabel,pathPresentation} from '../../../../shared/questionPresentation';
import {useTrainerDashboard} from './TrainerDashboardContext';
import {statusLabel} from './trainerDashboardUtils';

/** Staff and published preview are distinct data contracts. An approved public
 * result never acquires draft fields, editing controls or a reviewer verdict. */
export function TrainerQuestionPreviewModal(){
  const {previewQuestion:preview,previewLoading,closeQuestionPreview,updateQuestionPreview,taxonomy,trainerScope,user}=useTrainerDashboard();
  const {getCsrfToken}=useAuth();
  const [zoom,setZoom]=useState<string|null>(null);
  const [notice,setNotice]=useState('');
  const q=preview?.question;
  const staff=preview?.kind==='staff'?preview.question:undefined;
  const published=preview?.kind==='published'?preview.question:undefined;
  const path=taxonomy?.paths.find(p=>p.id===q?.pathId);
  const pathDescriptor=q?.pathCode||path?.code||path?.name||'';
  const presentation=pathPresentation(q?.learnerPresentation,pathDescriptor);
  const canEdit=Boolean(staff&&user?.id&&trainerScope?.userId===user.id&&trainerScope.permissions.manageQuestions&&
    (trainerScope.pathIds.includes(staff.pathId)||trainerScope.subjectIds.includes(staff.subjectId))&&
    (staff.assignedTeacherId===user.id||(staff.ownerType==='teacher'&&staff.ownerId===user.id))&&
    (staff.workflowStatus==='draft'||staff.workflowStatus==='rejected'||staff.workflowStatus==='pending_review'));
  const content=staff?{...staff,text:staff.version.text,imageAssetId:staff.version.imageAssetId,imageUrl:staff.version.imageUrl,optionsEmbeddedInImage:staff.version.optionsEmbeddedInImage,type:staff.version.type}:
    published?{id:published.id,questionCode:published.questionCode,currentVersion:published.version,text:published.text,imageAssetId:published.imageAssetId,imageUrl:published.imageUrl,optionsEmbeddedInImage:published.optionsEmbeddedInImage,type:published.type??'mcq' as const,options:published.options,learnerPresentation:published.learnerPresentation}:null;
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" dir="rtl">
    <article role="dialog" aria-modal="true" aria-label="معاينة السؤال التدريبي" className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-3xl bg-white p-4 sm:p-6 shadow-2xl space-y-4">
      <header className="flex items-center justify-between border-b pb-3">
        <div><h3 className="text-base font-black">معاينة السؤال التدريبي</h3>{q&&<p dir="ltr" className="text-xs text-slate-600">{q.questionCode} · v{staff?.currentVersion??published?.version}</p>}</div>
        <button type="button" onClick={closeQuestionPreview} className="rounded-lg border px-3 py-2 font-bold">إغلاق المعاينة</button>
      </header>
      {previewLoading?<p role="status">جارٍ جلب خيارات السؤال...</p>:content&&<QuestionReviewContent row={content} pathDescriptor={pathDescriptor} onZoom={setZoom}/>}
      {!previewLoading&&published&&<p role="status" className="rounded-lg bg-slate-50 p-2 text-xs">معاينة الإصدار المنشور فقط؛ لا تتاح بيانات المراجعة أو التعديل.</p>}
      {!previewLoading&&staff&&<>
        {staff.version.correctOptionIndex!=null&&<p className="rounded-lg bg-emerald-50 p-2 text-xs font-bold">الإجابة الصحيحة: {optionLabel(staff.version.correctOptionIndex,presentation)}</p>}
        {staff.version.explanation&&<div className="rounded-lg bg-indigo-50 p-3 text-sm"><b>الشرح:</b> <QuestionRichContent value={staff.version.explanation} presentation={presentation}/></div>}
        <p className="text-xs font-bold">{statusLabel(staff.workflowStatus)}</p>
        {canEdit&&<>
          <QuestionPresentationEditor key={staff.id+"-presentation-"+staff.currentVersion} question={staff} getCsrf={getCsrfToken} onUpdated={updateQuestionPreview}/>
          <QuestionContentEditor key={staff.id+"-content-"+staff.currentVersion} question={staff} presentation={presentation} skills={(taxonomy?.skills??[]).filter(sk=>sk.subjectId===staff.subjectId)} isAdmin={false} canEditClassification={canEdit} getCsrf={getCsrfToken} onUpdated={(updated,message)=>{setNotice(message??'');updateQuestionPreview(updated);}}/>
          {notice&&<p role="status">{notice}</p>}
        </>}
      </>}
    </article>
    {zoom&&<QuestionImageZoomModal imageUrl={zoom} onClose={()=>setZoom(null)}/>}
  </div>;
}
