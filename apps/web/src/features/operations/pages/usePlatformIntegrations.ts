import { useEffect, useState } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { operationsClient } from '../api/operations-client';
import type { IntegrationRuntimeStatus, PlatformAuthSettings, PlatformContactWidgetSettings, PlatformProviderSetting, PlatformSEOSettings } from '../api/operations-types';

const DEFAULT_AUTH: PlatformAuthSettings = {
  allowSelfRegistration: true,
  allowEmailPassword: true,
  requireEmailVerification: false,
  requireAdminApproval: false,
  defaultRole: 'student',
  registrationTitle: 'انضم إلى مجتمع المئة التعليمي',
  registrationSubtitle: 'سجّل حسابك للوصول إلى كافة شروحات وتدريبات قياس',
  termsLink: '/terms',
  privacyLink: '/privacy',
  maxAccountsPerDevice: 3,
};

const DEFAULT_PROVIDERS: Record<string, PlatformProviderSetting> = {
  googleMeet: { enabled: true, mode: 'oauth', note: 'مربوط للاجتماعات الفردية والجماعية' },
  zoom: { enabled: false, mode: 'oauth', note: 'غير مفعل' },
  teams: { enabled: false, mode: 'oauth', note: 'غير مفعل' },
  youtubeLive: { enabled: false, mode: 'api', note: 'بث الحصص العامة' },
  googleOAuth: { enabled: true, mode: 'oauth', note: 'تسجيل الدخول السريع عبر Google' },
  whatsappOTP: { enabled: false, mode: 'otp', note: 'التحقق عبر الواتساب' },
};

const DEFAULT_SEO: PlatformSEOSettings = {
  siteName: 'منصة المئة - قدرات & تحصيلي',
  defaultTitle: 'منصة المئة | المنصة المتكاملة للقدرات والتحصيلي ونافس',
  defaultDescription: 'شروحات تأسيسية وبنك أسئلة ذكي ومحاكاة دقيقة لاختبارات قياس مع المعلم الآلي وتتبع دقيق للمهارات.',
  canonicalBaseUrl: 'https://almeaa.com',
  googleAnalyticsId: '',
  googleTagManagerId: '',
  robotsIndexing: true,
};

const DEFAULT_CONTACT_WIDGET: PlatformContactWidgetSettings = {
  enabled: true,
  channel: 'whatsapp',
  whatsappNumber: '+966500000000',
  whatsappMessage: 'مرحبا، أرغب في الاستفسار عن منصة المعا',
  openInNewTab: true,
  showOnPublicPages: true,
  showOnDashboardPages: true,
};

export function usePlatformIntegrations() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const [activeTab, setActiveTab] = useState<'auth' | 'providers' | 'seo' | 'contact'>('auth');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [revision, setRevision] = useState<number>(1);
  const [runtimeStatus, setRuntimeStatus] = useState<Record<string, IntegrationRuntimeStatus>>({});
  const [reloadTick, setReloadTick] = useState(0);

  const [authConfig, setAuthConfig] = useState<PlatformAuthSettings>(DEFAULT_AUTH);
  const [providers, setProviders] = useState<Record<string, PlatformProviderSetting>>(DEFAULT_PROVIDERS);
  const [seoConfig, setSeoConfig] = useState<PlatformSEOSettings>(DEFAULT_SEO);
  const [contactWidget, setContactWidget] = useState<PlatformContactWidgetSettings>(DEFAULT_CONTACT_WIDGET);

  useEffect(() => {
    if (authLoading || !user || !user.roles.includes('admin')) {
      if (!authLoading) setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError('');
    operationsClient
      .getIntegrations(controller.signal)
      .then((res) => {
        if (res.settings) {
          setAuthConfig({ ...DEFAULT_AUTH, ...res.settings.auth });
          setProviders({ ...DEFAULT_PROVIDERS, ...res.settings.providers });
          setSeoConfig({ ...DEFAULT_SEO, ...res.settings.seo });
          setContactWidget({ ...DEFAULT_CONTACT_WIDGET, ...res.settings.contactWidget });
        }
        setRevision(res.revision || 1);
        setRuntimeStatus(res.runtimeStatus || {});
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'تعذر تحميل إعدادات التكاملات');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [authLoading, user, reloadTick]);

  const handleSave = async () => {
    try {
      setIsSaving(true);
      setError('');
      setNotice('');
      const csrf = await getCsrfToken();
      const res = await operationsClient.updateIntegrations(
        {
          auth: authConfig,
          providers,
          seo: seoConfig,
          contactWidget,
          expectedRevision: revision,
        },
        csrf,
      );
      if (res.settings) {
        setAuthConfig({ ...DEFAULT_AUTH, ...res.settings.auth });
        setProviders({ ...DEFAULT_PROVIDERS, ...res.settings.providers });
        setSeoConfig({ ...DEFAULT_SEO, ...res.settings.seo });
        setContactWidget({ ...DEFAULT_CONTACT_WIDGET, ...res.settings.contactWidget });
      }
      setRevision(res.revision || revision + 1);
      if (res.runtimeStatus) setRuntimeStatus(res.runtimeStatus);
      setNotice('تم حفظ إعدادات التكاملات والتسجيل في قاعدة البيانات بنجاح.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ إعدادات التكاملات');
    } finally {
      setIsSaving(false);
    }
  };


  return {
    user, authLoading, activeTab, setActiveTab,
    loading, notice, setNotice, error,
    setError, isSaving, revision, runtimeStatus,
    setReloadTick, authConfig, setAuthConfig, providers,
    setProviders, seoConfig, setSeoConfig, contactWidget,
    setContactWidget, handleSave,
  };
}
