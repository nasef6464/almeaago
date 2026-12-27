import { type FormEvent, useEffect, useMemo, useState } from 'react';

import { aiClient, type GeneratedQuestion } from '../../ai/api/ai-client';
import { useAuth } from '../../auth/state/AuthProvider';
import { contentClient } from '../../content/api/content-client';
import type { TaxonomyFull, TaxonomySkill } from '../../content/api/content-types';
import { questionBankClient, type QuestionSkillLink } from '../api/questionbank-client';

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

function normalizeDifficulty(raw: string): string {
  const lower = (raw || '').trim().toLowerCase();
  if (lower === 'easy' || lower === 'سهل') return 'easy';
  if (lower === 'hard' || lower === 'صعب') return 'hard';
  return 'medium';
}

export function useQuizGeneration() {
  const { user, getCsrfToken } = useAuth();
  const [taxonomy, setTaxonomy] = useState<TaxonomyFull | null>(null);
  const [pathId, setPathId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [skillId, setSkillId] = useState('');
  const [promptText, setPromptText] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const [generating, setGenerating] = useState(false);
  const [savingIndex, setSavingIndex] = useState<number | null>(null);
  const [savedIndexes, setSavedIndexes] = useState<number[]>([]);
  const [cardSkills, setCardSkills] = useState<Record<number, { mainId: string; subId: string }>>({});
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [batch, setBatch] = useState<GeneratedBatch | null>(null);
  const [access, setAccess] = useState<'loading' | 'allowed' | 'denied'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    aiClient
      .assessmentGeneratorAccess(controller.signal)
      .then((res) => setAccess(res.allowed ? 'allowed' : 'denied'))
      .catch(() => setAccess('denied'));
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    contentClient
      .taxonomyFull(controller.signal)
      .then((data) => {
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
    if (generating || savingIndex !== null) return;
    setError('');
    setStatusMessage('');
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

    setGenerating(true);
    try {
      const csrf = await getCsrfToken();
      const res = await aiClient.generateAssessment({ actorId: user?.id, promptText: fullPrompt, pathId: scope.pathId, subjectId: scope.subjectId, file: file || undefined }, csrf);
      setBatch({
        scope,
        questions: res.questions || [],
        meta: { provider: res.provider, model: res.model, latencyMs: res.latencyMs },
      });
      setSavedIndexes([]);
      setCardSkills({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر توليد الأسئلة عبر الذكاء الاصطناعي.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveToBank(q: GeneratedQuestion, idx: number) {
    if (!batch || generating || savingIndex !== null || savedIndexes.includes(idx)) return;
    const { scope, meta } = batch;
    const { links: skillLinks } = cardClassification(idx);
    if (!skillLinks.length) return;
    setError('');
    setSavingIndex(idx);
    try {
      const csrf = await getCsrfToken();
      const isTeacher = user?.roles.includes('teacher') && !user?.roles.includes('admin');
      const code = `AIQ-${Date.now().toString(36).toUpperCase()}-${idx + 1}`;
      await questionBankClient.create(
        {
          questionCode: code,
          ownerType: isTeacher ? 'teacher' : 'platform',
          ownerId: isTeacher ? user?.id || '' : '',
          assignedTeacherId: isTeacher ? user?.id || '' : '',
          version: {
            pathId: scope.pathId,
            subjectId: scope.subjectId,
            type: 'mcq',
            text: q.text,
            imageAssetId: '',
            imageAlt: '',
            optionsEmbeddedInImage: false,
            correctOptionIndex: q.correctAnswer >= 0 ? q.correctAnswer : 0,
            explanation: q.explanation || '',
            hint: '',
            solvingStrategy: '',
            videoUrl: '',
            sourceMeta: { generatedBy: meta?.provider || 'ai', model: meta?.model || '' },
            aiContext: { skills: q.skills || [] },
            voiceExplanation: {},
            difficulty: normalizeDifficulty(q.difficulty),
            examType: 'practice',
            source: 'ai-quiz-gen',
            year: null,
            revisionNote: 'Generated by QuizGeneratorPage',
            options: q.options.map((text) => ({ text, assetId: '' })),
            skillLinks,
          },
        },
        csrf,
      );
      setSavedIndexes((prev) => (prev.includes(idx) ? prev : [...prev, idx]));
      setStatusMessage(`تم حفظ السؤال ${idx + 1} كمسودة في بنك الأسئلة.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ السؤال في بنك الأسئلة.');
    } finally {
      setSavingIndex(null);
    }
  }

  return {
    taxonomy, pathId, setPathId, subjectId, setSubjectId,
    skillId, setSkillId, promptText, setPromptText, file,
    setFile, generating, savingIndex, savedIndexes, setCardSkills,
    error, statusMessage, batch, access, subjects,
    skills, resultMainSkills, cardClassification, handleGenerate, handleSaveToBank,
  };
}
