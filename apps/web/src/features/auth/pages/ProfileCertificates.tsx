import { useState, useEffect } from 'react';
import { Award, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../state/AuthProvider';
import { lessonProgressSummaryClient, type CourseCertificate } from '../../learning/api/learning-client';

export function ProfileCertificates({ isStudent }: { isStudent: boolean }) {
  const { user } = useAuth();
  const [certificates, setCertificates] = useState<CourseCertificate[]>([]);
  const [certificatesLoading, setCertificatesLoading] = useState(false);
  const [certificatesError, setCertificatesError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !isStudent) {
      setCertificates([]);
      setCertificatesError(null);
      setCertificatesLoading(false);
      return;
    }
    const controller = new AbortController();
    setCertificatesLoading(true);
    setCertificatesError(null);
    lessonProgressSummaryClient
      .myCertificates(controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        setCertificates(Array.isArray(response?.certificates) ? response.certificates : []);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setCertificates([]);
        setCertificatesError(err instanceof Error ? err.message : 'تعذر تحميل الشهادات الآن.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setCertificatesLoading(false);
        }
      });
    return () => controller.abort();
  }, [user, isStudent]);

  if (!isStudent) return null;
  return (
    <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 sm:p-8">
      <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-6">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-black">
            <Award size={18} />
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900">شهاداتي وإنجازاتي الرقمية</h3>
            <p className="text-xs text-slate-500 font-medium">شهادات إتمام الدورات في المنصة برمز QR للتحقق السريع</p>
          </div>
        </div>
        <span className="text-xs font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
          {certificates.length} شهادة إتمام
        </span>
      </div>

      <div className="space-y-4">
        {certificatesLoading ? (
          <p className="text-sm font-bold text-slate-500">جاري تحميل الشهادات...</p>
        ) : certificatesError ? (
          <div role="alert" className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-bold">
            {certificatesError}
          </div>
        ) : certificates.length === 0 ? (
          <p className="text-sm font-bold text-slate-500">
            لا توجد شهادات بعد. أكمل دورة بنسبة 100% لإصدار شهادة.
          </p>
        ) : (
          certificates.map((cert) => (
            <div
              key={cert.verificationCode || cert.id}
              className="p-5 rounded-2xl border border-slate-200/90 hover:border-emerald-300 bg-slate-50/50 hover:bg-emerald-50/20 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-black text-emerald-700 bg-emerald-100/60 px-2.5 py-0.5 rounded-md">
                    {cert.verificationCode}
                  </span>
                  <span className="text-xs font-bold text-slate-400">
                    تاريخ الإصدار: {new Date(cert.issuedAt).toLocaleDateString('ar-SA')}
                  </span>
                </div>
                <h4 className="text-base font-black text-slate-900">{cert.courseName || 'دورة تدريبية'}</h4>
                <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
                  <span>نسبة الإتمام: {cert.completionPercentage || 100}%</span>
                  <span>•</span>
                  <span className="text-emerald-600 font-black">موثقة في سجل المنصة برمز QR</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  to={`/certificate/${encodeURIComponent(cert.verificationCode)}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-xs transition"
                >
                  <ExternalLink size={14} />
                  عرض الشهادة والطباعة
                </Link>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
