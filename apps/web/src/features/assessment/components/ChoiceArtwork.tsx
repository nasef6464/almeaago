import { QuestionAssetImage } from '../../learning/components/QuestionAssetImage';

/** Reserve the same artwork space for every choice when a question mixes text and diagrams. */
export function ChoiceArtwork({ asset, alt, onZoom }: { asset?: string; alt: string; onZoom?: (url: string) => void }) {
  return (
    <div className={`automatic-choice-artwork${asset ? ' rounded-xl border border-slate-200 bg-white' : ''}`} aria-hidden={asset ? undefined : true}>
      {asset ? <QuestionAssetImage assetId={asset} alt={alt} className="max-h-full max-w-full object-contain" onZoom={onZoom} /> : null}
    </div>
  );
}
