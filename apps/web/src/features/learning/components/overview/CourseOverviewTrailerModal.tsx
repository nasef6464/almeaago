import { PassiveVideo } from '../PassiveVideo';
import { PlayCircle, X } from 'lucide-react';

interface CourseOverviewTrailerModalProps {
  title: string;
  trailerVideoUrl: string;
  onClose: () => void;
}

export function CourseOverviewTrailerModal({
  title,
  trailerVideoUrl,
  onClose,
}: CourseOverviewTrailerModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-4xl overflow-hidden rounded-3xl bg-slate-900 shadow-2xl border border-slate-800">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4 text-white">
          <div className="flex items-center gap-2">
            <PlayCircle size={20} className="text-indigo-400" />
            <span className="font-black text-sm">الفيديو الترويجي · {title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الفيديو الترويجي"
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>
        <div className="relative aspect-video w-full bg-black">
          <PassiveVideo url={trailerVideoUrl} title={`الفيديو الترويجي · ${title}`} context={{mode:'trailer'}} className="h-full w-full object-contain"/>
        </div>
      </div>
    </div>
  );
}
