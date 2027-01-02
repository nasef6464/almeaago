import { organizationsClient, OrganizationsApiError } from '../api/organizations-client.ts';
import type { ImportRow } from './importRowParsing';

export interface DirectorImportCredential {
  name: string;
  email: string;
  className: string;
  password: string;
  /** Set for server-generated passwords: the ack identity used only after
   * the director downloads the credentials file and confirms saving it. */
  studentId?: string;
  operationId?: string;
  generated?: boolean;
}

export interface DirectorImportFailure {
  row: ImportRow;
  message: string;
  uncertain?: boolean;
}

export interface DirectorImportOperationIds {
  /** Stable add-operation identity per row email, kept across retries. */
  add: Map<string, string>;
  /** Stable reissue-operation identity per row email, kept across retries. */
  reissue: Map<string, string>;
}

export function newDirectorImportOperationIds(): DirectorImportOperationIds {
  return { add: new Map(), reissue: new Map() };
}

function rowError(error: unknown, fallback: string) {
  if (!(error instanceof OrganizationsApiError)) return fallback;
  switch (error.status) {
    case 400: return 'راجع بيانات الصف والفصل وكلمة المرور.';
    case 401: return 'انتهت الجلسة. سجّل الدخول مجددًا.';
    case 403: return 'الصلاحية المطلوبة لهذا الإجراء غير متاحة.';
    case 404: return 'الفصل المطلوب غير موجود أو غير نشط.';
    case 409: return 'يوجد تعارض في الحساب أو الفصل. راجع كشف المدرسة.';
    default: return fallback;
  }
}

function hasDefiniteRejection(error: unknown) {
  return error instanceof OrganizationsApiError && [400, 401, 403, 404, 409, 422, 429].includes(error.status);
}

function operationIdFor(map: Map<string, string>, email: string): string {
  const key = email.toLowerCase();
  let id = map.get(key);
  if (!id) {
    id = crypto.randomUUID();
    map.set(key, id);
  }
  return id;
}

// Acknowledge generated passwords ONLY after the director has downloaded
// the credentials file and explicitly confirmed saving it. Receiving the
// issuing HTTP response is not delivery: acking then would strand the
// password if the tab closed before the file was saved. Credentials whose
// ack fails (or that were superseded by a newer issue) are returned so the
// UI can ask for a fresh download/re-import instead of claiming delivery.
export interface AckableCredential {
  studentId?: string;
  operationId?: string;
  generated?: boolean;
}

export async function acknowledgeDownloadedCredentials<T extends AckableCredential>(
  schoolId: string,
  credentials: T[],
  csrf: string,
  mode: 'director' | 'admin' = 'director',
): Promise<{ acknowledged: number; failed: T[] }> {
  let acknowledged = 0;
  const failed: T[] = [];
  for (const credential of credentials) {
    if (!credential.generated || !credential.studentId || !credential.operationId) continue;
    let delivered = false;
    for (let attempt = 0; attempt < 2 && !delivered; attempt++) {
      try {
        const result = await organizationsClient.ackGeneratedStudentPassword(
          schoolId, credential.studentId, credential.operationId, csrf, mode,
        );
        // A stale ack (newer password issued since) reports undelivered;
        // retrying cannot change that.
        if (result.credentialState !== 'generated_delivered') break;
        delivered = true;
      } catch {
        // retry once, then report the credential as unacknowledged
      }
    }
    if (delivered) acknowledged++;
    else failed.push(credential);
  }
  return { acknowledged, failed };
}

export async function importDirectorRoster(
  schoolId: string,
  rows: ImportRow[],
  csrf: string,
  isCurrent: () => boolean,
  mode: 'director' | 'admin' = 'director',
  operationIds: DirectorImportOperationIds = newDirectorImportOperationIds(),
) {
  const credentials: DirectorImportCredential[] = [];
  const failures: DirectorImportFailure[] = [];
  const classIds = new Set<string>();
  let linked = 0;
  const classrooms = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (let page = 1; isCurrent(); page++) {
    const result = await organizationsClient.classes(schoolId, undefined, page);
    for (const classroom of result.classes) {
      const name = classroom.name.trim();
      if (classrooms.has(name) && classrooms.get(name) !== classroom.id) ambiguous.add(name);
      classrooms.set(name, classroom.id);
    }
    if (page >= result.pagination.totalPages) break;
  }

  const failedClassNames = new Map<string, string>();
  for (const row of rows) {
    if (!isCurrent()) break;
    const className = row.className?.trim();
    if (!className) {
      failures.push({ row, message: 'أضف اسم الفصل في الكشف.' });
      continue;
    }
    if (ambiguous.has(className)) {
      failures.push({ row, message: 'يوجد أكثر من فصل بهذا الاسم. ميّز أسماء الفصول أولًا.' });
      continue;
    }
    let classId = classrooms.get(className);
    if (!classId) {
      const failedEarlier = failedClassNames.get(className);
      if (failedEarlier) {
        failures.push({ row, message: failedEarlier });
        continue;
      }
      try {
        const confirmedId = mode === 'admin'
          ? (await organizationsClient.createClass(schoolId, { name: className }, csrf)).class?.id
          : (await organizationsClient.createDirectorClass(schoolId, className, csrf)).classroom?.classId;
        if (!confirmedId) throw new Error('Missing classroom confirmation');
        classId = confirmedId;
        classrooms.set(className, classId);
      } catch (error) {
        const message = `تعذر تأكيد إنشاء الفصل. ${rowError(error, 'أعد المحاولة.')}`;
        failedClassNames.set(className, message);
        failures.push({ row, message });
        continue;
      }
    }
    if (!isCurrent()) break;

    // One stable operation identity per row: a retry after a lost response
    // replays the server-side result instead of creating a second account
    // or guessing a new password. Generated passwords are invented by the
    // server and returned exactly once.
    const providedPassword = row.password?.trim();
    const operationId = operationIdFor(operationIds.add, row.email);
    try {
      const input = providedPassword
        ? { name: row.name, email: row.email, password: providedPassword, classId, operationId, passwordMode: 'provided' as const }
        : { name: row.name, email: row.email, classId, operationId, passwordMode: 'generated' as const };
      const result = mode === 'admin'
        ? await organizationsClient.addSchoolStudent(schoolId, input, csrf)
        : await organizationsClient.addDirectorStudent(schoolId, input, csrf);
      const { student, created } = result;
      if (!student?.studentId || !student.isActive || student.classId !== classId ||
        student.email?.toLowerCase() !== row.email.toLowerCase() || typeof created !== 'boolean') {
        throw new Error('Missing enrollment confirmation');
      }
      if (providedPassword) {
        classIds.add(classId);
        if (created) credentials.push({ name: student.name, email: student.email, className, password: providedPassword, studentId: student.studentId, generated: false });
        else linked++;
        continue;
      }
      switch (result.credentialState) {
        case 'generated_issued': {
          if (!result.generatedPassword) throw new Error('Missing generated password');
          credentials.push({
            name: student.name, email: student.email, className,
            password: result.generatedPassword,
            studentId: student.studentId, operationId, generated: true,
          });
          classIds.add(classId);
          // No ack here: delivery is confirmed only after the director
          // downloads the credentials file and confirms saving it.
          break;
        }
        case 'generated_undelivered': {
          // The account exists but its generated password never reached us
          // (lost response). Reissue rotates it and returns the new one
          // once; the account is reused, never duplicated. If the reissue
          // response itself was lost earlier, its replay reports
          // undelivered without a password, so rotate once more with a
          // fresh reissue identity.
          let delivered: string | undefined;
          let deliveredOperationId: string | undefined;
          for (let attempt = 0; attempt < 2 && !delivered; attempt++) {
            const reissueId = operationIdFor(operationIds.reissue, row.email);
            const reissued = await organizationsClient.reissueGeneratedStudentPassword(
              schoolId, student.studentId, reissueId, csrf, mode,
            );
            if (reissued.credentialState === 'generated_issued' && reissued.generatedPassword) {
              delivered = reissued.generatedPassword;
              deliveredOperationId = reissueId;
              operationIds.reissue.delete(row.email.toLowerCase());
            } else if (reissued.credentialState === 'generated_undelivered') {
              operationIds.reissue.delete(row.email.toLowerCase());
            } else {
              throw new Error(`Unexpected reissue state ${reissued.credentialState}`);
            }
          }
          if (!delivered) {
            failures.push({
              row, uncertain: true,
              message: 'الحساب موجود لكن تعذر تسليم كلمة مروره المولدة. أعد المحاولة وسيُصدر النظام كلمة جديدة دون تكرار الحساب.',
            });
            break;
          }
          credentials.push({
            name: student.name, email: student.email, className, password: delivered,
            studentId: student.studentId, operationId: deliveredOperationId, generated: true,
          });
          classIds.add(classId);
          break;
        }
        case 'generated_delivered':
        case 'existing_account':
          classIds.add(classId);
          linked++;
          break;
        default:
          throw new Error(`Unexpected credential state ${result.credentialState}`);
      }
    } catch (error) {
      const uncertain = !hasDefiniteRejection(error);
      failures.push({ row, uncertain, message: uncertain
        ? 'نتيجة الحفظ غير مؤكدة. إعادة المحاولة بنفس هوية العملية ستستكمل دون تكرار الحساب أو كشف كلمة مرور.'
        : rowError(error, 'رفض الخادم حفظ الطالب. راجع الكشف ثم أعد المحاولة.') });
    }
  }
  return { credentials, failures, linked, classIds };
}
