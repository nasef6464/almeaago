import { useCheckout } from './useCheckout';
import {
  BadgeCheck,
  Building,
  ChevronLeft,
  CreditCard,
  Loader2,
  Percent,
  ReceiptText,
  ShieldCheck,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

import { returnPathLabel } from '../../assessment/navigation/returnPath';
import { clearCheckoutRecovery } from '../api/checkout-recovery';
import type { CommercePaymentMethod } from '../api/commerce-types';

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat('ar-SA', { style: 'currency', currency }).format(minor / 100);

export function CheckoutPage() {
  const location = useLocation();
  const {
    user,
    authLoading,
    returnTo,
    scope,
    loadedScope,
    product,
    requests,
    requestsTruncated,
    current,
    setCurrent,
    discountCode,
    setDiscountCode,
    accessCode,
    setAccessCode,
    preview,
    setPreview,
    method,
    setMethod,
    gatewayMode,
    availableMethods,
    methodsLoading,
    methodsError,
    busy,
    saving,
    previewing,
    error,
    notice,
    setNotice,
    senderName,
    setSenderName,
    senderBank,
    setSenderBank,
    transferRef,
    setTransferRef,
    receiptUrl,
    setReceiptUrl,
    displayed,
    applyDiscount,
    redeem,
    submit,
  } = useCheckout();

  if (authLoading || (user && (busy || loadedScope !== scope))) {
    return (
      <main className="p-10 text-center font-black" dir="rtl">
        <Loader2 size={32} className="mx-auto mb-3 animate-spin text-indigo-600" />
        جاري تحميل بيانات الشراء والمنتج...
      </main>
    );
  }
  if (!user) {
    return (
      <main className="min-h-[60vh] flex flex-col items-center justify-center p-8 text-center" dir="rtl">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 max-w-md shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <CreditCard size={28} />
          </div>
          <h2 className="text-xl font-black text-slate-900 mb-2">يلزم تسجيل الدخول لإتمام عملية الشراء</h2>
          <p className="text-sm font-bold text-slate-500 mb-6 leading-relaxed">
            يرجى تسجيل الدخول أو إنشاء حساب جديد لربط اشتراكك وحفظ تقدمك الدراسي.
          </p>
          <Link
            to={`/login?returnTo=${encodeURIComponent(location.pathname + location.search + location.hash)}`}
            className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-6 py-3 text-sm font-black text-white hover:bg-indigo-700 transition w-full"
          >
            تسجيل الدخول / إنشاء حساب
          </Link>
        </div>
      </main>
    );
  }
  if (!product) {
    return (
      <main className="p-10 text-center font-black text-rose-700" dir="rtl">
        {error || 'المنتج المطلوب غير متاح حالياً أو لم يتم تسعيره.'}
      </main>
    );
  }
  if (product.accessMode !== 'paid') {
    return (
      <main className="p-10 text-center font-black text-emerald-700" dir="rtl">
        هذا المحتوى متاح مجاناً ولا يتطلب شراء!
      </main>
    );
  }

  return (
    <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-slate-50 px-3 py-6 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-4">
        {returnTo && <Link to={returnTo} className="inline-block rounded-xl border bg-white px-4 py-2 text-sm font-bold text-indigo-700">{returnPathLabel(returnTo)}</Link>}
        {/* Header */}
        <header className="rounded-3xl bg-slate-950 p-6 text-white shadow-xl">
          <div className="flex items-center gap-2 text-amber-400">
            <CreditCard size={20} />
            <span className="text-xs font-black tracking-wider">بوابة الدفع والاشتراك الآمنة</span>
          </div>
          <h1 className="mt-2 text-2xl font-black">طلب شراء {product.name}</h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            السعر والخصم يُحتسبان بدقة وأمان من الخادم؛ اشتراكك محمي ومربوط بحسابك مباشرة.
          </p>
        </header>

        {error ? <div role="alert" className="rounded-2xl bg-rose-50 p-4 font-bold text-rose-700 text-sm">{error}</div> : null}
        {notice ? <div className="rounded-2xl bg-emerald-50 p-4 font-bold text-emerald-800 text-sm">{notice}</div> : null}

        {/* Product Card */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-black text-indigo-700">
                {product.code}
              </span>
              <h2 className="mt-2 text-xl font-black text-slate-900">{product.name}</h2>
              <p className="mt-1 text-xs text-slate-500 font-bold">{product.description || 'وصول كامل لكافة دروس واختبارات وبنوك الأسئلة للمحتوى المختار.'}</p>
            </div>
            <div className="text-left text-xl font-black text-indigo-900">
              {money(product.priceMinor, product.currency)}
            </div>
          </div>
        </section>

        {/* Access Code Box */}
        <section data-testid="access-code-redemption" className="space-y-3 rounded-3xl border border-amber-200 bg-amber-50/70 p-5 shadow-xs">
          <div className="font-black text-amber-950 text-sm">لديك كود تفعيل أو كوبون من مدرستك؟</div>
          <p className="text-xs font-bold leading-5 text-amber-800">
            أدخل الكود لمنحك حق الوصول الكامل للمقرر فور التحقق من صلاحية الكود.
          </p>
          <div className="flex gap-2">
            <input
              data-testid="payment-access-code-input"
              aria-label="كود التفعيل"
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
              placeholder="مثال: ALMEAA-VIP-2026"
              className="min-w-0 flex-1 rounded-xl border border-amber-300 bg-white p-2.5 font-mono text-sm font-black text-slate-900 uppercase"
            />
            <button
              data-testid="payment-redeem-access-code"
              type="button"
              disabled={saving || !accessCode.trim()}
              onClick={() => void redeem()}
              className="rounded-xl bg-amber-600 px-5 py-2.5 text-xs font-black text-white hover:bg-amber-700 transition disabled:opacity-40"
            >
              تفعيل الكود
            </button>
          </div>
        </section>

        {/* Checkout Form */}
        {!current ? (
          <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
            {/* Discount Code */}
            <label className="block space-y-2">
              <span className="flex items-center gap-1.5 text-xs font-black text-slate-700">
                <Percent size={15} /> كوبون خصم
              </span>
              <div className="flex gap-2">
                <input
                  aria-label="كود الخصم"
                  value={discountCode}
                  onChange={(e) => {
                    setDiscountCode(e.target.value.toUpperCase());
                    setPreview(null);
                  }}
                  placeholder="DISCOUNT10"
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 p-2.5 font-mono text-sm font-bold uppercase"
                />
                <button
                  type="button"
                  disabled={previewing || !discountCode.trim()}
                  onClick={() => void applyDiscount()}
                  className="rounded-xl border border-indigo-200 bg-indigo-50 px-5 py-2 text-xs font-black text-indigo-800 hover:bg-indigo-100 transition disabled:opacity-40"
                >
                  {previewing ? <Loader2 size={16} className="animate-spin" /> : 'تطبيق'}
                </button>
              </div>
            </label>

            {preview ? (
              <div
                className={`rounded-xl p-3 text-xs font-black ${
                  preview.valid ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
                }`}
              >
                {preview.valid
                  ? `تم تطبيق الكوبون (${preview.code}): خصم ${money(preview.discountAmountMinor, preview.currency)}`
                  : preview.message}
              </div>
            ) : null}

            {/* Payment Method Selector */}
            <label className="block space-y-2">
              <span className="text-xs font-black text-slate-700">وسيلة الدفع المفضلة</span>
              <select
                aria-label="وسيلة الدفع"
                value={method}
                onChange={(e) => setMethod(e.target.value as CommercePaymentMethod)}
                className="w-full rounded-xl border border-slate-200 p-2.5 text-sm font-black bg-white"
              >
                {availableMethods.length === 0 ? <option value="">لا توجد وسائل دفع متاحة</option> : null}
                {availableMethods.includes('card') ? <option value="card">💳 بطاقة بنكية</option> : null}
                {availableMethods.includes('transfer') ? <option value="transfer">🏛️ تحويل بنكي</option> : null}
                {availableMethods.includes('wallet') ? <option value="wallet">👛 محفظة إلكترونية</option> : null}
              </select>
            </label>

            {methodsLoading ? <p className="text-xs font-bold text-slate-600">جارٍ تحميل وسائل الدفع...</p> : null}
            {methodsError ? <p role="alert" className="text-xs font-bold text-rose-700">{methodsError}</p> : null}
            {!methodsLoading && !methodsError && availableMethods.length === 0 ? <p role="alert" className="text-xs font-bold text-rose-700">لا توجد وسيلة دفع متاحة حاليًا.</p> : null}

            {/* Bank Transfer Details Card (When 'transfer' is selected) */}
            {method === 'transfer' && (
              <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 space-y-3" dir="rtl">
                <div className="flex items-center gap-2 font-black text-blue-950 text-sm">
                  <Building size={18} className="text-blue-700" />
                  <span>بيانات التحويل والمراجعة</span>
                </div>
                <p className="text-xs font-bold leading-6 text-blue-900">تواصل مع المنصة للحصول على بيانات الحساب المعتمدة قبل التحويل. يُراجع الطلب قبل تفعيل الوصول.</p>

                <div className="pt-2 space-y-2">
                  <span className="block text-xs font-black text-slate-800">بيانات الحوالة البنكية:</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      placeholder="اسم صاحب الحساب المحول منه (اختياري)"
                      className="rounded-xl border border-slate-300 bg-white p-2.5 text-xs font-bold"
                    />
                    <select
                      aria-label="بنك المحوّل"
                      value={senderBank}
                      onChange={(e) => setSenderBank(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white p-2.5 text-xs font-bold"
                    >
                      <option value="">اختر بنك التحويل (اختياري)</option>
                      <option value="مصرف الراجحي">مصرف الراجحي</option>
                      <option value="البنك الأهلي السعودي">البنك الأهلي السعودي</option>
                      <option value="بنك الرياض">بنك الرياض</option>
                      <option value="مصرف الإنماء">مصرف الإنماء</option>
                      <option value="بنك البلاد">بنك البلاد</option>
                      <option value="بنك آخر">بنك آخر</option>
                    </select>
                  </div>

                  <input
                    value={transferRef}
                    onChange={(e) => setTransferRef(e.target.value)}
                    placeholder="رقم مرجع التحويل أو آخر 4 أرقام من الحساب (اختياري)"
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs font-bold"
                  />

                  <label className="block space-y-1">
                    <span className="text-xs font-black text-slate-700">رابط إيصال التحويل (اختياري)</span>
                    <input type="url" value={receiptUrl} onChange={e => setReceiptUrl(e.target.value)} placeholder="https://..." className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs font-bold" />
                    <span className="block text-xs text-slate-600">أدخل رابط HTTPS متاحًا للإدارة. رفع الملفات مباشرة غير متاح حاليًا.</span>
                  </label>
                </div>
              </div>
            )}

            {/* Price Breakdown */}
            {displayed ? (
              <div className="space-y-2 rounded-2xl bg-slate-50 p-4 text-xs font-bold">
                <div className="flex justify-between text-slate-600">
                  <span>السعر الأصلي:</span>
                  <span>{money(displayed.original, displayed.currency)}</span>
                </div>
                {displayed.discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>قيمة الخصم:</span>
                    <span>- {money(displayed.discount, displayed.currency)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-black text-slate-900">
                  <span>المبلغ الإجمالي المستحق:</span>
                  <span className="text-base text-indigo-700">{money(displayed.final, displayed.currency)}</span>
                </div>
              </div>
            ) : null}

            {/* Submit Button */}
            <button
              type="button"
              disabled={saving || methodsLoading || !availableMethods.includes(method)}
              onClick={() => void submit()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3.5 text-sm font-black text-white hover:bg-indigo-700 transition disabled:opacity-40 shadow-lg cursor-pointer"
            >
              {saving ? <Loader2 size={18} className="animate-spin" /> : <ShieldCheck size={18} />}
              {method === 'transfer' ? 'تأكيد إرسال طلب التحويل البنكي' : gatewayMode === 'payment_link' ? 'متابعة الدفع الآمن' : 'إنشاء طلب للمراجعة'}
            </button>
          </section>
        ) : (
          /* Payment Request Status */
          <section data-testid="payment-request-status" className="rounded-3xl border border-amber-200 bg-amber-50 p-6 text-amber-950 shadow-xs">
            <div className="flex items-center gap-2 font-black text-base">
              <ReceiptText size={20} className="text-amber-700" />
              <span>
                {current.status === 'paid' ? 'تم اعتماد طلب الدفع' : current.status !== 'pending' ? ({rejected:'رُفض طلب الدفع',cancelled:'أُلغي طلب الدفع',failed:'تعذر إتمام طلب الدفع',refunded:'استُرد مبلغ الطلب',chargeback:'تم عكس عملية الدفع'}[current.status] || 'انتهى طلب الدفع') : current.gatewayMode === 'payment_link'
                  ? 'طلب الدفع جاهز للانتقال إلى بوابة الدفع'
                  : 'طلب الدفع قيد المراجعة والاعتماد'}
              </span>
            </div>
            <p className="mt-2 text-xs font-bold leading-relaxed">
              رقم الطلب: <span className="font-mono">{current.id}</span> · المبلغ: <strong>{money(current.finalAmountMinor, current.currency)}</strong> · وسيلة الدفع: <strong>{current.providerCode}</strong>
            </p>
            <p className="mt-2 text-xs font-bold text-slate-600">
              يتم تفعيل صلاحيات وصول الدورة فور اعتماد التحويل أو إتمام الدفع بنجاح.
            </p>
            {current.paymentMethod === 'transfer' && (current.transferSenderName || current.transferSenderBank || current.transferReference || current.transferReceiptUrl) ? (
              <div className="mt-3 rounded-xl bg-white p-3 text-xs font-bold text-slate-700">
                {current.transferSenderName ? <p>المحوّل: {current.transferSenderName}</p> : null}
                {current.transferSenderBank ? <p>البنك: {current.transferSenderBank}</p> : null}
                {current.transferReference ? <p>مرجع التحويل: {current.transferReference}</p> : null}
                {current.transferReceiptUrl ? <p>تم حفظ رابط الإيصال مع الطلب.</p> : null}
              </div>
            ) : null}
            {current.status !== 'pending' && current.status !== 'paid' && <button type="button" onClick={() => { clearCheckoutRecovery(user.id, product.id); setCurrent(null); setNotice('يمكنك الآن إنشاء طلب جديد.'); }} className="mt-4 rounded-xl border bg-white px-4 py-2 text-sm font-bold">بدء طلب جديد</button>}
            {current.status === 'pending' && current.gatewayMode === 'payment_link' && current.providerRedirectUrl ? (
              <div className="mt-4 space-y-2">
                <a
                  data-testid="payment-provider-redirect"
                  href={current.providerRedirectUrl}
                  className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-xs font-black text-white hover:bg-indigo-700 transition shadow-md"
                >
                  <CreditCard size={16} />
                  <span>متابعة الدفع عبر بوابة {current.providerCode}</span>
                </a>
                <p className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                  تنبيه أمان: لن يتم منح الوصول من الواجهة. الاعتماد اليدوي أو webhook الموقّع فقط يمكنه إنشاء Entitlement.
                </p>
              </div>
            ) : null}
          </section>
        )}

        {/* Previous Requests */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 font-black text-sm text-slate-900">
            <BadgeCheck size={18} className="text-emerald-600" />
            <span>طلباتك السابقة{requests.length > 5 ? ` (أحدث 5 من ${requests.length})` : ''}</span>
          </div>
          {requestsTruncated ? <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800">لديك طلبات أكثر مما تم فحصه هنا؛ القائمة المعروضة غير كاملة، وإنشاء طلب جديد موقوف حتى التأكد من عدم وجود طلب معلّق.</p> : null}
          <div className="mt-3 space-y-2">
            {requests.length === 0 ? (
              <p className="text-xs font-bold text-slate-400">لا توجد طلبات سابقة مسجلة بحسابك.</p>
            ) : (
              requests.slice(0, 5).map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-xs">
                  <span className="font-bold text-slate-800">{r.productName}</span>
                  <span className="font-black text-indigo-700">
                    {r.status === 'paid' ? 'مدفوع ومفعل ✓' : r.status === 'pending' ? 'قيد المراجعة' : r.status} ·{' '}
                    {money(r.finalAmountMinor, r.currency)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <div className="flex justify-between items-center pt-2">
          <Link to="/" className="inline-flex items-center gap-1 text-xs font-black text-indigo-700 hover:text-indigo-900">
            العودة للصفحة الرئيسية <ChevronLeft size={16} />
          </Link>
          <Link to="/courses" className="text-xs font-black text-slate-500 hover:text-slate-800">
            استعراض جميع المسارات
          </Link>
        </div>
      </div>
    </main>
  );
}
