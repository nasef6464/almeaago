import { useEffect, useState } from 'react';
import { apiFetch } from '../../shared/api/http';

interface ContactSettings {
  enabled: boolean;
  channel: string;
  whatsappNumber: string;
  whatsappMessage: string;
  openInNewTab: boolean;
  showOnPublicPages: boolean;
  showOnDashboardPages: boolean;
}

export function getPublicWhatsAppDigits(number: unknown): string {
  if (typeof number !== 'string') return '';
  const digits = number.replace(/[^\d]/g, '').replace(/^00/, '');
  return /^[1-9]\d{7,14}$/.test(digits) && digits !== '966500000000' ? digits : '';
}

export function usePublicContactSettings(): ContactSettings | null {
  const [settings, setSettings] = useState<ContactSettings | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    apiFetch('/api/v1/content/public-contact-widget', { signal: controller.signal }, { credentials: 'same-origin', accept: null })
      .then((response) => response.ok ? response.json() as Promise<ContactSettings> : null)
      .then((value) => { if (!controller.signal.aborted) setSettings(value); })
      .catch(() => { if (!controller.signal.aborted) setSettings(null); });
    return () => controller.abort();
  }, []);
  return settings;
}

export function usePublicWhatsAppNumber(): string {
  const settings = usePublicContactSettings();
  return settings?.enabled && settings.channel === 'whatsapp' && settings.showOnPublicPages
    ? getPublicWhatsAppDigits(settings.whatsappNumber)
    : '';
}
