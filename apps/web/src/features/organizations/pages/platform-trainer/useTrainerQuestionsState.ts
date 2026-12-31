import { canDecideTrainerQuestion } from './trainerQuestionReviewPolicy';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { questionBankClient, QuestionBankRequestError, type ApprovedQuestionPreview, type QuestionDetail, type QuestionSummary } from '../../../questionbank/api/questionbank-client';
import type { TrainerScopeState } from './useTrainerScopeState';
import type { TrainerUiState } from './useTrainerUi';
import { useAuth } from '../../../auth/state/AuthProvider';

export type TrainerQuestionPreview = {kind:"staff"; question:QuestionDetail}|{kind:"published";question:ApprovedQuestionPreview};

export type TrainerQuestionsState = ReturnType<typeof useTrainerQuestionsState>;

export function useTrainerQuestionsState(scope: TrainerScopeState, ui: TrainerUiState) {
  const { getCsrfToken, user } = useAuth();
  const { selectedPathId, selectedSubjectId } = scope;
  const { setPreviewLoading, showToast, showError } = ui;

  const [questions, setQuestions] = useState<QuestionSummary[]>([]);

  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [questionRefreshVersion,setQuestionRefreshVersion]=useState(0);

  const [reviewNotesById, setReviewNotesById] = useState<Record<string, string>>({});

  const [previewQuestion, setPreviewQuestion] = useState<TrainerQuestionPreview | null>(null);
  const previewRequest=useRef<AbortController|null>(null);
  const reviewGeneration = useRef<symbol | null>(null);
  const previewKey=JSON.stringify([user?.id,user?.role,selectedPathId,selectedSubjectId,scope.trainerScope]);
  useLayoutEffect(()=>{
    reviewGeneration.current = Symbol();
    previewRequest.current?.abort();previewRequest.current=null;setPreviewQuestion(null);setPreviewLoading(false);
    return ()=>{reviewGeneration.current = null;previewRequest.current?.abort();previewRequest.current=null;};
  },[previewKey, setPreviewLoading]);
  function updateQuestionPreview(updated:QuestionDetail){
    setPreviewQuestion({kind:'staff',question:updated});
    setQuestions(rows=>rows.map(row=>row.id===updated.id?{...row,...updated,text:updated.version.text,imageAssetId:updated.version.imageAssetId,imageUrl:updated.version.imageUrl}:row));
    setQuestionRefreshVersion(v=>v+1);
  }
  function closeQuestionPreview(){previewRequest.current?.abort();previewRequest.current=null;setPreviewQuestion(null);setPreviewLoading(false);}

  const loadQuestions = (signal?: AbortSignal) => {
      setQuestionsLoading(true);
      questionBankClient
        .list({ page: 1, limit: 50 }, signal)
        .then((res) => {
          if (!signal?.aborted) setQuestions(res.items || []);
        })
        .catch((err) => {
          if (!signal?.aborted) showError(err, 'تعذر تحميل أسئلة المدرب.');
        })
        .finally(() => {
          if (!signal?.aborted) setQuestionsLoading(false);
        });
    };

  const handleReviewerDecision = async (q: QuestionSummary, decision: 'approved' | 'rejected') => {
      if (!canDecideTrainerQuestion(user?.id, scope.trainerScope, scope.taxonomy, q)) {
        showError(null, 'المراجعة غير متاحة لهذا السؤال. حدّث قائمة الأسئلة والصلاحيات.');
        return;
      }
      const generation = reviewGeneration.current;
      const current = () => generation !== null && generation === reviewGeneration.current;
      const notes = (reviewNotesById[q.id] || '').trim();
      if (decision === 'rejected' && !notes) {
        showError(null, 'أدخل سبب الإرجاع للتعديل قبل رفض السؤال.');
        return;
      }
      try {
        const csrf = await getCsrfToken();
        if (!current()) return;
        await questionBankClient.workflow(q.id, q.currentVersion, decision, notes, csrf, current);
        if (!current()) return;
        showToast(decision === 'approved' ? '✅ تم اعتماد السؤال أكاديميًا' : '↩️ تم إرجاع السؤال للمؤلف للتعديل');
        loadQuestions();
      } catch (err) {
        if (current()) showError(err, 'تعذر تحديث قرار المراجعة العلمية.');
      }
    };

  const toggleQuestionStatus = async (q: QuestionSummary) => {
      if (q.workflowStatus === 'approved') {
        showToast('ℹ️ السؤال معتمد ولا يمكن للمدرب تغيير حالة الاعتماد ذاتياً.');
        return;
      }
      const nextStatus: 'pending_review' | 'draft' =
        q.workflowStatus === 'pending_review' ? 'draft' : 'pending_review';
      try {
        const csrf = await getCsrfToken();
        await questionBankClient.workflow(
          q.id,
          q.currentVersion || 1,
          nextStatus,
          'مراجعة المدرب',
          csrf,
        );
        loadQuestions();
        showToast(
          nextStatus === 'pending_review'
            ? '✅ تم إرسال السؤال للمراجعة والاعتماد'
            : '⚠️ تم سحب السؤال إلى المسودة',
        );
      } catch (err) {
        showError(err, 'تعذر تحديث حالة السؤال.');
      }
    };

  const handleOpenQuestionPreview = async (q: QuestionSummary) => {
      previewRequest.current?.abort();
      const request=new AbortController();previewRequest.current=request;
      const isCurrent=()=>previewRequest.current===request&&!request.signal.aborted;
      setPreviewQuestion(null);setPreviewLoading(true);
      try {
        const {question}=await questionBankClient.get(q.id,request.signal);
        if(isCurrent())setPreviewQuestion({kind:'staff',question});
      } catch(error) {
        if(!isCurrent())return;
        // Only an explicitly forbidden editorial read may fall back to a
        // published, read-only preview. Never fabricate a staff revision
        // using the draft list's media, metadata, or assignments.
        if(!(error instanceof QuestionBankRequestError)||error.status!==403){
          showError(error,'تعذر تحميل تفاصيل السؤال للمعاينة.');return;
        }
        try {
          const {question}=await questionBankClient.getApprovedQuestionPreview(q.id,request.signal);
          if(isCurrent())setPreviewQuestion({kind:'published',question});
        }catch(err){if(isCurrent())showError(err,'تعذر تحميل تفاصيل السؤال للمعاينة.');}
      } finally {if(isCurrent())setPreviewLoading(false);}
    };

  const handleDeleteQuestion = async (q: QuestionSummary) => {
      try {
        const csrf = await getCsrfToken();
        await questionBankClient.deleteQuestion(q.id, csrf);
        setQuestions((prev) => prev.filter((item) => item.id !== q.id));
        showToast('🗑️ تم حذف السؤال من بنك المدرب.');
      } catch (err) {
        showError(err, 'تعذر حذف السؤال.');
      }
    };

  return {
    questions,
    setQuestions,
    questionsLoading,
    setQuestionsLoading,
    reviewNotesById,
    setReviewNotesById,
    previewQuestion,
    setPreviewQuestion,
    closeQuestionPreview,
    updateQuestionPreview,
    questionRefreshVersion,
    loadQuestions,
    handleReviewerDecision,
    toggleQuestionStatus,
    handleOpenQuestionPreview,
    handleDeleteQuestion,
  };
}
