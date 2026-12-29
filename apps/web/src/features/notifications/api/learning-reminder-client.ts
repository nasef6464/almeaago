import { apiFetch, apiErrorText, localizedApiMessage } from '../../../shared/api/http';
import { validateReminder, type ReminderPolicy, type ReminderSettings } from './learningReminderPolicy';

const path = '/api/v1/notifications/me/learning-reminder-policy';

export class ReminderApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function request<T>(url: string, init: RequestInit): Promise<T> {
  const response = await apiFetch(url, { ...init, cache: 'no-store' });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    throw new ReminderApiError(response.status, localizedApiMessage(response.status, apiErrorText(body)));
  }
  return response.json() as Promise<T>;
}

function policyResponse(result: { policy: ReminderPolicy; deliveryEnabled: false }): ReminderPolicy {
  const policy = result.policy;
  if (!policy || result.deliveryEnabled !== false || typeof policy.enabled !== 'boolean' ||
      typeof policy.timezone !== 'string' || !Array.isArray(policy.days) ||
      !Number.isInteger(policy.revision) || policy.revision < 0 || validateReminder(policy)) {
    throw new Error('Invalid reminder policy response');
  }
  return policy;
}

export const reminderPolicyClient = {
  async read(signal: AbortSignal) {
    return policyResponse(await request<{ policy: ReminderPolicy; deliveryEnabled: false }>(path, { signal }));
  },
  async save(settings: ReminderSettings, expectedRevision: number, csrf: string, signal: AbortSignal) {
    return policyResponse(await request<{ policy: ReminderPolicy; deliveryEnabled: false }>(path, {
      method: 'PUT', signal, headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify({ ...settings, expectedRevision }),
    }));
  },
  async preview(settings: ReminderSettings, csrf: string, signal: AbortSignal) {
    const result = await request<{ occurrences: string[]; deliveryEnabled: false }>(path + '/preview', {
      method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify(settings),
    });
    if (result.deliveryEnabled !== false || !Array.isArray(result.occurrences) || result.occurrences.length > 3 ||
        result.occurrences.some(value => typeof value !== 'string' || !Number.isFinite(Date.parse(value)))) {
      throw new Error('Invalid reminder preview response');
    }
    return result.occurrences;
  },
};
