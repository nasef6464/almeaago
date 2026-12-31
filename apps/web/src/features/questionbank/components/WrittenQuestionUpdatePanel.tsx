import { replacePrimarySkillLinks, sameQuestionSkillLinks, validQuestionSkillLinks } from '../utils/questionSkillClassification';
import { useLayoutEffect,useMemo, useRef, useState } from 'react';
import { currentFigureAssetSha256, currentOptionAssetSha256, sha256Hex, validateFigureFile } from '../utils/writtenQuestionFigures';
import {
  questionBankClient,
  type QuestionDetail,
} from '../api/questionbank-client';
import { questionStatusLabel } from '../questionLabels';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import {pathPresentation} from '../../../shared/questionPresentation';
import { prepareDraftStemFigure } from '../utils/prepareDraftStemFigure';
import { separateFigureSourceMeta } from '../utils/separateFigureRevision';
import { resolveQuestionPresentationDefaults } from '../utils/questionPresentationDefaults';
import {
  buildWrittenQuestionCreateVersion,
  buildWrittenQuestionVersion,
  figureStem,
  isWrittenQuestionAlreadyUpdated,
  isWrittenQuestionContentCurrent,
  parseWrittenQuestionUpdates, downloadWrittenGuide,
  type WrittenQuestionUpdate,
} from '../utils/writtenQuestionUpdates';

type RowState = 'ready' | 'create' | 'already' | 'saved' | 'error' | 'done' | 'failed' | 'not-started';

interface UpdateRow {
  item: WrittenQuestionUpdate;
  current: QuestionDetail | null;
  state: RowState;
  message: string;
  figureSha256: string;
  optionFigureSha256: string[];
  targetSkillLinks?: QuestionDetail['skillLinks'];
}

interface TaxonomyOption { id: string; name: string; code?: string }
interface Props {
  paths: TaxonomyOption[];
  subjects: Array<TaxonomyOption & { pathId: string }>;
  skills: Array<TaxonomyOption & { subjectId: string; parentSkillId?: string; kind: string }>;
  getCsrfToken: () => Promise<string>;
  onUpdated: () => void;
}

const stateLabel: Record<RowState, string> = {
  ready: 'سيُحدّث',
  create: 'سيُنشأ',
  already: 'محدث أصلًا',
  saved: 'محفوظ للمراجعة',
  error: 'خطأ في الفحص',
  done: 'اكتمل',
  failed: 'فشل',
  'not-started': 'لم يبدأ',
};

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'تعذر تنفيذ الخطوة.';
}

export function WrittenQuestionUpdatePanel({ paths, subjects, skills, getCsrfToken, onUpdated }: Props) {
  const [jsonFile, setJsonFile] = useState<File | null>(null);
  const [figureFiles, setFigureFiles] = useState<File[]>([]);
  const [rows, setRows] = useState<UpdateRow[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<'check' | 'execute' | ''>('');
  const [reclassifyExisting,setReclassifyExisting]=useState(false);
  const [createPathId, setCreatePathId] = useState('');
  const [createSubjectId, setCreateSubjectId] = useState('');
  const [createMainSkillId, setCreateMainSkillId] = useState('');
  const [createSubSkillId, setCreateSubSkillId] = useState('');
  const runRef = useRef(0);
  useLayoutEffect(()=>()=>{runRef.current+=1;},[]);
  const runFence=(run:number)=>()=>{if(run!==runRef.current)throw new Error('تغيّر سياق العمل. أعد الفحص قبل أي تنفيذ.');};

  const skillNames = useMemo(() => new Map(skills.map((skill) => [skill.id, skill.name])), [skills]);
  const createSubjects = subjects.filter((subject) => !createPathId || subject.pathId === createPathId);
  const createMainSkills = skills.filter((skill) => skill.subjectId === createSubjectId && skill.kind === 'main');
  const createSubSkills = skills.filter((skill) => skill.subjectId === createSubjectId && skill.kind === 'sub' && skill.parentSkillId === createMainSkillId);
  const creationScopeReady=subjects.some(subject=>subject.id===createSubjectId&&subject.pathId===createPathId);
  const selectedLinks:QuestionDetail['skillLinks']=[{skillId:createMainSkillId,relationType:'main'},...(createSubSkillId?[{skillId:createSubSkillId,relationType:'sub' as const}]:[])];
  const classificationReady = Boolean(createPathId && createSubjectId && createMainSkillId
    && subjects.some((subject) => subject.id === createSubjectId && subject.pathId === createPathId)
    && createMainSkills.some((skill) => skill.id === createMainSkillId)
    && (createSubSkills.length === 0 ? !createSubSkillId : createSubSkills.some((skill) => skill.id === createSubSkillId)));
  const canExecute = rows.length > 0 && rows.every((row) => ['ready', 'create', 'already', 'saved'].includes(row.state));
  const completed = rows.filter((row) => row.state === 'done' || row.state === 'already').length;

  function resetCheck() {
    runRef.current += 1;
    setRows([]);
    setErrors([]);
    setWarnings([]);
    setMessage('');
  }

  async function check() {
    if (!jsonFile || busy) return;
    const run = ++runRef.current; const assertCurrent=runFence(run);
    const guarded=async<T,>(op:()=>Promise<T>)=>{assertCurrent();const value=await op();assertCurrent();return value;};
    setBusy('check');
    setErrors([]);
    setWarnings([]);
    setMessage('');
    setRows([]);
    try {
      const json=await jsonFile.text(); assertCurrent(); const parsed = parseWrittenQuestionUpdates(json, figureFiles.map((file) => file.name));
      if (run !== runRef.current) return;
      setWarnings(parsed.warnings ?? []);
      if (parsed.errors.length) {
        setErrors(parsed.errors);
        return;
      }
      const checked: UpdateRow[] = [];
      for (const item of parsed.items) {
        let figureSha256 = '';
        const optionFigureSha256: string[] = [];
        try {
          const figureFileOf = (fileName: string) => {
            const found = figureFiles.find((file) => figureStem(file.name) === figureStem(fileName));
            if (!found) throw new Error(`ملف الرسم ${fileName} غير مرفق.`);
            return found;
          };
          if (item.figure) {
            const figureFile = figureFileOf(item.figure.file);
            await validateFigureFile(figureFile); assertCurrent();
            figureSha256 = await sha256Hex(figureFile); assertCurrent();
          }
          for (const option of item.options) {
            if (!option.figure) { optionFigureSha256.push(''); continue; }
            const optionFile = figureFileOf(option.figure.file);
            await validateFigureFile(optionFile); assertCurrent();
            optionFigureSha256.push(await sha256Hex(optionFile)); assertCurrent();
          }
          const matches = [];
          for (let pageNumber = 1; ; pageNumber += 1) {
            assertCurrent(); const page = await questionBankClient.list({ page: pageNumber, limit: 100, search: item.existingQuestionCode }); assertCurrent();
            matches.push(...page.items.filter((row) => row.questionCode === item.existingQuestionCode));
            // question_code is unique in the database, so one exact match is decisive.
            if (matches.length >= 1 || !page.hasMore) break;
          }
          if (matches.length === 0) {
            if(item.expectedVersion!==undefined)throw new Error('كود التحديث غير موجود. راجع existingQuestionCode، لن يتم إنشاء سؤال.');
            const targetSkillLinks=item.skillLinks??selectedLinks;
            checked.push(creationScopeReady && validQuestionSkillLinks(createSubjectId,targetSkillLinks,skills)
              ? { item, current: null, state: 'create', message: 'غير موجود؛ سيُنشأ جديدًا بنفس الكود والتصنيف المعروض للمراجعة.', targetSkillLinks, figureSha256, optionFigureSha256 }
              : { item, current: null, state: 'error', message: 'غير موجود؛ اختر مسار ومادة ومهارة رئيسية وفرعية (إن وجدت فروع) للإنشاء ثم أعد الفحص.', figureSha256, optionFigureSha256 });
            if (run !== runRef.current) return;
            setRows([...checked]);
            continue;
          }
          if (matches.length !== 1) {
            checked.push({ item, current: null, state: 'error', message: 'وجد أكثر من سؤال بهذا الكود.', figureSha256, optionFigureSha256 });
            if (run !== runRef.current) return;
            setRows([...checked]);
            continue;
          }
          assertCurrent(); const current = (await questionBankClient.get(matches[0].id)).question; assertCurrent();
          if(item.expectedVersion!==undefined&&((current.version.imageAssetId&&!item.figure)||current.options.some((opt,i)=>opt.assetId&&!item.options[i]?.figure)))throw new Error('أرفق رسم السؤال وكل اختيار مصور في figure قبل التحديث حتى لا تفقد الصور.');
          if(item.expectedVersion!==undefined && current.currentVersion!==item.expectedVersion)throw new Error('تغيّر الإصدار. راجع السؤال وأعد تجهيز expectedVersion.');
          const sourceMetaOk = current.version.sourceMeta == null || (typeof current.version.sourceMeta === 'object' && !Array.isArray(current.version.sourceMeta));
          const voiceOk = current.version.voiceExplanation == null || (typeof current.version.voiceExplanation === 'object' && !Array.isArray(current.version.voiceExplanation));
          const conversionMetaOk = !current.version.optionsEmbeddedInImage || Boolean(separateFigureSourceMeta(current.version.sourceMeta));
          if (reclassifyExisting && !item.skillLinks && (!classificationReady||current.pathId!==createPathId||current.subjectId!==createSubjectId)) throw new Error('اختر تصنيفًا صالحًا في نفس مسار ومادة السؤال الموجود؛ لا يمكن نقله بين المواد.');
          const requested=item.skillLinks??(reclassifyExisting?selectedLinks:undefined);
          const targetSkillLinks=requested?replacePrimarySkillLinks(current.skillLinks,requested):undefined;
          if(!validQuestionSkillLinks(current.subjectId,targetSkillLinks??current.skillLinks,skills))throw new Error(targetSkillLinks?'التصنيف المطلوب غير صالح لمادة السؤال أو لتسلسل المهارات.':'تصنيف السؤال الحالي غير مكتمل أو تغير؛ اختر مهارة رئيسية وفرعية صحيحتين قبل التنفيذ.');

          if (current.ownerType !== 'platform') {
            checked.push({ item, current, state: 'error', message: 'تحديث الملف المكتوب متاح لأسئلة المنصة فقط؛ لا يُغيّر أسئلة المدارس والمعلمين.', figureSha256, optionFigureSha256 });
          } else if (current.workflowStatus === 'archived') {
            checked.push({ item, current, state: 'error', message: 'السؤال مؤرشف ولا يقبل إصدارًا جديدًا.', figureSha256, optionFigureSha256 });
          } else if (current.version.type !== 'mcq') {
            checked.push({ item, current, state: 'error', message: 'السؤال الحالي ليس اختيارًا من متعدد، فلن يُحوّل صامتًا.', figureSha256, optionFigureSha256 });
          } else if (!sourceMetaOk || !voiceOk || !conversionMetaOk) {
            checked.push({ item, current, state: 'error', message: 'بيانات المصدر أو الصوت الحالية غير صالحة للتحديث الآمن.', figureSha256, optionFigureSha256 });
          } else if (isWrittenQuestionAlreadyUpdated(item, current, figureSha256, await guarded(()=>currentFigureAssetSha256(current)), optionFigureSha256, await guarded(()=>currentOptionAssetSha256(current)),targetSkillLinks)) {
            checked.push({ item, current, state: 'already', targetSkillLinks, message: 'كل المحتوى المكتوب والرسم والحالة مطابقة للملف.', figureSha256, optionFigureSha256 });
          } else if (['pending_review', 'draft', 'rejected'].includes(current.workflowStatus)
            && isWrittenQuestionContentCurrent(item, current, figureSha256, await guarded(()=>currentFigureAssetSha256(current)), optionFigureSha256, await guarded(()=>currentOptionAssetSha256(current)),targetSkillLinks)) {
            checked.push({ item, current, state: 'saved', targetSkillLinks, message: 'كل المحتوى المكتوب والرسوم محفوظة للمراجعة أصلًا؛ لن يُعتمد تلقائيًا.', figureSha256, optionFigureSha256 });
          } else {
            checked.push({ item, current, state: 'ready', targetSkillLinks, message: 'سيُحفظ إصدار مكتوب جديد للمراجعة فقط، بلا اعتماد تلقائي.', figureSha256, optionFigureSha256 });
          }
        } catch (error) {
          checked.push({ item, current: null, state: 'error', message: errorMessage(error), figureSha256, optionFigureSha256 });
        }
        if (run !== runRef.current) return;
        setRows([...checked]);
      }
      const failed = checked.filter((row) => row.state === 'error').length;
      setMessage(failed
        ? `اكتمل الفحص مع ${failed} خطأ. لم يُكتب شيء، ولا يمكن التنفيذ قبل إصلاح الأخطاء.`
        : `اكتمل الفحص: ${checked.length} سؤالًا مطابقًا. لم يُكتب شيء بعد.`);
    } catch (error) {
      if (run === runRef.current) setErrors([errorMessage(error)]);
    } finally {
      if (run === runRef.current) setBusy('');
    }
  }

  async function execute() {
    if (!canExecute || busy) return;
    const run = ++runRef.current; const assertCurrent=runFence(run);
    const guarded=async<T,>(op:()=>Promise<T>)=>{assertCurrent();const value=await op();assertCurrent();return value;};
    setBusy('execute');
    setMessage('');
    const nextRows = rows.map((row) => ({ ...row }));
    let stopped = false;
    try {
      const csrf = await guarded(getCsrfToken);
      // Save for review only: never approve from this tool.
      const submitForReview = async (row: UpdateRow, origin = 'تحديث مكتوب') => {
        if (!row.current) throw new Error('بيانات السؤال الحالي غير متاحة. أعد الفحص.');
        if (row.current.workflowStatus === 'draft' || row.current.workflowStatus === 'rejected') {
          assertCurrent(); const pending = await questionBankClient.workflow(
            row.current.id, row.current.currentVersion, 'pending_review',
            `إرسال ${origin} للمراجعة بعد فحص المطابقة`, csrf,
          );
          assertCurrent(); row.current = pending.question;
        }
        if (row.current.workflowStatus !== 'pending_review') {
          throw new Error('حالة السؤال تغيرت قبل الحفظ للمراجعة. أعد الفحص.');
        }
      };
      const uploadFigure = async (questionId: string, revision: number, fileName: string) => {
        const figureFile = figureFiles.find((file) => figureStem(file.name) === figureStem(fileName));
        if (!figureFile) throw new Error(`ملف الرسم ${fileName} غير مرفق.`);
        const bytes = await guarded(()=>prepareDraftStemFigure(figureFile));
        return guarded(()=>questionBankClient.uploadPrivateDraftFigure(questionId, revision, bytes, csrf,assertCurrent));
      };
      const uploadAllFigures = async (row: UpdateRow, questionId: string, revision: number) => {
        let imageAssetId = '';
        let figureAssetSha256 = '';
        if (row.item.figure) {
          const asset = await uploadFigure(questionId, revision, row.item.figure.file); assertCurrent();
          imageAssetId = asset.id;
          figureAssetSha256 = asset.sha256;
        }
        const optionAssetIds: string[] = [];
        const optionFigureAssetSha256: string[] = [];
        for (const option of row.item.options) {
          if (!option.figure) { optionAssetIds.push(''); optionFigureAssetSha256.push(''); continue; }
          const asset = await uploadFigure(questionId, revision, option.figure.file); assertCurrent();
          optionAssetIds.push(asset.id);
          optionFigureAssetSha256.push(asset.sha256);
        }
        return { imageAssetId, figureAssetSha256, optionAssetIds, optionFigureAssetSha256 };
      };
      for (let index = 0; index < nextRows.length; index += 1) {
        const row = nextRows[index];
        try {
          if (row.state === 'create') {
            if (!creationScopeReady || !row.targetSkillLinks || !validQuestionSkillLinks(createSubjectId,row.targetSkillLinks,skills)) throw new Error('تصنيف الإنشاء غير مكتمل. أعد الفحص.');
            let appeared = false;
            for (let pageNumber = 1; ; pageNumber += 1) {
              assertCurrent(); const page = await questionBankClient.list({ page: pageNumber, limit: 100, search: row.item.existingQuestionCode }); assertCurrent();
              if (page.items.some((entry) => entry.questionCode === row.item.existingQuestionCode)) { appeared = true; break; }
              if (!page.hasMore) break;
            }
            if (appeared) {
              throw new Error('ظهر سؤال بهذا الكود بعد الفحص. أعد الفحص قبل التنفيذ.');
            }
            const needsFigures = Boolean(row.item.figure || row.item.options.some(option => option.figure));
            const reservation = needsFigures ? await guarded(()=>questionBankClient.reserveQuestionCreation(row.item.existingQuestionCode, csrf)) : null;
            const uploaded = await uploadAllFigures(row, reservation?.id ?? '', 1); assertCurrent();
            const created = await questionBankClient.create({
              ...(reservation ? { creationReservationId: reservation.id } : {}),
              questionCode: row.item.existingQuestionCode,
              ownerType: 'platform',
              ownerId: '',
              assignedTeacherId: '',
              version: buildWrittenQuestionCreateVersion(row.item, {
                pathId: createPathId,
                subjectId: createSubjectId,
                presentationDefault: resolveQuestionPresentationDefaults(subjects.find(subject => subject.id === createSubjectId), paths.find(path => path.id === createPathId)),
                skillLinks: row.targetSkillLinks!,
              }, uploaded.imageAssetId, row.figureSha256, uploaded.figureAssetSha256, uploaded.optionAssetIds, row.optionFigureSha256, uploaded.optionFigureAssetSha256),
            }, csrf);
            assertCurrent(); row.current = created.question;
            if(row.targetSkillLinks&&!sameQuestionSkillLinks(row.current.skillLinks,row.targetSkillLinks))throw new Error('التصنيف المحفوظ لا يطابق التصنيف المطلوب.');
            await submitForReview(row, 'إنشاء مكتوب'); assertCurrent();
            row.state = 'done';
            row.message = `أُنشئ جديدًا وحُفظ للمراجعة بالإصدار ${row.current.currentVersion}.`;
            if (run !== runRef.current) return;
            setRows([...nextRows]);
            continue;
          }
          if (!row.current) throw new Error('بيانات السؤال الحالي غير متاحة. أعد الفحص.');
          const refreshed = (await guarded(()=>questionBankClient.get(row.current!.id))).question;
          if (refreshed.currentVersion !== row.current.currentVersion
            || refreshed.workflowStatus !== row.current.workflowStatus || refreshed.pathId!==row.current.pathId || refreshed.subjectId!==row.current.subjectId || !sameQuestionSkillLinks(refreshed.skillLinks,row.current.skillLinks)) {
            throw new Error('تغير السؤال بعد الفحص. أعد الفحص قبل التنفيذ.');
          }
          row.current = refreshed;
          if (row.state === 'already') {
            if (!isWrittenQuestionAlreadyUpdated(row.item, row.current, row.figureSha256, await guarded(()=>currentFigureAssetSha256(row.current!)), row.optionFigureSha256, await guarded(()=>currentOptionAssetSha256(row.current!)),row.targetSkillLinks)) {
              throw new Error('لم يعد السؤال محدثًا كما كان وقت الفحص. أعد الفحص.');
            }
          } else if (row.state === 'saved') {
            if (!isWrittenQuestionContentCurrent(row.item, row.current, row.figureSha256, await guarded(()=>currentFigureAssetSha256(row.current!)), row.optionFigureSha256, await guarded(()=>currentOptionAssetSha256(row.current!)),row.targetSkillLinks)) {
              throw new Error('تغير محتوى السؤال بعد الفحص. أعد الفحص.');
            }
            await submitForReview(row); assertCurrent();
          } else {
            if (row.current.version.optionsEmbeddedInImage && !separateFigureSourceMeta(row.current.version.sourceMeta)) throw new Error('تعذر تحويل إعدادات العرض القديمة دون فقد بياناتها. راجع السؤال قبل التحديث.');
            const uploaded = await uploadAllFigures(row, row.current.id, row.current.currentVersion + 1); assertCurrent();
            const appended = await questionBankClient.appendVersion(
              row.current.id,
              row.current.currentVersion,
              buildWrittenQuestionVersion(row.item, row.current, uploaded.imageAssetId, row.figureSha256, uploaded.figureAssetSha256, uploaded.optionAssetIds, row.optionFigureSha256, uploaded.optionFigureAssetSha256,row.targetSkillLinks),
              csrf,
            );
            assertCurrent(); row.current = appended.question;
            if(row.targetSkillLinks&&!sameQuestionSkillLinks(row.current.skillLinks,row.targetSkillLinks))throw new Error('لم يطابق تصنيف الإصدار المحفوظ التصنيف الذي تمت مراجعته. أعد الفحص.');
            await submitForReview(row); assertCurrent();
          }
          if (row.state !== 'already') {
            row.state = 'done';
            row.message = `حُفظ الإصدار ${row.current.currentVersion} للمراجعة فقط.`;
          }
        } catch (error) {
          if(run!==runRef.current)return; row.state = 'failed';
          row.message = errorMessage(error);
          for (let rest = index + 1; rest < nextRows.length; rest += 1) {
            if (['ready', 'create', 'saved', 'already'].includes(nextRows[rest].state)) {
              nextRows[rest].state = 'not-started';
              nextRows[rest].message = 'لم يبدأ بسبب توقف التنفيذ عند فشل سابق.';
            }
          }
          stopped = true;
        }
        if (run !== runRef.current) return;
        setRows([...nextRows]);
        if (stopped) break;
      }
      assertCurrent(); const done = nextRows.filter((row) => row.state === 'done' || row.state === 'already').length;
      setMessage(stopped
        ? `توقف التنفيذ عند أول فشل. اكتمل أو كان محدثًا ${done} من ${nextRows.length}، وبقية الأسئلة موضحة في الجدول.`
        : `اكتمل تحديث الأسئلة: ${done} من ${nextRows.length}.`);
      onUpdated();
    } catch (error) {
      if (run === runRef.current) setErrors([errorMessage(error)]);
    } finally {
      if (run === runRef.current) setBusy('');
    }
  }

  return (
    <section aria-label="تحديث أسئلة موجودة بملف مكتوب" className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-emerald-950">تحديث أو إنشاء أسئلة بملف مكتوب</h2>
          <button type="button" disabled={Boolean(busy)} onClick={()=>downloadWrittenGuide(rows)} className="rounded-lg border border-emerald-600 bg-white px-3 py-2 text-sm font-bold">تنزيل قالب تحديث JSON مع التعليمات {rows.some(row=>row.current)?'للأسئلة الموجودة بالفحص':''}</button>
          <p className="mt-1 max-w-3xl text-sm font-semibold leading-7 text-emerald-900">
            للمسؤول فقط. ارفع ملف JSON والرسوم واختر تصنيف الأسئلة غير الموجودة، وافحص أولًا: الفحص لا يكتب شيئًا ويميّز «سيُحدّث» من «سيُنشأ»؛ التنفيذ يحدّث الموجود أو ينشئ الجديد بنفس كوده ويحفظه للمراجعة فقط بلا اعتماد تلقائي، ويتوقف عند أول فشل. كل اختيار يقبل نصًا أو رسمًا أو الاثنين واتجاه رياضيات. إعادة نفس الملف لا تكرر المنشأ.
          </p>
        </div>
        {rows.length > 0 && <span className="rounded-full bg-white px-3 py-1 text-xs font-black text-emerald-800">{completed}/{rows.length} مكتمل أو محدث</span>}
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <label className="block rounded-xl border border-emerald-200 bg-white p-3 text-sm font-black text-slate-800">
          ملف تحديثات الأسئلة JSON
          <input
            aria-label="ملف تحديثات الأسئلة JSON"
            type="file"
            accept=".json,application/json"
            disabled={Boolean(busy)}
            className="mt-2 block w-full text-sm font-semibold"
            onChange={(event) => { setJsonFile(event.target.files?.[0] ?? null); resetCheck(); }}
          />
        </label>
        <label className="block rounded-xl border border-emerald-200 bg-white p-3 text-sm font-black text-slate-800">
          ملفات رسوم الأسئلة
          <input
            aria-label="ملفات رسوم الأسئلة"
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
            disabled={Boolean(busy)}
            className="mt-2 block w-full text-sm font-semibold"
            onChange={(event) => { setFigureFiles(Array.from(event.target.files ?? [])); resetCheck(); }}
          />
          <span className="mt-1 block text-xs font-semibold text-slate-500">PNG أو JPEG أو WebP، ويطابق الاسم الأساسي رسم JSON حتى لو كان في JSON بامتداد SVG.</span>
        </label>
      </div>

      <label className="mt-4 flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={reclassifyExisting} disabled={Boolean(busy)} onChange={event=>{setReclassifyExisting(event.target.checked);resetCheck();}}/> تطبيق التصنيف المحدد على الأسئلة الموجودة (داخل نفس المسار والمادة). التصنيف الصريح skillLinks في JSON له الأولوية.</label>
      <div className="mt-4 grid gap-3 md:grid-cols-4">
        <label className="block rounded-xl border border-emerald-200 bg-white p-3 text-sm font-black text-slate-800">
          مسار الأسئلة الجديدة
          <select aria-label="مسار الأسئلة الجديدة" value={createPathId} disabled={Boolean(busy)} className="mt-2 block w-full rounded-lg border border-slate-300 p-2 font-semibold"
            onChange={(event) => { setCreatePathId(event.target.value); setCreateSubjectId(''); setCreateMainSkillId(''); setCreateSubSkillId(''); resetCheck(); }}>
            <option value="">اختر المسار</option>
            {paths.map((path) => <option key={path.id} value={path.id}>{path.name}</option>)}
          </select>
        </label>
        <label className="block rounded-xl border border-emerald-200 bg-white p-3 text-sm font-black text-slate-800">
          مادة الأسئلة الجديدة
          <select aria-label="مادة الأسئلة الجديدة" value={createSubjectId} disabled={Boolean(busy) || !createPathId} className="mt-2 block w-full rounded-lg border border-slate-300 p-2 font-semibold"
            onChange={(event) => { setCreateSubjectId(event.target.value); setCreateMainSkillId(''); setCreateSubSkillId(''); resetCheck(); }}>
            <option value="">اختر المادة</option>
            {createSubjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
          </select>
        </label>
        <label className="block rounded-xl border border-emerald-200 bg-white p-3 text-sm font-black text-slate-800">
          المهارة الرئيسية للأسئلة الجديدة
          <select aria-label="المهارة الرئيسية للأسئلة الجديدة" value={createMainSkillId} disabled={Boolean(busy) || !createSubjectId} className="mt-2 block w-full rounded-lg border border-slate-300 p-2 font-semibold"
            onChange={(event) => { setCreateMainSkillId(event.target.value); setCreateSubSkillId(''); resetCheck(); }}>
            <option value="">اختر المهارة الرئيسية</option>
            {createMainSkills.map((skill) => <option key={skill.id} value={skill.id}>{skill.name}</option>)}
          </select>
        </label>
        <label className="block rounded-xl border border-emerald-200 bg-white p-3 text-sm font-black text-slate-800">
          المهارة الفرعية للأسئلة الجديدة
          <select aria-label="المهارة الفرعية للأسئلة الجديدة" value={createSubSkillId} disabled={Boolean(busy) || !createMainSkillId} className="mt-2 block w-full rounded-lg border border-slate-300 p-2 font-semibold"
            onChange={(event) => { setCreateSubSkillId(event.target.value); resetCheck(); }}>
            <option value="">{createSubSkills.length ? 'اختر المهارة الفرعية (إلزامية)' : 'لا فروع لهذه المهارة'}</option>
            {createSubSkills.map((skill) => <option key={skill.id} value={skill.id}>{skill.name}</option>)}
          </select>
        </label>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!jsonFile || Boolean(busy)}
          onClick={() => void check()}
          className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === 'check' ? 'جارٍ الفحص...' : 'فحص التحديثات قبل التنفيذ'}
        </button>
        <button
          type="button"
          disabled={!canExecute || Boolean(busy)}
          onClick={() => void execute()}
          className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === 'execute' ? 'جارٍ تنفيذ التحديثات...' : 'تنفيذ تحديث الأسئلة'}
        </button>
      </div>

      {warnings.length > 0 && <div role="status" className="rounded-lg bg-amber-50 p-3 text-xs text-amber-950">{warnings.map((warning) => <p key={warning}>{warning}</p>)}</div>}
      {errors.length > 0 && (
        <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-bold leading-7 text-rose-800">
          {errors.map((error) => <p key={error}>{error}</p>)}
        </div>
      )}
      {message && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-white p-3 text-sm font-black leading-7 text-emerald-900">{message}</p>}

      {rows.length > 0 && (
        <div className="mt-4 overflow-x-auto rounded-xl border border-emerald-200 bg-white">
          <table className="min-w-[1100px] w-full text-right text-sm">
            <thead className="bg-emerald-100 text-emerald-950">
              <tr>
                <th className="p-3 font-black">رقم السؤال</th>
                <th className="p-3 font-black">الكود</th>
                <th className="p-3 font-black">الإصدار والحالة الحالية</th>
                <th className="p-3 font-black">المهارة</th>
                <th className="p-3 font-black">النص الحالي</th>
                <th className="p-3 font-black">النص الجديد</th>
                <th className="p-3 font-black">النتيجة</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.item.existingQuestionCode} className="border-t border-slate-100 align-top">
                  <td className="p-3 font-black">{row.item.number}</td>
                  <td className="p-3 font-mono text-xs" dir="ltr">{row.item.existingQuestionCode}</td>
                  <td className="p-3 font-semibold">
                    {row.current ? `v${row.current.currentVersion} · ${questionStatusLabel[row.current.workflowStatus]}` : 'غير موجود'}
                  </td>
                  <td className="p-3 font-semibold">
                    {row.current?.skillLinks.map((link) => skillNames.get(link.skillId) ?? link.skillId).join('، ') || '—'}
                    {row.targetSkillLinks?<span className="block text-emerald-800">التصنيف المطلوب: {row.targetSkillLinks.map(link=>skillNames.get(link.skillId)??link.skillId).join('، ')}</span>:null}
                  </td>
                  <td className="max-w-xs p-3 font-semibold leading-6">
                    <QuestionRichContent value={row.current?.version.text || '—'} presentation={pathPresentation(row.current?.learnerPresentation,row.current?.pathCode||paths.find(p=>p.id===row.current?.pathId)?.code)} />
                  </td>
                  <td className="max-w-xs p-3 font-semibold leading-6">
                    <QuestionRichContent value={row.item.text} presentation={pathPresentation({...(row.current?.learnerPresentation??resolveQuestionPresentationDefaults(subjects.find(s=>s.id===createSubjectId),paths.find(p=>p.id===createPathId))),...(row.item.mathDirection?{mathDirection:row.item.mathDirection}:{}),...(row.item.numericStyle?{numericStyle:row.item.numericStyle}:{})},row.current?.pathCode||paths.find(p=>p.id===(row.current?.pathId??createPathId))?.code)} />
                    {row.item.figure ? <span className="block text-xs text-slate-500">مع رسم: {row.item.figure.alt}</span> : null}
                    {row.item.options.some((option) => option.figure) ? <span className="block text-xs text-slate-500">رسوم اختيارات: {row.item.options.filter((option) => option.figure).length}</span> : null}
                  </td>
                  <td className="p-3">
                    <span className="font-black">{stateLabel[row.state]}</span>
                    <span className="block text-xs font-semibold leading-6 text-slate-600">{row.message}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
