import type { TaxonomyFull } from '../../content/api/content-types';
import type { useQuestionBankMutations } from '../hooks/useQuestionBankMutations';
import { QuestionAuthoringPanel } from './QuestionAuthoringPanel';
import { QuestionDraftPreview } from './QuestionDraftPreview';

type Props={
  mutations:ReturnType<typeof useQuestionBankMutations>;
  taxonomy:TaxonomyFull;
  isAdmin:boolean;
  pending:string;
  getCsrfToken:()=>Promise<string>;
};
export function QuestionAuthoringWorkspace({mutations,taxonomy,isAdmin,pending,getCsrfToken}:Props){
  return (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <QuestionAuthoringPanel
          setShowCreate={mutations.setShowCreate}
          create={mutations.create}
          setCreate={mutations.setCreate}
          taxonomy={taxonomy}
          createSubjects={mutations.createSubjects}
          createMainSkills={mutations.createMainSkills}
          createSubSkills={mutations.createSubSkills}
          isAdmin={isAdmin}
          createCollections={mutations.createCollections}
          mediaFile={mutations.mediaFile}
          mediaAsset={mutations.mediaAsset}
          imagePreviewUrl={mutations.imagePreviewUrl}
          pending={pending}
          showDrawingPad={mutations.showDrawingPad}
          setShowDrawingPad={mutations.setShowDrawingPad}
          autoGenerateCode={mutations.autoGenerateCode}
          handlePasteImage={mutations.handlePasteImage}
          handleInsertDrawing={mutations.handleInsertDrawing}
          selectImage={mutations.selectImage}
          removeImage={mutations.removeImage}
          uploadMedia={mutations.uploadMedia}
          uploadOptionImage={mutations.uploadOptionImage}
          failedOptionUpload={mutations.failedOptionUpload}
          cancelFailedOptionUpload={mutations.cancelFailedOptionUpload}
          resetPrivateMedia={mutations.resetPrivateMedia}
          getCsrfToken={getCsrfToken}
          createQuestion={mutations.createQuestion}
          updateOption={mutations.updateOption}
        />
        <div id="qf-editor-review" className="scroll-mt-24 space-y-2">
          <h3 className="text-sm font-black text-amber-900">التحقق والمعاينة</h3>
          <QuestionDraftPreview create={mutations.create} imagePreviewUrl={mutations.imagePreviewUrl} />
        </div>
        </div>
  );
}
