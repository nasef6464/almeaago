import { generationIntent } from './generationIntent';
import { apiFetch } from '../../../shared/api/http';
import type {
  AiAdminCopilotResult,
  AiAdminCopilotToolSpec,
  AiAdminReadiness,
  AiInteractionPage,
  AiProvider,
  AiProviderCredential,
  AiProviderCredentialCreate,
  AiProviderCredentialUpdate,
  AiProviderSetting,
  AiProviderTestResult,
  AiProviderWrite,
  AiQuestionAssistResult,
  AiHelpLevel,
  AiUsageSummary,
  SchoolAiQuotaRow,
  SchoolAiQuotaWrite,
} from './ai-types';

export interface AiChatInput {
  message: string;
  tutorSessionId?: string;
  image?: { data: string; mimeType: string };
  history?: Array<{ sender: string; text: string }>;
  context?: { pathId?: string; skillId?: string; examId?: string };
}

export interface AiChatResult {
  text: string;
  reply: string;
  suggestions?: string[];
  personalized?: boolean;
  weaknessesCount?: number;
  provider?: AiProvider;
  model?: string;
  usedFallback?: boolean;
  recommendedLinks?: Array<{ label: string; href: string; skillId: string }>;
}

export interface GeneratedQuestion {
  text: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
  difficulty: string;
  skills: string[];
}

export interface AiGenerateAssessmentResult {
  questions: GeneratedQuestion[];
  provider: AiProvider;
  model: string;
  latencyMs: number;
}

// AI generation may run for the server's 60s budget plus upload/response time.
const ASSESSMENT_GENERATION_TIMEOUT_MS = 120_000;

export class AiRequestError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(message: string, status: number, code?: string) { super(message); this.status = status; this.code=code; }
}

async function request<T>(path: string, init: RequestInit = {}, signal?: AbortSignal, timeoutMs?: number): Promise<T> {
  const response = await apiFetch(path, {
    ...init,
    credentials: 'include',
    signal,
    headers: { Accept: 'application/json', ...init.headers },
  }, timeoutMs === undefined ? undefined : { timeoutMs });
  if (!response.ok) {
    if (/\/credentials(?:\/|$)/.test(path)) throw new AiRequestError('تعذر تنفيذ طلب إدارة المفتاح', response.status);
    const body = await response.json().catch(() => ({ message: 'تعذر تنفيذ طلب الذكاء الاصطناعي' }));
    throw new AiRequestError(body.message || 'تعذر تنفيذ طلب الذكاء الاصطناعي', response.status, body.code);
  }
  return response.json() as Promise<T>;
}

export const aiClient = {
  providers: (signal?: AbortSignal) => request<{ items: AiProviderSetting[] }>('/api/v1/ai/admin/providers', {}, signal),
  updateProvider: (provider: AiProvider, write: AiProviderWrite, csrf: string) =>
    request<{ provider: AiProviderSetting }>('/api/v1/ai/admin/providers/' + encodeURIComponent(provider), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify(write),
    }),
  testProvider: (provider: AiProvider, csrf: string) =>
    request<{ result: AiProviderTestResult }>('/api/v1/ai/admin/providers/' + encodeURIComponent(provider) + '/test', {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrf },
    }),
  providerCredentials: (provider: AiProvider, signal?: AbortSignal) =>
    request<{ items: AiProviderCredential[] }>(`/api/v1/ai/admin/providers/${encodeURIComponent(provider)}/credentials`, { cache: 'no-store' }, signal),
  createProviderCredential: (provider: AiProvider, input: AiProviderCredentialCreate, csrf: string) =>
    request<{ credential: AiProviderCredential }>(`/api/v1/ai/admin/providers/${encodeURIComponent(provider)}/credentials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify(input),
    }),
  updateProviderCredential: (provider: AiProvider, credentialId: string, patch: AiProviderCredentialUpdate, csrf: string) =>
    request<{ credential: AiProviderCredential }>(`/api/v1/ai/admin/providers/${encodeURIComponent(provider)}/credentials/${encodeURIComponent(credentialId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify(patch),
    }),
  deleteProviderCredential: (provider: AiProvider, credentialId: string, csrf: string) =>
    request<{ deleted: boolean }>(`/api/v1/ai/admin/providers/${encodeURIComponent(provider)}/credentials/${encodeURIComponent(credentialId)}`, {
      method: 'DELETE',
      headers: { 'X-CSRF-Token': csrf },
    }),
  resetCircuitBreakers: (csrf: string) =>
    request<{ items: AiProviderSetting[] }>('/api/v1/ai/admin/circuit-breakers/reset', {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrf },
    }),
  schoolQuotas: (signal?: AbortSignal, page = 1, limit = 100) =>
    request<{ items: SchoolAiQuotaRow[]; truncated?: boolean; page: number; limit: number; hasMore: boolean }>(
      `/api/v1/ai/admin/school-quotas?page=${page}&limit=${limit}`,
      {},
      signal,
    ),
  resetSchoolQuota: (schoolId: string, csrf: string) =>
    request<{ quota: SchoolAiQuotaRow }>(`/api/v1/ai/admin/school-quotas/${encodeURIComponent(schoolId)}/reset`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrf },
    }),
  updateSchoolQuota: (schoolId: string, write: SchoolAiQuotaWrite, csrf: string) =>
    request<{ quota: SchoolAiQuotaRow }>(`/api/v1/ai/admin/school-quotas/${encodeURIComponent(schoolId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify(write),
    }),
  interactions: (page = 1, limit = 50, signal?: AbortSignal) =>
    request<AiInteractionPage>(`/api/v1/ai/admin/interactions?page=${page}&limit=${limit}`, {}, signal),
  usage: (signal?: AbortSignal) => request<{ usage: AiUsageSummary }>('/api/v1/ai/admin/usage', {}, signal),
  readiness: (signal?: AbortSignal) => request<{ readiness: AiAdminReadiness }>('/api/v1/ai/admin/readiness', {}, signal),
  copilotTools: (signal?: AbortSignal) =>
    request<{ tools: AiAdminCopilotToolSpec[] }>('/api/v1/ai/admin/copilot/tools', {}, signal),
  copilot: (message: string, csrf: string, options?: { tool?: string; dryRun?: boolean; params?: Record<string, unknown> }) =>
    request<{ result: AiAdminCopilotResult }>('/api/v1/ai/admin/copilot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify({
        message,
        ...(options?.tool ? { tool: options.tool } : {}),
        ...(options?.dryRun !== undefined ? { dryRun: options.dryRun } : {}),
        ...(options?.params ? { params: options.params } : {}),
      }),
    }),
  questionAssistant: (input: { reviewCardId?: string; questionId?: string; attemptId?: string; helpLevel: AiHelpLevel; message: string }, csrf: string) =>
    request<{ result: AiQuestionAssistResult }>('/api/v1/ai/question-assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify(input),
    }),
  chat: (input: AiChatInput, csrf?: string, signal?: AbortSignal) =>
    request<AiChatResult>('/api/v1/ai/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
      },
      body: JSON.stringify(input),
    }, signal),
  assessmentGeneratorAccess: (signal?: AbortSignal) =>
    request<{ allowed: boolean }>('/api/v1/ai/generate-assessment/access', { cache: 'no-store' }, signal),

  generateAssessment: async (
    input: { actorId?: string; requestId?: string; promptText?: string; schoolId?: string; pathId?: string; subjectId?: string; media?: { data: string; mimeType: string }; file?: File },
    csrf: string,
    signal?: AbortSignal,
    stillCurrent?: () => boolean,
  ) => {
    const assertActive = () => {
      if (signal?.aborted || (stillCurrent && !stillCurrent())) throw new DOMException('Generation canceled', 'AbortError');
    };
    assertActive();
    const intent = input.requestId ? { id: input.requestId, complete: () => {} } : await generationIntent(input);
    try {
    // Intent hashing may yield while the user navigates. Recheck immediately
    // before starting a request; never clear an earlier uncertain intent.
    assertActive();
    if (input.file) {
      const formData = new FormData();
      formData.append('file', input.file);
      if (intent.id) formData.append('requestId', intent.id);
      if (input.promptText) formData.append('prompt', input.promptText);
      if (input.schoolId) formData.append('schoolId', input.schoolId);
      if (input.pathId) formData.append('pathId', input.pathId);
      if (input.subjectId) formData.append('subjectId', input.subjectId);
      const result = await request<AiGenerateAssessmentResult>(
        '/api/v1/ai/generate-assessment',
        {
          method: 'POST',
          headers: {
            'X-CSRF-Token': csrf,
          },
          body: formData,
        },
        signal,
        ASSESSMENT_GENERATION_TIMEOUT_MS,
      );
      if (!signal?.aborted) intent.complete();
      return result;
    }
    const result = await request<AiGenerateAssessmentResult>(
      '/api/v1/ai/generate-assessment',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrf,
        },
        body: JSON.stringify({
          requestId: intent.id,
          promptText: input.promptText,
          schoolId: input.schoolId,
          pathId: input.pathId,
          subjectId: input.subjectId,
          media: input.media,
        }),
      },
      signal,
      ASSESSMENT_GENERATION_TIMEOUT_MS,
    );
    if (!signal?.aborted) intent.complete();
    return result;
    } catch (err) {
      // Server proved that no provider was contacted; only a later explicit
      // user action can create a new intent. Never automatically retry.
      if (err instanceof AiRequestError && err.code === 'generation_not_dispatched') intent.complete();
      throw err;
    }
  },
};
