import React, { useState, useRef, useEffect, useCallback } from 'react';
import { aiClient, type GeneratedQuestion } from '../../ai/api/ai-client';
import { useAuth } from '../../auth/state/AuthProvider';

export interface AiExamGeneratorResult {
  title: string;
  targetPath: 'qudrat' | 'tahsili' | 'nafis';
  questions: GeneratedQuestion[];
}

export interface AiExamGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  schoolId?: string;
  onCreated?: (result: AiExamGeneratorResult) => void | Promise<void>;
}

export function useAiExamGenerator({ isOpen, onClose, schoolId, onCreated }: AiExamGeneratorModalProps) {
  const { user, getCsrfToken } = useAuth();
  const [activeTab, setActiveTab] = useState<'upload' | 'text'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [promptText, setPromptText] = useState('');
  const [examTitle, setExamTitle] = useState('اختبار قياس الذكي - تجريبي');
  const [targetPath, setTargetPath] = useState<'qudrat' | 'tahsili' | 'nafis'>('qudrat');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [progressStep, setProgressStep] = useState<1 | 2 | 3>(1);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [extractedQuestions, setExtractedQuestions] = useState<GeneratedQuestion[]>([]);
  const [previewMode, setPreviewMode] = useState<Record<number, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const timersRef = useRef<number[]>([]);
  const extractionAbortRef = useRef<AbortController | null>(null);

  const cancelPendingExtraction = useCallback(() => {
    for (const timer of timersRef.current) {
      window.clearTimeout(timer);
    }
    timersRef.current = [];
    extractionAbortRef.current?.abort();
    extractionAbortRef.current = null;
    setIsProcessing(false);
  }, []);

  useEffect(() => cancelPendingExtraction, [cancelPendingExtraction]);

  useEffect(() => {
    if (!isOpen) {
      cancelPendingExtraction();
    }
  }, [isOpen, cancelPendingExtraction]);

  const handleClose = () => {
    cancelPendingExtraction();
    onClose();
  };

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const handleFile = (file: File) => {
    setError('');
    if (file.size > 10 * 1024 * 1024) {
      setError('حجم الملف يتجاوز الحد الأقصى المسموح (10 ميجابايت).');
      return;
    }
    const validTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      setError('نوع الملف غير مدعوم. يرجى رفع ملف PDF أو صورة (JPEG, PNG, WebP).');
      return;
    }
    setSelectedFile(file);
  };

  const startExtraction = async () => {
    if (activeTab === 'upload' && !selectedFile) {
      setError('يرجى اختيار ملف PDF أو صورة أولاً.');
      return;
    }
    if (activeTab === 'text' && !promptText.trim()) {
      setError('يرجى كتابة أو لصق نص الأسئلة أولاً.');
      return;
    }

    cancelPendingExtraction();
    const controller = new AbortController();
    extractionAbortRef.current = controller;

    setError('');
    setIsProcessing(true);
    setProgressStep(1);

    const stepTimer1 = window.setTimeout(() => setProgressStep(2), 2200);
    const stepTimer2 = window.setTimeout(() => setProgressStep(3), 5500);
    timersRef.current = [stepTimer1, stepTimer2];

    try {
      const csrf = await getCsrfToken();
      if (controller.signal.aborted) return;
      const res = await aiClient.generateAssessment(
        {
          actorId: user?.id,
          file: activeTab === 'upload' && selectedFile ? selectedFile : undefined,
          promptText:
            activeTab === 'text'
              ? promptText
              : `استخرج الأسئلة من هذا الملف لاختبار ${
                  targetPath === 'qudrat'
                    ? 'القدرات العامة'
                    : targetPath === 'tahsili'
                    ? 'التحصيلي'
                    : 'نافس'
                }.`,
          schoolId,
        },
        csrf,
        controller.signal,
      );

      if (controller.signal.aborted) return;

      if (!res.questions || res.questions.length === 0) {
        throw new Error('لم يتمكن الذكاء الاصطناعي من استخراج أي أسئلة من هذا الملف.');
      }

      setExtractedQuestions(res.questions);
      setNotice(`تم استخراج ${res.questions.length} سؤال بنجاح مع صيغ KaTeX الرياضية!`);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : 'تعذر استخراج الأسئلة.');
    } finally {
      for (const timer of timersRef.current) {
        window.clearTimeout(timer);
      }
      timersRef.current = [];
      if (extractionAbortRef.current === controller) {
        extractionAbortRef.current = null;
        setIsProcessing(false);
      }
    }
  };

  const updateQuestion = <K extends keyof GeneratedQuestion>(index: number, field: K, value: GeneratedQuestion[K]) => {
    setExtractedQuestions((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const updateOption = (qIndex: number, optIndex: number, text: string) => {
    setExtractedQuestions((prev) => {
      const copy = [...prev];
      const opts = [...copy[qIndex].options];
      opts[optIndex] = text;
      copy[qIndex] = { ...copy[qIndex], options: opts };
      return copy;
    });
  };

  const addQuestion = () => {
    setExtractedQuestions((prev) => [
      ...prev,
      {
        text: 'نص السؤال الجديد مع معادلات $x + y = 10$',
        options: ['أ', 'ب', 'ج', 'د'],
        correctAnswer: 0,
        explanation: 'خطوات الحل والشرح النموذجي',
        difficulty: 'medium',
        skills: ['الجبر'],
      },
    ]);
  };

  const deleteQuestion = (index: number) => {
    setExtractedQuestions((prev) => prev.filter((_, i) => i !== index));
  };

  const handlePublish = async () => {
    if (extractedQuestions.length === 0) {
      setError('لا توجد أسئلة للاعتماد.');
      return;
    }
    setError('');
    setNotice('');
    setIsPublishing(true);
    try {
      if (onCreated) {
        await onCreated({
          title: examTitle.trim() || `اختبار الذكاء الاصطناعي - ${extractedQuestions.length} أسئلة`,
          targetPath,
          questions: extractedQuestions,
        });
      }
      setNotice('تم اعتماد الأسئلة وحفظها بنجاح في مركز الاختبارات!');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ الاختبار في الخادم.');
    } finally {
      setIsPublishing(false);
    }
  };

  return {
    activeTab,
    setActiveTab,
    selectedFile,
    setSelectedFile,
    promptText,
    setPromptText,
    examTitle,
    setExamTitle,
    targetPath,
    setTargetPath,
    isProcessing,
    isPublishing,
    progressStep,
    error,
    notice,
    extractedQuestions,
    setExtractedQuestions,
    previewMode,
    setPreviewMode,
    fileInputRef,
    handleClose,
    handleFileDrop,
    handleFile,
    startExtraction,
    updateQuestion,
    updateOption,
    addQuestion,
    deleteQuestion,
    handlePublish,
  };
}
