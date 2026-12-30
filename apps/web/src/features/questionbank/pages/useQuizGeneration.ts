import { type FormEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { aiClient, type GeneratedQuestion } from '../../ai/api/ai-client';
import { useAuth } from '../../auth/state/AuthProvider';
import { contentClient } from '../../content/api/content-client';
import type { TaxonomyFull, TaxonomySkill } from '../../content/api/content-types';
import type { QuestionSkillLink } from '../api/questionbank-client';
import { useLocation,useNavigate } from 'react-router-dom';
import { questionFactoryCreateHref } from '../utils/questionFactoryNavigation';
import type { GeneratedQuestionHandoff } from '../utils/generatedQuestionHandoff';

interface GenerationScope {
  pathId: string;
  subjectId: string;
  skillId: string;
  pathName: string;
  subjectName: string;
  skillName: string;
  capturedMain?: TaxonomySkill;
  capturedSub?: TaxonomySkill;
}

interface GeneratedBatch {
  scope: GenerationScope;
  questions: GeneratedQuestion[];
  meta: { provider: string; model: string; latencyMs: number };
}

export function useQuizGeneration() {
  const { user, getCsrfToken } = useAuth();
  const navigate=useNavigate();
  const location=useLocation();
  const returned=user?.id&&location.state?.generatorBatch?.actorId===user.id?location.state.generatorBatch:undefined;
  const [taxonomy, setTaxonomy] = useState<TaxonomyFull | null>(null);
  const [pathId, setPathId] = useState<string>(returned?.batch?.scope.pathId||'');
  const [subjectId, setSubjectId] = useState<string>(returned?.batch?.scope.subjectId||'');
  const [skillId, setSkillId] = useState<string>(returned?.batch?.scope.skillId||'');
  const [promptText, setPromptText] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const [generating, setGenerating] = useState(false);
  const [cardSkills, setCardSkills] = useState<Record<number, { mainId: string; subId: string }>>(returned?.cardSkills||{});
  const [error, setError] = useState('');
  const [batch, setBatch] = useState<GeneratedBatch | null>(returned?.batch||null);
  const generation=useRef<AbortController|null>(null);
  const cancelGeneration=useCallback(()=>{
    const pending=generation.current;
    if(!pending)return;
    generation.current=null;
    pending.abort();
    setGenerating(false);
  },[]);
  useLayoutEffect(()=>{
    window.addEventListener('popstate',cancelGeneration);
    return ()=>{
      window.removeEventListener('popstate',cancelGeneration);
      generation.current?.abort();
      generation.current=null;
    };
  },[cancelGeneration]);
  const [access, setAccess] = useState<'loading' | 'allowed' | 'denied'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    aiClient
      .assessmentGeneratorAccess(controller.signal)
      .then((res) => {if(!controller.signal.aborted)setAccess(res.allowed ? 'allowed' : 'denied');})
      .catch(() => {if(!controller.signal.aborted)setAccess('denied');});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    contentClient
      .taxonomyFull(controller.signal)
      .then((data) => {
        if(controller.signal.aborted)return;
        setTaxonomy(data);
        if (data.paths[0]) {
          setPathId((prev) => prev || data.paths[0].id);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const subjects = useMemo(
    () => (taxonomy ? taxonomy.subjects.filter((s) => !pathId || s.pathId === pathId) : []),
    [taxonomy, pathId],
  );
  const skills = useMemo(() => {
    if (!taxonomy) return [];
    const allowedSubjectIds = new Set(subjects.map((s) => s.id));
    return taxonomy.skills.filter(
      (sk) => (!pathId || allowedSubjectIds.has(sk.subjectId)) && (!subjectId || sk.subjectId === subjectId),
    );
  }, [taxonomy, subjects, pathId, subjectId]);

  const resultSubjectId = batch?.scope.subjectId;
  const resultSkills = useMemo(
    () => taxonomy?.skills.filter(skill => skill.subjectId === resultSubjectId) ?? [],
    [taxonomy, resultSubjectId],
  );
  const resultMainSkills = resultSkills.filter(skill => skill.kind === 'main');

  function cardClassification(index: number) {
    const selected = cardSkills[index];
    const scope = batch?.scope;
    const mainId = scope?.skillId ? scope.capturedMain?.id : selected?.mainId;
    const main = resultMainSkills.find(skill => skill.id === mainId);
    const children = main
      ? resultSkills.filter(skill => skill.kind === 'sub' && skill.parentSkillId === main.id)
      : [];
    const sub = children.find(skill => skill.id === (scope?.capturedSub ? scope.capturedSub.id : selected?.subId));
    const invalid = Boolean(scope?.skillId && (!main || (scope.capturedSub && !sub)));
    const links: QuestionSkillLink[] = [];
    if (!invalid && main && (children.length === 0 || sub)) {
      links.push({ skillId: main.id, relationType: 'main' });
      if (sub) links.push({ skillId: sub.id, relationType: 'sub' });
    }
    return { main, children, sub, links, invalid };
  }

  async function handleGenerate(event: FormEvent) {
    event.preventDefault();
    if (generating || generation.current || access!=='allowed') return;
    setError('');
    if (!promptText.trim() && !file) {
      setError('يرجى كتابة موضوع الأسئلة أو إرفاق ملف مرجعي.');
      return;
    }
    if (!pathId || !subjectId) {
      setError('اختر المسار والمادة قبل التوليد.');
      return;
    }

    // Form selections are for the next generation. Keep the submitted scope
    // with these results even if the form changes while the response is pending.
    const selectedSkill = skills.find(skill => skill.id === skillId && skill.subjectId === subjectId);
    const capturedSub = selectedSkill?.kind === 'sub' ? selectedSkill : undefined;
    const capturedMain = selectedSkill?.kind === 'main' ? selectedSkill : skills.find(
      skill => skill.kind === 'main' && skill.subjectId === subjectId && skill.id === capturedSub?.parentSkillId,
    );
    const scope: GenerationScope = {
      pathId,
      subjectId,
      skillId,
      pathName: taxonomy?.paths.find((p) => p.id === pathId)?.name || '',
      subjectName: subjects.find((s) => s.id === subjectId)?.name || '',
      skillName: selectedSkill?.name || '',
      capturedMain,
      capturedSub,
    };
    const contextHeader = [
      scope.pathName ? `المسار: ${scope.pathName}` : '',
      scope.subjectName ? `المادة: ${scope.subjectName}` : '',
      scope.skillName ? `المهارة: ${scope.skillName}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    const fullPrompt = contextHeader ? `${contextHeader}\n${promptText.trim()}` : promptText.trim();

    const actorId=user?.id;
    if(!actorId)return;
    const controller=new AbortController();
    generation.current=controller;
    // BrowserRouter changes its location before a lazy route commits. Fence
    // expensive work even while the old workspace remains mounted.
    const routeHref=window.location.href;
    const routeKey=window.history.state?.key;
    const isCurrent=()=>{
      if(generation.current!==controller||controller.signal.aborted)return false;
      if(window.location.href!==routeHref||window.history.state?.key!==routeKey){
        controller.abort();
        return false;
      }
      return true;
    };
    setGenerating(true);
    try {
      const csrf = await getCsrfToken();
      if(!isCurrent())return;
      const res = await aiClient.generateAssessment({ actorId, promptText: fullPrompt, pathId: scope.pathId, subjectId: scope.subjectId, file: file || undefined }, csrf,controller.signal,isCurrent);
      if(!isCurrent())return;
      setBatch({
        scope,
        questions: res.questions || [],
        meta: { provider: res.provider, model: res.model, latencyMs: res.latencyMs },
      });
      setCardSkills({});
    } catch (err) {
      if(isCurrent())setError(err instanceof Error ? err.message : 'تعذر توليد الأسئلة عبر الذكاء الاصطناعي.');
    } finally {
      if(generation.current===controller){generation.current=null;setGenerating(false);}
    }
  }

  function handleSaveToBank(q: GeneratedQuestion, idx: number) {
    if (!user?.id || !batch || generating || access!=='allowed') return;
    const { scope, meta } = batch;
    const classification=cardClassification(idx);
    if(!classification.links.length||!classification.main)return;
    const handoff:GeneratedQuestionHandoff={
      actorId:user.id,pathId:scope.pathId,subjectId:scope.subjectId,mainId:classification.main.id,subId:classification.sub?.id||'',
      questionCode:`AIQ-${Date.now().toString(36).toUpperCase()}-${idx+1}`,question:q,provider:meta.provider,model:meta.model,
    };
    // Keep the batch in the prior history entry so Back returns to the other
    // unreviewed drafts. The selected question goes only to the canonical editor.
    navigate(location.pathname+location.search,{replace:true,state:{generatorBatch:{actorId:user.id,batch,cardSkills}}});
    navigate(questionFactoryCreateHref(scope.pathId,scope.subjectId),{state:{generatedQuestion:handoff}});
  }

  return {
    taxonomy, pathId, setPathId, subjectId, setSubjectId,
    skillId, setSkillId, promptText, setPromptText, file,
    setFile, generating, setCardSkills,
    error, batch, access, subjects,
    skills, resultMainSkills, cardClassification, handleGenerate, handleSaveToBank, cancelGeneration,
  };
}
