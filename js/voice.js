// Vietnamese voice navigation prompts (Web Speech API) + soft Web Audio turn chimes

class VoiceGuide {
  constructor() {
    this.enabled = true;
    this.audioCtx = null;
    this.vnVoice = null;
    this.lastSpokenKey = '';
    this.initVoices();
  }

  initVoices() {
    if (!('speechSynthesis' in window)) return;
    const pick = () => {
      const voices = window.speechSynthesis.getVoices() || [];
      this.vnVoice =
        voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('vi')) ||
        voices.find((v) => v.name && v.name.toLowerCase().includes('vietnam')) ||
        null;
    };
    pick();
    window.speechSynthesis.onvoiceschanged = pick;
  }

  unlockAudio() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx && !this.audioCtx) {
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }
    } catch {
      // Ignore
    }
  }

  playChime(type = 'turn') {
    if (!this.enabled) return;
    try {
      this.unlockAudio();
      if (!this.audioCtx) return;
      const now = this.audioCtx.currentTime;
      const freqs = type === 'arrive' ? [523.25, 659.25, 783.99] : type === 'warn' ? [587.33, 440] : [523.25, 659.25];
      freqs.forEach((f, i) => {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + i * 0.09);
        gain.gain.setValueAtTime(0.0001, now + i * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.09, now + i * 0.09 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.09 + 0.24);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start(now + i * 0.09);
        osc.stop(now + i * 0.09 + 0.26);
      });
    } catch {
      // Ignore audio errors
    }
  }

  speak(text, { dedupeKey = '', chime = false, chimeType = 'turn', interrupt = false } = {}) {
    if (!this.enabled || !text) return;
    if (dedupeKey && dedupeKey === this.lastSpokenKey) return;
    if (dedupeKey) this.lastSpokenKey = dedupeKey;

    if (chime) this.playChime(chimeType);

    if (typeof window !== 'undefined' && window.ReactNativeWebView) {
      try {
        window.ReactNativeWebView.postMessage(
          JSON.stringify({ type: 'SPEAK', text, interrupt: Boolean(interrupt) })
        );
      } catch {
        // Ignore bridge errors
      }
      return;
    }

    if (!('speechSynthesis' in window)) return;
    try {
      if (interrupt) {
        window.speechSynthesis.cancel();
      }
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'vi-VN';
      if (this.vnVoice) utter.voice = this.vnVoice;
      utter.rate = 1.04;
      utter.pitch = 1.0;
      utter.volume = 1.0;
      const delay = chime ? 240 : 0;
      setTimeout(() => {
        window.speechSynthesis.speak(utter);
      }, delay);
    } catch {
      // Ignore speech failure on restricted devices
    }
  }

  reset() {
    this.lastSpokenKey = '';
    if (typeof window !== 'undefined' && window.ReactNativeWebView) {
      try {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'STOP_SPEAK' }));
      } catch {
        // Ignore
      }
    }
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
}

export const voiceGuide = new VoiceGuide();
