import { normalizedBankName } from '../../bankDraftCommand';
import { useQuestionCollections } from '../../../questionbank/components/QuestionCollections';
import { useEffect, useState } from 'react';
import { assessmentClient } from '../../api/assessment-client';
import type { QuestionSummary } from '../../api/assessment-types';
import type { AssessmentEditorPanelProps } from './assessmentEditorTypes';
import type { AssessmentEditorFormState } from './useAssessmentEditorFormState';
import { presentationObject, sourceIDs } from './assessmentEditorUtils';

export type AssessmentEditorQuestionBankState = ReturnType<typeof useAssessmentEditorQuestionBankState>;

export function useAssessmentEditorQuestionBankState(p: AssessmentEditorPanelProps, form: AssessmentEditorFormState) {
  const { command, version, setVersion, questions } = form;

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

  const subjectMock = version.kind === 'mock' && version.mockCategory === 'specialized' && !!version.subjectId;
  const sourceSubject = version.kind === 'mock' && !subjectMock ? questionSubjectId : version.subjectId;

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

  const qScope = JSON.stringify([version.kind, version.pathId, version.subjectId, version.mockCategory, sourceSubject, qSearch, qDifficulty, selectedSource]);

  function rememberSource(id: string) {
      if (!id) return;
      setVersion(v => {
        const earlier = sourceIDs(v.presentation);
        return { ...v, presentation: { ...presentationObject(v.presentation), questionBankCollectionIds: [...new Set([...earlier, id])] } };
      });
    }

  const sourcePicker = async (pathId:string,subjectId:string,search:string,difficulty:string,page:number,bank:string,signal:AbortSignal) => {
      const result = await assessmentClient.questions(pathId,subjectId,search,difficulty,100,signal,page,bank);
      if (!p.schoolDraftSchoolId) return result;
      return {...result, items: result.items.filter(q=>q.ownerType !== 'school' || q.ownerId===p.schoolDraftSchoolId)};
  };

  const qPage = qPagination.scope === qScope ? qPagination.page : 1;

  useEffect(() => {
      const searchSubject = sourceSubject;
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
    }, [qSearch, qDifficulty, qReload, qPage, selectedSource, sourceSubject, version.kind, version.pathId, version.subjectId, p.schoolDraftSchoolId]);

  return {
    qRows,
    setQRows,
    qKnown,
    setQKnown,
    qPagination,
    setQPagination,
    qHasMore,
    setQHasMore,
    qLoading,
    setQLoading,
    qError,
    setQError,
    qReload,
    setQReload,
    qSearch,
    setQSearch,
    questionSubjectId,
    setQuestionSubjectId,
    qDifficulty,
    setQDifficulty,
    sourceSubject,
    sourceBanks,
    commandBankScope,
    commandBankChoice,
    setCommandBankChoice,
    commandBankMatches,
    chosenCommandBank,
    preparedDrafts,
    setPreparedDrafts,
    bankFilter,
    setBankFilter,
    selectedSource,
    qScope,
    rememberSource,
    sourcePicker,
    qPage,
  };
}
