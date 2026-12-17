import { createContext, useContext, type PropsWithChildren } from 'react';
import type { useTaxonomyAdminState } from '../useTaxonomyAdminState';

export type TaxonomyAdminState = ReturnType<typeof useTaxonomyAdminState>;

const TaxonomyAdminStateContext = createContext<TaxonomyAdminState | null>(null);

export function TaxonomyAdminProvider({ state, children }: PropsWithChildren<{ state: TaxonomyAdminState }>) {
  return <TaxonomyAdminStateContext.Provider value={state}>{children}</TaxonomyAdminStateContext.Provider>;
}

export function useTaxonomyAdmin() {
  const state = useContext(TaxonomyAdminStateContext);
  if (!state) throw new Error('useTaxonomyAdmin must be used inside TaxonomyAdminProvider');
  return state;
}
