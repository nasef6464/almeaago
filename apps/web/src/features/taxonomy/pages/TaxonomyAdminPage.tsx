import { useTaxonomyAdminState } from './useTaxonomyAdminState';
import { TaxonomyAdminProvider } from './taxonomy-admin/TaxonomyAdminContext';
import { PathWorkspace } from './taxonomy-admin/PathWorkspace';
import { SubjectWorkspace } from './taxonomy-admin/SubjectWorkspace';

export function TaxonomyAdminPage() {
  const state = useTaxonomyAdminState();

  if (state.authLoading) return <main className="p-10 text-center font-black">جاري التحقق من الصلاحيات...</main>;
  if (!state.isAdmin) {
    return (
      <main dir="rtl" className="p-10 text-center font-black text-rose-700">
        إدارة التصنيف متاحة لمدير المنصة فقط.
      </main>
    );
  }

  return (
    <TaxonomyAdminProvider state={state}>
      {state.selectedSubject && state.selectedPath ? <SubjectWorkspace /> : <PathWorkspace />}
    </TaxonomyAdminProvider>
  );
}
