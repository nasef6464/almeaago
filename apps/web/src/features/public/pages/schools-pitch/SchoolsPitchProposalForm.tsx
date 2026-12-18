import React, { useState } from 'react';
import { Building2, Check, CheckCircle2, Loader2, Phone, Send } from 'lucide-react';
import { organizationsClient, type SchoolInquiryPayload } from '../../../organizations/api/organizations-client';
import { formatSchoolMoney, type SchoolPricingSummary, type SchoolPricingTier } from './schoolPricingTiers';

interface SchoolsPitchProposalFormProps {
  selectedTier: SchoolPricingTier;
  studentCount: number;
  pricingSummary: SchoolPricingSummary;
  whatsappNumber?: string | null;
}

interface SubmissionSuccess {
  refNumber: string;
  schoolName: string;
  studentCount: number;
  tierName: string;
  totalAnnualEstimate: number;
}

export function SchoolsPitchProposalForm({
  selectedTier,
  studentCount,
  pricingSummary,
  whatsappNumber,
}: SchoolsPitchProposalFormProps) {
  const [schoolName, setSchoolName] = useState('');
  const [city, setCity] = useState('الرياض');
  const [directorName, setDirectorName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [selectedPaths, setSelectedPaths] = useState<string[]>(['qudurat', 'tahsili']);
  const [notes, setNotes] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submissionSuccess, setSubmissionSuccess] = useState<SubmissionSuccess | null>(null);

  const togglePathSelection = (pathKey: string) => {
    setSelectedPaths((prev) =>
      prev.includes(pathKey) ? prev.filter((p) => p !== pathKey) : [...prev, pathKey],
    );
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolName.trim() || !phone.trim() || !directorName.trim()) {
      setSubmitError('يرجى كتابة اسم المدرسة، واسم المسؤول، ورقم الجوال للتواصل.');
      return;
    }

    setFormSubmitting(true);
    setSubmitError(null);

    const ref = `SCH-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

    const inquiryData: SchoolInquiryPayload = {
      refNumber: ref,
      schoolName: schoolName.trim(),
      city,
      directorName: directorName.trim(),
      phone: phone.trim(),
      email: email.trim() || undefined,
      studentCount,
      tierId: selectedTier.id,
      tierName: selectedTier.name,
      paths: selectedPaths,
      notes: notes.trim() || undefined,
      totalAnnualEstimate: pricingSummary.totalContract,
    };

    try {
      const response = await organizationsClient.submitSchoolInquiry(inquiryData);
      setSubmissionSuccess({
        refNumber: response.refNumber || ref,
        schoolName: inquiryData.schoolName,
        studentCount: inquiryData.studentCount,
        tierName: inquiryData.tierName,
        totalAnnualEstimate: inquiryData.totalAnnualEstimate,
      });
    } catch (networkErr: unknown) {
      setSubmitError(
        networkErr instanceof Error && networkErr.message.trim()
          ? networkErr.message
          : 'تعذر إرسال الطلب للخادم. يرجى المحاولة مرة أخرى.',
      );
    } finally {
      setFormSubmitting(false);
    }
  };

  return (
    <>
      <section id="school-proposal-form" className="py-20 bg-slate-950 border-b border-slate-800">
        <div className="max-w-4xl mx-auto px-4">
          <div className="text-center max-w-2xl mx-auto">
            <span className="text-xs font-black text-emerald-400 uppercase tracking-wider">
              شراكة رسمية معتمدة | تواصل فوري خلال ساعتين
            </span>
            <h2 className="text-2xl sm:text-4xl font-black text-white mt-2">
              طلب عرض سعر رسمي وتجربة حية لمدرستك
            </h2>
            <p className="text-sm font-bold text-slate-400 mt-2">
              املأ البيانات التالية، وسيتواصل معك مستشار الشراكات المدرسية لتزويدك بالعرض المالي وتفعيل الحساب التجريبي.
            </p>
          </div>

          <form
            onSubmit={handleFormSubmit}
            noValidate
            className="mt-12 rounded-3xl border border-slate-800 bg-slate-900/90 p-6 sm:p-10 shadow-2xl space-y-6"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label htmlFor="school-name-input" className="text-xs font-black text-slate-300 block mb-2">
                  اسم المدرسة أو المجمع التعليمي <span className="text-rose-500">*</span>
                </label>
                <input
                  id="school-name-input"
                  type="text"
                  required
                  placeholder="مثال: مدارس الأندلس الأهلية للبنين"
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-4 py-3 text-xs font-bold text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label htmlFor="city-select" className="text-xs font-black text-slate-300 block mb-2">
                  المدينة / المنطقة التعليمية <span className="text-rose-500">*</span>
                </label>
                <select
                  id="city-select"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-4 py-3 text-xs font-bold text-white focus:border-emerald-500 focus:outline-hidden"
                >
                  <option value="الرياض">الرياض</option>
                  <option value="جدة">جدة</option>
                  <option value="مكة المكرمة">مكة المكرمة</option>
                  <option value="المدينة المنورة">المدينة المنورة</option>
                  <option value="الدمام / الخبر">الدمام / الخبر</option>
                  <option value="القصيم">القصيم</option>
                  <option value="عسير / أبها">عسير / أبها</option>
                  <option value="تبوك">تبوك</option>
                  <option value="أخرى">مدينة أخرى</option>
                </select>
              </div>

              <div>
                <label htmlFor="director-name-input" className="text-xs font-black text-slate-300 block mb-2">
                  اسم المسؤول / مدير المدرسة / المشرف <span className="text-rose-500">*</span>
                </label>
                <input
                  id="director-name-input"
                  type="text"
                  required
                  placeholder="مثال: أ. عبدالعزيز القحطاني"
                  value={directorName}
                  onChange={(e) => setDirectorName(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-4 py-3 text-xs font-bold text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label htmlFor="phone-input" className="text-xs font-black text-slate-300 block mb-2">
                  رقم الجوال للتواصل عبر الواتساب <span className="text-rose-500">*</span>
                </label>
                <input
                  id="phone-input"
                  type="tel"
                  required
                  dir="ltr"
                  placeholder="05xxxxxxxx"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-4 py-3 text-xs font-bold text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-hidden text-right"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="email-input" className="text-xs font-black text-slate-300 block mb-2">
                  البريد الإلكتروني الرسمي للمدرسة (اختياري)
                </label>
                <input
                  id="email-input"
                  type="email"
                  dir="ltr"
                  placeholder="admin@school.edu.sa"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-4 py-3 text-xs font-bold text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-hidden text-right"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-black text-slate-300 block mb-2">
                المسارات المستهدفة بالتعاقد:
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { key: 'qudurat', label: 'القدرات العامة' },
                  { key: 'tahsili', label: 'التحصيلي العلمي والأدبي' },
                  { key: 'nafis', label: 'اختبارات نافس الوطنية' },
                  { key: 'foundations', label: 'التأسيس والمراجعات' },
                ].map((item) => {
                  const isChecked = selectedPaths.includes(item.key);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => togglePathSelection(item.key)}
                      className={`p-3 rounded-xl border text-xs font-black flex items-center justify-between transition-all cursor-pointer ${
                        isChecked
                          ? 'bg-emerald-950/60 border-emerald-500 text-emerald-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <span>{item.label}</span>
                      {isChecked && <Check size={14} className="text-emerald-400" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <Building2 size={16} className="text-indigo-400" />
                <span className="font-bold text-slate-300">
                  الباقة المحددة: <strong className="text-white">{selectedTier.name}</strong> · عدد الطلاب:{' '}
                  <strong className="text-emerald-400">{studentCount} طالب</strong>
                </span>
              </div>
              <div className="font-mono text-emerald-400 font-black">
                تقدير الاستثمار: {formatSchoolMoney(pricingSummary.totalContract)}
              </div>
            </div>

            <div>
              <label htmlFor="notes-textarea" className="text-xs font-black text-slate-300 block mb-2">
                ملاحظات أو متطلبات خاصة (اختياري)
              </label>
              <textarea
                id="notes-textarea"
                rows={3}
                placeholder="اذكر أي تفاصيل إضافية مثل موعد بدء التدريب المطلوب أو الرغبة في تجربة حية للمعلمين..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-4 py-3 text-xs font-bold text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-hidden"
              />
            </div>

            {submitError && (
              <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 text-xs font-bold text-rose-300">
                {submitError}
              </div>
            )}

            <button
              data-testid="school-proposal-submit"
              type="submit"
              disabled={formSubmitting}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-indigo-600 hover:from-emerald-400 hover:to-indigo-500 text-slate-950 font-black text-sm shadow-xl transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {formSubmitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin text-slate-950" />
                  <span>جارٍ إرسال الطلب واعتماد الرقم المرجعي...</span>
                </>
              ) : (
                <>
                  <Send size={18} />
                  <span>إرسال طلب العرض الرسمي وتفعيل الحساب التجريبي 📨</span>
                </>
              )}
            </button>
          </form>
        </div>
      </section>

      {submissionSuccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="max-w-lg w-full rounded-3xl border border-emerald-500/40 bg-slate-900 p-6 sm:p-8 text-center space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/40">
              <CheckCircle2 size={36} />
            </div>

            <h3 className="text-2xl font-black text-white">تم استلام طلب الشراكة بنجاح!</h3>

            <p className="text-xs sm:text-sm font-bold text-slate-300 leading-relaxed">
              سعداء بانضمام <strong className="text-emerald-400">{submissionSuccess.schoolName}</strong> إلى عائلة مدارس المئة.
              سيتواصل معكم مستشار شراكات المدارس خلال ساعتين لتزويدكم بالعرض الفني والمالي المعتمد وتفعيل النسخة التجريبية.
            </p>

            <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4 text-xs space-y-2 text-right">
              <div className="flex justify-between">
                <span className="text-slate-400">رقم طلب العرض المرجعي:</span>
                <span className="font-mono text-amber-400 font-black">{submissionSuccess.refNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">الباقة المختارة:</span>
                <span className="text-white font-bold">{submissionSuccess.tierName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">عدد الطلاب المسجلين:</span>
                <span className="text-white font-bold">{submissionSuccess.studentCount} طالب</span>
              </div>
              <div className="flex justify-between border-t border-slate-800 pt-2">
                <span className="text-slate-400">الاستثمار السنوي التقديري:</span>
                <span className="font-mono text-emerald-400 font-black">
                  {formatSchoolMoney(submissionSuccess.totalAnnualEstimate)}
                </span>
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row gap-3">
              {whatsappNumber && (
                <a
                  href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
                    `السلام عليكم ورحمة الله،\nتم تقديم طلب شراكة مدرسية عبر منصة المئة:\n- الرقم المرجعي: ${submissionSuccess.refNumber}\n- المدرسة: ${submissionSuccess.schoolName}\n- الباقة: ${submissionSuccess.tierName}\n- عدد الطلاب: ${submissionSuccess.studentCount} طالب\n- التقدير السنوي: ${formatSchoolMoney(submissionSuccess.totalAnnualEstimate)}\nنرجو تزويدنا بالعرض المالي المعتمد وتفعيل النسخة التجريبية.`,
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black py-3 text-xs shadow-md transition-all cursor-pointer"
                >
                  <Phone size={14} />
                  <span>متابعة فورية عبر الواتساب 💬</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setSubmissionSuccess(null)}
                className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-black text-xs transition-all cursor-pointer"
              >
                إغلاق النافذة
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
