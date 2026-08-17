/**
 * Kudo — Grown-Ups area. Parents manage routine blocks, steps (with a curated
 * kid-friendly emoji picker), gift options, and the daily reset. Also surfaces
 * the Kudo Coach agent-tool registration status.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  Gift,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  BLOCK_EMOJIS,
  KID_EMOJIS,
  ensureAgentSetup,
  ensureAgentSetupOnce,
  kudoAction,
  todayStr,
  type AgentSetupStatus,
  type KudoBlock,
  type KudoCompletion,
  type KudoGift,
  type KudoState,
  type KudoStep,
} from './kudoStore';

function EmojiPicker({
  value,
  choices,
  onChange,
  label,
}: {
  value: string;
  choices: string[];
  onChange: (emoji: string) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        title={label}
        onClick={() => setOpen((v) => !v)}
        className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--space-border-default)] bg-[var(--space-surface-card)] text-xl transition-colors hover:bg-[var(--space-surface-accent-soft)]"
        data-testid="button-emoji-picker"
      >
        {value || '⭐'}
      </button>
      {open && (
        <div className="absolute left-0 top-12 z-40 grid w-64 grid-cols-8 gap-1 rounded-2xl border border-[var(--space-border-default)] bg-[var(--space-surface-card)] p-2 shadow-xl">
          {choices.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onChange(emoji);
                setOpen(false);
              }}
              className={`flex h-7 w-7 items-center justify-center rounded-lg text-lg transition-colors hover:bg-[var(--space-surface-accent-soft)] ${
                emoji === value ? 'bg-[var(--space-surface-accent-soft)]' : ''
              }`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SectionCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-[var(--space-border-default)] bg-[var(--space-surface-card)] p-4 shadow-sm">
      {children}
    </div>
  );
}

export default function ParentPanel({
  blocks,
  steps,
  gifts,
  state,
  todayCompletions,
  refreshAll,
  onClose,
}: {
  blocks: KudoBlock[];
  steps: KudoStep[];
  gifts: KudoGift[];
  state: KudoState | null;
  todayCompletions: KudoCompletion[];
  refreshAll: () => Promise<void> | void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [setupStatus, setSetupStatus] = useState<AgentSetupStatus | null>(null);
  const [setupRunning, setSetupRunning] = useState(true);
  const [expandedBlockId, setExpandedBlockId] = useState<number | null>(null);

  const [newBlockName, setNewBlockName] = useState('');
  const [newBlockEmoji, setNewBlockEmoji] = useState('⭐');
  const [newStepName, setNewStepName] = useState('');
  const [newStepIcon, setNewStepIcon] = useState('⭐');
  const [newGiftText, setNewGiftText] = useState('');
  const [showThreshold, setShowThreshold] = useState(false);
  const [showEarned, setShowEarned] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSetupRunning(true);
    ensureAgentSetupOnce().then((status) => {
      if (cancelled) return;
      setSetupStatus(status);
      setSetupRunning(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const retrySetup = async () => {
    setSetupRunning(true);
    const status = await ensureAgentSetup();
    setSetupStatus(status);
    setSetupRunning(false);
  };

  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
      await refreshAll();
    } catch (e: any) {
      setError(e && e.message ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const sortedBlocks = useMemo(
    () => [...blocks].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || a.id - b.id),
    [blocks],
  );
  const stepsFor = (blockId: number) =>
    steps
      .filter((s) => s.block_id === blockId)
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || a.id - b.id);

  const activeGifts = gifts.filter((g) => g.status === 'active');
  const earnedGifts = gifts
    .filter((g) => g.status === 'earned')
    .sort((a, b) => String(b.earned_at || '').localeCompare(String(a.earned_at || '')));

  const doneToday = todayCompletions.filter((c) => c.epoch === (state?.epoch || 0));

  return (
    <div className="min-h-full w-full pb-10">
      {/* Header */}
      <div className="sticky top-0 z-30 border-b border-[var(--space-border-default)] bg-[var(--space-surface-panel)] px-5 py-3">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-full border border-[var(--space-border-default)] bg-[var(--space-surface-card)] px-4 py-2 text-sm font-semibold text-[var(--space-text-primary)] transition-colors hover:bg-[var(--space-surface-accent-soft)]"
            data-testid="button-back-to-kid-board"
          >
            <ArrowLeft className="h-4 w-4" /> Back to kid board
          </button>
          <div className="text-right">
            <p className="text-sm font-bold text-[var(--space-text-primary)]">Grown-Ups area</p>
            <p className="text-xs text-[var(--space-text-muted)]">Set up routines, steps & gifts</p>
          </div>
        </div>
        {error && (
          <div className="mt-2 rounded-xl border border-[color-mix(in_srgb,var(--space-semantic-danger)_40%,transparent)] bg-[color-mix(in_srgb,var(--space-semantic-danger)_10%,transparent)] px-3 py-2 text-xs font-medium text-[var(--space-semantic-danger)]">
            {error}
          </div>
        )}
      </div>

      <div className="mx-auto flex max-w-2xl flex-col gap-4 px-5 pt-4">
        {/* Cycle status */}
        <SectionCard>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--space-text-muted)]">This round</p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--space-text-primary)]">⭐ {state ? state.points : 0} points</p>
              <p className="mt-0.5 text-xs text-[var(--space-text-secondary)]">
                {doneToday.length} step{doneToday.length === 1 ? '' : 's'} completed today
              </p>
            </div>
            <div className="text-right">
              <button
                type="button"
                onClick={() => setShowThreshold((v) => !v)}
                className="rounded-full border border-[var(--space-border-default)] px-3 py-1.5 text-xs font-semibold text-[var(--space-text-secondary)] hover:bg-[var(--space-surface-muted)]"
                data-testid="button-peek-threshold"
              >
                {showThreshold
                  ? `Secret surprise target: ${state?.threshold ?? '—'} ⭐`
                  : '🤫 Peek at the secret surprise target'}
              </button>
              <p className="mt-1 text-[11px] text-[var(--space-text-muted)]">
                Picked at random (30–60). The kids never see it.
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--space-border-default)] pt-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Reset today's routines? All steps flip back to not-done so the kids can run them again. Star points are NOT affected.")) {
                  void run(() => kudoAction('reset_today'));
                }
              }}
              className="flex items-center gap-1.5 rounded-full bg-[var(--space-brand-primary-600)] px-4 py-2 text-sm font-semibold text-[var(--space-text-on-primary)] transition-transform hover:scale-[1.02] active:scale-95 disabled:opacity-50"
              data-testid="button-reset-today"
            >
              <RotateCcw className="h-4 w-4" /> Reset today's routines
            </button>
            <p className="text-[11px] text-[var(--space-text-muted)]">
              Steps reset each cycle — tap this each morning (auto-reset comes later).
            </p>
          </div>
        </SectionCard>

        {/* Routine blocks */}
        <SectionCard>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold uppercase tracking-wide text-[var(--space-text-secondary)]">Routines</h3>
            {sortedBlocks.length === 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => kudoAction('seed_defaults'))}
                className="flex items-center gap-1.5 rounded-full bg-[var(--space-brand-highlight-600)] px-4 py-2 text-sm font-semibold text-[var(--space-text-on-highlight)] transition-transform hover:scale-[1.02] active:scale-95 disabled:opacity-50"
                data-testid="button-seed-defaults"
              >
                <Wand2 className="h-4 w-4" /> Add starter routines
              </button>
            )}
          </div>

          {sortedBlocks.length === 0 && (
            <p className="mb-3 text-sm text-[var(--space-text-secondary)]">
              No routines yet. Add starter routines (Morning Routine, After School, Bedtime — pre-filled with kid-ready steps you can rename or delete), or create your own below.
            </p>
          )}

          <div className="space-y-2">
            {sortedBlocks.map((block, blockIdx) => {
              const blockSteps = stepsFor(block.id);
              const expanded = expandedBlockId === block.id;
              return (
                <div key={block.id} className="rounded-xl border border-[var(--space-border-default)] bg-[var(--space-surface-muted)]">
                  <div className="flex items-center gap-2 px-3 py-2.5">
                    <EmojiPicker
                      value={block.emoji}
                      choices={BLOCK_EMOJIS.concat(KID_EMOJIS)}
                      label="Change routine emoji"
                      onChange={(emoji) => void run(() => kudoAction('rename_block', { id: block.id, emoji }))}
                    />
                    <input
                      key={`${block.id}-${block.name}`}
                      type="text"
                      defaultValue={block.name}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v && v !== block.name) void run(() => kudoAction('rename_block', { id: block.id, name: v }));
                      }}
                      className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-sm font-bold text-[var(--space-text-primary)] focus:border-[var(--space-border-strong)] focus:bg-[var(--space-surface-card)] focus:outline-none"
                      data-testid={`input-block-name-${block.id}`}
                    />
                    <span className="hidden text-xs text-[var(--space-text-muted)] sm:block">
                      {blockSteps.length} step{blockSteps.length === 1 ? '' : 's'}
                    </span>
                    <button
                      type="button"
                      disabled={busy || blockIdx === 0}
                      onClick={() => void run(() => kudoAction('move_block', { id: block.id, direction: 'up' }))}
                      className="rounded-lg p-1.5 text-[var(--space-text-secondary)] hover:bg-[var(--space-surface-card)] disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy || blockIdx === sortedBlocks.length - 1}
                      onClick={() => void run(() => kudoAction('move_block', { id: block.id, direction: 'down' }))}
                      className="rounded-lg p-1.5 text-[var(--space-text-secondary)] hover:bg-[var(--space-surface-card)] disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm(`Delete the "${block.name}" routine and its steps? Earned star points are not affected.`)) {
                          void run(() => kudoAction('delete_block', { id: block.id }));
                        }
                      }}
                      className="rounded-lg p-1.5 text-[var(--space-text-muted)] hover:bg-[color-mix(in_srgb,var(--space-semantic-danger)_12%,transparent)] hover:text-[var(--space-semantic-danger)]"
                      title="Delete routine"
                      data-testid={`button-delete-block-${block.id}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedBlockId(expanded ? null : block.id);
                        setNewStepName('');
                        setNewStepIcon('⭐');
                      }}
                      className="rounded-lg p-1.5 text-[var(--space-text-secondary)] hover:bg-[var(--space-surface-card)]"
                      title={expanded ? 'Collapse' : 'Edit steps'}
                      data-testid={`button-expand-block-${block.id}`}
                    >
                      <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                    </button>
                  </div>

                  {expanded && (
                    <div className="border-t border-[var(--space-border-default)] px-3 py-3">
                      <div className="space-y-1.5">
                        {blockSteps.map((step, stepIdx) => (
                          <div key={step.id} className="flex items-center gap-2 rounded-lg bg-[var(--space-surface-card)] px-2 py-1.5">
                            <EmojiPicker
                              value={step.icon}
                              choices={KID_EMOJIS}
                              label="Change step emoji"
                              onChange={(emoji) => void run(() => kudoAction('update_step', { id: step.id, icon: emoji }))}
                            />
                            <input
                              key={`${step.id}-${step.name}`}
                              type="text"
                              defaultValue={step.name}
                              onBlur={(e) => {
                                const v = e.target.value.trim();
                                if (v && v !== step.name) void run(() => kudoAction('update_step', { id: step.id, name: v }));
                              }}
                              className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-[var(--space-text-primary)] focus:border-[var(--space-border-strong)] focus:outline-none"
                              data-testid={`input-step-name-${step.id}`}
                            />
                            <button
                              type="button"
                              disabled={busy || stepIdx === 0}
                              onClick={() => void run(() => kudoAction('move_step', { id: step.id, direction: 'up' }))}
                              className="rounded-lg p-1 text-[var(--space-text-secondary)] hover:bg-[var(--space-surface-muted)] disabled:opacity-30"
                              title="Move up"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy || stepIdx === blockSteps.length - 1}
                              onClick={() => void run(() => kudoAction('move_step', { id: step.id, direction: 'down' }))}
                              className="rounded-lg p-1 text-[var(--space-text-secondary)] hover:bg-[var(--space-surface-muted)] disabled:opacity-30"
                              title="Move down"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void run(() => kudoAction('delete_step', { id: step.id }))}
                              className="rounded-lg p-1 text-[var(--space-text-muted)] hover:text-[var(--space-semantic-danger)]"
                              title="Remove step"
                              data-testid={`button-delete-step-${step.id}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                        {blockSteps.length === 0 && (
                          <p className="px-1 py-1 text-xs text-[var(--space-text-muted)]">No steps yet — add the first one below.</p>
                        )}
                      </div>

                      {/* Add step */}
                      <div className="mt-2 flex items-center gap-2">
                        <EmojiPicker value={newStepIcon} choices={KID_EMOJIS} label="Pick an emoji" onChange={setNewStepIcon} />
                        <input
                          type="text"
                          value={newStepName}
                          onChange={(e) => setNewStepName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && newStepName.trim()) {
                              void run(() => kudoAction('add_step', { block_id: block.id, name: newStepName.trim(), icon: newStepIcon }));
                              setNewStepName('');
                            }
                          }}
                          placeholder="New step, e.g. Wash hands"
                          className="min-w-0 flex-1 rounded-xl border border-[var(--space-border-default)] bg-[var(--space-surface-card)] px-3 py-2 text-sm focus:border-[var(--space-border-strong)] focus:outline-none"
                          data-testid={`input-new-step-${block.id}`}
                        />
                        <button
                          type="button"
                          disabled={busy || !newStepName.trim()}
                          onClick={() => {
                            void run(() => kudoAction('add_step', { block_id: block.id, name: newStepName.trim(), icon: newStepIcon }));
                            setNewStepName('');
                          }}
                          className="flex items-center gap-1 rounded-xl bg-[var(--space-brand-highlight-600)] px-3 py-2 text-sm font-semibold text-[var(--space-text-on-highlight)] disabled:opacity-40"
                          data-testid={`button-add-step-${block.id}`}
                        >
                          <Plus className="h-4 w-4" /> Add
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add block */}
          <div className="mt-3 flex items-center gap-2 border-t border-[var(--space-border-default)] pt-3">
            <EmojiPicker value={newBlockEmoji} choices={BLOCK_EMOJIS.concat(KID_EMOJIS)} label="Pick an emoji" onChange={setNewBlockEmoji} />
            <input
              type="text"
              value={newBlockName}
              onChange={(e) => setNewBlockName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newBlockName.trim()) {
                  void run(() => kudoAction('add_block', { name: newBlockName.trim(), emoji: newBlockEmoji }));
                  setNewBlockName('');
                }
              }}
              placeholder="New routine, e.g. Saturday Morning"
              className="min-w-0 flex-1 rounded-xl border border-[var(--space-border-default)] bg-[var(--space-surface-card)] px-3 py-2 text-sm focus:border-[var(--space-border-strong)] focus:outline-none"
              data-testid="input-new-block"
            />
            <button
              type="button"
              disabled={busy || !newBlockName.trim()}
              onClick={() => {
                void run(() => kudoAction('add_block', { name: newBlockName.trim(), emoji: newBlockEmoji }));
                setNewBlockName('');
              }}
              className="flex items-center gap-1 rounded-xl bg-[var(--space-brand-primary-600)] px-3 py-2 text-sm font-semibold text-[var(--space-text-on-primary)] disabled:opacity-40"
              data-testid="button-add-block"
            >
              <Plus className="h-4 w-4" /> Add
            </button>
          </div>
        </SectionCard>

        {/* Gifts */}
        <SectionCard>
          <div className="mb-2 flex items-center gap-2">
            <Gift className="h-4 w-4 text-[var(--space-text-brand)]" />
            <h3 className="text-sm font-bold uppercase tracking-wide text-[var(--space-text-secondary)]">Gift options</h3>
            <span className="ml-auto text-xs text-[var(--space-text-muted)]">{activeGifts.length}/3 loaded</span>
          </div>
          <p className="mb-3 text-xs text-[var(--space-text-secondary)]">
            Load 1–3 real-world rewards your kid has been asking for. When the secret star target is hit, one is revealed at random as the surprise.
          </p>
          <div className="space-y-1.5">
            {activeGifts.map((gift) => (
              <div key={gift.id} className="flex items-center gap-2 rounded-xl bg-[var(--space-surface-muted)] px-3 py-2">
                <span className="text-lg">🎁</span>
                <span className="min-w-0 flex-1 text-sm font-medium text-[var(--space-text-primary)]">{gift.description}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(() => kudoAction('delete_gift', { id: gift.id }))}
                  className="rounded-lg p-1.5 text-[var(--space-text-muted)] hover:text-[var(--space-semantic-danger)]"
                  title="Remove gift"
                  data-testid={`button-delete-gift-${gift.id}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {activeGifts.length === 0 && (
              <p className="rounded-xl border border-dashed border-[var(--space-border-strong)] px-3 py-3 text-center text-xs text-[var(--space-text-muted)]">
                No gifts loaded — the surprise can't fire until you add at least one!
              </p>
            )}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="text"
              value={newGiftText}
              onChange={(e) => setNewGiftText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newGiftText.trim() && activeGifts.length < 3) {
                  void run(() => kudoAction('add_gift', { description: newGiftText.trim() }));
                  setNewGiftText('');
                }
              }}
              placeholder="e.g. Pick Friday's dinner · Extra 30 min screen time"
              disabled={activeGifts.length >= 3}
              className="min-w-0 flex-1 rounded-xl border border-[var(--space-border-default)] bg-[var(--space-surface-card)] px-3 py-2 text-sm focus:border-[var(--space-border-strong)] focus:outline-none disabled:opacity-50"
              data-testid="input-new-gift"
            />
            <button
              type="button"
              disabled={busy || !newGiftText.trim() || activeGifts.length >= 3}
              onClick={() => {
                void run(() => kudoAction('add_gift', { description: newGiftText.trim() }));
                setNewGiftText('');
              }}
              className="flex items-center gap-1 rounded-xl bg-[var(--space-brand-primary-600)] px-3 py-2 text-sm font-semibold text-[var(--space-text-on-primary)] disabled:opacity-40"
              data-testid="button-add-gift"
            >
              <Plus className="h-4 w-4" /> Add
            </button>
          </div>
          {earnedGifts.length > 0 && (
            <div className="mt-3 border-t border-[var(--space-border-default)] pt-2">
              <button
                type="button"
                onClick={() => setShowEarned((v) => !v)}
                className="flex items-center gap-1 text-xs font-semibold text-[var(--space-text-secondary)]"
              >
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showEarned ? 'rotate-180' : ''}`} />
                Earned so far ({earnedGifts.length})
              </button>
              {showEarned && (
                <ul className="mt-2 space-y-1">
                  {earnedGifts.map((g) => (
                    <li key={g.id} className="flex items-center gap-2 text-xs text-[var(--space-text-secondary)]">
                      <Check className="h-3.5 w-3.5 text-[var(--space-semantic-success)]" />
                      <span className="flex-1">{g.description}</span>
                      <span className="text-[var(--space-text-muted)]">{String(g.earned_at || '').slice(0, 10)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </SectionCard>

        {/* Kudo Coach agent tools */}
        <SectionCard>
          <div className="mb-2 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--space-text-brand)]" />
            <h3 className="text-sm font-bold uppercase tracking-wide text-[var(--space-text-secondary)]">Kudo Coach</h3>
          </div>
          <p className="text-xs text-[var(--space-text-secondary)]">
            Kudo Coach is your family assistant — tap the Assistant button up top to chat. It can act for you:
          </p>
          <ul className="mt-2 space-y-1 text-xs text-[var(--space-text-secondary)]">
            <li>• “Add 'wash hands' to the After School routine” — adds the step directly</li>
            <li>• “What did my kid complete today?” — answers from the real completion log</li>
          </ul>
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-[var(--space-surface-muted)] px-3 py-2">
            {setupRunning ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-[var(--space-text-muted)]" />
                <span className="text-xs text-[var(--space-text-secondary)]">Checking Kudo Coach's tools…</span>
              </>
            ) : setupStatus?.ok ? (
              <>
                <Check className="h-4 w-4 text-[var(--space-semantic-success)]" />
                <span className="text-xs font-medium text-[var(--space-text-secondary)]">{setupStatus.message}</span>
              </>
            ) : (
              <>
                <span className="text-xs text-[var(--space-semantic-danger)]">{setupStatus?.message || 'Setup has not run yet.'}</span>
                <button
                  type="button"
                  onClick={() => void retrySetup()}
                  className="ml-auto shrink-0 rounded-full border border-[var(--space-border-default)] px-3 py-1 text-xs font-semibold text-[var(--space-text-primary)] hover:bg-[var(--space-surface-card)]"
                  data-testid="button-retry-agent-setup"
                >
                  Retry
                </button>
              </>
            )}
          </div>
        </SectionCard>

        <p className="pb-4 text-center text-[11px] text-[var(--space-text-muted)]">
          Today is {todayStr()} · every completed step = 1 ⭐ · the surprise target stays secret
        </p>
      </div>
    </div>
  );
}
