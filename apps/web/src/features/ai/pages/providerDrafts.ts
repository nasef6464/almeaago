import type { AiProvider, AiProviderSetting } from '../api/ai-types';

// A refresh never silently applies another administrator's revision to a dirty draft.
export class ProviderDrafts {
  private readonly drafts = new Map<AiProvider, Partial<AiProviderSetting>>();

  merge = (items: AiProviderSetting[]) => items.map(row => ({ ...row, ...this.drafts.get(row.provider) }));

  patch(row: AiProviderSetting, field: keyof AiProviderSetting, value: unknown) {
    this.drafts.set(row.provider, { revision: row.revision, ...this.drafts.get(row.provider), [field]: value });
  }

  saved(submitted: AiProviderSetting, current: AiProviderSetting): AiProviderSetting {
    const remaining = Object.fromEntries(Object.entries(this.drafts.get(submitted.provider) ?? {}).filter(([field, value]) =>
      field !== 'revision' && submitted[field as keyof AiProviderSetting] !== value));
    this.drafts.delete(submitted.provider);
    if (Object.keys(remaining).length) this.drafts.set(submitted.provider, { ...remaining, revision: current.revision });
    return { ...current, ...this.drafts.get(submitted.provider) };
  }

  refreshConflict(provider: AiProvider) {
    const draft = this.drafts.get(provider);
    if (draft) delete draft.revision;
  }
}
