// One client-side print gate for the designed documents (course certificate,
// teacher appreciation template, teacher worksheet). The server stays the
// authority for scope and issuance; this gate only decides whether the
// already-fetched document may mount its unified print sheet, so a stale,
// mismatched, or incomplete document never reaches paper.

export interface WorksheetGateSheet {
  assessmentId: string;
  schoolId: string;
  revision: number;
  assessmentVersion: number;
  description?: string;
  questions: ReadonlyArray<{
    id: string;
    version: number;
    options: ReadonlyArray<{ index: number }>;
  }>;
  answerKey?: ReadonlyArray<{
    questionId: string;
    questionVersion: number;
    correctOptionIndex: number;
  }>;
}

export type PrintDocumentRequest =
  | { kind: 'course-certificate'; requestedCode: string; verifiedCode?: string | null }
  | { kind: 'teacher-appreciation'; studentName?: string; schoolName?: string; teacherName?: string }
  | {
      kind: 'teacher-worksheet';
      sheet: WorksheetGateSheet;
      draft: { id: string; revision: number; currentVersion: number };
      schoolId: string;
      answerKey: boolean;
    };

export function canPrintDocument(request: PrintDocumentRequest): boolean {
  switch (request.kind) {
    case 'course-certificate': {
      const requested = request.requestedCode.trim().toUpperCase();
      const verified = (request.verifiedCode ?? '').trim().toUpperCase();
      return requested.length > 0 && verified.length > 0 && requested === verified;
    }
    case 'teacher-appreciation':
      return Boolean(
        request.studentName?.trim() && request.schoolName?.trim() && request.teacherName?.trim(),
      );
    case 'teacher-worksheet': {
      const { sheet, draft, schoolId, answerKey } = request;
      if (
        sheet.assessmentId !== draft.id || sheet.schoolId !== schoolId ||
        sheet.revision !== draft.revision || sheet.assessmentVersion !== draft.currentVersion ||
        !Array.isArray(sheet.questions) || !sheet.questions.length || sheet.questions.length > 100
      ) return false;
      if (
        sheet.description !== undefined &&
        (typeof sheet.description !== 'string' || new TextEncoder().encode(sheet.description).length > 8000)
      ) return false;
      if (!answerKey) return sheet.answerKey === undefined;
      if (
        sheet.description !== undefined || !Array.isArray(sheet.answerKey) ||
        sheet.answerKey.length !== sheet.questions.length
      ) return false;
      const keys = new Map(sheet.answerKey.map(answer => [answer.questionId, answer] as const));
      return keys.size === sheet.questions.length && sheet.questions.every(question => {
        const answer = keys.get(question.id);
        return answer?.questionVersion === question.version &&
          question.options.some((option: { index: number }) => option.index === answer.correctOptionIndex);
      });
    }
  }
}
