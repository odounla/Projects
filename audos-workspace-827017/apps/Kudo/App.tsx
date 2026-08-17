/**
 * Kudo — the routine engine for kids (ages 3–9).
 *
 * Child-facing task board: pick a routine block (Morning / After School /
 * Bedtime…), tap each step's icon as it's done in real life, get a warm
 * celebration and +1 star point. At a secret random threshold (30–60 points,
 * generated server-side) a full-screen gift reveal fires with one of the
 * parent-loaded rewards.
 *
 * Visual language: kid-GAME, not productivity app. Illustrated storybook-sky
 * background, routine blocks styled as colorful adventure-zone portal cards,
 * steps as chunky round collectible badges that "stamp" gold when tapped, and
 * a gold star-collector score pill. Child-facing text uses the rounded
 * Fredoka font. All data flow is unchanged: writes go through the
 * `kudo-actions` server hook; reads use shared WorkspaceDB queries.
 *
 * First run: a genuinely fresh family (no routine blocks AND no cycle state
 * yet) gets the starter routines (Morning Routine / After School / Bedtime)
 * seeded automatically via the server hook, so the first open is never a
 * blank board. Returning families are never re-seeded.
 *
 * Grown-Ups area (behind a simple math gate) manages blocks, steps, gifts and
 * the daily reset — see ParentPanel.tsx.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Lock } from 'lucide-react';
import { CelebrationPopup, GiftReveal } from './Celebrations';
import ParentPanel from './ParentPanel';
import {
  CELEBRATION_MESSAGES,
  ensureAgentSetupOnce,
  kudoAction,
  todayStr,
  useKudoTable,
  type KudoBlock,
  type KudoCompletion,
  type KudoGift,
  type KudoState,
  type KudoStep,
} from './kudoStore';

interface Celebration {
  icon: string;
  stepName: string;
  message: string;
}

/** Illustrated storybook game-world backdrop (generated brand asset). */
const BG_WORLD =
  'https://storage.googleapis.com/audos-images/generated-images/agent/workspace-827017/img-1786583378902-6nmx2h.png';

/**
 * Rotating "adventure zone" palettes for routine portal cards. Decorative
 * variations of the brand palette (coral / teal / sky-blue / pink / green).
 */
const ZONE_THEMES = [
  { grad: 'linear-gradient(160deg,#ffc94d 0%,#ff8a3d 60%,#ff6b4a 100%)', shadow: '#c8531f', deep: '#a53c12', ring: '#ffcf99', soft: '#ffedd6', shadowSoft: '#e8b98a' },
  { grad: 'linear-gradient(160deg,#53e6c4 0%,#00d4aa 60%,#009fc2 100%)', shadow: '#008d7a', deep: '#006e5f', ring: '#9df0dd', soft: '#dcfbf3', shadowSoft: '#8ad6c6' },
  { grad: 'linear-gradient(160deg,#94a8ff 0%,#6d7cf5 60%,#5a55d6 100%)', shadow: '#4741ad', deep: '#3d3894', ring: '#c3ccff', soft: '#e8ebff', shadowSoft: '#a9b1e8' },
  { grad: 'linear-gradient(160deg,#ffa1c5 0%,#ff6f9f 60%,#ef4e86 100%)', shadow: '#c43a6b', deep: '#a52d59', ring: '#ffc3d9', soft: '#ffe6f0', shadowSoft: '#e8a5bf' },
  { grad: 'linear-gradient(160deg,#9fe873 0%,#5ecf4a 60%,#31b25c 100%)', shadow: '#238a45', deep: '#1c703a', ring: '#c0efa5', soft: '#e7fbd9', shadowSoft: '#a5d98a' },
];

const zoneTheme = (index: number) => ZONE_THEMES[((index % ZONE_THEMES.length) + ZONE_THEMES.length) % ZONE_THEMES.length];

const KID_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&display=swap');
.kudo-kid, .kudo-kid button, .kudo-kid input, .kudo-kid h1, .kudo-kid h2 {
  font-family: 'Fredoka', 'Poppins', system-ui, -apple-system, sans-serif;
}
@keyframes kudo-shake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-6px) rotate(-2deg); }
  75% { transform: translateX(6px) rotate(2deg); }
}
@keyframes kudo-stamp {
  0% { transform: scale(0) rotate(-25deg); opacity: 0; }
  60% { transform: scale(1.3) rotate(8deg); opacity: 1; }
  100% { transform: scale(1) rotate(0deg); opacity: 1; }
}
@keyframes kudo-sparkle {
  0% { opacity: 0; transform: scale(0.3) rotate(0deg); }
  35% { opacity: 1; }
  100% { opacity: 0; transform: scale(1.5) rotate(45deg); }
}
@keyframes kudo-score-pop {
  0% { transform: scale(1); }
  40% { transform: scale(1.5) rotate(8deg); }
  100% { transform: scale(1); }
}
@keyframes kudo-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-5px); }
}
@keyframes kudo-badge-pop {
  0% { transform: scale(1); }
  45% { transform: scale(1.18); }
  100% { transform: scale(1); }
}
`;

/** Game-score star collector — watch the gold number grow. */
function StarScore({ points }: { points: number }) {
  return (
    <div
      className="flex items-center gap-1.5 rounded-full px-4 py-2"
      style={{
        background: 'linear-gradient(180deg,#ffe27a 0%,#ffc233 60%,#ffab1a 100%)',
        border: '3px solid #ffffff',
        boxShadow: '0 4px 0 rgba(176,108,0,0.45), 0 8px 18px rgba(0,0,0,0.18)',
      }}
      data-testid="points-tracker"
    >
      <span className="text-xl leading-none" style={{ animation: 'kudo-float 2.2s ease-in-out infinite' }}>⭐</span>
      <span
        key={points}
        className="text-xl font-bold leading-none text-[#6b3d00]"
        style={{ animation: 'kudo-score-pop 450ms ease-out' }}
      >
        {points}
      </span>
      <span className="text-[10px] font-semibold uppercase tracking-wide text-[#8a5400]">stars</span>
    </div>
  );
}

function ParentGate({
  onPass,
  onCancel,
}: {
  onPass: () => void;
  onCancel: () => void;
}) {
  const [a] = useState(() => 3 + Math.floor(Math.random() * 6));
  const [b] = useState(() => 4 + Math.floor(Math.random() * 6));
  const [answer, setAnswer] = useState('');
  const [wrong, setWrong] = useState(false);

  const check = () => {
    if (parseInt(answer, 10) === a * b) {
      onPass();
    } else {
      setWrong(true);
      setAnswer('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9000] flex items-center justify-center p-6"
      style={{ background: 'color-mix(in srgb, var(--space-text-primary) 40%, transparent)' }}
      onClick={onCancel}
    >
      <div
        className="w-full max-w-xs rounded-3xl bg-[var(--space-surface-card)] p-6 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--space-surface-accent-soft)]">
          <Lock className="h-6 w-6 text-[var(--space-text-brand)]" />
        </div>
        <p className="text-sm font-bold text-[var(--space-text-primary)]">Grown-ups only!</p>
        <p className="mt-1 text-xs text-[var(--space-text-secondary)]">
          What is {a} × {b}?
        </p>
        <input
          type="number"
          inputMode="numeric"
          autoFocus
          value={answer}
          onChange={(e) => {
            setAnswer(e.target.value);
            setWrong(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') check();
          }}
          className="mt-3 w-full rounded-xl border border-[var(--space-border-strong)] bg-[var(--space-surface-card)] px-4 py-3 text-center text-xl font-bold focus:outline-none"
          data-testid="input-parent-gate"
        />
        {wrong && <p className="mt-2 text-xs font-semibold text-[var(--space-semantic-danger)]">Not quite — try again!</p>}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl border border-[var(--space-border-default)] px-4 py-2.5 text-sm font-semibold text-[var(--space-text-secondary)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={check}
            className="flex-1 rounded-xl bg-[var(--space-brand-primary-600)] px-4 py-2.5 text-sm font-bold text-[var(--space-text-on-primary)]"
            data-testid="button-parent-gate-go"
          >
            Enter
          </button>
        </div>
      </div>
    </div>
  );
}

export default function KudoApp() {
  const today = todayStr();

  const { data: blocks, loading: blocksLoading, error: blocksError, refresh: refreshBlocks } =
    useKudoTable<KudoBlock>('kudo_blocks', { shared: true, limit: 100 });
  const { data: steps, refresh: refreshSteps } = useKudoTable<KudoStep>('kudo_steps', {
    shared: true,
    limit: 500,
  });
  const { data: gifts, refresh: refreshGifts } = useKudoTable<KudoGift>('kudo_gifts', {
    shared: true,
    limit: 100,
  });
  const { data: stateRows, loading: stateLoading, refresh: refreshState } = useKudoTable<KudoState>('kudo_state', {
    shared: true,
    limit: 1,
    orderBy: { column: 'id', direction: 'asc' },
  });
  const { data: todayCompletions, refresh: refreshCompletions } = useKudoTable<KudoCompletion>(
    'kudo_completions',
    {
      shared: true,
      limit: 500,
      filters: [{ column: 'day', operator: 'eq', value: today }],
    },
  );

  const refreshAll = async () => {
    refreshBlocks();
    refreshSteps();
    refreshGifts();
    refreshState();
    refreshCompletions();
  };

  const state: KudoState | null = (stateRows && stateRows[0]) || null;
  const epoch = state ? state.epoch || 0 : 0;

  const [view, setView] = useState<'home' | 'block' | 'parent'>('home');
  const [selectedBlockId, setSelectedBlockId] = useState<number | null>(null);
  const [showGate, setShowGate] = useState(false);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const [localDone, setLocalDone] = useState<Set<number>>(() => new Set());
  const [pointsOverride, setPointsOverride] = useState<number | null>(null);
  const [localRevealText, setLocalRevealText] = useState<string | null>(null);
  const [suppressReveal, setSuppressReveal] = useState(false);
  const [dismissBusy, setDismissBusy] = useState(false);
  const [tapError, setTapError] = useState<string | null>(null);
  const [wiggleStepId, setWiggleStepId] = useState<number | null>(null);
  const tapInFlight = useRef(false);
  const [seedingDefaults, setSeedingDefaults] = useState(false);
  const seedTried = useRef(false);

  // Register Kudo Coach's hooks/tools quietly on load (idempotent; only
  // succeeds for an authenticated founder session — that's all it needs).
  useEffect(() => {
    void ensureAgentSetupOnce();
  }, []);

  // First-run bootstrap: pre-load the starter routines so a brand-new family
  // never sees a blank board. Only fires on a genuinely fresh state — no
  // routine blocks AND no cycle state row yet. Returning users (any existing
  // kudo_state) are left alone, and the server hook itself refuses to seed
  // when blocks already exist, so concurrent devices can't double-seed.
  useEffect(() => {
    if (seedTried.current) return;
    if (blocksLoading || stateLoading || blocksError) return;
    if ((blocks || []).length > 0) return;
    if ((stateRows || []).length > 0) return;
    seedTried.current = true;
    setSeedingDefaults(true);
    kudoAction('seed_defaults')
      .catch(() => {
        // Non-fatal: the Grown-Ups area still has the manual seed button.
      })
      .finally(() => {
        setSeedingDefaults(false);
        void refreshAll();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocksLoading, stateLoading, blocksError, blocks, stateRows]);

  // When fresh server state arrives, drop the optimistic points override.
  useEffect(() => {
    if (state) setPointsOverride(null);
    if (state && !state.reveal_pending && suppressReveal) setSuppressReveal(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state ? `${state.points}-${state.epoch}-${state.reveal_pending}` : 'none']);

  // A parent reset (epoch bump) flips every step back to not-done — clear the
  // optimistic local set so tiles don't stay checked.
  useEffect(() => {
    setLocalDone(new Set());
  }, [epoch]);

  const points = pointsOverride !== null ? pointsOverride : state ? state.points || 0 : 0;

  const sortedBlocks = useMemo(
    () => [...(blocks || [])].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || a.id - b.id),
    [blocks],
  );

  const stepsFor = (blockId: number) =>
    (steps || [])
      .filter((s) => s.block_id === blockId)
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || a.id - b.id);

  const doneStepIds = useMemo(() => {
    const ids = new Set<number>();
    for (const c of todayCompletions || []) {
      if ((c.epoch || 0) === epoch) ids.add(c.step_id);
    }
    for (const id of localDone) ids.add(id);
    return ids;
  }, [todayCompletions, epoch, localDone]);

  const selectedBlock = sortedBlocks.find((b) => b.id === selectedBlockId) || null;

  const handleTapStep = async (step: KudoStep) => {
    if (doneStepIds.has(step.id)) {
      setWiggleStepId(step.id);
      setTimeout(() => setWiggleStepId(null), 700);
      return;
    }
    if (tapInFlight.current) return;
    tapInFlight.current = true;

    // Optimistic: celebrate instantly, reconcile with the server underneath.
    setLocalDone((prev) => new Set(prev).add(step.id));
    setPointsOverride(points + 1);
    setCelebration({
      icon: step.icon || '⭐',
      stepName: step.name,
      message: CELEBRATION_MESSAGES[Math.floor(Math.random() * CELEBRATION_MESSAGES.length)],
    });
    setTapError(null);

    try {
      const result = await kudoAction<{ points: number; alreadyDone: boolean; reveal: { giftText: string } | null }>(
        'complete_step',
        { step_id: step.id, day: today },
      );
      setPointsOverride(result.points);
      if (result.reveal && result.reveal.giftText !== undefined) {
        setLocalRevealText(result.reveal.giftText || '');
      }
      void refreshAll();
    } catch (e: any) {
      // Roll back the optimistic UI so the child can try again.
      setLocalDone((prev) => {
        const next = new Set(prev);
        next.delete(step.id);
        return next;
      });
      setPointsOverride(null);
      setCelebration(null);
      setTapError(e && e.message ? e.message : 'That tap did not save — try again!');
    } finally {
      tapInFlight.current = false;
    }
  };

  const handleDismissReveal = async () => {
    if (dismissBusy) return;
    setDismissBusy(true);
    try {
      await kudoAction('dismiss_reveal');
      setLocalRevealText(null);
      setSuppressReveal(true);
      setPointsOverride(0);
      void refreshAll();
    } catch (e: any) {
      setTapError(e && e.message ? e.message : 'Could not reset — try again.');
    } finally {
      setDismissBusy(false);
    }
  };

  const revealText =
    (state && state.reveal_pending ? state.pending_gift_text || '' : null) ?? localRevealText;
  const showReveal = revealText !== null && !celebration && !suppressReveal;

  // ------------------------------------------------------------- parent view
  if (view === 'parent') {
    return (
      <>
        <ParentPanel
          blocks={sortedBlocks}
          steps={steps || []}
          gifts={gifts || []}
          state={state}
          todayCompletions={todayCompletions || []}
          refreshAll={refreshAll}
          onClose={() => setView('home')}
        />
        {showReveal && (
          <GiftReveal giftText={revealText || ''} busy={dismissBusy} onDismiss={handleDismissReveal} />
        )}
      </>
    );
  }

  // ------------------------------------------------------------- child views
  return (
    <div className="kudo-kid relative min-h-full w-full overflow-hidden pb-10">
      <style>{KID_CSS}</style>

      {/* Illustrated game-world backdrop */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `url(${BG_WORLD})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center bottom',
          backgroundRepeat: 'no-repeat',
          backgroundColor: '#aee1ff',
        }}
      />

      {/* Header — floating cloud bar */}
      <div className="sticky top-0 z-30 px-3 pb-1 pt-3">
        <div
          className="mx-auto flex max-w-2xl items-center justify-between gap-3 rounded-[1.75rem] px-4 py-2.5"
          style={{
            background: 'rgba(255,255,255,0.9)',
            backdropFilter: 'blur(10px)',
            border: '3px solid rgba(255,255,255,0.95)',
            boxShadow: '0 6px 18px rgba(30,60,120,0.2)',
          }}
        >
          {view === 'block' && selectedBlock ? (
            <button
              type="button"
              onClick={() => setView('home')}
              className="flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-[#33305e] transition-transform hover:scale-105 active:scale-95"
              style={{ background: '#fff', border: '3px solid #dfe6ff', boxShadow: '0 3px 0 #c3ccff' }}
              data-testid="button-back-home"
            >
              <ArrowLeft className="h-4 w-4" /> All routines
            </button>
          ) : (
            <div>
              <h1 className="text-xl font-semibold text-[#33305e]">My Routines</h1>
              <p className="text-xs font-medium text-[#6b6899]">Do it for real, then tap it! 🙌</p>
            </div>
          )}
          <div className="flex items-center gap-2">
            <StarScore points={points} />
            <button
              type="button"
              onClick={() => setShowGate(true)}
              className="flex items-center gap-1 rounded-full px-3 py-2 text-xs font-semibold text-[#6b6899] transition-colors hover:bg-white"
              style={{ background: 'rgba(255,255,255,0.75)', border: '2px solid #e3e7f5' }}
              title="Grown-Ups area"
              data-testid="button-grown-ups"
            >
              <Lock className="h-3.5 w-3.5" /> Grown-Ups
            </button>
          </div>
        </div>
        {tapError && (
          <div className="mx-auto mt-2 max-w-2xl rounded-2xl border-2 border-[#ffb3ab] bg-[#fff2f0] px-3 py-2 text-xs font-semibold text-[#c2372a] shadow-md">
            {tapError}
          </div>
        )}
      </div>

      <div className="relative mx-auto max-w-2xl px-4 pt-4">
        {blocksLoading || seedingDefaults ? (
          <div
            className="mx-auto flex max-w-sm flex-col items-center gap-3 rounded-[2rem] px-6 py-14"
            style={{ background: 'rgba(255,255,255,0.85)', boxShadow: '0 10px 24px rgba(30,60,120,0.18)' }}
          >
            <span className="text-4xl" style={{ animation: 'kudo-float 1.4s ease-in-out infinite' }}>⭐</span>
            <p className="text-sm font-semibold text-[#6b6899]">
              {seedingDefaults ? 'Setting up your starter routines…' : 'Getting your routines…'}
            </p>
          </div>
        ) : blocksError ? (
          <div
            className="mx-auto max-w-sm rounded-[2rem] px-6 py-12 text-center"
            style={{ background: 'rgba(255,255,255,0.9)', boxShadow: '0 10px 24px rgba(30,60,120,0.18)' }}
          >
            <p className="text-sm font-semibold text-[#c2372a]">Couldn't load routines: {blocksError.message}</p>
            <button
              type="button"
              onClick={() => void refreshAll()}
              className="mt-4 rounded-full px-6 py-2.5 text-sm font-semibold text-[#33305e]"
              style={{ background: '#fff', border: '3px solid #dfe6ff', boxShadow: '0 3px 0 #c3ccff' }}
            >
              Try again
            </button>
          </div>
        ) : sortedBlocks.length === 0 ? (
          /* Friendly empty state — nothing set up yet */
          <div
            className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-[2rem] px-6 py-12 text-center"
            style={{ background: 'rgba(255,255,255,0.9)', boxShadow: '0 10px 24px rgba(30,60,120,0.18)' }}
          >
            <div
              className="flex h-24 w-24 items-center justify-center rounded-full text-5xl"
              style={{
                background: 'radial-gradient(circle at 35% 30%, #ffe98f 0%, #ffc233 85%)',
                border: '4px solid #fff',
                boxShadow: '0 6px 14px rgba(176,108,0,0.35)',
                animation: 'kudo-float 2.2s ease-in-out infinite',
              }}
            >
              🌟
            </div>
            <h2 className="text-xl font-semibold text-[#33305e]">
              Ask a grown-up to set up your routines!
            </h2>
            <p className="max-w-xs text-sm font-medium text-[#6b6899]">
              Soon this board will be full of things you can tap, celebrate, and earn stars for.
            </p>
            <button
              type="button"
              onClick={() => setShowGate(true)}
              className="mt-1 flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold text-white transition-transform hover:scale-105 active:scale-95"
              style={{
                background: 'linear-gradient(180deg,#ff8a3d,#ff6b4a)',
                border: '3px solid #fff',
                boxShadow: '0 4px 0 #c8531f, 0 8px 18px rgba(0,0,0,0.15)',
              }}
              data-testid="button-grown-ups-empty"
            >
              <Lock className="h-4 w-4" /> I'm a grown-up — set it up
            </button>
          </div>
        ) : view === 'block' && selectedBlock ? (
          /* -------------------------------------------------- step board */
          (() => {
            const blockSteps = stepsFor(selectedBlock.id);
            const doneCount = blockSteps.filter((s) => doneStepIds.has(s.id)).length;
            const allDone = blockSteps.length > 0 && doneCount === blockSteps.length;
            const blockIndex = sortedBlocks.findIndex((b) => b.id === selectedBlock.id);
            const theme = zoneTheme(blockIndex);
            return (
              <div>
                {/* Zone banner */}
                <div
                  className="mb-4 flex items-center gap-3 rounded-[1.75rem] p-4"
                  style={{
                    background: theme.grad,
                    border: '4px solid rgba(255,255,255,0.95)',
                    boxShadow: `0 6px 0 ${theme.shadow}, 0 12px 24px rgba(30,60,120,0.25)`,
                  }}
                >
                  <span
                    className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-4xl"
                    style={{
                      background: 'radial-gradient(circle at 35% 30%, #ffffff 0%, #fff4e0 80%)',
                      border: '3px solid rgba(255,255,255,0.9)',
                      boxShadow: 'inset 0 -3px 6px rgba(0,0,0,0.08)',
                      animation: 'kudo-float 2.6s ease-in-out infinite',
                    }}
                  >
                    {selectedBlock.emoji || '⭐'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-2xl font-semibold text-white" style={{ textShadow: '0 2px 3px rgba(0,0,0,0.25)' }}>
                      {selectedBlock.name}
                    </h2>
                    <span
                      className="mt-1 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold"
                      style={{ color: theme.deep }}
                    >
                      ⭐ {doneCount} of {blockSteps.length} done today
                    </span>
                  </div>
                </div>

                {/* Star progress track */}
                <div
                  className="mb-5 rounded-full p-1"
                  style={{ background: 'rgba(255,255,255,0.8)', boxShadow: 'inset 0 2px 4px rgba(30,60,120,0.18)' }}
                >
                  <div
                    className="h-4 rounded-full transition-all duration-500"
                    style={{
                      width: blockSteps.length ? `${Math.max((doneCount / blockSteps.length) * 100, doneCount > 0 ? 8 : 0)}%` : '0%',
                      background: 'linear-gradient(90deg,#ffd166,#ffab1a)',
                      boxShadow: '0 2px 4px rgba(176,108,0,0.35)',
                    }}
                  />
                </div>

                {allDone && (
                  <div
                    className="mb-4 flex items-center justify-center gap-2 rounded-[1.5rem] px-4 py-3"
                    style={{
                      background: 'rgba(255,255,255,0.92)',
                      border: '3px solid #ffc233',
                      boxShadow: '0 4px 0 #d99a12, 0 10px 18px rgba(30,60,120,0.15)',
                    }}
                  >
                    <span className="text-xl" style={{ animation: 'kudo-float 1.6s ease-in-out infinite' }}>🎉</span>
                    <span className="text-sm font-semibold text-[#8a5400]">
                      Whole routine done — amazing! Your stars keep adding up ⭐
                    </span>
                  </div>
                )}

                {blockSteps.length === 0 ? (
                  <p
                    className="mx-auto max-w-sm rounded-[1.5rem] bg-white/85 px-5 py-8 text-center text-sm font-semibold text-[#6b6899] shadow-md"
                  >
                    No steps here yet — ask a grown-up to add some!
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {blockSteps.map((step) => {
                      const done = doneStepIds.has(step.id);
                      return (
                        <button
                          key={step.id}
                          type="button"
                          onClick={() => void handleTapStep(step)}
                          className="relative flex flex-col items-center gap-2 rounded-[1.75rem] p-4 pt-5 text-center transition-all duration-200 hover:-translate-y-1 active:scale-95"
                          style={{
                            ...(done
                              ? {
                                  background: 'linear-gradient(180deg,#fff9e3 0%,#ffefbd 100%)',
                                  border: '4px solid #ffc233',
                                  boxShadow: '0 5px 0 #d99a12, 0 10px 18px rgba(30,60,120,0.15)',
                                }
                              : {
                                  background: 'rgba(255,255,255,0.94)',
                                  border: `4px solid ${theme.ring}`,
                                  boxShadow: `0 5px 0 ${theme.shadowSoft}, 0 10px 18px rgba(30,60,120,0.15)`,
                                }),
                            ...(wiggleStepId === step.id ? { animation: 'kudo-shake 350ms ease-in-out 2' } : {}),
                          }}
                          data-testid={`button-step-${step.id}`}
                        >
                          {done && (
                            <>
                              <span
                                className="absolute -right-1.5 -top-1.5 flex h-9 w-9 items-center justify-center rounded-full text-base font-black text-white"
                                style={{
                                  background: 'linear-gradient(180deg,#4ecb52,#2aa845)',
                                  border: '3px solid #fff',
                                  boxShadow: '0 3px 6px rgba(0,0,0,0.25)',
                                  animation: 'kudo-stamp 450ms cubic-bezier(0.22, 1.4, 0.36, 1) both',
                                }}
                              >
                                ✓
                              </span>
                              <span className="pointer-events-none absolute left-1.5 top-2 text-lg" style={{ animation: 'kudo-sparkle 1.6s ease-out infinite' }}>✨</span>
                              <span className="pointer-events-none absolute bottom-9 right-2 text-sm" style={{ animation: 'kudo-sparkle 1.6s ease-out 0.55s infinite' }}>✨</span>
                            </>
                          )}
                          <span
                            className="flex h-20 w-20 items-center justify-center rounded-full text-5xl"
                            style={
                              done
                                ? {
                                    background: 'radial-gradient(circle at 35% 30%, #ffe98f 0%, #ffc233 85%)',
                                    border: '4px solid #fff',
                                    boxShadow: '0 4px 10px rgba(176,108,0,0.35), inset 0 -4px 8px rgba(176,108,0,0.25)',
                                    animation: 'kudo-badge-pop 450ms ease-out',
                                  }
                                : {
                                    background: `radial-gradient(circle at 35% 30%, #ffffff 0%, ${theme.soft} 90%)`,
                                    border: `4px solid ${theme.ring}`,
                                    boxShadow: 'inset 0 -4px 8px rgba(30,60,120,0.08)',
                                  }
                            }
                          >
                            {step.icon || '⭐'}
                          </span>
                          <span className="text-sm font-semibold leading-tight text-[#33305e]">{step.name}</span>
                          <span
                            className="rounded-full px-2.5 py-0.5 text-[10px] font-bold"
                            style={
                              done
                                ? { background: '#ffc233', color: '#6b3d00' }
                                : { background: theme.soft, color: theme.deep }
                            }
                          >
                            {done ? '⭐ Done today!' : 'Tap when done!'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()
        ) : (
          /* -------------------------------------------------- block picker (home) */
          <div>
            <p
              className="mb-4 text-center text-base font-semibold text-white"
              style={{ textShadow: '0 2px 6px rgba(30,60,120,0.5)' }}
            >
              Pick your adventure — which routine are you on?
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {sortedBlocks.map((block, blockIndex) => {
                const blockSteps = stepsFor(block.id);
                const doneCount = blockSteps.filter((s) => doneStepIds.has(s.id)).length;
                const allDone = blockSteps.length > 0 && doneCount === blockSteps.length;
                const theme = zoneTheme(blockIndex);
                return (
                  <button
                    key={block.id}
                    type="button"
                    onClick={() => {
                      setSelectedBlockId(block.id);
                      setView('block');
                    }}
                    className="group relative flex items-center gap-4 rounded-[1.75rem] p-4 text-left transition-all duration-200 hover:-translate-y-1.5 hover:scale-[1.02] active:scale-[0.97]"
                    style={{
                      background: theme.grad,
                      border: '4px solid rgba(255,255,255,0.95)',
                      boxShadow: `0 6px 0 ${theme.shadow}, 0 12px 24px rgba(30,60,120,0.25)`,
                    }}
                    data-testid={`button-block-${block.id}`}
                  >
                    <span
                      className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-4xl transition-transform group-hover:scale-110"
                      style={{
                        background: 'radial-gradient(circle at 35% 30%, #ffffff 0%, #fff4e0 80%)',
                        border: '3px solid rgba(255,255,255,0.9)',
                        boxShadow: 'inset 0 -3px 6px rgba(0,0,0,0.08)',
                        animation: 'kudo-float 2.6s ease-in-out infinite',
                      }}
                    >
                      {block.emoji || '⭐'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className="block text-xl font-semibold text-white"
                        style={{ textShadow: '0 2px 3px rgba(0,0,0,0.25)' }}
                      >
                        {block.name}
                      </span>
                      <span
                        className="mt-1 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold"
                        style={{ color: theme.deep }}
                      >
                        {allDone
                          ? '🎉 All done today!'
                          : `⭐ ${doneCount} of ${blockSteps.length} done · ${Math.max(blockSteps.length - doneCount, 0)} to go`}
                      </span>
                    </span>
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-lg transition-transform group-hover:translate-x-1"
                      style={{ color: theme.deep, boxShadow: '0 3px 0 rgba(0,0,0,0.15)' }}
                    >
                      ▶
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mx-auto mt-6 w-fit rounded-full bg-white/90 px-5 py-2 text-center text-xs font-semibold text-[#6b6899] shadow-md">
              Every step you finish = 1 ⭐ · keep going for a surprise… 🤫
            </p>
          </div>
        )}
      </div>

      {/* Overlays */}
      {showGate && (
        <ParentGate
          onPass={() => {
            setShowGate(false);
            setView('parent');
          }}
          onCancel={() => setShowGate(false)}
        />
      )}
      {celebration && (
        <CelebrationPopup
          icon={celebration.icon}
          stepName={celebration.stepName}
          message={celebration.message}
          onDone={() => setCelebration(null)}
        />
      )}
      {showReveal && (
        <GiftReveal giftText={revealText || ''} busy={dismissBusy} onDismiss={handleDismissReveal} />
      )}
    </div>
  );
}
