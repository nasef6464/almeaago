import React, { useMemo } from 'react';
import { Phone } from 'lucide-react';
import { useLocation } from 'react-router-dom';

import { getPublicWhatsAppDigits, usePublicContactSettings } from './usePublicWhatsAppNumber';

export const FloatingContactWidget: React.FC = () => {
  const location = useLocation();
  const settings = usePublicContactSettings();

  const isDashboard = useMemo(() => {
    const path = location.pathname || '/';
    return (
      path.includes('dashboard') ||
      path.startsWith('/assessments') ||
      path.startsWith('/assessment-results') ||
      path.startsWith('/profile') ||
      path.startsWith('/reports') ||
      path.startsWith('/instructor-dashboard') ||
      path.startsWith('/trainer-dashboard') ||
      path.startsWith('/coach-dashboard') ||
      path.startsWith('/parent-dashboard') ||
      path.startsWith('/supervisor-dashboard') ||
      path.startsWith('/teacher-workspace')
    );
  }, [location.pathname]);

  const isVisible = settings?.enabled && settings.channel === 'whatsapp' && (isDashboard ? settings.showOnDashboardPages : settings.showOnPublicPages);

  const whatsappHref = useMemo(() => {
    const cleanNumber = getPublicWhatsAppDigits(settings?.whatsappNumber);
    if (!cleanNumber) return '';
    const text = encodeURIComponent(settings?.whatsappMessage || '');
    return `https://wa.me/${cleanNumber}?text=${text}`;
  }, [settings]);

  if (!isVisible || !whatsappHref) return null;

  return (
    <aside aria-label="تواصل معنا عبر واتساب">
      <a
        href={whatsappHref}
        target={settings?.openInNewTab ? '_blank' : '_self'}
        rel="noreferrer"
        className={`fixed ${
          isDashboard
            ? 'bottom-24 left-6 sm:bottom-24 sm:left-6 md:bottom-24 md:left-8'
            : 'bottom-24 right-4 sm:bottom-8 sm:right-8'
        } bg-[#25D366] hover:bg-[#20bd5a] text-white p-3.5 sm:p-4 rounded-full shadow-lg transition-all z-30 flex items-center justify-center hover:scale-105 active:scale-95`}
        aria-label="تواصل معنا عبر واتساب"
        title="تواصل معنا عبر واتساب"
      >
        <Phone size={24} fill="white" />
      </a>
    </aside>
  );
};
