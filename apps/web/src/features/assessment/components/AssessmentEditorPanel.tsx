import { normalizedBankName, type BankDraftCommand } from '../bankDraftCommand';
import { useQuestionCollections } from '../../questionbank/components/QuestionCollections';
import {
  ArrowRight,
  Plus,
  Search,
  Trash2,
  Sparkles,
  Clock,
  CheckCircle2,
  Lock,
  Layers,
  Settings,
  FileQuestion,
  ZoomIn,
  Sliders,
  ChevronDown,
  ChevronUp,
  Award,
  HelpCircle,
  AlertCircle,
  Eye,
  X,
  Users,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { assessmentClient, AssessmentHttpError } from '../api/assessment-client';
import { assessmentPlacementClient } from '../api/assessment-placement-client';
import type {
  AssessmentDetail,
  AssessmentQuestionPlacement,
  AssessmentSection,
  AssessmentVersion,
  AssessmentWorkflowStatus,
  QuestionSummary,
} from '../api/assessment-types';
import type { TaxonomyCore } from '../../content/api/content-types';
import { QuestionImageZoomModal } from './QuestionImageZoomModal';
import { allocateBankMix, bankMixQuotas, shuffleBankItems, type BankMix } from '../collectionMix';
import { PreparedQuizAdminPanel } from './PreparedQuizAdminPanel';

interface Props {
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

const baseVersion = (pathId: string, subjectId: string): AssessmentVersion => ({
  version: 1,
  accessType: 'free',
  title: '',
  description: '',
  pathId,
  subjectId,
  kind: 'normal',
  normalMode: 'exam',
  showExplanations: true,
  showAnswers: true,
  showResultsReport: true,
  returnToSourceOnFinish: false,
  maxAttempts: 1,
  passingScore: 60,
  timeLimitSeconds: 3600, // 60 minutes default
  randomizeQuestions: false,
  randomizeOptions: false,
  showProgressBar: true,
  requireAnswerBeforeNext: false,
  allowQuestionReview: true,
  optionLayout: 'auto',
  mockCategory: '',
  mockTargetScore: null,
  mockStrictSectionLock: null,
  mockPresentationMode: '',
  presentation: {},
  revisionNote: '',
});

function editableFingerprint(code: string, isVisible: boolean, version: AssessmentVersion, sections: AssessmentSection[], questions: AssessmentQuestionPlacement[]) {
  return JSON.stringify({ code: code.trim(), isVisible, version: { ...version, timeLimitSeconds: version.timeLimitSeconds ? Number(version.timeLimitSeconds) : null }, sections, questions });
}

function presentationObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function sourceIDs(value: unknown): string[] {
  const ids=presentationObject(value).questionBankCollectionIds;
  return Array.isArray(ids)?ids.filter((id):id is string=>typeof id==='string'):[];
}
export function AssessmentEditorPanel(p: Props) {
  const command=p.isAdmin && !p.assessmentId?p.bankDraftCommand:undefined;
  const [activeTab, setActiveTab] = useState<'info' | 'sections' | 'questions' | 'settings' | 'access'>('info');
  const [detail, setDetail] = useState<AssessmentDetail | null>(null);
  const [code, setCode] = useState('');
  const [version, setVersion] = useState<AssessmentVersion>(() => baseVersion(p.initialPathId, p.initialSubjectId));
  const [sections, setSections] = useState<AssessmentSection[]>([]);
  const [questions, setQuestions] = useState<AssessmentQuestionPlacement[]>([]);
  const [qRows, setQRows] = useState<QuestionSummary[]>([]);
  const [qKnown, setQKnown] = useState<Record<string, QuestionSummary>>({});
  const [qPagination, setQPagination] = useState({ scope: '', page: 1 });
  const [qHasMore, setQHasMore] = useState(false);
  const [qLoading, setQLoading] = useState(false);
  const [qError, setQError] = useState('');
  const [qReload, setQReload] = useState(0);
  const [qSearch, setQSearch] = useState('');
  const [questionSubjectId, setQuestionSubjectId] = useState('');
  const [qDifficulty, setQDifficulty] = useState<string>('all');
  const sourceSubject = version.kind === 'mock' ? questionSubjectId : version.subjectId;
  const sourceBanks = useQuestionCollections(p.isAdmin ? version.pathId : '', sourceSubject, 0);
  const commandBankScope=JSON.stringify([version.pathId,sourceSubject]);
  const [commandBankChoice,setCommandBankChoice]=useState({scope:'',id:''});
  const commandBankMatches=command?sourceBanks.items.filter(bank=>normalizedBankName(bank.name)===command.bankName):[];
  const chosenCommandBank=commandBankChoice.scope===commandBankScope
    ?sourceBanks.items.find(bank=>bank.id===commandBankChoice.id)
    :commandBankMatches.length===1?commandBankMatches[0]:undefined;
  const [preparedDrafts,setPreparedDrafts]=useState<{
    groups:QuestionSummary[][]; index:number; bankId:string; bankName:string; pathId:string; subjectId:string; prefix:string;
  }>();
  const [bankFilter, setBankFilter] = useState({ subject: '', id: '' });
  const selectedSource = bankFilter.subject === sourceSubject ? bankFilter.id : '';
  const qScope = JSON.stringify([version.kind, version.pathId, version.subjectId, questionSubjectId, qSearch, qDifficulty, selectedSource]);
  function rememberSource(id: string) {
    if (!id) return;
    setVersion(v => {
      const earlier = sourceIDs(v.presentation);
      return { ...v, presentation: { ...presentationObject(v.presentation), questionBankCollectionIds: [...new Set([...earlier, id])] } };
    });
  }
  const sourcePicker = (pathId:string,subjectId:string,search:string,difficulty:string,page:number,bank:string,signal:AbortSignal) =>
    assessmentClient.questions(pathId,subjectId,search,difficulty,100,signal,page,bank);

  const qPage = qPagination.scope === qScope ? qPagination.page : 1;
  const [loading, setLoading] = useState(Boolean(p.assessmentId));
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [createdId, setCreatedId] = useState('');
  const [writeUncertain, setWriteUncertain] = useState(false);
  const savedWrite = useRef<{ assessment: AssessmentDetail; fingerprint: string } | null>(null);
  const effectiveId = p.assessmentId || createdId;
  const [isVisible, setIsVisible] = useState(true);
  const [visibilitySaving, setVisibilitySaving] = useState(false);
  const [error, setError] = useState('');
  const [successNotice, setSuccessNotice] = useState('');
  const [reviewNotes, setReviewNotes] = useState('');
  const [rejectionNoticeFailed, setRejectionNoticeFailed] = useState(false);

  // Zoom modal state
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

  // Auto-generation modal
  const [showAutoGenerate, setShowAutoGenerate] = useState(false);
  const [autoGenerating, setAutoGenerating] = useState(false);
  const autoGenerationRef = useRef<AbortController | null>(null);
  const [autoGenCount, setAutoGenCount] = useState<number>(20);
  const [autoGenDifficulty, setAutoGenDifficulty] = useState<string>('all');
  const [autoGenSectionId, setAutoGenSectionId] = useState<string>('');
  const mixScope=JSON.stringify([version.pathId,sourceSubject]);
  const [mixInput,setMixInput]=useState({scope:'', values:{} as Record<string,number>});
  const mixValues=mixInput.scope===mixScope?mixInput.values:{};
  const mixWeights=sourceBanks.items.flatMap(bank=>mixValues[bank.id] ? [{bankId:bank.id,percent:mixValues[bank.id]}] : []);
  const savedMix=presentationObject(version.presentation).questionBankMix as BankMix | undefined;
  const savedMixQuotas=savedMix && Array.isArray(savedMix.weights) ? bankMixQuotas(savedMix) : null;
  const questionCountRef=useRef(questions.length);
  questionCountRef.current=questions.length;


  useEffect(() => {
    if (!p.assessmentId) return;
    const c = new AbortController();
    savedWrite.current = null;
    setLoading(true);
    setError('');
    assessmentClient
      .get(p.assessmentId, c.signal)
      .then((r) => {
        if (c.signal.aborted) return;
        setDetail(r.assessment);
        setCode(r.assessment.code);
        setVersion(r.assessment.version);
        setIsVisible(r.assessment.isVisible);
        setSections(r.assessment.sections || []);
        setQuestions(r.assessment.questions || []);
        savedWrite.current = { assessment: r.assessment, fingerprint: editableFingerprint(r.assessment.code, r.assessment.isVisible, r.assessment.version, r.assessment.sections || [], r.assessment.questions || []) };
      })
      .catch((e) => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'تعذر تحميل الاختبار'); })
      .finally(() => { if (!c.signal.aborted) setLoading(false); });
    return () => c.abort();
  }, [p.assessmentId]);

  const subjects = useMemo(
    () => p.taxonomy.subjects.filter((s) => s.pathId === version.pathId),
    [p.taxonomy.subjects, version.pathId]
  );

  const selectedPath = useMemo(
    () => p.taxonomy.paths.find((path) => path.id === version.pathId),
    [p.taxonomy.paths, version.pathId]
  );

  const isTahsili = useMemo(
    () =>
      (selectedPath?.code || '').toUpperCase().includes('TAHSILI') ||
      (selectedPath?.name || '').includes('تحصيلي'),
    [selectedPath]
  );

  const isQudrat = useMemo(
    () =>
      (selectedPath?.code || '').toUpperCase().includes('QUDRAT') ||
      (selectedPath?.name || '').includes('قدرات'),
    [selectedPath]
  );

  // Load questions for picking
  useEffect(() => {
    const searchSubject = version.kind === 'mock' ? questionSubjectId : version.subjectId;
    if (!version.pathId || !searchSubject) {
      setQRows([]);
      setQHasMore(false);
      setQError('');
      setQLoading(false);
      return;
    }
    const c = new AbortController();
    setQRows([]);
    setQHasMore(false);
    setQError('');
    setQLoading(true);
    const t = window.setTimeout(
      () =>
        sourcePicker(version.pathId, searchSubject, qSearch.trim(), qDifficulty, qPage, selectedSource, c.signal)
          .then((r) => { if (!c.signal.aborted) { setQRows(r.items); setQHasMore(r.hasMore); setQKnown((known) => ({ ...known, ...Object.fromEntries(r.items.map((item) => [item.id, item])) })); } })
          .catch(() => { if (!c.signal.aborted) setQError('تعذر تحميل بنك الأسئلة. تحقق من الصلاحية أو الاتصال ثم حاول مجددًا.'); })
          .finally(() => { if (!c.signal.aborted) setQLoading(false); }),
      250
    );
    return () => {
      window.clearTimeout(t);
      c.abort();
    };
  }, [qSearch, qDifficulty, qReload, qPage, selectedSource, questionSubjectId, version.kind, version.pathId, version.subjectId]);

  // Add individual question
  function addQuestion(q: QuestionSummary, targetSectionId = '') {
    if (questions.some((x) => x.questionId === q.id)) return;
    if (savedMix) { setError('امسح توزيع نسب البنوك أولًا إذا أردت إضافة سؤال يدويًا.'); return; }

    rememberSource(selectedSource);
    setQuestions((x) => [
      ...x,
      {
        questionId: q.id,
        questionVersion: q.currentVersion,
        sectionId: targetSectionId || (version.kind === 'mock' ? '' : sections[0]?.id ?? ''),
        sortOrder: x.length + 1,
        points: 1,
      },
    ]);
  }

  // Remove individual question
  function removeQuestion(index: number) {
    setQuestions((prev) => prev.filter((_, i) => i !== index));
  }

  useEffect(() => () => { autoGenerationRef.current?.abort(); }, [version.pathId, version.subjectId, version.kind, questionSubjectId, selectedSource]);

  function cancelAutoGeneration() {
    autoGenerationRef.current?.abort();
  }

  function canReplaceSections() {
    if (questions.some((question) => question.sectionId && sections.some((section) => section.id === question.sectionId))) {
      setError('انقل الأسئلة المرتبطة بالأقسام أو احذفها قبل استبدال الأقسام.');
      return false;
    }
    cancelAutoGeneration();
    setAutoGenSectionId('');
    setError('');
    return true;
  }

  // Sample the whole approved subject bank, not just the visible first page.
  async function handleAutoGenerate() {
    const subjectId = version.kind === 'mock' ? questionSubjectId : version.subjectId;
    if (version.kind === 'mock' && (!autoGenSectionId || !sections.some((section) => section.id === autoGenSectionId))) {
      setError('أضف قسمًا للمحاكي واختره قبل توليد أسئلته.');
      return;
    }
    if (!version.pathId || !subjectId || autoGenerating) {
      setError('اختر المسار والمادة قبل اختيار الأسئلة عشوائيًا.');
      return;
    }
    const targetSection = sections.find((section) => section.id === autoGenSectionId);
    if (version.kind === 'mock' && targetSection?.subjectId && targetSection.subjectId !== subjectId) {
      setError('مادة بنك الأسئلة لا تطابق مادة القسم المحدد.');
      return;
    }
    if (mixWeights.length > 0) {
      const mix={count:autoGenCount,weights:mixWeights};
      const quotas=bankMixQuotas(mix);
      if (!p.isAdmin || !quotas) { setError('اختر من بنكَين إلى ١٠ بنوك بنِسَب صحيحة مجموعها ١٠٠٪، وبعدد يسمح بسؤال واحد على الأقل لكل بنك.'); return; }
      if (questions.length) { setError('اختيار الاختبار بالنِّسب يبدأ من مسودة بلا أسئلة، حتى يظل التوزيع دقيقًا.'); return; }
      const controller=new AbortController();
      autoGenerationRef.current?.abort();
      autoGenerationRef.current=controller;
      setAutoGenerating(true);
      setError('');
      try {
        const candidates: QuestionSummary[][]=[];
        for (const w of mix.weights) {
          const rows=new Map<string,QuestionSummary>();
          for (let page=1;;page++) {
            if (page>100) throw new Error('نتائج البنك كثيرة. ضيّق نطاق الاختيار قبل التوزيع.');
            const result=await sourcePicker(version.pathId,subjectId,'',autoGenDifficulty,page,w.bankId,controller.signal);
            if (controller.signal.aborted) return;
            for(const item of result.items) if (item.ownerType==='platform') rows.set(item.id,item);
            if(!result.hasMore) break;
          }
          candidates.push(shuffleBankItems([...rows.values()]));
        }
        if (controller.signal.aborted) return;
        const chosen=allocateBankMix(quotas,candidates);
        if (!chosen) { setError('الأسئلة المؤهلة لا تكفي لتوزيع النسب من غير تكرار. لم تُضف أي أسئلة.'); return; }
        if (questionCountRef.current !== 0) {setError('تغيّرت أسئلة المسودة. لم تُضف أسئلة جديدة.'); return;}
        const items=shuffleBankItems(chosen);
        setVersion(v=>({...v,presentation:{...presentationObject(v.presentation),
          questionBankCollectionIds:mix.weights.map(w=>w.bankId),questionBankMix:mix}}));
        setQKnown(known=>({...known,...Object.fromEntries(items.map(q=>[q.id,q]))}));
        setQuestions(items.map((q,i)=>({questionId:q.id,questionVersion:q.currentVersion,sectionId:autoGenSectionId,sortOrder:i+1,points:1})));
        setShowAutoGenerate(false);
        setSuccessNotice(`تم اختيار ${items.length} سؤال بنِسَب البنوك المطلوبة.`);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'تعذر اختيار أسئلة البنوك.');
      } finally {
        if (autoGenerationRef.current===controller){ autoGenerationRef.current=null;setAutoGenerating(false); }
      }
      return;
    }
    if (savedMix) { setError('امسح توزيع نسب البنوك أولًا لاختيار أسئلة إضافية.'); return; }
    const remaining = Math.min(autoGenCount, Math.max(0, 500 - questions.length));
    if (!remaining) { setError('وصل الاختبار للحد الأقصى لعدد الأسئلة.'); return; }
    const controller = new AbortController();
    autoGenerationRef.current?.abort();
    autoGenerationRef.current = controller;
    setAutoGenerating(true);
    setError('');
    const excluded = new Set(questions.map((question) => question.questionId));
    const seen = new Set<string>();
    const chosen: QuestionSummary[] = [];
    let matching = 0;
    try {
      let page = 1;
      let hasMore = true;
      while (hasMore) {
        if (page > 1000) throw new Error('تعذر إكمال قراءة صفحات بنك الأسئلة.');
        const result = await sourcePicker(version.pathId, subjectId, '', autoGenDifficulty, page, selectedSource, controller.signal);
        for (const question of result.items) {
          if (excluded.has(question.id) || seen.has(question.id)) continue;
          seen.add(question.id);
          matching++;
          if (chosen.length < remaining) chosen.push(question);
          else {
            const position = Math.floor(Math.random() * matching);
            if (position < remaining) chosen[position] = question;
          }
        }
        hasMore = result.hasMore;
        page++;
      }
      if (controller.signal.aborted) return;
      if (!chosen.length) { setError('لم يتم العثور على أسئلة تطابق معايير التوليد التلقائي.'); return; }
      setQKnown((known) => ({ ...known, ...Object.fromEntries(chosen.map((item) => [item.id, item])) }));
      if (selectedSource && chosen.length < remaining) { setError(`البنك المختار فيه ${chosen.length} سؤال مؤهل فقط من ${remaining} مطلوب.`); return; }
      rememberSource(selectedSource);
      const targetSectionId = autoGenSectionId;
      setQuestions((current) => {
        const existing = new Set(current.map((question) => question.questionId));
        const additions = chosen.filter((question) => !existing.has(question.id)).slice(0, Math.max(0, 500 - current.length));
        return [...current, ...additions.map((question, index) => ({ questionId: question.id, questionVersion: question.currentVersion, sectionId: targetSectionId, sortOrder: current.length + index + 1, points: 1 }))];
      });
      setShowAutoGenerate(false);
      setSuccessNotice(`تم اختيار ${chosen.length} سؤال من بنك المادة${chosen.length < autoGenCount ? '؛ المتاح أقل من العدد المطلوب' : ''}.`);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'تعذر اختيار أسئلة البنك.');
    } finally {
      if (autoGenerationRef.current === controller) { autoGenerationRef.current = null; setAutoGenerating(false); }
    }
  }

  function showPreparedDraft(batch:NonNullable<typeof preparedDrafts>) {
    const items=batch.groups[batch.index];
    const number=batch.index+1;
    setPreparedDrafts(batch);
    setCode(`${batch.prefix}-${number}`);
    setVersion({...baseVersion(batch.pathId,batch.subjectId),title:`اختبار ${batch.bankName} - ${number}`,
      presentation:{questionBankCollectionIds:[batch.bankId]}});
    setSections([]);
    setQuestions(items.map((q,index)=>({questionId:q.id,questionVersion:q.currentVersion,sectionId:'',sortOrder:index+1,points:1})));
    setQKnown(Object.fromEntries(items.map(item=>[item.id,item])));
    setQSearch('');
    setActiveTab('questions');
  }

  async function prepareCommandDrafts() {
    if (!command || !chosenCommandBank || preparedDrafts || effectiveId || autoGenerationRef.current) return;
    if (version.kind!=='normal' || !version.pathId || !version.subjectId || questions.length) {
      setError('اختر مسارًا ومادة لاختبار عادي بلا أسئلة قبل تجهيز المسودة.');
      return;
    }
    const bank=chosenCommandBank;
    const controller=new AbortController();
    autoGenerationRef.current=controller;
    setAutoGenerating(true);
    setError('');
    const needed=command.forms*command.count;
    const sample:QuestionSummary[]=[];
    const seen=new Set<string>();
    try {
      for(let page=1;;page++){
        if(page>100) throw new Error('تعذر استكمال قراءة البنك. لم تُجهّز مسودات.');
        const result=await sourcePicker(version.pathId,version.subjectId,'','all',page,bank.id,controller.signal);
        if(controller.signal.aborted)return;
        for(const item of result.items){
          if(item.ownerType!=='platform' || item.workflowStatus!=='approved' || item.pathId!==version.pathId || item.subjectId!==version.subjectId || seen.has(item.id))continue;
          seen.add(item.id);
          if(sample.length<needed) sample.push(item);
          else {
            const position=Math.floor(Math.random()*seen.size);
            if(position<needed)sample[position]=item;
          }
        }
        if(!result.hasMore)break;
      }
      if(controller.signal.aborted)return;
      if(sample.length<needed){setError(`البنك فيه ${sample.length} سؤال مؤهل من ${needed} مطلوب. لم تُجهّز أي مسودة.`);return;}
      if(questionCountRef.current){setError('تغيّرت أسئلة الاختبار. لم تُجهّز المسودات.');return;}
      const shuffled=shuffleBankItems(sample);
      const groups=Array.from({length:command.forms},(_,i)=>shuffled.slice(i*command.count,(i+1)*command.count));
      showPreparedDraft({groups,index:0,bankId:bank.id,bankName:bank.name,pathId:version.pathId,subjectId:version.subjectId,
        prefix:`BANK-${crypto.randomUUID().slice(0,12)}`});
      setSuccessNotice('راجع الأسئلة قبل حفظ المسودة. لم يُحفَظ أو يُنشَر شيء تلقائيًا.');
    }catch(cause){
      if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:'تعذر تجهيز مسودات البنك.');
    }finally{
      if(autoGenerationRef.current===controller){autoGenerationRef.current=null;setAutoGenerating(false);}
    }
  }

  // Generate standard Tahsili Qiyas Sections (4 sections x 25 min)
  function generateTahsiliSections() {
    if (!canReplaceSections()) return;
    const mathSubj = subjects.find((s) => s.code.includes('MATH') || s.name.includes('رياضيات'));
    const physSubj = subjects.find((s) => s.code.includes('PHYS') || s.name.includes('فيزياء'));
    const chemSubj = subjects.find((s) => s.code.includes('CHEM') || s.name.includes('كيمياء'));
    const bioSubj = subjects.find((s) => s.code.includes('BIO') || s.name.includes('أحياء') || s.name.includes('احياء'));

    const tahsiliSections: AssessmentSection[] = [
      {
        id: crypto.randomUUID(),
        title: 'القسم الأول — الرياضيات',
        subjectId: mathSubj?.id || version.subjectId,
        sortOrder: 1,
        timeLimitSeconds: 1500, // 25 min
        domain: 'math',
        strictLock: version.mockPresentationMode !== 'flexible',
      },
      {
        id: crypto.randomUUID(),
        title: 'القسم الثاني — الفيزياء',
        subjectId: physSubj?.id || version.subjectId,
        sortOrder: 2,
        timeLimitSeconds: 1500, // 25 min
        domain: 'physics',
        strictLock: version.mockPresentationMode !== 'flexible',
      },
      {
        id: crypto.randomUUID(),
        title: 'القسم الثالث — الكيمياء',
        subjectId: chemSubj?.id || version.subjectId,
        sortOrder: 3,
        timeLimitSeconds: 1500, // 25 min
        domain: 'chemistry',
        strictLock: version.mockPresentationMode !== 'flexible',
      },
      {
        id: crypto.randomUUID(),
        title: 'القسم الرابع — الأحياء',
        subjectId: bioSubj?.id || version.subjectId,
        sortOrder: 4,
        timeLimitSeconds: 1500, // 25 min
        domain: 'biology',
        strictLock: version.mockPresentationMode !== 'flexible',
      },
    ];

    setSections(tahsiliSections);
    setVersion((v) => ({
      ...v,
      kind: 'mock',
      normalMode: '',
      mockCategory: 'tahsili',
      mockTargetScore: v.mockTargetScore ?? v.passingScore,
      mockStrictSectionLock: v.mockPresentationMode !== 'flexible',
      mockPresentationMode: v.mockPresentationMode || 'qiyas_strict',
      timeLimitSeconds: 6000, // 100 min total
    }));
    setSuccessNotice('تم توليد أقسام محاكي التحصيلي القياسي (4 أقسام × 25 دقيقة) بنجاح.');
  }

  // Generate standard Qudrat Qiyas Sections (5 sections x 25 min)
  function generateQudratSections() {
    if (!canReplaceSections()) return;
    const quantSubj = subjects.find((s) => s.code.includes('QUANT') || s.name.includes('كمي'));
    const verbalSubj = subjects.find((s) => s.code.includes('VERBAL') || s.name.includes('لفظي'));

    const qudratSections: AssessmentSection[] = [
      {
        id: crypto.randomUUID(),
        title: 'القسم الأول — كمي',
        subjectId: quantSubj?.id || version.subjectId,
        sortOrder: 1,
        timeLimitSeconds: 1500,
        domain: 'quantitative',
        strictLock: version.mockPresentationMode !== 'flexible',
      },
      {
        id: crypto.randomUUID(),
        title: 'القسم الثاني — لفظي',
        subjectId: verbalSubj?.id || version.subjectId,
        sortOrder: 2,
        timeLimitSeconds: 1500,
        domain: 'verbal',
        strictLock: version.mockPresentationMode !== 'flexible',
      },
      {
        id: crypto.randomUUID(),
        title: 'القسم الثالث — كمي',
        subjectId: quantSubj?.id || version.subjectId,
        sortOrder: 3,
        timeLimitSeconds: 1500,
        domain: 'quantitative',
        strictLock: version.mockPresentationMode !== 'flexible',
      },
      {
        id: crypto.randomUUID(),
        title: 'القسم الرابع — لفظي',
        subjectId: verbalSubj?.id || version.subjectId,
        sortOrder: 4,
        timeLimitSeconds: 1500,
        domain: 'verbal',
        strictLock: version.mockPresentationMode !== 'flexible',
      },
      {
        id: crypto.randomUUID(),
        title: 'القسم الخامس — كمي',
        subjectId: quantSubj?.id || version.subjectId,
        sortOrder: 5,
        timeLimitSeconds: 1500,
        domain: 'quantitative',
        strictLock: version.mockPresentationMode !== 'flexible',
      },
    ];

    setSections(qudratSections);
    setVersion((v) => ({
      ...v,
      kind: 'mock',
      normalMode: '',
      mockCategory: 'qudrat',
      mockTargetScore: v.mockTargetScore ?? v.passingScore,
      mockStrictSectionLock: v.mockPresentationMode !== 'flexible',
      mockPresentationMode: v.mockPresentationMode || 'qiyas_strict',
      timeLimitSeconds: 7500, // 125 min total
    }));
    setSuccessNotice('تم توليد أقسام محاكي القدرات القياسي (5 أقسام × 25 دقيقة) بنجاح.');
  }

  // Save handler
  async function promptForMissingPlacement(assessment: AssessmentDetail): Promise<boolean> {
    if (!p.isAdmin || !p.onManagePlacements || assessment.ownerType !== 'platform' || assessment.kind !== 'normal') return false;
    const placements = await assessmentPlacementClient.staffList(assessment.id, 1, 100).catch(() => null);
    if (!placements?.items || placements.items.some((item) => item.assessmentVersion === assessment.currentVersion && item.isVisible)) return false;
    if (!window.confirm('تم نشر الاختبار، لكنه لن يظهر للطلاب قبل إضافة مكان ظهور. هل تريد فتح أماكن الظهور الآن؟')) return false;
    p.onManagePlacements(assessment);
    return true;
  }

  async function save(andPublish = false) {
    if (command) {
      if (andPublish) return;
      if (!preparedDrafts) { setError('جهّز المسودة أولًا.'); return; }
      if (version.kind!=='normal' || version.pathId!==preparedDrafts.pathId || version.subjectId!==preparedDrafts.subjectId
        || sourceIDs(version.presentation).join(',')!==preparedDrafts.bankId
        || questions.length!==preparedDrafts.groups[preparedDrafts.index].length) {
        setError('تغيّر نطاق المسودة أو عدد أسئلتها. ارجع لمركز الاختبارات لتجهيز مسودة جديدة.');
        return;
      }
    }
    if (savingRef.current || visibilitySaving || writeUncertain) return;
    savingRef.current = true;
    setSaving(true);
    setError('');
    setSuccessNotice('');
    let uncertain = false;
    let confirmed = false;
    try {
      const csrf = await p.getCsrfToken();
      const input = {
        expectedRevision: detail?.revision,
        code: code.trim(),
        ownerType: (detail?.ownerType || 'platform') as 'platform' | 'teacher' | 'school',
        ownerUserId: detail?.ownerUserId || '',
        ownerSchoolId: detail?.ownerSchoolId || '',
        assignedTeacherId: detail?.assignedTeacherId || '',
        isVisible,
        version: {
          ...version,
          timeLimitSeconds: version.timeLimitSeconds ? Number(version.timeLimitSeconds) : null,
        },
        sections,
        questions,
      };
      // Ownership is normalized by the server for teachers; track only fields
      // the editor can change so a retry does not create an extra version.
      const fingerprint = editableFingerprint(code, isVisible, version, sections, questions);
      let current = savedWrite.current?.fingerprint === fingerprint ? savedWrite.current.assessment : null;
      confirmed = Boolean(current);
      if (!current) {
        if (detail?.workflowStatus === 'approved') {
          throw new Error('الاختبار معتمد؛ يلزم إعادته إلى المسودة قبل تعديل محتواه.');
        }
        let response: { assessment: AssessmentDetail };
        try {
          response = effectiveId
            ? await assessmentClient.update(effectiveId, input, csrf)
            : await assessmentClient.create(input, csrf);
        } catch (cause) {
          // A transport/server failure can occur after commit. Do not create or
          // update another version until the administrator checks the list.
          if (!(cause instanceof AssessmentHttpError) || cause.status >= 500) { uncertain = true; setWriteUncertain(true); }
          throw cause;
        }
        current = response.assessment;
        confirmed = true;
        savedWrite.current = { assessment: current, fingerprint };
        setDetail(current);
        if (!p.assessmentId) setCreatedId(current.id);
      }
      if (andPublish) {
        const advance = async (status: AssessmentWorkflowStatus) => {
          try {
            return (await assessmentClient.workflow(current!.id, current!.revision, status, '', csrf)).assessment;
          } catch (cause) {
            // A response can be lost after the server committed the transition.
            const latest = await assessmentClient.get(current!.id).catch(() => null);
            if (latest?.assessment.workflowStatus === status) return latest.assessment;
            throw cause;
          }
        };
        if (current.workflowStatus === 'draft' || current.workflowStatus === 'rejected') {
          current = await advance('pending_review');
          savedWrite.current = { assessment: current, fingerprint }; setDetail(current);
        }
        if (p.isAdmin && current.workflowStatus === 'pending_review') {
          current = await advance('approved');
          savedWrite.current = { assessment: current, fingerprint }; setDetail(current);
        }
        if (p.isAdmin && current.workflowStatus === 'approved' && !current.isPublished) {
          try {
            current = (await assessmentClient.publication(current.id, current.revision, true, csrf)).assessment;
          } catch (cause) {
            const latest = await assessmentClient.get(current.id).catch(() => null);
            if (!latest?.assessment.isPublished) throw cause;
            current = latest.assessment;
          }
          savedWrite.current = { assessment: current, fingerprint }; setDetail(current);
        }
        if (p.isAdmin ? !current.isPublished : current.workflowStatus !== 'pending_review') {
          throw new Error('تعذر استكمال حالة الاختبار المطلوبة.');
        }
        if (await promptForMissingPlacement(current)) return;
      }
      if(command && preparedDrafts && preparedDrafts.index+1<preparedDrafts.groups.length) {
        savedWrite.current=null;
        setDetail(null);
        setCreatedId('');
        showPreparedDraft({...preparedDrafts,index:preparedDrafts.index+1});
        setSuccessNotice('حُفظت المسودة السابقة. راجع هذه المسودة واضغط حفظ لحفظها أيضًا.');
        return;
      }
      p.onSaved();
    } catch (e) {
      const reason = e instanceof Error ? e.message : 'تعذر حفظ الاختبار';
      if (uncertain) setError('تعذر تأكيد نتيجة الحفظ. ارجع إلى قائمة الاختبارات وابحث بالكود قبل إعادة المحاولة حتى لا تُنشئ نسخة أخرى.');
      else if (confirmed) setError(`حُفظ الاختبار، لكن لم تكتمل العملية: ${reason} يمكنك إعادة المحاولة لنفس الاختبار.`);
      else setError(reason);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function workflow(status: AssessmentWorkflowStatus, notes = '') {
    if (!effectiveId || !detail || savingRef.current || visibilitySaving) return;
    if (status === 'draft' && detail.isPublished && !window.confirm('سيُلغى نشر الاختبار فورًا. لن يستطيع الطلاب بدء محاولات جديدة حتى إعادة اعتماده ونشره. هل تريد المتابعة؟')) return;
    if (status === 'rejected' && !notes.trim()) { setError('اكتب ملاحظات المراجعة قبل رفض الاختبار حتى يعرف المؤلف ما يجب إصلاحه.'); return; }
    savingRef.current = true; setSaving(true); setError('');
    try {
      const csrf = await p.getCsrfToken();
      const response = await assessmentClient.workflow(effectiveId, detail.revision, status, notes.trim(), csrf);
      if (status === 'rejected') {
        setDetail(response.assessment);
        if (savedWrite.current) savedWrite.current.assessment = response.assessment;
        setReviewNotes('');
        setSuccessNotice(response.authorNotified
          ? 'رُفض الاختبار وحُفظت ملاحظات المراجعة، وأُرسل إشعار داخل المنصة إلى المؤلف بالملاحظات.'
          : 'رُفض الاختبار وحُفظت ملاحظات المراجعة، ويراها المؤلف في محرر الاختبار.');
      } else if (status === 'draft') {
        setDetail(response.assessment);
        if (savedWrite.current) savedWrite.current.assessment = response.assessment;
        setSuccessNotice('أُعيد الاختبار إلى المسودة وأُلغي نشره؛ يمكنك تعديل المحتوى ثم إعادة نشره.');
      } else p.onSaved();
    } catch (e) {
      // A 502 here means the rejection saved but its notification failed:
      // adopt the saved state and offer resending the notification alone.
      if (status === 'rejected' && e instanceof AssessmentHttpError && e.status === 502 && e.body?.assessment) {
        setDetail(e.body.assessment);
        if (savedWrite.current) savedWrite.current.assessment = e.body.assessment;
        setReviewNotes('');
        setRejectionNoticeFailed(true);
        setError('الرفض اتحفظ، والإشعار ما اتبعتش. أعد إرسال إشعار الرفض دون إعادة الرفض.');
      } else {
        setError(e instanceof Error ? e.message : 'تعذر تحديث الحالة');
      }
    } finally { savingRef.current = false; setSaving(false); }
  }

  async function resendRejectionNotification() {
    if (!effectiveId || savingRef.current) return;
    savingRef.current = true; setSaving(true); setError('');
    try {
      const csrf = await p.getCsrfToken();
      const response = await assessmentClient.resendRejectionNotification(effectiveId, csrf);
      setDetail(response.assessment);
      if (savedWrite.current) savedWrite.current.assessment = response.assessment;
      setRejectionNoticeFailed(!response.authorNotified);
      setSuccessNotice(response.authorNotified
        ? 'أُرسل إشعار داخل المنصة إلى المؤلف بملاحظات الرفض.'
        : 'رُفض الاختبار وحُفظت ملاحظات المراجعة، ويراها المؤلف في محرر الاختبار.');
    } catch (e) {
      setRejectionNoticeFailed(true);
      setError('الرفض اتحفظ، والإشعار ما اتبعتش. أعد إرسال إشعار الرفض دون إعادة الرفض.');
    } finally { savingRef.current = false; setSaving(false); }
  }

  async function publish() {
    if (!effectiveId || !detail || savingRef.current || visibilitySaving) return;
    if (detail.isPublished && !window.confirm('سيتم إلغاء نشر الاختبار وإخفاؤه عن الطلاب حتى إعادة نشره. هل تريد المتابعة؟')) return;
    savingRef.current = true; setSaving(true); setError('');
    try {
      const csrf = await p.getCsrfToken();
      const response = await assessmentClient.publication(effectiveId, detail.revision, !detail.isPublished, csrf);
      if (!detail.isPublished && await promptForMissingPlacement(response.assessment)) return;
      p.onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحديث النشر');
    } finally { savingRef.current = false; setSaving(false); }
  }

  async function changeApprovedVisibility(visible: boolean) {
    if (!effectiveId || !detail || !p.isAdmin || visibilitySaving || savingRef.current) return;
    savingRef.current = true;
    setVisibilitySaving(true);
    setError('');
    setSuccessNotice('');
    try {
      const csrf = await p.getCsrfToken();
      const response = await assessmentClient.visibility(effectiveId, detail.revision, visible, csrf);
      setDetail(response.assessment);
      setIsVisible(response.assessment.isVisible);
      savedWrite.current = { assessment: response.assessment, fingerprint: editableFingerprint(response.assessment.code, response.assessment.isVisible, response.assessment.version, response.assessment.sections || [], response.assessment.questions || []) };
      setSuccessNotice(visible ? (response.assessment.isPublished ? 'تم إظهار الاختبار للطلاب.' : 'تم تفعيل الظهور. يلزم نشر الاختبار لإتاحته.') : 'تم إخفاء الاختبار عن الطلاب.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تغيير ظهور الاختبار');
    } finally {
      savingRef.current = false;
      setVisibilitySaving(false);
    }
  }

  if (loading) return <div className="p-10 text-center font-black">جاري تحميل منشئ الاختبار...</div>;

  return (
    <main dir="rtl" className="mx-auto max-w-7xl space-y-4">
      <fieldset disabled={saving || visibilitySaving} className="contents">
      {/* Zoom Modal */}
      {zoomedImageUrl ? (
        <QuestionImageZoomModal imageUrl={zoomedImageUrl} onClose={() => setZoomedImageUrl(null)} />
      ) : null}

      {/* Header Bar */}
      <div data-testid="assessment-editor-header" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            aria-label="العودة لمركز الاختبارات"
            onClick={p.onCancel}
            className="rounded-lg p-2 transition-colors hover:bg-gray-200"
          >
            <X size={20} className="text-gray-500" />
          </button>
          <h1 className="text-xl font-bold text-gray-800">{effectiveId ? 'تعديل الاختبار' : 'إنشاء اختبار جديد'}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {detail && detail.workflowStatus !== 'approved' ? (
            <button
              onClick={() => void workflow('pending_review')}
              className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 font-bold text-amber-800 hover:bg-amber-100"
            >
              إرسال للمراجعة
            </button>
          ) : null}
          {p.isAdmin && detail?.workflowStatus === 'pending_review' ? (
            <button
              onClick={() => void workflow('approved')}
              className="rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white shadow-xs hover:bg-emerald-700"
            >
              اعتماد
            </button>
          ) : null}
          {p.isAdmin && detail?.workflowStatus === 'pending_review' ? (
            <button
              type="button"
              disabled={!reviewNotes.trim() || saving}
              onClick={() => void workflow('rejected', reviewNotes)}
              className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
            >
              رفض بملاحظات
            </button>
          ) : null}
          {p.isAdmin && detail?.workflowStatus === 'approved' ? (
            <button
              type="button"
              onClick={() => void workflow('draft')}
              className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 font-bold text-amber-800"
            >
              إعادة للمسودة وإلغاء النشر
            </button>
          ) : null}
          {p.isAdmin && detail?.workflowStatus === 'approved' ? (
            <button
              onClick={publish}
              className="rounded-xl bg-slate-900 px-4 py-2 font-bold text-white shadow-xs hover:bg-slate-800"
            >
              {detail.isPublished ? 'إلغاء النشر' : 'نشر الاختبار'}
            </button>
          ) : null}
          <button
            disabled={saving || writeUncertain || Boolean(command && !preparedDrafts)}
            onClick={() => void save()}
            className="rounded-xl bg-indigo-600 px-6 py-2 font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? 'جاري الحفظ...' : command ? 'حفظ المسودة الحالية' : 'حفظ الاختبار'}
          </button>
        </div>
      </div>

      {detail?.workflowStatus === 'rejected' && detail.reviewerNotes ? (
        <section className="rounded-2xl border border-rose-200 bg-rose-50 p-4" role="status">
          <h2 className="font-black text-rose-800">رُفض هذا الاختبار في المراجعة</h2>
          <p className="mt-1 text-sm font-bold text-rose-700">ملاحظات المراجع: {detail.reviewerNotes}</p>
          <p className="mt-1 text-xs text-rose-600">عدّل الاختبار بناءً على الملاحظات ثم أعد إرساله للمراجعة؛ تبقى الملاحظات ظاهرة حتى قرار مراجعة جديد.</p>
          {p.isAdmin ? (
            <button type="button" disabled={saving} onClick={() => void resendRejectionNotification()}
              className="mt-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50">
              إعادة إرسال إشعار الرفض
            </button>
          ) : null}
          {rejectionNoticeFailed ? <p className="mt-1 text-xs font-bold text-rose-700">الرفض اتحفظ، والإشعار ما اتبعتش.</p> : null}
        </section>
      ) : null}
      {p.isAdmin && detail?.workflowStatus === 'pending_review' ? (
        <section className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <label className="block text-sm font-black text-amber-900" htmlFor="assessment-review-notes">ملاحظات المراجعة (إلزامية عند الرفض)</label>
          <textarea
            id="assessment-review-notes"
            value={reviewNotes}
            onChange={(e) => setReviewNotes(e.target.value)}
            maxLength={4000}
            rows={3}
            placeholder="اكتب ما يجب على المؤلف إصلاحه قبل إعادة الإرسال…"
            className="w-full rounded-xl border border-amber-300 bg-white p-3 text-sm"
          />
          <p className="text-xs font-bold text-amber-700">زر «رفض بملاحظات» لا يعمل قبل كتابة الملاحظات، ويرفض الخادم الرفض بلا ملاحظات أيضًا.</p>
        </section>
      ) : null}

      {command && <section className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
        <h2 className="text-lg font-bold">مسودة من بنك الأسئلة</h2>
        <p>{command.forms===2?'اختباران':command.forms===1?'اختبار واحد':`${command.forms} اختبارات`}، {command.count} أسئلة لكل اختبار.</p>
        {command.usesDefaultCount && <p className="text-xs">لم يحدد الأمر عدد الأسئلة؛ استُخدم العدد الافتراضي: ١٠.</p>}
        {preparedDrafts ? <p role="status">راجع المسودة {preparedDrafts.index+1} من {preparedDrafts.groups.length}، ثم احفظها من أعلى الصفحة. لا نشر تلقائي.</p> :
          <div className="flex flex-wrap items-end gap-2">
            <p className="w-full text-xs">البنك المطلوب: {command.bankName}. اختر المسار والمادة من بيانات الاختبار.</p>
            {commandBankMatches.length>1 && <p className="w-full text-xs">يوجد أكثر من بنك بالاسم نفسه؛ اختر البنك المقصود.</p>}
            {sourceBanks.error && <p className="w-full text-xs">{sourceBanks.error}</p>}
            <label className="text-xs font-bold">بنك مسودة المساعد
              <select className="ms-2 rounded-lg border p-2" disabled={autoGenerating || !sourceBanks.items.length}
                value={chosenCommandBank?.id ?? ''} onChange={e=>setCommandBankChoice({scope:commandBankScope,id:e.target.value})}>
                <option value="">اختر البنك المقصود</option>
                {sourceBanks.items.map(bank=><option key={bank.id} value={bank.id}>{bank.name} ({bank.color})</option>)}
              </select>
            </label>
            <button type="button" className="rounded-lg bg-indigo-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
              disabled={autoGenerating || !chosenCommandBank} onClick={()=>void prepareCommandDrafts()}>جهّز المسودات للمراجعة</button>
          </div>}
      </section>}

      {/* Main Title & Kind Badge */}
      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-black text-indigo-700">
                {version.kind === 'mock' ? 'MOCK EXAM · محاكي قياس' : 'REGULAR EXAM · اختبار قياسي'}
              </span>
              {detail ? (
                <span className="rounded-lg bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                  {detail.code} · v{detail.currentVersion}
                </span>
              ) : null}
            </div>
            {effectiveId ? <p className="mt-2 text-lg font-black text-gray-800">{version.title || 'بدون عنوان'}</p> : null}
            <p className="mt-1 text-xs text-gray-500">
              منشئ الاختبارات الموحد — يدعم الاختبارات العادية، محاكيات قياس الصارمة بالأقسام، والتوليد الآلي للأسئلة.
            </p>
          </div>

          {/* Mode Switcher */}
          <div className="flex flex-wrap rounded-xl border border-gray-200 bg-gray-50 p-1">
            <button
              type="button"
              onClick={() => setVersion((v) => ({ ...v, kind: 'normal', normalMode: v.normalMode || 'exam', mockCategory: '', mockTargetScore: null, mockStrictSectionLock: null, mockPresentationMode: '' }))}
              className={`rounded-xl px-4 py-2 text-xs font-black transition ${
                version.kind === 'normal'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              اختبار عادي (تقييم / تدريب)
            </button>
            <button
              type="button"
              onClick={() =>
                setVersion((v) => ({
                  ...v,
                  kind: 'mock',
                  normalMode: '',
                  mockCategory: v.mockCategory || (isTahsili ? 'tahsili' : isQudrat ? 'qudrat' : 'specialized'),
                  mockTargetScore: v.mockTargetScore ?? v.passingScore,
                  mockStrictSectionLock: v.mockStrictSectionLock ?? true,
                  mockPresentationMode: v.mockPresentationMode || 'qiyas_strict',
                }))
              }
              className={`rounded-xl px-4 py-2 text-xs font-black transition ${
                version.kind === 'mock'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              محاكي قياس رسمي (أقسام ومؤقت)
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <nav aria-label="أقسام منشئ الاختبارات" className="flex flex-wrap border-t border-gray-200 bg-white px-2 sm:px-6">
          {([
            { id: 'info', label: 'المعلومات الأساسية', Icon: FileQuestion },
            { id: 'questions', label: 'الأسئلة', Icon: CheckCircle2 },
            { id: 'settings', label: 'الإعدادات', Icon: Settings },
            { id: 'access', label: 'الصلاحيات والنشر', Icon: Users },
            { id: 'sections', label: 'الأقسام والمؤقت', Icon: Layers },
          ] as const).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 border-b-2 px-4 py-4 text-sm font-bold transition-colors ${
                activeTab === id
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-gray-500 hover:bg-gray-50 hover:text-gray-700'
              }`}
            >
              <Icon size={18} /> {label}
            </button>
          ))}
        </nav>
      </section>

      {/* Notifications */}
      {detail?.workflowStatus === 'approved' ? (
        <div data-testid="assessment-approved-edit-warning" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold leading-7 text-amber-900">
          {detail.isPublished
            ? (detail.isVisible ? 'الاختبار منشور وظاهر للطلاب.' : 'الاختبار منشور لكنه مخفي عن الطلاب.')
            : 'الاختبار معتمد لكنه غير منشور.'}
          {' '}تعديل المحتوى يتطلب إعادته إلى المسودة أولًا (وسيُلغى النشر)، ثم إعادة اعتماده ونشره. لن يستطيع الطلاب بدء محاولات جديدة أثناء ذلك.
        </div>
      ) : null}
      {error ? (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 font-bold text-rose-800">
          <AlertCircle size={18} /> {error}
        </div>
      ) : null}
      {successNotice ? (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 font-bold text-emerald-800">
          <CheckCircle2 size={18} /> {successNotice}
        </div>
      ) : null}

      {/* TAB 1: INFO */}
      {activeTab === 'info' ? (
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4 rounded-3xl border bg-white p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900">بيانات وتصنيف الاختبار</h2>

            <div>
              <label className="block text-xs font-bold text-gray-700">كود الاختبار الفريد *</label>
              <input
                disabled={Boolean(effectiveId)}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="مثال: EXAM-TAH-PHYS-01 أو MOCK-QUD-01"
                className="mt-1 w-full rounded-xl border p-3 text-sm font-bold disabled:bg-gray-100"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">عنوان الاختبار *</label>
              <input
                value={version.title}
                onChange={(e) => setVersion((v) => ({ ...v, title: e.target.value }))}
                placeholder="مثال: الاختبار المحاكي الشامل للقدرات العامة — النموذج التجريبي 1"
                className="mt-1 w-full rounded-xl border p-3 text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">الوصف والتعليمات</label>
              <textarea
                rows={3}
                value={version.description}
                onChange={(e) => setVersion((v) => ({ ...v, description: e.target.value }))}
                placeholder="تعليمات موجهة للطالب قبل بدء الاختبار..."
                className="mt-1 w-full rounded-xl border p-3 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700">المسار *</label>
                <select
                  aria-label="مسار الاختبار"
                  disabled={p.lockScope && Boolean(p.initialPathId)}
                  value={version.pathId}
                  onChange={(e) => { setQuestionSubjectId(''); setVersion((v) => ({ ...v, pathId: e.target.value, subjectId: '' })); }}
                  className="mt-1 w-full rounded-xl border p-3 text-sm font-bold"
                >
                  <option value="">اختر المسار</option>
                  {p.taxonomy.paths.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700">المادة الأساسية {version.kind === 'mock' ? '(اختياري للمحاكي)' : '*'}</label>
                <select
                  aria-label="مادة الاختبار"
                  disabled={p.lockScope && Boolean(p.initialSubjectId)}
                  value={version.subjectId}
                  onChange={(e) => setVersion((v) => ({ ...v, subjectId: e.target.value }))}
                  className="mt-1 w-full rounded-xl border p-3 text-sm font-bold"
                >
                  <option value="">اختر المادة</option>
                  {subjects.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-4 rounded-3xl border bg-white p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900">نمط الاختبار</h2>

            {version.kind === 'normal' ? (
              <div>
                <label className="block text-xs font-bold text-gray-700">نمط الاختبار العادي</label>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setVersion((v) => ({ ...v, normalMode: 'practice' }))}
                    className={`rounded-xl border p-3 text-right text-xs transition ${
                      version.normalMode === 'practice'
                        ? 'border-emerald-500 bg-emerald-50 font-bold text-emerald-900 ring-2 ring-emerald-400'
                        : 'hover:bg-gray-50'
                    }`}
                  >
                    <div className="font-black text-sm">وضع تدريب مرن</div>
                    <div className="text-gray-500 mt-1">بدون مؤقت تنازلي صارم، تظهر تلميحات الشرح المباشرة.</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVersion((v) => ({ ...v, normalMode: 'exam' }))}
                    className={`rounded-xl border p-3 text-right text-xs transition ${
                      version.normalMode === 'exam'
                        ? 'border-amber-500 bg-amber-50 font-bold text-amber-900 ring-2 ring-amber-400'
                        : 'hover:bg-gray-50'
                    }`}
                  >
                    <div className="font-black text-sm">وضع اختبار رسمي</div>
                    <div className="text-gray-500 mt-1">يخضع لوقت محدد ولا تظهر الإجابات إلا بعد التسليم.</div>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs font-medium text-indigo-950 space-y-2">
                <div className="flex items-center gap-2 font-black text-indigo-900">
                  <Award size={18} className="text-indigo-600" />
                  <span>نمط تجربة المحاكي</span>
                </div>
                <label className="block text-xs font-bold text-indigo-900">تصنيف المحاكي
                  <select aria-label="تصنيف المحاكي" value={version.mockCategory} onChange={(event) => setVersion((current) => ({ ...current, mockCategory: event.target.value }))} className="mt-1 w-full rounded-xl border border-indigo-200 bg-white p-2 text-sm">
                    <option value="qudrat">القدرات</option>
                    <option value="tahsili">التحصيلي</option>
                    <option value="specialized">مسار آخر، مثل نافس</option>
                  </select>
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {([
                    ['qiyas_strict', 'محاكي قياس الصارم', 'أقسام بمؤقت وقفل يمنع الرجوع للأقسام السابقة.'],
                    ['flexible', 'النمط المرن', 'التنقل بين الأقسام والأسئلة بحرية.'],
                  ] as const).map(([mode, label, description]) => (
                    <button key={mode} type="button" aria-pressed={version.mockPresentationMode === mode}
                      onClick={() => {
                        const strict = mode === 'qiyas_strict';
                        setVersion((v) => ({ ...v, mockPresentationMode: mode, mockStrictSectionLock: strict }));
                        setSections((current) => current.map((section) => ({ ...section, strictLock: strict })));
                      }}
                      className={`rounded-xl border p-3 text-right ${version.mockPresentationMode === mode ? 'border-indigo-500 bg-white font-bold text-indigo-900 ring-2 ring-indigo-300' : 'border-gray-200 bg-white hover:border-indigo-300'}`}>
                      <span className="block font-black">{label}</span><span className="mt-1 block text-gray-500">{description}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setActiveTab('sections')}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-black text-white hover:bg-slate-800"
              >
                الانتقال للخطوة 2: الأقسام والمؤقت <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {activeTab === 'access' ? (
        <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-gray-800">الصلاحيات والنشر</h2>
          <div>
            <label htmlFor="assessment-access-type" className="mb-2 block text-sm font-bold text-gray-700">نوع الوصول</label>
            <select
              id="assessment-access-type"
              aria-label="سياسة وصول الاختبار"
              value={version.accessType}
              disabled={detail?.workflowStatus === 'approved' || detail?.workflowStatus === 'archived'}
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
              disabled={visibilitySaving || detail?.workflowStatus === 'archived' || (detail?.workflowStatus === 'approved' && !p.isAdmin)}
              onChange={(e) => {
                if (detail?.workflowStatus === 'approved') void changeApprovedVisibility(e.target.checked);
                else setIsVisible(e.target.checked);
              }}
              className="h-4 w-4 accent-indigo-600"
            />
            إظهار الاختبار للطلاب
          </label>
          <p className="text-xs text-gray-600">{detail?.workflowStatus === 'approved' ? 'تغيير الظهور يُحفظ فورًا ولا يغيّر حالة النشر. إخفاء الاختبار قد يمنع إتاحته في التعيينات والجلسات المرتبطة حتى إعادة إظهاره.' : 'تُحفظ إعدادات الظهور والوصول مع الاختبار؛ يلزم اعتماد الاختبار ونشره قبل إتاحته.'}</p>
          {detail?.workflowStatus === 'approved' || detail?.workflowStatus === 'archived' ? (
            <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800">لا يمكن تعديل نوع الوصول بالحفظ العادي بعد اعتماد الاختبار أو أرشفته.</p>
          ) : null}
          {p.isAdmin && effectiveId && version.kind === 'normal' && detail?.workflowStatus !== 'archived' && <PreparedQuizAdminPanel assessmentId={effectiveId} getCsrfToken={p.getCsrfToken} />}
        </section>
      ) : null}

      {/* TAB 2: SECTIONS & QIYAS BUILDER */}
      {activeTab === 'sections' ? (
        <section className="space-y-4 rounded-3xl border bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <div>
              <h2 className="text-lg font-black text-gray-900">أقسام الاختبار والمؤقت الزمني</h2>
              <p className="text-xs text-gray-500 mt-1">
                يمكن تشغيل الاختبار كقسم واحد موحد، أو تقسيمه إلى عدة أقسام مستقلة بمؤقت زمني لكل قسم (كما في قياس).
              </p>
            </div>

            {/* One-Click Qiyas Templates */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={generateTahsiliSections}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100 shadow-2xs"
              >
                <Sparkles size={16} /> توليد أقسام محاكي التحصيلي (4 أقسام)
              </button>
              <button
                type="button"
                onClick={generateQudratSections}
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-black text-violet-700 hover:bg-violet-100 shadow-2xs"
              >
                <Sparkles size={16} /> توليد أقسام محاكي القدرات (5 أقسام)
              </button>
              <button
                type="button"
                onClick={() =>
                  setSections((s) => [
                    ...s,
                    {
                      id: crypto.randomUUID(),
                      title: `القسم ${s.length + 1}`,
                      subjectId: version.subjectId,
                      sortOrder: s.length + 1,
                      timeLimitSeconds: 1500, // 25 min default
                      domain: 'general',
                      strictLock: version.kind === 'mock' && version.mockPresentationMode !== 'flexible',
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-black text-white hover:bg-slate-800"
              >
                <Plus size={16} /> إضافة قسم مخصص
              </button>
            </div>
          </div>

          {/* Sections List */}
          {sections.length === 0 ? (
            <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-gray-500">
              لا توجد أقسام مخصصة حالياً. سيعامل الاختبار كقسم عام واحد خاضع للوقت الكلي. يمكنك الضغط على أحد أزرار
              التوليد التلقائي لقياس أعلاه لإنشاء الأقسام فوراً.
            </div>
          ) : (
            <div className="space-y-3">
              {sections.map((sec, idx) => (
                <div
                  key={sec.id || idx}
                  className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 transition hover:bg-slate-50"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 font-black text-xs text-white">
                        {idx + 1}
                      </span>
                      <input
                        value={sec.title}
                        onChange={(e) =>
                          setSections((all) =>
                            all.map((item, j) => (j === idx ? { ...item, title: e.target.value } : item))
                          )
                        }
                        placeholder="عنوان القسم..."
                        className="rounded-xl border bg-white px-3 py-1.5 text-sm font-bold min-w-56"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {/* Subject selector for section */}
                      <div className="flex items-center gap-1 text-xs">
                        <span className="text-gray-500 font-bold">المادة:</span>
                        <select
                          value={sec.subjectId}
                          onChange={(e) => {
                            if (questions.some((question) => question.sectionId === sec.id)) {
                              setError('انقل أسئلة هذا القسم أو احذفها قبل تغيير مادته.');
                              return;
                            }
                            cancelAutoGeneration();
                            setError('');
                            setSections((all) => all.map((item, j) => (j === idx ? { ...item, subjectId: e.target.value } : item)));
                          }}
                          className="rounded-xl border bg-white px-2 py-1 text-xs font-bold"
                        >
                          <option value="">عام / مادة الاختبار</option>
                          {subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Time limit in minutes */}
                      <div className="flex items-center gap-1 text-xs">
                        <Clock size={15} className="text-gray-400" />
                        <span className="text-gray-500 font-bold">الوقت (بالدقائق):</span>
                        <input
                          type="number"
                          min={1}
                          max={180}
                          value={Math.round((sec.timeLimitSeconds || 1500) / 60)}
                          onChange={(e) =>
                            setSections((all) =>
                              all.map((item, j) =>
                                j === idx
                                  ? { ...item, timeLimitSeconds: Number(e.target.value) * 60 }
                                  : item
                              )
                            )
                          }
                          className="w-16 rounded-xl border bg-white px-2 py-1 text-center font-bold"
                        />
                      </div>

                      {/* Strict lock checkbox */}
                      <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sec.strictLock}
                          onChange={(e) =>
                            setSections((all) =>
                              all.map((item, j) => (j === idx ? { ...item, strictLock: e.target.checked } : item))
                            )
                          }
                          className="rounded text-indigo-600"
                        />
                        <span>قفل صارم</span>
                      </label>

                      {/* Delete section */}
                      <button
                        type="button"
                        aria-label={`حذف القسم ${idx + 1}`}
                        onClick={() => {
                          if (questions.some((question) => question.sectionId === sec.id)) {
                            setError('انقل أسئلة هذا القسم أو احذفها قبل حذف القسم.');
                            return;
                          }
                          cancelAutoGeneration();
                          setError('');
                          if (autoGenSectionId === sec.id) setAutoGenSectionId('');
                          setSections((all) => all.filter((_, j) => j !== idx));
                        }}
                        className="rounded-xl p-1.5 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2 text-xs text-gray-400 font-medium">
                    الأسئلة المسندة لهذا القسم:{' '}
                    <span className="font-bold text-gray-700">
                      {questions.filter((q) => q.sectionId === sec.id).length} سؤال
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pt-4 flex justify-between border-t">
            <button
              type="button"
              onClick={() => setActiveTab('info')}
              className="rounded-xl border px-4 py-2 text-xs font-bold text-gray-700"
            >
              السابق
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('questions')}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-black text-white hover:bg-slate-800"
            >
              الانتقال للخطوة 3: انتقاء وتوليد الأسئلة <ArrowRight size={16} />
            </button>
          </div>
        </section>
      ) : null}

      {/* TAB 3: QUESTIONS PICKER & AUTO-GENERATOR */}
      {activeTab === 'questions' ? (
        <section className="space-y-4">
          {/* Top Bar for Questions with Auto Generate Button */}
          <div className="rounded-3xl border bg-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-gray-900">بنك الأسئلة وانتقاء أسئلة الاختبار</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                إجمالي الأسئلة في الاختبار حالياً:{' '}
                <span className="font-black text-indigo-700 text-sm">{questions.length} سؤال</span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowAutoGenerate((v) => !v)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-xs font-black text-white shadow-xs hover:from-indigo-700 hover:to-violet-700"
            >
              <Sparkles size={16} /> التوليد التلقائي للأسئلة من البنك
            </button>
          </div>

          {savedMixQuotas && savedMix && (
            <div role="group" aria-label="توزيع البنوك في المسودة" className="flex flex-wrap gap-3 rounded-xl border p-3 text-sm">
              {savedMix.weights.map((w,i) => <span key={w.bankId}>
                {sourceBanks.items.find(bank=>bank.id===w.bankId)?.name || `البنك ${i+1}`}: {savedMixQuotas[i]} {savedMixQuotas[i]>=3 && savedMixQuotas[i]<=10?'أسئلة':'سؤال'}
              </span>)}
              <p className="text-xs text-slate-600">التوزيع مثبت للمسودة. إذا غيّرت عدد الأسئلة، أعد التوليد أو امسح ربط المصادر.</p>
            </div>
          )}

          {/* Auto-Generation Drawer/Box */}
          {showAutoGenerate ? (
            <div className="rounded-3xl border border-indigo-200 bg-indigo-50/70 p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-black text-indigo-950 text-sm">
                  <Sparkles size={18} className="text-indigo-600" />
                  <span>معايير التوليد التلقائي للأسئلة</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAutoGenerate(false)}
                  className="text-xs font-bold text-gray-500 hover:text-gray-800"
                >
                  إغلاق
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">عدد الأسئلة المطلوب</label>
                  <select
                    aria-label="عدد الأسئلة المطلوب"
                    disabled={autoGenerating}
                    value={autoGenCount}
                    onChange={(e) => setAutoGenCount(Number(e.target.value))}
                    className="w-full rounded-xl border bg-white p-2.5 text-xs font-bold"
                  >
                    <option value={10}>10 أسئلة</option>
                    <option value={20}>20 سؤالاً</option>
                    <option value={25}>25 سؤالاً (قسم قياس كامل)</option>
                    <option value={40}>40 سؤالاً</option>
                    <option value={50}>50 سؤالاً</option>
                    <option value={100}>100 سؤال (محاكي كامل)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">مستوى الصعوبة</label>
                  <select
                    disabled={autoGenerating}
                    value={autoGenDifficulty}
                    onChange={(e) => setAutoGenDifficulty(e.target.value)}
                    className="w-full rounded-xl border bg-white p-2.5 text-xs font-bold"
                  >
                    <option value="all">كل المستويات</option>
                    <option value="Easy">سهل فقط</option>
                    <option value="Medium">متوسط فقط</option>
                    <option value="Hard">صعب وتحدي</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">تعيين للقسم</label>
                  <select
                    disabled={autoGenerating}
                    value={autoGenSectionId}
                    onChange={(e) => { cancelAutoGeneration(); setAutoGenSectionId(e.target.value); }}
                    className="w-full rounded-xl border bg-white p-2.5 text-xs font-bold"
                  >
                    <option value="">{version.kind === 'mock' ? 'اختر قسم المحاكي' : 'بدون قسم / عام'}</option>
                    {sections.map((s, idx) => (
                      <option key={s.id || idx} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {p.isAdmin && sourceBanks.items.length >= 2 && (
                <fieldset disabled={autoGenerating} className="space-y-2 rounded-xl border bg-white p-3">
                  <legend className="px-1 text-sm font-bold">نِسَب توزيع الأسئلة بين البنوك</legend>
                  <p className="text-xs text-slate-600">اترك الحقول فارغة للاختيار المعتاد. للتوزيع بين بنوك المادة، ابدأ بمسودة بلا أسئلة واجعل المجموع ١٠٠٪.</p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {sourceBanks.items.map(bank=><label key={bank.id} className="text-xs font-bold">
                      نسبة بنك {bank.name}
                      <input type="number" min={1} max={99} step={1} className="ms-2 w-20 rounded-lg border p-1"
                        value={mixValues[bank.id] || ''} onChange={e=>setMixInput({scope:mixScope,values:{...mixValues,[bank.id]:Number(e.target.value)}})} />
                    </label>)}
                  </div>
                </fieldset>
              )}
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => void handleAutoGenerate()}
                  disabled={autoGenerating}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 shadow-xs"
                >
                  <Sparkles size={15} /> بدء التوليد والإضافة الآن
                </button>
              </div>
            </div>
          ) : null}

          {/* Dual Panel: Picker on Left, Added on Right */}
          <section className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
            {/* Bank Questions Picker */}
            <div className="rounded-3xl border bg-white p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pl-16 sm:pl-0">
                <h3 className="font-black text-gray-900 text-sm">البحث في بنك الأسئلة المعتمد</h3>
                <span data-testid="assessment-bank-count" className="text-xs font-bold text-gray-400">{qRows.length} سؤال متاح</span>
              </div>

              {version.kind === 'mock' ? (
                <label className="block text-xs font-bold text-gray-700">
                  مادة البحث في بنك الأسئلة
                  <select aria-label="مادة البحث في بنك الأسئلة" value={questionSubjectId} onChange={(e) => setQuestionSubjectId(e.target.value)} className="mt-1 w-full rounded-xl border p-2 text-xs font-bold">
                    <option value="">اختر المادة للبحث عن أسئلتها</option>
                    {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                  </select>
                </label>
              ) : null}
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="relative">
                  <Search className="absolute right-3 top-2.5 text-gray-400" size={16} />
                  {p.isAdmin && sourceSubject && <select aria-label="مصدر أسئلة الاختبار" className="rounded-xl border p-2 text-xs" value={selectedSource}
                    onChange={e=>setBankFilter({subject:sourceSubject,id:e.target.value})}>
                    <option value="">كل بنوك المادة</option>
                    {sourceBanks.items.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>}
                  {p.isAdmin && sourceIDs(version.presentation).length > 0 &&
                    <button type="button" className="rounded-xl border p-2 text-xs" onClick={()=>setVersion(v=>{
                      const presentation={...presentationObject(v.presentation)};
                      delete presentation.questionBankCollectionIds;
                      delete presentation.questionBankMix;
                      return {...v,presentation};
                    })}>مسح ربط مصادر النموذج</button>}
                  <input
                    aria-label="بحث بنك الأسئلة"
                    value={qSearch}
                    onChange={(e) => setQSearch(e.target.value)}
                    placeholder="ابحث بالكود أو نص المسألة..."
                    className="w-full rounded-xl border py-2 pr-9 pl-3 text-xs"
                  />
                </div>
                <select
                  value={qDifficulty}
                  onChange={(e) => setQDifficulty(e.target.value)}
                  className="rounded-xl border p-2 text-xs font-bold"
                >
                  <option value="all">كل الصعوبات</option>
                  <option value="Easy">Easy (سهل)</option>
                  <option value="Medium">Medium (متوسط)</option>
                  <option value="Hard">Hard (صعب)</option>
                </select>
              </div>

              <div className="max-h-[560px] space-y-3 overflow-y-auto pr-1">
                {qLoading ? (
                  <div className="p-8 text-center text-xs text-gray-500">جاري تحميل الأسئلة...</div>
                ) : qError ? (
                  <div role="alert" className="space-y-2 rounded-xl bg-rose-50 p-4 text-xs font-bold text-rose-800">
                    <p>{qError}</p>
                    <button type="button" onClick={() => setQReload((value) => value + 1)} className="rounded-lg border border-rose-300 px-3 py-2">إعادة المحاولة</button>
                  </div>
                ) : qRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-400">
                    لا توجد أسئلة مطابقة للبحث في هذا المسار والمادة.
                  </div>
                ) : (
                  qRows.map((q) => {
                    const isAdded = questions.some((x) => x.questionId === q.id);
                    return (
                      <article
                        key={q.id}
                        className={`rounded-2xl border p-3.5 transition ${
                          isAdded ? 'border-emerald-200 bg-emerald-50/40 opacity-70' : 'bg-white hover:border-indigo-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="font-black text-xs text-gray-900">{q.questionCode}</span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                              {q.difficulty || 'Medium'}
                            </span>
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                              {q.ownerType === 'school' ? 'بنك المدرسة' : q.ownerType === 'teacher' ? 'أسئلتي' : 'بنك المنصة'}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {q.imageUrl ? (
                              <button
                                type="button"
                                onClick={() => setZoomedImageUrl(q.imageUrl || null)}
                                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/80 px-2 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                              >
                                <ZoomIn size={13} /> تكبير
                              </button>
                            ) : null}

                            <button
                              type="button"
                              aria-label={`إضافة السؤال ${q.questionCode}`}
                              disabled={isAdded}
                              onClick={() => addQuestion(q)}
                              className={`rounded-xl px-3 py-1 text-xs font-black transition ${
                                isAdded
                                  ? 'bg-emerald-600 text-white cursor-default'
                                  : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-2xs'
                              }`}
                            >
                              {isAdded ? '✓ مضاف' : '+ إضافة للاختبار'}
                            </button>
                          </div>
                        </div>

                        {/* Image preview thumbnail */}
                        {q.imageUrl ? (
                          <div className="mt-2 w-full max-w-[280px] overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-1">
                            <img loading="lazy" decoding="async"
                              src={q.imageUrl}
                              alt={q.questionCode}
                              className="max-h-24 w-full object-contain rounded cursor-pointer hover:scale-[1.02] transition-transform"
                              onClick={() => setZoomedImageUrl(q.imageUrl || null)}
                            />
                          </div>
                        ) : null}

                        {q.text ? (
                          <p className="mt-1.5 text-xs text-gray-600 line-clamp-2 leading-relaxed">{q.text}</p>
                        ) : null}
                      </article>
                    );
                  })
                )}
              </div>
              <div className="flex items-center justify-center gap-3 text-xs font-bold">
                <button type="button" aria-label="الصفحة السابقة للأسئلة" disabled={qLoading || qPage <= 1} onClick={() => setQPagination({ scope: qScope, page: qPage - 1 })} className="rounded-lg border px-3 py-2 disabled:opacity-40">السابق</button>
                <span>الصفحة {qPage}</span>
                <button type="button" aria-label="الصفحة التالية للأسئلة" disabled={qLoading || !!qError || !qHasMore} onClick={() => setQPagination({ scope: qScope, page: qPage + 1 })} className="rounded-lg border px-3 py-2 disabled:opacity-40">التالي</button>
              </div>
            </div>

            {/* Added Questions List */}
            <div className="rounded-3xl border bg-white p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-gray-900 text-sm">الأسئلة المختارة للاختبار</h3>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-black text-indigo-700">
                  {questions.length} سؤال
                </span>
              </div>

              <div className="max-h-[560px] space-y-2.5 overflow-y-auto pr-1">
                {questions.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-400">
                    لم تتم إضافة أسئلة للاختبار بعد. اختر أسئلة من اللوحة اليمنى أو استخدم التوليد التلقائي.
                  </div>
                ) : (
                  questions.map((q, idx) => {
                    const meta = qKnown[q.questionId];
                    return (
                      <div
                        key={q.questionId}
                        className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-800 text-xs font-black text-white">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="font-black text-xs text-gray-900 truncate">
                              {meta?.questionCode || q.questionId}
                            </p>
                            <p className="text-[10px] text-gray-400">
                              الإصدار v{q.questionVersion}
                              {meta?.imageUrl ? ' · يحتوي صورة' : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {/* Section assignment if sections exist */}
                          {sections.length > 0 ? (
                            <select
                              aria-label={`قسم السؤال ${idx + 1}`}
                              value={q.sectionId}
                              onChange={(e) =>
                                setQuestions((all) =>
                                  all.map((item, j) => (j === idx ? { ...item, sectionId: e.target.value } : item))
                                )
                              }
                              className="rounded-lg border bg-white px-2 py-1 text-[11px] font-bold"
                            >
                              <option value="">بدون قسم</option>
                              {sections.map((s, sIdx) => (
                                <option key={s.id || sIdx} value={s.id}>
                                  {s.title}
                                </option>
                              ))}
                            </select>
                          ) : null}

                          {/* Points */}
                          <div className="flex items-center gap-1 text-[11px]">
                            <span className="text-gray-400">درجة:</span>
                            <input
                              aria-label={`درجة السؤال ${idx + 1}`}
                              type="number"
                              min={0.1}
                              step={0.5}
                              value={q.points}
                              onChange={(e) =>
                                setQuestions((all) =>
                                  all.map((item, j) => (j === idx ? { ...item, points: Number(e.target.value) } : item))
                                )
                              }
                              className="w-12 rounded-lg border bg-white p-1 text-center font-bold"
                            />
                          </div>

                          {/* Remove button */}
                          <button
                            type="button"
                            aria-label={`حذف السؤال ${idx + 1}`}
                            onClick={() => removeQuestion(idx)}
                            className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </section>

          <div className="pt-4 flex justify-between border-t">
            <button
              type="button"
              onClick={() => setActiveTab('sections')}
              className="rounded-xl border px-4 py-2 text-xs font-bold text-gray-700"
            >
              السابق
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-black text-white hover:bg-slate-800"
            >
              الانتقال للخطوة 4: الإعدادات والسياسات <ArrowRight size={16} />
            </button>
          </div>
        </section>
      ) : null}

      {/* TAB 4: SETTINGS & POLICIES */}
      {activeTab === 'settings' ? (
        <section className="grid gap-4 lg:grid-cols-2">
          {/* Timing & Scoring */}
          <div className="space-y-4 rounded-3xl border bg-white p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900">الوقت والدرجات</h2>

            <div>
              <label className="block text-xs font-bold text-gray-700">الوقت الإجمالي للاختبار (بالدقائق)</label>
              <input
                type="number"
                min={5}
                max={300}
                value={Math.round((version.timeLimitSeconds || 3600) / 60)}
                onChange={(e) =>
                  setVersion((v) => ({ ...v, timeLimitSeconds: Number(e.target.value) * 60 }))
                }
                className="mt-1 w-full rounded-xl border p-3 text-sm font-bold"
              />
              <p className="mt-1 text-[11px] text-gray-400">
                في الاختبارات المحاكية ذات الأقسام المستقلة، يُحسب الوقت الإجمالي من مجموع أوقات الأقسام.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700">درجة النجاح (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={version.passingScore}
                  onChange={(e) => setVersion((v) => ({ ...v, passingScore: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-xl border p-3 text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700">الحد الأقصى للمحاولات</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={version.maxAttempts}
                  onChange={(e) => setVersion((v) => ({ ...v, maxAttempts: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-xl border p-3 text-sm font-bold"
                />
              </div>
            </div>
          </div>

          {/* Question Behavior & Display Policies */}
          <div className="space-y-4 rounded-3xl border bg-white p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900">سلوك الأسئلة وعرض النتائج</h2>

            <div className="space-y-3 pt-1">
              <label className="flex items-center justify-between rounded-2xl border p-3 text-xs font-bold text-gray-800 cursor-pointer hover:bg-gray-50">
                <span>ترتيب عشوائي للأسئلة في كل محاولة (Shuffle Questions)</span>
                <input
                  type="checkbox"
                  checked={version.randomizeQuestions}
                  onChange={(e) => setVersion((v) => ({ ...v, randomizeQuestions: e.target.checked }))}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-2xl border p-3 text-xs font-bold text-gray-800 cursor-pointer hover:bg-gray-50">
                <span>ترتيب عشوائي للخيارات (Shuffle Options)</span>
                <input
                  type="checkbox"
                  checked={version.randomizeOptions}
                  onChange={(e) => setVersion((v) => ({ ...v, randomizeOptions: e.target.checked }))}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-2xl border p-3 text-xs font-bold text-gray-800 cursor-pointer hover:bg-gray-50">
                <span>إظهار التفسيرات والشروحات بعد انتهاء الاختبار</span>
                <input
                  type="checkbox"
                  checked={version.showExplanations}
                  onChange={(e) => setVersion((v) => ({ ...v, showExplanations: e.target.checked }))}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-2xl border p-3 text-xs font-bold text-gray-800 cursor-pointer hover:bg-gray-50">
                <span>إظهار تقرير النتيجة والتفاصيل للطالب فوراً</span>
                <input
                  type="checkbox"
                  checked={version.showResultsReport}
                  onChange={(e) => setVersion((v) => ({ ...v, showResultsReport: e.target.checked }))}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-2xl border p-3 text-xs font-bold text-gray-800 cursor-pointer hover:bg-gray-50">
                <span>السماح بمراجعة الأسئلة وتحديدها للمراجعة (Flag for Review)</span>
                <input
                  type="checkbox"
                  checked={version.allowQuestionReview}
                  onChange={(e) => setVersion((v) => ({ ...v, allowQuestionReview: e.target.checked }))}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-2xl border p-3 text-xs font-bold text-gray-800 cursor-pointer hover:bg-gray-50">
                <span>إلزام الطالب بالإجابة قبل الانتقال للسؤال التالي</span>
                <input
                  type="checkbox"
                  checked={version.requireAnswerBeforeNext}
                  onChange={(e) => setVersion((v) => ({ ...v, requireAnswerBeforeNext: e.target.checked }))}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>
            </div>

            <div className="pt-4 flex justify-between border-t">
              <button
                type="button"
                onClick={() => setActiveTab('questions')}
                className="rounded-xl border px-4 py-2 text-xs font-bold text-gray-700"
              >
                السابق
              </button>
              <button
                type="button"
                disabled={saving || writeUncertain}
                onClick={() => void save(!command)}
                className="rounded-xl bg-amber-500 px-6 py-2.5 text-xs font-black text-slate-950 shadow-xs hover:bg-amber-400 disabled:opacity-50"
              >
                {saving ? 'جاري الحفظ...' : command ? 'احفظ هذه المسودة' : p.isAdmin ? 'حفظ ونشر الاختبار الآن' : 'حفظ وإرسال للمراجعة'}
              </button>
            </div>
          </div>
        </section>
      ) : null}
      </fieldset>
    </main>
  );
}
