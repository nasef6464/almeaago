import { ProfilePasswordCard } from './ProfilePasswordCard';
import { ProfileCertificates } from './ProfileCertificates';
import { useProfileForm } from './useProfileForm';
import React from 'react';
import {
  Camera,
  Save,
  User,
  Mail,
  Phone,
  CreditCard,
  School,
  ChevronDown,
  CheckCircle2,
  AlertCircle,
  Upload,
  ShieldCheck,
  Bell,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ParentLinkGuidance } from '../../parents/components/ParentLinkGuidance';

const STAGE_LABELS: Record<string, string> = {
  high_school: 'المرحلة الثانوية',
  middle_school: 'المرحلة المتوسطة',
  university: 'المرحلة الجامعية',
};

export const ProfilePage: React.FC = () => {
  const {
    user, isStudent, showParentLinkGuidance, profileCopy, avatar, fileInputRef, formData,
    isSaving, saveSuccess, saveError, completionStats, handleImageClick, handleImageChange, handleInputChange, handleSave,
  } = useProfileForm();

  return (
    <main dir="rtl" className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-8">
        
        {/* Top Header & Completion Card */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 text-xs font-black mb-2">
              <User size={14} />
              إدارة الحساب الشخصي
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              {profileCopy.title}
            </h1>
            <p className="mt-1 text-sm font-medium text-slate-500">
              {profileCopy.description}
            </p>
          </div>

          <div className="flex items-center gap-4 bg-slate-50 p-3.5 rounded-2xl border border-slate-200/60 shrink-0">
            <div className="relative w-12 h-12 flex items-center justify-center">
              <svg className="transform -rotate-90 w-12 h-12">
                <circle
                  cx="24"
                  cy="24"
                  r="20"
                  stroke="currentColor"
                  strokeWidth="4"
                  fill="transparent"
                  className="text-slate-200"
                />
                <circle
                  cx="24"
                  cy="24"
                  r="20"
                  stroke="currentColor"
                  strokeWidth="4"
                  fill="transparent"
                  className={completionStats === 100 ? 'text-emerald-500' : 'text-indigo-600'}
                  strokeDasharray={126}
                  strokeDashoffset={126 - (126 * completionStats) / 100}
                  strokeLinecap="round"
                />
              </svg>
              <span className="absolute text-xs font-black text-slate-800">{completionStats}%</span>
            </div>
            <div className="text-right">
              <div className="text-xs font-black text-slate-900">نسبة اكتمال الملف</div>
              <div className="text-[11px] font-bold text-slate-500">
                {completionStats === 100 ? 'ملفك مكتمل تماماً 🌟' : 'أكمل باقي البيانات للاعتماد'}
              </div>
            </div>
          </div>
        </header>

        {/* Avatar & Hero Card */}
        <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-6">
          <div className="relative group cursor-pointer shrink-0" onClick={handleImageClick}>
            <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-3xl border-4 border-indigo-50 shadow-md overflow-hidden relative bg-slate-100">
              <img src={avatar} alt={profileCopy.avatarAlt} loading="lazy" className="w-full h-full object-cover" />
              <div className="absolute inset-0 bg-slate-950/40 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity backdrop-blur-xs">
                <Camera className="text-white mb-1" size={24} />
                <span className="text-white text-xs font-black">تغيير الصورة</span>
              </div>
            </div>
            <button
              type="button"
              className="absolute -bottom-2 -left-2 bg-indigo-600 text-white p-2.5 rounded-2xl shadow-md border-2 border-white hover:bg-indigo-700 transition"
              title="رفع صورة جديدة"
            >
              <Upload size={14} />
            </button>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleImageChange}
              accept="image/*"
              className="hidden"
            />
          </div>

          <div className="text-center sm:text-right flex-1 min-w-0">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                {formData.firstName || 'طالب'} {formData.lastName || 'المئة'}
              </h2>
              {user?.emailVerified ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-black text-emerald-700 border border-emerald-200">
                  <ShieldCheck size={13} />
                  حساب نشط وموثق
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-black text-amber-800 border border-amber-200">
                  <AlertCircle size={13} />
                  البريد غير مؤكد
                  <Link to="/verify-email" className="underline hover:text-amber-950">
                    تأكيد البريد الإلكتروني
                  </Link>
                </span>
              )}
            </div>
            <p className="text-sm font-bold text-slate-500 truncate" dir="ltr">
              {formData.email}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs font-bold text-slate-600">
              {formData.schoolName.trim() ? (
                <span className="bg-slate-100 px-3 py-1 rounded-xl">🏫 {formData.schoolName}</span>
              ) : null}
              {formData.academicStage ? (
                <span className="bg-slate-100 px-3 py-1 rounded-xl">
                  🎓 {STAGE_LABELS[formData.academicStage] || formData.academicStage}
                </span>
              ) : null}
              <span className="bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1 rounded-xl">
                ⭐ مسار القدرات العامة
              </span>
            </div>
          </div>
        </section>

        {/* Main Details Form */}
        <form onSubmit={handleSave} className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 sm:p-8 space-y-8">
          
          {/* Section: Personal Info */}
          <div>
            <div className="flex items-center gap-2 pb-3 mb-6 border-b border-slate-100">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-black">
                <User size={18} />
              </div>
              <h3 className="text-lg font-black text-slate-900">البيانات الشخصية</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-black text-slate-700 mb-2">الاسم الأول *</label>
                <input
                  type="text"
                  name="firstName"
                  value={formData.firstName}
                  onChange={handleInputChange}
                  required
                  placeholder="محمد"
                  className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/50 text-slate-900 text-sm font-bold focus:bg-white focus:border-indigo-600 focus:ring-4 focus:ring-indigo-100 outline-none transition"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 mb-2">اسم العائلة *</label>
                <input
                  type="text"
                  name="lastName"
                  value={formData.lastName}
                  onChange={handleInputChange}
                  required
                  placeholder="الغامدي"
                  className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/50 text-slate-900 text-sm font-bold focus:bg-white focus:border-indigo-600 focus:ring-4 focus:ring-indigo-100 outline-none transition"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 mb-2">البريد الإلكتروني *</label>
                <div className="relative">
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    disabled
                    dir="ltr"
                    className="w-full pl-10 pr-4 py-3 rounded-2xl border border-slate-200 bg-slate-100 text-slate-500 text-sm font-bold cursor-not-allowed outline-none"
                  />
                  <Mail className="absolute left-3 top-3.5 text-slate-400" size={18} />
                </div>
                <span className="text-[11px] font-bold text-slate-400 mt-1 block">
                  البريد الإلكتروني هو معرّف تسجيل الدخول الأساسي ولا يمكن تغييره يدوياً.
                </span>
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 mb-2">رقم الجوال (واتساب) *</label>
                <div className="relative">
                  <input
                    type="tel"
                    name="phone"
                    value={formData.phone}
                    onChange={handleInputChange}
                    placeholder="05XXXXXXXX"
                    dir="ltr"
                    className="w-full pl-10 pr-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/50 text-slate-900 text-sm font-bold focus:bg-white focus:border-indigo-600 focus:ring-4 focus:ring-indigo-100 outline-none transition"
                  />
                  <Phone className="absolute left-3 top-3.5 text-slate-400" size={18} />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-black text-slate-700 mb-2">رقم الهوية الوطنية / الإقامة (10 أرقام)</label>
                <div className="relative">
                  <input
                    type="text"
                    name="nationalId"
                    value={formData.nationalId}
                    onChange={handleInputChange}
                    maxLength={10}
                    placeholder="1XXXXXXXXX"
                    dir="ltr"
                    className="w-full pl-10 pr-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/50 text-slate-900 text-sm font-bold focus:bg-white focus:border-indigo-600 focus:ring-4 focus:ring-indigo-100 outline-none transition font-mono tracking-widest"
                  />
                  <CreditCard className="absolute left-3 top-3.5 text-slate-400" size={18} />
                </div>
                <span className="text-[11px] font-bold text-slate-400 mt-1 block">
                  يُستخدم رقم الهوية لربط حسابك بشهادات قياس المعتمدة ومطابقة بيانات المدرسة.
                </span>
              </div>
            </div>
          </div>

          {/* Section: Academic Info */}
          <div>
            <div className="flex items-center gap-2 pb-3 mb-6 border-b border-slate-100">
              <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-black">
                <School size={18} />
              </div>
              <h3 className="text-lg font-black text-slate-900">البيانات الأكاديمية والمدرسة</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-black text-slate-700 mb-2">المرحلة الدراسية</label>
                <div className="relative">
                  <select
                    name="academicStage"
                    value={formData.academicStage}
                    onChange={handleInputChange}
                    className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/50 text-slate-900 text-sm font-bold focus:bg-white focus:border-indigo-600 focus:ring-4 focus:ring-indigo-100 outline-none transition appearance-none cursor-pointer"
                  >
                    <option value="">اختر المرحلة الدراسية</option>
                    <option value="high_school">المرحلة الثانوية</option>
                    <option value="middle_school">المرحلة المتوسطة</option>
                    <option value="university">المرحلة الجامعية</option>
                  </select>
                  <ChevronDown className="absolute left-4 top-3.5 text-slate-400 pointer-events-none" size={18} />
                </div>
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 mb-2">الصف الدراسي</label>
                <div className="relative">
                  <select
                    name="classNumber"
                    value={formData.classNumber}
                    onChange={handleInputChange}
                    className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/50 text-slate-900 text-sm font-bold focus:bg-white focus:border-indigo-600 focus:ring-4 focus:ring-indigo-100 outline-none transition appearance-none cursor-pointer"
                  >
                    <option value="">اختر الصف الدراسي</option>
                    <option value="grade_1">الصف الأول الثانوي</option>
                    <option value="grade_2">الصف الثاني الثانوي</option>
                    <option value="grade_3">الصف الثالث الثانوي</option>
                  </select>
                  <ChevronDown className="absolute left-4 top-3.5 text-slate-400 pointer-events-none" size={18} />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-black text-slate-700 mb-2">اسم المدرسة الحالية</label>
                <input
                  type="text"
                  name="schoolName"
                  value={formData.schoolName}
                  onChange={handleInputChange}
                  placeholder="مثال: ثانوية الفيصلية بالرياض"
                  className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/50 text-slate-900 text-sm font-bold focus:bg-white focus:border-indigo-600 focus:ring-4 focus:ring-indigo-100 outline-none transition"
                />
              </div>
            </div>
          </div>

          {/* Feedback messages */}
          {saveSuccess && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-black flex items-center gap-2 animate-fade-in">
              <CheckCircle2 size={18} className="text-emerald-600" />
              تم حفظ وتحديث بيانات الملف الشخصي بنجاح!
            </div>
          )}

          {saveError && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-black flex items-center gap-2 animate-fade-in">
              <AlertCircle size={18} className="text-rose-600" />
              {saveError}
            </div>
          )}

          {/* Submit Actions */}
          <div className="flex flex-col sm:flex-row items-center gap-3 pt-4 border-t border-slate-100">
            <button
              type="submit"
              disabled={isSaving}
              className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm shadow-md shadow-indigo-600/20 transition flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  جاري الحفظ...
                </>
              ) : (
                <>
                  <Save size={18} />
                  حفظ التعديلات
                </>
              )}
            </button>
            <Link
              to="/dashboard"
              className="w-full sm:w-auto px-6 py-3.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-black text-sm transition text-center"
            >
              العودة للوحة التحكم
            </Link>
          </div>
        </form>

        <ProfilePasswordCard />
        <ProfileCertificates isStudent={isStudent} />

        {/* Parent Link Guidance & Notification Preferences */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {showParentLinkGuidance ? <ParentLinkGuidance /> : null}

          {/* Notifications Card */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-black text-lg">
                <Bell size={20} />
              </div>
              <div>
                <h4 className="text-base font-black text-slate-900">تفضيلات الإشعارات</h4>
                <p className="text-xs text-slate-500 font-medium">اختر التنبيهات التي ترغب في استلامها</p>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200/60 cursor-pointer">
                <span className="text-xs font-bold text-slate-700">تنبيهات الحصص المباشرة والجلسات</span>
                <input type="checkbox" defaultChecked className="rounded text-indigo-600 h-4 w-4" />
              </label>

              <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200/60 cursor-pointer">
                <span className="text-xs font-bold text-slate-700">تذكير تدريب السرعة اليومي (60 ثانية)</span>
                <input type="checkbox" defaultChecked className="rounded text-indigo-600 h-4 w-4" />
              </label>
            </div>
          </div>
        </div>

      </div>
    </main>
  );
};
