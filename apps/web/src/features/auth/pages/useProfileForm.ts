import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useAuth } from '../state/AuthProvider';

const DEFAULT_AVATAR = 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&h=200&fit=crop&crop=faces';

export function useProfileForm() {
  const { user, updateProfile, updateIdentity } = useAuth();
  const isStudent = Boolean(user && (user.role === 'student' || user.roles?.includes('student')));
  const isParent = Boolean(user && (user.role === 'parent' || user.roles?.includes('parent')));
  const showParentLinkGuidance = isStudent && Boolean(user?.role === 'student' && user.roles?.every(role => role === 'student'));
  const profileCopy = isParent
    ? {
        title: 'الملف الشخصي لولي الأمر',
        description: 'بياناتك الشخصية وإعدادات حسابك وربط الأبناء.',
        avatarAlt: 'الصورة الشخصية',
      }
    : isStudent
      ? {
          title: 'الملف الشخصي للطالب',
          description: 'بياناتك الأكاديمية والشخصية، الشهادات المعتمدة، وإعدادات الربط.',
          avatarAlt: 'صورة الطالب',
        }
      : {
          title: 'الملف الشخصي',
          description: 'بياناتك الشخصية وإعدادات حسابك.',
          avatarAlt: 'الصورة الشخصية',
        };

  const fullNameParts = (user?.name || '').trim().split(' ').filter(Boolean);
  const initialFirstName = fullNameParts[0] || '';
  const initialLastName = fullNameParts.slice(1).join(' ') || '';

  const [avatar, setAvatar] = useState(user?.avatarUrl || DEFAULT_AVATAR);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState({
    firstName: initialFirstName,
    lastName: initialLastName,
    email: user?.email || '',
    phone: user?.phone || '',
    nationalId: user?.nationalId || '',
    academicStage: user?.academicStage || '',
    classNumber: user?.classNumber || '',
    schoolName: user?.schoolName || '',
  });

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (user) {
      const parts = (user.name || '').trim().split(' ').filter(Boolean);
      setFormData((prev) => ({
        ...prev,
        firstName: parts[0] || '',
        lastName: parts.slice(1).join(' ') || '',
        email: user.email || '',
        phone: user.phone || '',
        nationalId: user.nationalId || '',
        academicStage: user.academicStage || '',
        classNumber: user.classNumber || '',
        schoolName: user.schoolName || '',
      }));
      setAvatar(user.avatarUrl || DEFAULT_AVATAR);
    }
  }, [user]);

  // Profile completion calculation
  const completionStats = useMemo(() => {
    const fields = [
      Boolean(formData.firstName.trim()),
      Boolean(formData.lastName.trim()),
      Boolean(formData.phone.trim()),
      Boolean(formData.email.trim()),
      Boolean(formData.nationalId.trim()),
      Boolean(formData.academicStage),
      Boolean(formData.schoolName.trim()),
      Boolean(avatar && avatar !== DEFAULT_AVATAR),
    ];
    const filled = fields.filter(Boolean).length;
    return Math.round((filled / fields.length) * 100);
  }, [formData, avatar]);

  const handleImageClick = () => {
    fileInputRef.current?.click();
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (result) {
          if (result.length > 2000) {
            setSaveError('حجم الصورة المرفوعة يتجاوز الحد المسموح (2000 حرف). استخدم رابط صورة HTTPS أو صورة أصغر.');
            return;
          }
          setSaveError('');
          setAvatar(result);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveSuccess(false);
    setSaveError('');

    try {
      const fullName = [formData.firstName.trim(), formData.lastName.trim()].filter(Boolean).join(' ').trim();
      if (avatar.length > 2000) {
        throw new Error('رابط الصورة يتجاوز الحد المسموح (2000 حرف).');
      }

      await updateProfile({
        name: fullName || user?.name || '',
        avatar: avatar !== DEFAULT_AVATAR ? avatar : user?.avatarUrl ? '' : undefined,
        academicStage: formData.academicStage,
        classNumber: formData.classNumber,
        schoolName: formData.schoolName.trim(),
      });

      // Update identity (nationalId, phone)
      if (formData.nationalId !== (user?.nationalId || '') || formData.phone !== (user?.phone || '')) {
        await updateIdentity({
          nationalId: formData.nationalId.trim() || null,
          phone: formData.phone.trim() || null,
        });
      }

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'حدث خطأ أثناء حفظ الملف الشخصي.';
      setSaveError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return {
    user, isStudent, showParentLinkGuidance, profileCopy, avatar, fileInputRef, formData,
    isSaving, saveSuccess, saveError, completionStats, handleImageClick, handleImageChange, handleInputChange, handleSave,
  };
}
