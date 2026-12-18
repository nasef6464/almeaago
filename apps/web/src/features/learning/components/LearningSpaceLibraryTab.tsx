import type { ReactNode } from 'react';
import { Download, FileText, Lock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { subjectPackagesURL } from '../../commerce/navigation/subjectPackages';

export interface LearningLibraryCardItem {
  id: string;
  title: string;
  description?: string;
  type?: string;
  isLocked?: boolean;
  externalUrl?: string;
}

interface LearningSpaceLibraryTabProps {
  items: LearningLibraryCardItem[];
  showBankBar: boolean;
  bankBar: ReactNode;
  effectivePathId: string;
  effectiveSubjectId: string;
  isLoggedIn: boolean;
}

export function LearningSpaceLibraryTab({
  items,
  showBankBar,
  bankBar,
  effectivePathId,
  effectiveSubjectId,
  isLoggedIn,
}: LearningSpaceLibraryTabProps) {
  return (
    <>
      {showBankBar ? <div className="col-span-full">{bankBar}</div> : null}
      {items.map((item) => (
        <article
          key={item.id}
          className="flex h-full flex-col justify-between rounded-2xl border border-gray-100 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
        >
          <div>
            <div className="mb-4 flex items-start justify-between">
              <span
                className={`rounded-lg px-3 py-1 text-xs font-black ${
                  item.isLocked ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {item.isLocked ? 'ضمن باقة' : 'متاح'}
              </span>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-500">
                <FileText size={24} />
              </div>
            </div>
            <h2 className="text-lg font-black text-gray-900 leading-snug">{item.title}</h2>
            <p className="mt-2 text-xs leading-6 text-gray-500">{item.description}</p>
          </div>

          <div className="mt-6 border-t border-gray-50 pt-4 flex items-center justify-between">
            <span className="text-xs font-black uppercase text-gray-400">{item.type || 'ملف'}</span>
            {item.isLocked ? (
              <Link
                to={subjectPackagesURL(
                  effectivePathId,
                  effectiveSubjectId,
                  'library',
                  window.location.pathname + window.location.search + window.location.hash,
                )}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-xs font-black text-amber-800 hover:bg-amber-100 transition"
              >
                <Lock size={13} />
                <span>فتح عبر الباقة</span>
              </Link>
            ) : !isLoggedIn ? (
              <Link
                to={`/login?returnTo=${encodeURIComponent(window.location.pathname + window.location.search + window.location.hash)}`}
                className="rounded-xl bg-indigo-50 px-3.5 py-1.5 text-xs font-black text-indigo-700"
              >
                سجل الدخول لفتح الملف
              </Link>
            ) : item.externalUrl ? (
              <a
                href={item.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-black text-white hover:bg-indigo-700 transition shadow-sm"
              >
                <Download size={13} />
                <span>تحميل / فتح</span>
              </a>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-xl bg-gray-50 px-3 py-1.5 text-xs font-bold text-gray-600">
                متاح للقراءة
              </span>
            )}
          </div>
        </article>
      ))}
    </>
  );
}
