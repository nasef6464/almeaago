import { useCallback, useRef, useState } from 'react';

interface SpeechRecognitionResultEventLike {
  results?: ArrayLike<ArrayLike<{ transcript?: string }>>;
}

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};

interface UseSmartTeacherVoiceInputOptions {
  language: string;
  isBusy: () => boolean;
  onBeforeStart: () => void;
  onOpenChat: () => void;
  onError: (msg: string) => void;
  onTranscript: (transcript: string) => void;
}

export function useSmartTeacherVoiceInput({
  language,
  isBusy,
  onBeforeStart,
  onOpenChat,
  onError,
  onTranscript,
}: UseSmartTeacherVoiceInputOptions) {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const stopListening = useCallback(() => {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try {
        recognition.stop();
      } catch {
        // Ignored
      }
    }
    setListening(false);
  }, []);

  const toggleListening = () => {
    if (listening) {
      stopListening();
      return;
    }
    if (isBusy()) return;

    const target = window as typeof window & {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Recognition = target.SpeechRecognition || target.webkitSpeechRecognition;

    if (!Recognition) {
      onError('التعرف على الصوت غير متاح في هذا المتصفح. يمكنك كتابة سؤالك في الحقل.');
      onOpenChat();
      return;
    }

    onBeforeStart();
    onOpenChat();
    const recognition = new Recognition();
    recognition.lang = language || 'ar-SA';
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onresult = (event: SpeechRecognitionResultEventLike) => {
      const transcript = String(event?.results?.[0]?.[0]?.transcript || '').trim();
      recognitionRef.current = null;
      setListening(false);
      if (transcript) {
        onTranscript(transcript);
      }
    };

    recognition.onerror = () => {
      recognitionRef.current = null;
      setListening(false);
      onError('لم يتم التقاط الصوت بوضوح. أعد المحاولة أو اكتب سؤالك.');
    };

    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
        setListening(false);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
      onError('');
    } catch {
      recognitionRef.current = null;
      setListening(false);
      onError('تعذر تشغيل الميكروفون. يمكنك كتابة سؤالك.');
    }
  };

  return {
    listening,
    stopListening,
    toggleListening,
  };
}
