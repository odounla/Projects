/**
 * Kudo celebration overlays — the per-step celebration popup and the
 * full-screen random-threshold gift reveal. Kid-game styling: rounded Fredoka
 * type, spinning starburst rays, gold badge fills, and an illustrated
 * fireworks night-sky backdrop for the reveal. Logic unchanged — warm,
 * animated, ages 3–9.
 */
import { useEffect, useRef } from 'react';
import confetti from 'https://esm.sh/canvas-confetti@1.9.3';

/** Illustrated fireworks night-sky backdrop (generated brand asset). */
const BG_CELEBRATION =
  'https://storage.googleapis.com/audos-images/generated-images/agent/workspace-827017/img-1786583433716-mlsvt0.png';

const KEYFRAMES = `
@import url('https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&display=swap');
.kudo-fun, .kudo-fun button { font-family: 'Fredoka', 'Poppins', system-ui, -apple-system, sans-serif; }
@keyframes kudo-pop {
  0% { transform: scale(0.3) rotate(-6deg); opacity: 0; }
  60% { transform: scale(1.08) rotate(2deg); opacity: 1; }
  100% { transform: scale(1) rotate(0deg); opacity: 1; }
}
@keyframes kudo-bounce-big {
  0%, 100% { transform: translateY(0) scale(1); }
  50% { transform: translateY(-14px) scale(1.08); }
}
@keyframes kudo-wiggle {
  0%, 100% { transform: rotate(-6deg); }
  50% { transform: rotate(6deg); }
}
@keyframes kudo-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes kudo-rise {
  from { transform: translateY(24px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}
@keyframes kudo-spin-slow {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes kudo-twinkle {
  0%, 100% { opacity: 0.3; transform: scale(0.8); }
  50% { opacity: 1; transform: scale(1.2); }
}
`;

function fireBurst() {
  try {
    confetti({
      particleCount: 90,
      spread: 75,
      startVelocity: 42,
      origin: { x: 0.5, y: 0.6 },
      colors: ['#ff6b4a', '#00d4aa', '#0095ff', '#ffd166', '#ff8fab'],
      zIndex: 10050,
    });
  } catch {
    // Confetti is decoration — never let it break a tap.
  }
}

export function CelebrationPopup({
  icon,
  stepName,
  message,
  onDone,
}: {
  icon: string;
  stepName: string;
  message: string;
  onDone: () => void;
}) {
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    fireBurst();
    const t = setTimeout(() => doneRef.current(), 1900);
    return () => clearTimeout(t);
  }, []);

  return (
    <div
      className="kudo-fun fixed inset-0 z-[10000] flex items-center justify-center p-6"
      style={{ background: 'rgba(45, 40, 90, 0.45)', animation: 'kudo-fade-in 150ms ease-out' }}
      onClick={() => doneRef.current()}
      data-testid="celebration-popup"
    >
      <style>{KEYFRAMES}</style>
      <div
        className="relative w-full max-w-sm rounded-[2rem] px-8 py-10 text-center"
        style={{
          background: 'linear-gradient(180deg,#ffffff 0%,#fff7e6 100%)',
          border: '5px solid #ffd166',
          boxShadow: '0 8px 0 #d99a12, 0 20px 45px rgba(0,0,0,0.3)',
          animation: 'kudo-pop 420ms cubic-bezier(0.22, 1.4, 0.36, 1) both',
        }}
      >
        {/* Spinning starburst rays behind the icon badge */}
        <div className="relative mx-auto h-32 w-32">
          <div
            className="absolute inset-[-14px] rounded-full"
            style={{
              background:
                'repeating-conic-gradient(from 0deg, rgba(255,209,102,0.55) 0deg 15deg, transparent 15deg 30deg)',
              animation: 'kudo-spin-slow 9s linear infinite',
            }}
          />
          <div
            className="absolute inset-1 flex items-center justify-center rounded-full text-6xl"
            style={{
              background: 'radial-gradient(circle at 35% 30%, #ffe98f 0%, #ffc233 85%)',
              border: '5px solid #fff',
              boxShadow: '0 6px 14px rgba(176,108,0,0.4)',
              animation: 'kudo-bounce-big 900ms ease-in-out infinite',
            }}
          >
            {icon || '⭐'}
          </div>
          <span className="absolute -left-3 top-0 text-2xl" style={{ animation: 'kudo-twinkle 1.2s ease-in-out infinite' }}>✨</span>
          <span className="absolute -right-2 bottom-1 text-xl" style={{ animation: 'kudo-twinkle 1.2s ease-in-out 0.4s infinite' }}>✨</span>
        </div>
        <p className="mt-5 text-2xl font-semibold text-[#33305e]">{message}</p>
        <p className="mt-2 text-sm font-medium text-[#6b6899]">{stepName}</p>
        <div
          className="mt-5 inline-flex items-center gap-2 rounded-full px-5 py-2"
          style={{
            background: 'linear-gradient(180deg,#ffe27a 0%,#ffc233 100%)',
            border: '3px solid #fff',
            boxShadow: '0 3px 0 rgba(176,108,0,0.4)',
          }}
        >
          <span className="text-xl" style={{ animation: 'kudo-wiggle 700ms ease-in-out infinite' }}>⭐</span>
          <span className="text-lg font-bold text-[#6b3d00]">+1 star!</span>
        </div>
      </div>
    </div>
  );
}

export function GiftReveal({
  giftText,
  busy,
  onDismiss,
}: {
  giftText: string;
  busy: boolean;
  onDismiss: () => void;
}) {
  useEffect(() => {
    fireBurst();
    const interval = setInterval(() => {
      try {
        confetti({
          particleCount: 24,
          spread: 100,
          startVelocity: 34,
          origin: { x: Math.random(), y: 0 },
          colors: ['#ff6b4a', '#00d4aa', '#0095ff', '#ffd166', '#ff8fab'],
          zIndex: 10050,
        });
      } catch {
        // decorative only
      }
    }, 1400);
    return () => clearInterval(interval);
  }, []);

  return (
    <div
      className="kudo-fun fixed inset-0 z-[10010] flex items-center justify-center overflow-y-auto p-6"
      style={{
        backgroundImage: `url(${BG_CELEBRATION})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
        backgroundColor: '#4a3f9e',
        animation: 'kudo-fade-in 250ms ease-out',
      }}
      data-testid="gift-reveal"
    >
      <style>{KEYFRAMES}</style>
      <div className="w-full max-w-md text-center" style={{ animation: 'kudo-rise 450ms ease-out both' }}>
        <div className="relative mx-auto h-36 w-36">
          <div
            className="absolute inset-[-18px] rounded-full"
            style={{
              background:
                'repeating-conic-gradient(from 0deg, rgba(255,255,255,0.28) 0deg 15deg, transparent 15deg 30deg)',
              animation: 'kudo-spin-slow 10s linear infinite',
            }}
          />
          <div
            className="absolute inset-1 flex items-center justify-center rounded-full text-7xl"
            style={{
              background: 'radial-gradient(circle at 35% 30%, #ffffff 0%, #ffeec9 85%)',
              border: '5px solid #ffd166',
              boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
              animation: 'kudo-bounce-big 1100ms ease-in-out infinite',
            }}
          >
            🎁
          </div>
        </div>
        <p className="mt-6 text-lg font-semibold uppercase tracking-[0.3em] text-white/95" style={{ textShadow: '0 2px 6px rgba(0,0,0,0.4)' }}>
          Surprise!
        </p>
        <h1 className="mt-1 text-4xl font-semibold text-white" style={{ textShadow: '0 3px 8px rgba(0,0,0,0.45)' }}>
          You earned a gift!
        </h1>
        <div
          className="mx-auto mt-6 rounded-[2rem] px-8 py-8"
          style={{
            background: 'linear-gradient(180deg,#ffffff 0%,#fff7e6 100%)',
            border: '5px solid #ffd166',
            boxShadow: '0 8px 0 #b8860b, 0 24px 50px rgba(0,0,0,0.4)',
            animation: 'kudo-pop 500ms cubic-bezier(0.22, 1.4, 0.36, 1) 250ms both',
          }}
        >
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-[#8a5400]">You earned:</p>
          <p className="mt-3 text-3xl font-semibold leading-snug text-[#33305e]">{giftText || 'A special surprise!'}</p>
          <p className="mt-4 text-sm font-medium text-[#6b6899]">
            Go show a grown-up — they make it happen! 🎉
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onDismiss}
          className="mt-8 rounded-full px-8 py-4 text-base font-semibold text-[#33305e] transition-transform hover:scale-105 active:scale-95 disabled:opacity-60"
          style={{
            background: 'linear-gradient(180deg,#ffffff 0%,#ffefc9 100%)',
            border: '4px solid #ffd166',
            boxShadow: '0 5px 0 #b8860b, 0 14px 28px rgba(0,0,0,0.35)',
          }}
          data-testid="button-dismiss-reveal"
        >
          {busy ? 'Starting a new round…' : "Grown-up: I saw it! Start a new round ✓"}
        </button>
        <p className="mt-3 text-xs font-medium text-white/90" style={{ textShadow: '0 1px 4px rgba(0,0,0,0.4)' }}>
          This resets the stars and secretly picks a brand-new surprise target.
        </p>
      </div>
    </div>
  );
}
