import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * The browser's own speech recognition (Chrome, Edge), English (India).
 * It starts only when asked and stops after one sentence. Where the browser
 * has none, `supported` is false and the button is not shown.
 */

interface RecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export type VoiceProblem = 'denied' | 'noSpeech' | 'noMic' | 'network' | 'other';

export function voiceProblemOf(code: string): VoiceProblem | null {
  switch (code) {
    case 'aborted':
      return null;
    case 'not-allowed':
    case 'service-not-allowed':
      return 'denied';
    case 'no-speech':
      return 'noSpeech';
    case 'audio-capture':
      return 'noMic';
    case 'network':
      return 'network';
    default:
      return 'other';
  }
}

export function useVoice(onText: (text: string, final: boolean) => void) {
  const [supported] = useState(() => recognitionClass() !== null);
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<VoiceProblem | null>(null);
  const current = useRef<Recognition | null>(null);
  const onTextRef = useRef(onText);
  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  useEffect(() => () => current.current?.abort(), []);

  const start = useCallback(() => {
    const Cls = recognitionClass();
    if (!Cls || current.current) return;
    const rec = new Cls();
    rec.lang = 'en-IN';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      let text = '';
      let final = false;
      for (let i = 0; i < e.results.length; i++) {
        text += e.results[i][0].transcript;
        if (e.results[i].isFinal) final = true;
      }
      onTextRef.current(text.trim(), final);
    };
    rec.onerror = (e) => setProblem(voiceProblemOf(e.error));
    rec.onend = () => {
      current.current = null;
      setListening(false);
    };
    setProblem(null);
    try {
      rec.start();
      current.current = rec;
      setListening(true);
    } catch {
      setProblem('other');
    }
  }, []);

  const stop = useCallback(() => current.current?.stop(), []);

  return { supported, listening, problem, start, stop };
}
