import { useEffect, useState } from 'react';

/**
 * Reading answers aloud: off unless the person turns it on, and kept on this
 * device only (figures should not be read out in a shared room). Uses the
 * browser's own speech; nothing is sent anywhere by the app.
 */
const KEY = 'ecube.readAloud.v1';

function stored(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

export function useReadAloud() {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [enabled, setEnabledState] = useState(stored);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => () => (supported ? window.speechSynthesis.cancel() : undefined), [supported]);

  return {
    supported,
    enabled,
    speaking,
    setEnabled(on: boolean) {
      try {
        if (on) localStorage.setItem(KEY, 'on');
        else localStorage.removeItem(KEY);
      } catch {
        // Private mode: the switch lasts for this page only.
      }
      setEnabledState(on);
      if (!on && supported) window.speechSynthesis.cancel();
    },
    speak(text: string) {
      if (!supported || !enabled) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-IN';
      u.onend = () => setSpeaking(false);
      u.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(u);
    },
    stop() {
      if (supported) window.speechSynthesis.cancel();
      setSpeaking(false);
    },
  };
}
