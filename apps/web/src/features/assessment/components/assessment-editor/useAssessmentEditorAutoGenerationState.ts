import { useEffect, useRef, useState } from 'react';
import type { AssessmentSection, QuestionSummary } from '../../api/assessment-types';
import { allocateBankMix, bankMixQuotas, shuffleBankItems, type BankMix } from '../../collectionMix';
import type { AssessmentEditorPanelProps } from './assessmentEditorTypes';
import type { AssessmentEditorFormState } from './useAssessmentEditorFormState';
import type { AssessmentEditorQuestionBankState } from './useAssessmentEditorQuestionBankState';
import { baseVersion, presentationObject, FULL_QUDRAT_STRUCTURE_PROFILE, withoutMockStructureProfile } from './assessmentEditorUtils';

export type AssessmentEditorAutoGenerationState = ReturnType<typeof useAssessmentEditorAutoGenerationState>;

export function useAssessmentEditorAutoGenerationState(p: AssessmentEditorPanelProps, form: AssessmentEditorFormState, bank: AssessmentEditorQuestionBankState) {
  const { command, setActiveTab, code, setCode, version, setVersion, sections, setSections, questions, setQuestions, effectiveId, setError, setSuccessNotice, subjects, isQudrat } = form;
  const { setQKnown, setQSearch, questionSubjectId, sourceSubject, sourceBanks, chosenCommandBank, preparedDrafts, setPreparedDrafts, selectedSource, rememberSource, sourcePicker } = bank;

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
  questionCountRef.current = questions.length;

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
        practiceFeedbackMode: 'after_submission',
        presentation: withoutMockStructureProfile(v.presentation),
        mockCategory: 'tahsili',
        mockTargetScore: v.mockTargetScore ?? v.passingScore,
        mockStrictSectionLock: v.mockPresentationMode !== 'flexible',
        mockPresentationMode: v.mockPresentationMode || 'qiyas_strict',
        timeLimitSeconds: 6000, // 100 min total
      }));
      setSuccessNotice('تم توليد أقسام تدريب محاكي التحصيلي (4 أقسام × 25 دقيقة) بنجاح.');
    }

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
        practiceFeedbackMode: 'after_submission',
        presentation: withoutMockStructureProfile(v.presentation),
        mockCategory: 'qudrat',
        mockTargetScore: v.mockTargetScore ?? v.passingScore,
        mockStrictSectionLock: v.mockPresentationMode !== 'flexible',
        mockPresentationMode: v.mockPresentationMode || 'qiyas_strict',
        timeLimitSeconds: 7500, // 125 min total
      }));
      setSuccessNotice('تم توليد أقسام تدريب محاكي القدرات (5 أقسام × 25 دقيقة) بنجاح.');
    }

  function generateFullQudratStructure() {
      if (!isQudrat || (p.lockScope && p.initialSubjectId)) { setError('اختر مسار القدرات بكامل نطاقه قبل إنشاء المحاكاة الزمنية الكاملة.'); return; }
      if (!canReplaceSections()) return;
      setSections(Array.from({ length: 5 }, (_, index) => ({
        id: crypto.randomUUID(), title: `القسم ${index + 1}`, subjectId: '',
        sortOrder: index + 1, timeLimitSeconds: 1500, domain: 'general', strictLock: true,
      })));
      setVersion(v => ({
        ...v, kind: 'mock', normalMode: '', practiceFeedbackMode: 'after_submission', subjectId: '',
        mockCategory: 'qudrat', mockTargetScore: v.mockTargetScore ?? v.passingScore,
        mockStrictSectionLock: true, mockPresentationMode: 'qiyas_strict', timeLimitSeconds: 7500,
        presentation: { ...presentationObject(v.presentation), mockStructureProfile: FULL_QUDRAT_STRUCTURE_PROFILE },
      }));
      setAutoGenCount(24);
      setSuccessNotice('أُنشئ هيكل محاكاة زمنية كاملة: اختر 24 سؤالًا لكل قسم. توزيع المواد من اختيارك، والنتيجة تقديرية.');
    }

  return {
    showAutoGenerate,
    setShowAutoGenerate,
    autoGenerating,
    setAutoGenerating,
    autoGenerationRef,
    autoGenCount,
    setAutoGenCount,
    autoGenDifficulty,
    setAutoGenDifficulty,
    autoGenSectionId,
    setAutoGenSectionId,
    mixScope,
    mixInput,
    setMixInput,
    mixValues,
    mixWeights,
    savedMix,
    savedMixQuotas,
    questionCountRef,
    addQuestion,
    removeQuestion,
    cancelAutoGeneration,
    canReplaceSections,
    handleAutoGenerate,
    showPreparedDraft,
    prepareCommandDrafts,
    generateTahsiliSections,
    generateQudratSections,
    generateFullQudratStructure,
  };
}
