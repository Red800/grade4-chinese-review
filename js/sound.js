// Web Audio API 轻量柔和音效（零外部音频依赖，兼容 iPad Safari）

import { isMuted, setMuted } from './storage.js';

let audioCtx = null;

function ensureContext() {
  if (isMuted()) return null;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(freq, duration = 0.12, type = 'sine', gainPeak = 0.08, delay = 0) {
  const ctx = ensureContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    // 静默降级
  }
}

export function playTap() {
  playTone(520, 0.06, 'sine', 0.05);
}

export function playSuccess() {
  playTone(523.25, 0.12, 'triangle', 0.08, 0);
  playTone(659.25, 0.14, 'triangle', 0.08, 0.09);
  playTone(783.99, 0.22, 'triangle', 0.08, 0.18);
}

export function playHint() {
  playTone(360, 0.11, 'sine', 0.06, 0);
  playTone(310, 0.14, 'sine', 0.06, 0.09);
}

export function playBadge() {
  playTone(523.25, 0.14, 'triangle', 0.09, 0);
  playTone(659.25, 0.14, 'triangle', 0.09, 0.1);
  playTone(783.99, 0.16, 'triangle', 0.09, 0.2);
  playTone(1046.5, 0.36, 'triangle', 0.1, 0.31);
}

export function toggleMute() {
  const next = !isMuted();
  setMuted(next);
  if (!next) {
    playTap();
  }
  return next;
}

export { isMuted };
