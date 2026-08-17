/**
 * Kudo data layer.
 *
 * READS  — via the auto-injected WorkspaceDB SDK (window.useWorkspaceDB) with
 *          { shared: true }: routines, points and gifts are family-wide data
 *          that every device in the household must see.
 * WRITES — via the `kudo-actions` server-function hook. New WorkspaceDB tables
 *          are session-owner-scoped for browser writes, so a child's device
 *          could not update state rows created on the parent's device. The hook
 *          runs server-side with trusted db access, and also owns the
 *          random-threshold gift logic so it can't be gamed from the client.
 *
 * This file also defines and registers the server hooks + the customer-agent
 * MCP tools (kudo_add_routine_step, kudo_today_completions). Registration is
 * idempotent and runs from the browser (hook management requires an
 * authenticated founder session; visitors fail silently — by then the hooks
 * already exist).
 */

export interface KudoBlock {
  id: number;
  name: string;
  emoji: string;
  sort_order: number;
}

export interface KudoStep {
  id: number;
  block_id: number;
  name: string;
  icon: string;
  sort_order: number;
}

export interface KudoCompletion {
  id: number;
  step_id: number;
  block_id: number;
  step_name: string;
  block_name: string;
  icon: string;
  day: string;
  epoch: number;
  points: number;
  created_at?: string;
}

export interface KudoGift {
  id: number;
  description: string;
  status: string; // 'active' | 'earned'
  earned_at?: string | null;
}

export interface KudoState {
  id: number;
  points: number;
  threshold: number;
  epoch: number;
  reveal_pending: boolean;
  pending_gift_id?: number | null;
  pending_gift_text?: string | null;
}

export interface KudoTableResult<T> {
  data: T[];
  loading: boolean;
  error: Error | null;
  total: number;
  refresh: () => void;
}

/** Thin wrapper over the auto-injected window.useWorkspaceDB SDK hook. */
export function useKudoTable<T>(
  table: string,
  options: Record<string, unknown>,
): KudoTableResult<T> {
  return (window as any).useWorkspaceDB(table, options);
}

/** Local (device-timezone) date string, YYYY-MM-DD. */
export function todayStr(): string {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

// The stable space id — also baked into the registered MCP tool endpoints.
const STABLE_SPACE_ID = 'workspace-827017';

function getSpaceId(): string {
  const w = window as any;
  return w.__SPACE_ID__ || STABLE_SPACE_ID;
}

function getWorkspaceId(): string {
  const w = window as any;
  return w.__WORKSPACE_ID__ || (w.__workspaceDb && w.__workspaceDb.workspaceId) || getSpaceId();
}

function authHeaders(): Record<string, string> {
  const w = window as any;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = w.__workspaceDb && w.__workspaceDb.token;
  if (token) headers['X-Workspace-DB-Token'] = token;
  return headers;
}

// ---------------------------------------------------------------------------
// Curated kid-friendly content
// ---------------------------------------------------------------------------

export const KID_EMOJIS: string[] = [
  '🪥', '🦷', '🛏️', '👕', '🧦', '👟', '🧥', '🎒', '📚', '📖', '✏️', '🖍️',
  '🎨', '🧸', '🧹', '🗑️', '🧺', '🪞', '🍽️', '🥦', '🍎', '🥪', '🥛', '💧',
  '🚿', '🛁', '🧼', '🙌', '🤝', '🐶', '🐱', '🌱', '☀️', '🌙', '💤', '⚽',
  '🚲', '🎹', '🎵', '🙏', '💪', '⭐', '❤️', '😊', '🏫', '🚪', '🦖', '🚗',
  '🌞', '🚽', '🥣',
];

export const BLOCK_EMOJIS: string[] = ['🌅', '🌞', '🏠', '🏡', '🌙', '⭐', '🍽️', '📚', '⚽', '🛁', '🎒', '💤'];

export const CELEBRATION_MESSAGES: string[] = [
  'Amazing! You did it! 🌟',
  'Way to go, superstar! ⭐',
  'Boom! Another win! 🎉',
  'You are on fire! 🔥',
  'High five! 🖐️',
  'Fantastic job! 🌈',
  'Super duper! 🦸',
  'You rock! 🎸',
  'Great work, champ! 🏆',
  'Wow, look at you go! 🚀',
];

// ---------------------------------------------------------------------------
// Server hook definitions (registered idempotently from the browser)
// ---------------------------------------------------------------------------

// Bump when any hook code below changes; existing hooks are re-PATCHed.
const HOOKS_VERSION = 'kudo-hooks-v2';

const ACTIONS_HOOK_CODE = `
const body = request.body || {};
const action = String(body.action || '');
const num = function (v) { const n = Number(v); return isNaN(n) ? 0 : n; };
const newThreshold = function () { return 30 + Math.floor(Math.random() * 31); };
const cleanDay = function (v) {
  const s = String(v || '').trim();
  if (s.length === 10) return s;
  return new Date().toISOString().slice(0, 10);
};

async function getState() {
  const r = await db.query('kudo_state', { orderBy: [{ column: 'id', direction: 'asc' }], limit: 1 });
  if (r.rows && r.rows.length > 0) return r.rows[0];
  const ins = await db.insert('kudo_state', { points: 0, threshold: newThreshold(), epoch: 0, reveal_pending: false });
  return ins.insertedRows[0];
}

async function renumber(table, rows, movedId, direction) {
  const sorted = rows.slice().sort(function (a, b) {
    const d = num(a.sort_order) - num(b.sort_order);
    return d !== 0 ? d : num(a.id) - num(b.id);
  });
  const idx = sorted.findIndex(function (r) { return num(r.id) === num(movedId); });
  if (idx === -1) return false;
  const target = direction === 'up' ? idx - 1 : idx + 1;
  if (target < 0 || target >= sorted.length) return false;
  const tmp = sorted[idx];
  sorted[idx] = sorted[target];
  sorted[target] = tmp;
  for (let i = 0; i < sorted.length; i++) {
    await db.update(table, { id: sorted[i].id }, { sort_order: i + 1 });
  }
  return true;
}

if (action === 'ensure_state') {
  const state = await getState();
  respond(200, { ok: true, state: state });
} else if (action === 'seed_defaults') {
  const existing = await db.query('kudo_blocks', { limit: 1 });
  if (existing.rows && existing.rows.length > 0) {
    respond(200, { ok: true, seeded: false, message: 'Routines already exist.' });
  } else {
    const defs = [
      { name: 'Morning Routine', emoji: '🌅', steps: [
        { name: 'Wake up and stretch', icon: '🌞' },
        { name: 'Use the bathroom', icon: '🚽' },
        { name: 'Wash face', icon: '🚿' },
        { name: 'Brush teeth', icon: '🦷' },
        { name: 'Get dressed', icon: '👕' },
        { name: 'Eat breakfast', icon: '🥣' },
        { name: 'Pack your bag', icon: '🎒' },
        { name: 'Put shoes on', icon: '👟' },
      ] },
      { name: 'After School', emoji: '🏠', steps: [
        { name: 'Put shoes in the shoe box', icon: '👟' },
        { name: 'Hang up your jacket', icon: '🧥' },
        { name: 'Wash hands', icon: '🧼' },
        { name: 'Have a healthy snack', icon: '🍎' },
        { name: 'Put your bag away', icon: '🎒' },
        { name: 'Do your homework', icon: '📚' },
      ] },
      { name: 'Bedtime', emoji: '🌙', steps: [
        { name: 'Tidy up toys', icon: '🧸' },
        { name: 'Take a bath or shower', icon: '🛁' },
        { name: 'Put on pyjamas', icon: '🌙' },
        { name: 'Brush teeth', icon: '🦷' },
        { name: "Pick out tomorrow's clothes", icon: '👕' },
        { name: 'Read a book', icon: '📖' },
        { name: 'Lights out', icon: '💤' },
      ] },
    ];
    for (let i = 0; i < defs.length; i++) {
      const ins = await db.insert('kudo_blocks', { name: defs[i].name, emoji: defs[i].emoji, sort_order: i + 1 });
      const blockId = ins.insertedRows[0].id;
      const stepRows = [];
      for (let j = 0; j < defs[i].steps.length; j++) {
        stepRows.push({ block_id: blockId, name: defs[i].steps[j].name, icon: defs[i].steps[j].icon, sort_order: j + 1 });
      }
      await db.insert('kudo_steps', stepRows);
    }
    await getState();
    respond(200, { ok: true, seeded: true });
  }
} else if (action === 'add_block') {
  const name = String(body.name || '').trim();
  if (!name) {
    respond(400, { error: 'Block name is required' });
  } else {
    const all = await db.query('kudo_blocks', { limit: 500 });
    let max = 0;
    for (const row of (all.rows || [])) { const v = num(row.sort_order); if (v > max) max = v; }
    const ins = await db.insert('kudo_blocks', { name: name, emoji: String(body.emoji || '⭐'), sort_order: max + 1 });
    respond(200, { ok: true, block: ins.insertedRows[0] });
  }
} else if (action === 'rename_block') {
  const upd = {};
  if (body.name !== undefined) upd.name = String(body.name || '').trim();
  if (body.emoji !== undefined) upd.emoji = String(body.emoji || '⭐');
  await db.update('kudo_blocks', { id: num(body.id) }, upd);
  respond(200, { ok: true });
} else if (action === 'move_block') {
  const all = await db.query('kudo_blocks', { limit: 500 });
  await renumber('kudo_blocks', all.rows || [], body.id, String(body.direction || 'up'));
  respond(200, { ok: true });
} else if (action === 'delete_block') {
  const id = num(body.id);
  await db.delete('kudo_steps', { block_id: id });
  await db.delete('kudo_blocks', { id: id });
  respond(200, { ok: true });
} else if (action === 'add_step') {
  const blockId = num(body.block_id);
  const name = String(body.name || '').trim();
  if (!blockId || !name) {
    respond(400, { error: 'block_id and name are required' });
  } else {
    const siblings = await db.query('kudo_steps', { where: { block_id: blockId }, limit: 500 });
    let max = 0;
    for (const row of (siblings.rows || [])) { const v = num(row.sort_order); if (v > max) max = v; }
    const ins = await db.insert('kudo_steps', { block_id: blockId, name: name, icon: String(body.icon || '⭐'), sort_order: max + 1 });
    respond(200, { ok: true, step: ins.insertedRows[0] });
  }
} else if (action === 'update_step') {
  const upd = {};
  if (body.name !== undefined) upd.name = String(body.name || '').trim();
  if (body.icon !== undefined) upd.icon = String(body.icon || '⭐');
  await db.update('kudo_steps', { id: num(body.id) }, upd);
  respond(200, { ok: true });
} else if (action === 'move_step') {
  const stepRes = await db.query('kudo_steps', { where: { id: num(body.id) }, limit: 1 });
  const step = (stepRes.rows || [])[0];
  if (!step) {
    respond(404, { error: 'Step not found' });
  } else {
    const siblings = await db.query('kudo_steps', { where: { block_id: num(step.block_id) }, limit: 500 });
    await renumber('kudo_steps', siblings.rows || [], body.id, String(body.direction || 'up'));
    respond(200, { ok: true });
  }
} else if (action === 'delete_step') {
  await db.delete('kudo_steps', { id: num(body.id) });
  respond(200, { ok: true });
} else if (action === 'add_gift') {
  const description = String(body.description || '').trim();
  if (!description) {
    respond(400, { error: 'Gift description is required' });
  } else {
    const active = await db.query('kudo_gifts', { where: { status: 'active' }, limit: 10 });
    if ((active.rows || []).length >= 3) {
      respond(400, { error: 'You already have 3 gift options loaded. Remove one first.' });
    } else {
      const ins = await db.insert('kudo_gifts', { description: description, status: 'active' });
      respond(200, { ok: true, gift: ins.insertedRows[0] });
    }
  }
} else if (action === 'delete_gift') {
  await db.delete('kudo_gifts', { id: num(body.id) });
  respond(200, { ok: true });
} else if (action === 'complete_step') {
  const stepId = num(body.step_id);
  const day = cleanDay(body.day);
  const stepRes = await db.query('kudo_steps', { where: { id: stepId }, limit: 1 });
  const step = (stepRes.rows || [])[0];
  if (!step) {
    respond(404, { error: 'Step not found' });
  } else {
    const state = await getState();
    const epoch = num(state.epoch);
    const dup = await db.query('kudo_completions', { where: [
      { column: 'step_id', operator: '=', value: stepId },
      { column: 'day', operator: '=', value: day },
      { column: 'epoch', operator: '=', value: epoch },
    ], limit: 1 });
    if (dup.rows && dup.rows.length > 0) {
      respond(200, { ok: true, alreadyDone: true, points: num(state.points), reveal: null });
    } else {
      const blockRes = await db.query('kudo_blocks', { where: { id: num(step.block_id) }, limit: 1 });
      const block = (blockRes.rows || [])[0];
      await db.insert('kudo_completions', {
        step_id: stepId,
        block_id: num(step.block_id),
        step_name: step.name || '',
        block_name: block ? (block.name || '') : '',
        icon: step.icon || '',
        day: day,
        epoch: epoch,
        points: 1,
      });
      const newPoints = num(state.points) + 1;
      const upd = { points: newPoints };
      let reveal = null;
      if (!state.reveal_pending && newPoints >= num(state.threshold)) {
        const giftsRes = await db.query('kudo_gifts', { where: { status: 'active' }, limit: 10 });
        const gifts = giftsRes.rows || [];
        if (gifts.length > 0) {
          const gift = gifts[Math.floor(Math.random() * gifts.length)];
          upd.reveal_pending = true;
          upd.pending_gift_id = gift.id;
          upd.pending_gift_text = gift.description || '';
          reveal = { giftId: gift.id, giftText: gift.description || '' };
        }
      }
      await db.update('kudo_state', { id: state.id }, upd);
      respond(200, { ok: true, alreadyDone: false, points: newPoints, reveal: reveal });
    }
  }
} else if (action === 'dismiss_reveal') {
  const state = await getState();
  if (!state.reveal_pending) {
    respond(200, { ok: true, message: 'No reveal pending.' });
  } else {
    if (state.pending_gift_id) {
      await db.update('kudo_gifts', { id: num(state.pending_gift_id) }, { status: 'earned', earned_at: new Date().toISOString() });
    }
    await db.update('kudo_state', { id: state.id }, { points: 0, threshold: newThreshold(), reveal_pending: false, pending_gift_id: null, pending_gift_text: null });
    respond(200, { ok: true });
  }
} else if (action === 'reset_today') {
  const state = await getState();
  const nextEpoch = num(state.epoch) + 1;
  await db.update('kudo_state', { id: state.id }, { epoch: nextEpoch });
  respond(200, { ok: true, epoch: nextEpoch });
} else {
  respond(400, { error: 'Unknown action: ' + action });
}
`;

const ADD_STEP_HOOK_CODE = `
const body = request.body || {};
const args = (body.args && typeof body.args === 'object') ? body.args : body;
const stepName = String(args.step_name || '').trim();
const blockName = String(args.block_name || '').trim();
let icon = String(args.icon || '').trim();
if (!icon) icon = '⭐';

if (!stepName || !blockName) {
  respond(200, { result: 'I need both the routine name (block_name) and the step name (step_name) to add a step.' });
} else {
  const blocksRes = await db.query('kudo_blocks', { limit: 100 });
  const blocks = blocksRes.rows || [];
  const block = blocks.find(function (b) { return String(b.name || '').trim().toLowerCase() === blockName.toLowerCase(); });
  if (!block) {
    const names = blocks.map(function (b) { return b.name; }).filter(Boolean).join(', ');
    if (names) {
      respond(200, { result: 'No routine named "' + blockName + '" was found. Existing routines: ' + names + '. Use one of those names exactly, or ask the parent to create the routine in the Kudo app first.' });
    } else {
      respond(200, { result: 'No routines exist yet. Ask the parent to open the Kudo app (Grown-Ups area) and create a routine first.' });
    }
  } else {
    const stepsRes = await db.query('kudo_steps', { where: { block_id: block.id }, limit: 200 });
    const steps = stepsRes.rows || [];
    const existing = steps.find(function (s) { return String(s.name || '').trim().toLowerCase() === stepName.toLowerCase(); });
    if (existing) {
      respond(200, { result: '"' + stepName + '" is already a step in the ' + block.name + ' routine — nothing to add.' });
    } else {
      let max = 0;
      for (const s of steps) { const v = Number(s.sort_order) || 0; if (v > max) max = v; }
      await db.insert('kudo_steps', { block_id: block.id, name: stepName, icon: icon, sort_order: max + 1 });
      respond(200, { result: 'Done! Added "' + icon + ' ' + stepName + '" to the ' + block.name + ' routine. It shows on the child board right away and is worth 1 point.' });
    }
  }
}
`;

const TODAY_SUMMARY_HOOK_CODE = `
const body = request.body || {};
const args = (body.args && typeof body.args === 'object') ? body.args : body;
let day = String(args.day || '').trim();
if (day.length !== 10) day = new Date().toISOString().slice(0, 10);

const compRes = await db.query('kudo_completions', {
  where: { day: day },
  orderBy: [{ column: 'created_at', direction: 'asc' }],
  limit: 200,
});
const completions = compRes.rows || [];
const stateRes = await db.query('kudo_state', { orderBy: [{ column: 'id', direction: 'asc' }], limit: 1 });
const state = (stateRes.rows || [])[0];
const points = state ? (Number(state.points) || 0) : 0;

let summary;
if (completions.length === 0) {
  summary = 'No routine steps have been completed yet on ' + day + '.';
} else {
  const byBlock = {};
  for (const c of completions) {
    const key = c.block_name || 'Routine';
    if (!byBlock[key]) byBlock[key] = [];
    byBlock[key].push((c.icon ? c.icon + ' ' : '') + (c.step_name || 'a step'));
  }
  const parts = [];
  for (const blockName of Object.keys(byBlock)) {
    parts.push(blockName + ': ' + byBlock[blockName].join(', '));
  }
  summary = 'On ' + day + ' the child completed ' + completions.length + ' step' + (completions.length === 1 ? '' : 's') + ' — ' + parts.join(' | ') + '.';
}
summary += ' Current star points: ' + points + '.';
if (state && state.reveal_pending) {
  summary += ' Heads up: a gift reveal is waiting on screen for a grown-up to acknowledge!';
}
respond(200, { result: summary });
`;

interface HookDef {
  name: string;
  description: string;
  code: string;
}

const HOOK_DEFS: HookDef[] = [
  {
    name: 'kudo-actions',
    description: `Kudo app mutations (blocks, steps, gifts, completions, cycle state). ${HOOKS_VERSION}`,
    code: ACTIONS_HOOK_CODE,
  },
  {
    name: 'kudo-add-step',
    description: `Kudo Coach tool: add a routine step to a named block. ${HOOKS_VERSION}`,
    code: ADD_STEP_HOOK_CODE,
  },
  {
    name: 'kudo-today-summary',
    description: `Kudo Coach tool: what the child completed today + points. ${HOOKS_VERSION}`,
    code: TODAY_SUMMARY_HOOK_CODE,
  },
];

const TOOL_DEFS = [
  {
    name: 'kudo_add_routine_step',
    description:
      "Add a new recurring step to one of the child's routine blocks in the Kudo app, on the parent's behalf. Use when a parent asks to add a task/step/chore to a routine, e.g. add 'wash hands' to the After School routine. Requires the routine block's name and the step name; optionally a single emoji icon.",
    parameters: {
      block_name: {
        type: 'string',
        required: true,
        description: 'Name of the existing routine block, e.g. Morning Routine, After School, Bedtime',
      },
      step_name: {
        type: 'string',
        required: true,
        description: "The step to add, e.g. 'Wash hands'",
      },
      icon: {
        type: 'string',
        required: false,
        description: 'A single emoji to show on the step tile, e.g. 🧼. Defaults to ⭐.',
      },
    },
    action: {
      type: 'api_call',
      method: 'POST',
      endpoint: `/api/hooks/execute/${STABLE_SPACE_ID}/kudo-add-step`,
      bodyMapping: { block_name: 'block_name', step_name: 'step_name', icon: 'icon' },
    },
  },
  {
    name: 'kudo_today_completions',
    description:
      "Look up which routine steps the child has completed today (or on a given date) in the Kudo app, plus their current star points. Use when a parent asks what their kid completed/did today, or how many points they have.",
    parameters: {
      day: {
        type: 'string',
        required: false,
        description: 'Date to check in YYYY-MM-DD format. Leave out for today.',
      },
    },
    action: {
      type: 'api_call',
      method: 'POST',
      endpoint: `/api/hooks/execute/${STABLE_SPACE_ID}/kudo-today-summary`,
      bodyMapping: { day: 'day' },
    },
  },
];

const TOOL_NAMES = TOOL_DEFS.map((t) => t.name);

export interface AgentSetupStatus {
  ok: boolean;
  message: string;
}

/**
 * Idempotently ensure the three server hooks and the two customer-agent MCP
 * tools exist and are up to date. Requires an authenticated (founder) browser
 * session — visitors get a 401 and we report that gracefully.
 */
export async function ensureAgentSetup(): Promise<AgentSetupStatus> {
  const wsId = getWorkspaceId();
  try {
    const listRes = await fetch(`/api/workspaces/${wsId}/hooks`, { headers: authHeaders() });
    if (!listRes.ok) {
      return {
        ok: false,
        message: `Could not reach the hook registry (HTTP ${listRes.status}). Open this app while signed in as the workspace owner and it will finish setting itself up.`,
      };
    }
    const hooks: Array<{ id: string; name: string; description?: string }> = await listRes.json();

    for (const def of HOOK_DEFS) {
      const existing = Array.isArray(hooks) ? hooks.find((h) => h.name === def.name) : undefined;
      if (!existing) {
        const createRes = await fetch(`/api/workspaces/${wsId}/hooks`, {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            name: def.name,
            description: def.description,
            code: def.code,
            language: 'javascript',
            enabled: true,
          }),
        });
        if (!createRes.ok) {
          return { ok: false, message: `Creating the "${def.name}" hook failed (HTTP ${createRes.status}).` };
        }
      } else if (!(existing.description || '').includes(HOOKS_VERSION)) {
        const patchRes = await fetch(`/api/workspaces/${wsId}/hooks/${existing.id}`, {
          method: 'PATCH',
          headers: authHeaders(),
          body: JSON.stringify({ description: def.description, code: def.code, enabled: true }),
        });
        if (!patchRes.ok) {
          return { ok: false, message: `Updating the "${def.name}" hook failed (HTTP ${patchRes.status}).` };
        }
      }
    }

    // Customer-agent MCP tool registry: read → upsert our two tools → write.
    let registry: { version: number; tools: any[] } = { version: 1, tools: [] };
    const regRes = await fetch(`/api/workspace-settings/${wsId}/customer-tools`, { headers: authHeaders() });
    if (regRes.ok) {
      const data = await regRes.json();
      if (data && data.registry && Array.isArray(data.registry.tools)) registry = data.registry;
    } else if (regRes.status !== 404) {
      return { ok: false, message: `Could not read the agent tool registry (HTTP ${regRes.status}).` };
    }

    const others = registry.tools.filter((t) => !TOOL_NAMES.includes(t && t.name));
    const next = { version: registry.version || 1, tools: [...others, ...TOOL_DEFS] };
    const changed = JSON.stringify(next) !== JSON.stringify(registry);
    if (changed) {
      const putRes = await fetch(`/api/workspace-settings/${wsId}/customer-tools`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ registry: next }),
      });
      if (!putRes.ok) {
        return { ok: false, message: `Saving the agent tool registry failed (HTTP ${putRes.status}).` };
      }
    }

    return { ok: true, message: 'Kudo Coach tools are registered and up to date.' };
  } catch (e: any) {
    return { ok: false, message: `Agent tool setup hit an error: ${e && e.message ? e.message : String(e)}` };
  }
}

let setupPromise: Promise<AgentSetupStatus> | null = null;

/** Run ensureAgentSetup at most once per page load. */
export function ensureAgentSetupOnce(): Promise<AgentSetupStatus> {
  if (!setupPromise) setupPromise = ensureAgentSetup();
  return setupPromise;
}

// ---------------------------------------------------------------------------
// Mutations — all writes flow through the kudo-actions server hook
// ---------------------------------------------------------------------------

export async function kudoAction<T = any>(
  action: string,
  params: Record<string, unknown> = {},
): Promise<T> {
  const run = async (): Promise<Response> =>
    fetch(`/api/hooks/execute/${getSpaceId()}/kudo-actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...params }),
    });

  let res = await run();
  if (res.status === 404 || res.status === 403) {
    // Hook missing or disabled — try self-healing registration once, then retry.
    await ensureAgentSetupOnce();
    res = await run();
  }
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || data.error || (data._meta && data._meta.success === false)) {
    const msg =
      data.error ||
      (data._meta && data._meta.error) ||
      `The "${action}" action failed (HTTP ${res.status}).`;
    throw new Error(msg);
  }
  return data as T;
}
