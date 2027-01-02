import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useAuth } from '../../auth/state/AuthProvider';
import { safeReturnPath } from '../../assessment/navigation/returnPath';
import { commerceClient } from '../api/commerce-client';
import { accessCodeSuccessMessage } from '../access-code-message';
import { readCheckoutRecovery, rememberCheckoutRecovery } from '../api/checkout-recovery';
import { publicCommerceClient } from '../../public/header/commerce/commerce-public-client';
import { fetchAllPages } from '../../../shared/fetchAllPages';
import type {
  CommerceDiscountPreview,
  CommerceGatewayMode,
  CommercePaymentMethod,
  CommercePaymentRequest,
  CommerceProduct,
} from '../api/commerce-types';

export function useCheckout() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const [params] = useSearchParams();
  const rawProductId = params.get('productId') || '';
  const rawCourseId = params.get('courseId') || '';
  const rawRequestId = params.get('requestId') || '';
  const isPaymentReturn = params.get('paymentReturn') === '1';
  const returnTo = safeReturnPath(params.get('returnTo'));
  const scope = JSON.stringify([user?.id || '', rawProductId, rawCourseId, rawRequestId, isPaymentReturn]);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const [loadedScope, setLoadedScope] = useState('');

  const [resolvedProductId, setResolvedProductId] = useState(rawProductId);
  const [product, setProduct] = useState<CommerceProduct | null>(null);
  const [requests, setRequests] = useState<CommercePaymentRequest[]>([]);
  const [requestsTruncated, setRequestsTruncated] = useState(false);
  const [current, setCurrent] = useState<CommercePaymentRequest | null>(null);
  const [discountCode, setDiscountCode] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [preview, setPreview] = useState<CommerceDiscountPreview | null>(null);
  const [method, setMethod] = useState<CommercePaymentMethod>('card');
  const [gatewayMode, setGatewayMode] = useState<CommerceGatewayMode>('manual_review');
  const [availableMethods, setAvailableMethods] = useState<CommercePaymentMethod[]>([]);
  const [methodsLoading, setMethodsLoading] = useState(true);
  const [methodsError, setMethodsError] = useState('');
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Bank transfer receipt state
  const [senderName, setSenderName] = useState('');
  const [senderBank, setSenderBank] = useState('');
  const [transferRef, setTransferRef] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setMethodsLoading(true);
    setMethodsError('');
    publicCommerceClient.paymentOptions(controller.signal).then(options => {
      if (controller.signal.aborted) return;
      const allowed = (Array.isArray(options.methods) ? options.methods : []).filter((item): item is CommercePaymentMethod => item === 'card' || item === 'transfer' || item === 'wallet');
      setGatewayMode(options.gatewayMode);
      setAvailableMethods(allowed);
      setMethod(previous => allowed.includes(previous) ? previous : (allowed[0] || 'card'));
    }).catch(() => { if (!controller.signal.aborted) { setAvailableMethods([]); setMethodsError('تعذر تحميل وسائل الدفع المتاحة. أعد تحميل الصفحة.'); } })
      .finally(() => { if (!controller.signal.aborted) setMethodsLoading(false); });
    return () => controller.abort();
  }, []);

  // 1. Resolve productId from courseId if needed
  useEffect(() => {
    setProduct(null); setCurrent(null); setRequests([]); setRequestsTruncated(false); setPreview(null);
    setDiscountCode(''); setAccessCode(''); setSenderName(''); setSenderBank('');
    setTransferRef(''); setReceiptUrl(''); setNotice(''); setError(''); setSaving(false);
    if (authLoading || !user) { setBusy(false); return; }
    const c = new AbortController();

    async function resolveAndLoad() {
      setBusy(true);
      setError('');
      try {
        let pId = rawProductId;
        if (!pId && rawCourseId) {
          try {
            const accessRes = await commerceClient.courseAccess(rawCourseId, c.signal);
            if (accessRes?.access?.productId) {
              pId = accessRes.access.productId;
            }
          } catch {}
        }

        if (!pId) {
          setError('لم يتم العثور على منتج تجاري مسجل لهذه الدورة أو المحتوى.');
          setBusy(false);
          return;
        }

        setResolvedProductId(pId);
        const [p, r] = await Promise.all([
          commerceClient.catalogProduct(pId, c.signal),
          fetchAllPages((page) => commerceClient.myPaymentRequests(page, 50, c.signal), { limit: 50 }),
        ]);

        if (c.signal.aborted) return;
        const savedKey = readCheckoutRecovery(user!.id, pId);
        const restored = savedKey ? await commerceClient.paymentRequestByKey(savedKey, c.signal) : null;
        if (c.signal.aborted) return;
        if (restored && (restored.userId !== user!.id || restored.productId !== pId)) throw new Error('تعذر التحقق من صاحب طلب الدفع.');
        const items = r.items;
        setProduct(p.product);
        setRequests(items);
        setRequestsTruncated(r.truncated);
        const matchedByRequestId = rawRequestId ? items.find((x) => x.id === rawRequestId && x.productId === pId) : null;
        const activeRequest = restored || matchedByRequestId || items.find((x) => x.productId === pId && x.status === 'pending') || null;
        setCurrent(activeRequest);
        if (isPaymentReturn && activeRequest) {
          if (activeRequest.status === 'paid') {
            setNotice('تم إتمام عملية الدفع وتفعيل اشتراكك بنجاح!');
          } else if (activeRequest.status === 'pending') {
            setNotice('تمت العودة من بوابة الدفع. جاري تأكيد حالة السداد مع المزود.');
          }
        }
      } catch (e) {
        if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'تعذر تحميل بيانات الشراء');
      } finally {
        if (!c.signal.aborted) { setLoadedScope(scope); setBusy(false); }
      }
    }

    void resolveAndLoad();
    return () => c.abort();
  }, [authLoading, rawProductId, rawCourseId, user, scope]);

  const displayed = useMemo(
    () =>
      current
        ? {
            original: current.originalAmountMinor,
            discount: current.discountAmountMinor,
            final: current.finalAmountMinor,
            currency: current.currency,
          }
        : preview && preview.valid
        ? {
            original: preview.originalAmountMinor,
            discount: preview.discountAmountMinor,
            final: preview.finalAmountMinor,
            currency: preview.currency,
          }
        : product
        ? { original: product.priceMinor, discount: 0, final: product.priceMinor, currency: product.currency }
        : null,
    [current, preview, product]
  );

  async function applyDiscount() {
    const code = discountCode.trim();
    if (!product || !code) {
      setPreview(null);
      return;
    }
    setPreviewing(true);
    setError('');
    setNotice('');
    try {
      const r = await commerceClient.previewDiscount(product.id, code);
      setPreview(r.preview);
      if (!r.preview.valid) setNotice(r.preview.message || 'كود الخصم غير متاح لهذا المنتج.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر فحص كود الخصم');
    } finally {
      setPreviewing(false);
    }
  }

  async function redeem() {
    const code = accessCode.trim().toUpperCase();
    if (!code) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      const redemption = await commerceClient.redeemAccessCode(code, csrf);
      setNotice(accessCodeSuccessMessage(redemption?.alreadyRedeemed, 'تم تفعيل كود الوصول بنجاح! يمكنك الآن بدء دراسة المحتوى.'));
      setAccessCode('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تفعيل كود الوصول');
    } finally {
      setSaving(false);
    }
  }

  async function submit() {
    if (!product || !user || current) return;
    if (requestsTruncated) { setError('لديك طلبات دفع كثيرة ولم يكتمل فحصها كلها؛ لا يمكن إنشاء طلب جديد قبل التأكد أنه لا يوجد طلب معلّق لهذا المنتج. تواصل مع الدعم.'); return; }
    const requestScope = scope;
    if (methodsLoading || !availableMethods.includes(method)) { setError('وسيلة الدفع غير متاحة حاليًا.'); return; }
    if (method === 'transfer' && receiptUrl.trim()) {
      try {
        const url = new URL(receiptUrl.trim());
        if (url.protocol !== 'https:' || url.username || url.password) throw new Error('invalid');
      } catch {
        setError('أدخل رابط إيصال صالحًا يبدأ بـ HTTPS دون بيانات دخول.');
        return;
      }
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      if (scopeRef.current !== requestScope) return;
      const previousKey = readCheckoutRecovery(user.id, product.id);
      if (previousKey) {
        const previous = await commerceClient.paymentRequestByKey(previousKey);
        if (scopeRef.current !== requestScope) return;
        if (previous) {
          if (previous.userId !== user.id || previous.productId !== product.id) throw new Error('تعذر التحقق من صاحب طلب الدفع.');
          setCurrent(previous);
          setNotice('تم استرجاع طلب الدفع السابق وحالته.');
          return;
        }
      }
      const key = previousKey || crypto.randomUUID();
      rememberCheckoutRecovery(user.id, product.id, key);
      const r = await commerceClient.createCheckout(
        {
          productId: product.id,
          discountCode: preview?.valid ? preview.code : '',
          paymentMethod: method,
          idempotencyKey: key,
          ...(method === 'transfer' ? { transferSenderName: senderName.trim(), transferSenderBank: senderBank.trim(), transferReference: transferRef.trim(), transferReceiptUrl: receiptUrl.trim() } : {}),
        },
        csrf
      );
      if (scopeRef.current !== requestScope) return;
      setCurrent(r.request);
      setRequests((v) => [r.request, ...v.filter((x) => x.id !== r.request.id)]);
      if (method === 'transfer') {
        setNotice(
          'تم تسجيل طلب التحويل البنكي. ستراجع الإدارة بيانات الطلب قبل تفعيل الاشتراك.'
        );
      } else {
        setNotice(
          r.request.gatewayMode === 'manual_review'
            ? 'تم إنشاء طلب الدفع. سيتم تفعيل المحتوى فور اعتماد الطلب.'
            : 'تم إنشاء طلب الدفع. سيُفتح المحتوى فور إتمام عملية السداد.'
        );
      }
    } catch (e) {
      if (scopeRef.current === requestScope) setError(e instanceof Error ? e.message : 'تعذر إنشاء طلب الدفع');
    } finally {
      if (scopeRef.current === requestScope) setSaving(false);
    }
  }

  return {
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
  };
}
