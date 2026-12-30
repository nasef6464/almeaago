import { apiFetch, csrfHeaders } from '../../../shared/api/http';

export interface Nomination {
  id: string;
  schoolId:string;
  createdAt:string;
  finishedAt?:string|null;
  studentId: string;
  studentName?: string;
  className?: string;
  subjectName?: string;
  reason: string;
  status: 'submitted' | 'reviewed' | 'withdrawn';
}
interface Input {
  schoolId: string; classId: string; subjectId: string; studentId: string; reason: string; requestId: string;
}
function path(review: boolean) { return '/api/v1/rewards/' + (review ? 'supervisor' : 'teacher') + '/nominations'; }
async function checked(url: string, init?: RequestInit) {
  const response = await apiFetch(url, { credentials: 'include', ...init });
  if (!response.ok) throw new Error('تعذر إتمام طلب الترشيح.');
  return response;
}
export const nominationsClient = {
  async list(review: boolean, schoolId: string, before: string, signal: AbortSignal) {
    const query = new URLSearchParams({schoolId, ...(before ? {before} : {})});
    const result = await (await checked(path(review) + '?' + query, {signal,cache:'no-store'})).json() as { nominations: Nomination[] };
    if (!Array.isArray(result.nominations)||result.nominations.length>30||
        result.nominations.some(item=>!item||!item.id||item.schoolId!==schoolId||
          !['submitted','reviewed','withdrawn'].includes(item.status)||
          typeof item.createdAt!=='string'||!Number.isFinite(Date.parse(item.createdAt))||
          (item.finishedAt!=null&&(item.status==='submitted'||typeof item.finishedAt!=='string'||
            !Number.isFinite(Date.parse(item.finishedAt))||Date.parse(item.finishedAt)<Date.parse(item.createdAt))))||
        new Set(result.nominations.map(item=>item.id)).size!==result.nominations.length) throw new Error('Invalid nomination list');
    return result.nominations;
  },
  async submit(input: Input, token: string) {
    await checked(path(false), { method: 'POST', headers: {...csrfHeaders(token), 'Content-Type':'application/json'}, body:JSON.stringify(input) });
  },
  async finish(id: string, review: boolean, token: string) {
    await checked(path(review) + '/' + encodeURIComponent(id) + (review ? '/review' : '/withdraw'),{method:'POST', headers:csrfHeaders(token)});
  }
};
