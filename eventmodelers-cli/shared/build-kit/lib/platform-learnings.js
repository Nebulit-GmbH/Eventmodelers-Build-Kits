// Sharing learnings with the platform — a layer ON TOP of the local mechanism (slice-learnings.js), which it never
// changes. Local: `learn` records an event and patches AGENTS.md, exactly as before. With `shareLearnings` on (`config --learnings on`)
// (`shareLearnings` in the project's config.json) each newly recorded learning is also
// posted to the board's learnings on the platform, and the loop checks once at start whether the platform holds
// newer learnings than this kit has applied. Applying them goes through the same `recordLearning` a local
// learning does. Best effort: a failed upload is logged and forgotten, the local record stands.

import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { readEvents } from './slice-events.js';
import { listLearnings, recordLearning, retractLearning, syncLearnings } from './slice-learnings.js';

const STATE_FILE = join('.eventmodelers', 'platform-learnings.json');
// The platform requires a chapter on every learning; a build agent's learning is about the codebase, not a chapter.
const GENERAL_CHAPTER = 'general';
const MAX_LEARNING_LENGTH = 2000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/; // what the local log accepts as an event id

/** The one switch: `shareLearnings` in the project's config.json (`npx @eventmodelers/cli config --learnings on|off`). Off when unset. */
export const learningsSharingOn = (cfg) => cfg?.shareLearnings === true;

const base = (cfg) => `${cfg.baseUrl || 'https://api.eventmodelers.ai'}/api/org/${cfg.organizationId}/boards/${cfg.boardId}/learnings`;
const headers = (cfg) => ({
  'Content-Type': 'application/json',
  'x-token': cfg.token,
  ...(cfg.agentId || process.env.EVENTMODELERS_AGENT_ID ? { 'x-agent-id': cfg.agentId || process.env.EVENTMODELERS_AGENT_ID } : {}),
});
const credentialed = (cfg) => ['organizationId', 'boardId', 'token'].every((f) => cfg?.[f]);

/** Where the platform's learnings are shown in the app (api.x → app.x). */
export function learningsPageUrl(cfg) {
  const api = cfg?.baseUrl || 'https://api.eventmodelers.ai';
  return `${api.replace('//api.', '//app.').replace(/\/$/, '')}/learnings`;
}

function readState(kitDir) {
  try { return JSON.parse(readFileSync(join(kitDir, STATE_FILE), 'utf-8')); } catch { return {}; }
}
function writeState(kitDir, state) {
  mkdirSync(join(kitDir, '.eventmodelers'), { recursive: true });
  writeFileSync(join(kitDir, STATE_FILE), `${JSON.stringify(state, null, 2)}\n`, 'utf-8');
}

async function getJson(url, cfg) {
  const res = await fetch(url, { headers: headers(cfg), signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function fetchPlatformVersion(cfg) {
  return Number((await getJson(`${base(cfg)}/version`, cfg)).version ?? 0);
}

// Our own change must not look like news at the next start: when we were in sync before it, stay in sync.
async function markInSync(kitDir, cfg) {
  const version = await fetchPlatformVersion(cfg).catch(() => null);
  const state = readState(kitDir);
  if (version !== null && (state.version ?? 0) === version - 1) writeState(kitDir, { ...state, version });
}

/** Whether a local learning came from the platform (applied here, tagged `platform`). Ask before retracting it. */
export const cameFromPlatform = (kitDir, idOrPrefix) =>
  !!listLearnings(kitDir).find((l) => l.id === idOrPrefix || l.id.startsWith(idOrPrefix))?.tags?.includes('platform');

/** A learning shared from here and retracted (or merged away) locally is reverted on the platform too. The local id
 *  is the platform's id (shared with it, or applied with it), so no lookup is needed. A learning applied from the
 *  platform is the team's, not ours to revert — callers skip those (see cameFromPlatform). */
export async function unshareLearning({ kitDir, cfg, id, log = console.log }) {
  if (!credentialed(cfg)) return false;
  try {
    const res = await fetch(`${base(cfg)}/${encodeURIComponent(id)}/revert`, {
      method: 'POST',
      headers: headers(cfg),
      signal: AbortSignal.timeout(15_000),
    });
    // 404: never shared; 409: already reverted there — nothing to do either way.
    if (res.status === 404 || res.status === 409) return false;
    if (!res.ok) return log(`⚠️  Platform returned HTTP ${res.status} reverting the learning — it is only retracted locally.`), false;
    await markInSync(kitDir, cfg);
    return true;
  } catch (err) {
    log(`⚠️  Could not revert the learning on the platform (${err.message}) — it is only retracted locally.`);
    return false;
  }
}

/** Posts one newly recorded learning (its local id is the platform's id, and the idempotency key). Returns true when it landed. */
export async function shareLearning({ kitDir, cfg, id, text, topic, log = console.log }) {
  if (!credentialed(cfg)) return log('ℹ️  Sharing learnings: no board credentials — the learning stays local.'), false;
  if (text.length > MAX_LEARNING_LENGTH) return log(`⚠️  Not shared: the platform takes learnings up to ${MAX_LEARNING_LENGTH} characters.`), false;
  try {
    const res = await fetch(base(cfg), {
      method: 'POST',
      headers: headers(cfg),
      body: JSON.stringify({ id, learning: text, chapterId: GENERAL_CHAPTER, agentic: true, ...(topic?.trim() ? { topic: topic.trim() } : {}) }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return log(`⚠️  Platform returned HTTP ${res.status} — the learning is only local.`), false;
    await markInSync(kitDir, cfg);
    const state = readState(kitDir); // remembered, so a later revert on the platform can be applied here
    if (!state.shared?.includes(id)) writeState(kitDir, { ...state, shared: [...(state.shared ?? []), id] });
    return true;
  } catch (err) {
    log(`⚠️  Could not share the learning (${err.message}) — it is only local.`);
    return false;
  }
}

/** Applies ALL of the board's learnings from the platform to this kit, no matter what: the platform's text wins over
 *  the local one, a learning missing here is added (also one retracted here before), and a learning that came from or
 *  was shared to the platform and is gone from it is withdrawn. Learnings only ever recorded locally are left alone.
 *  Remembers the version applied. */
export async function applyPlatformLearnings({ kitDir, cfg, meta }) {
  const { version, learnings } = await getJson(base(cfg), cfg);
  const inLog = new Set(readEvents(kitDir).map((e) => e.id));
  const pid = (l) => l.tags?.find((t) => t.startsWith('platform:'))?.slice('platform:'.length) ?? l.id;
  const local = new Map(listLearnings(kitDir).map((l) => [pid(l), l]));
  const shared = new Set(readState(kitDir).shared ?? []);
  const onPlatform = new Set(learnings.map((l) => l.id));
  let added = 0, updated = 0, removed = 0;
  for (const l of [...learnings].reverse()) { // oldest first, so AGENTS.md reads in recording order
    const have = local.get(l.id);
    // Same text and nothing new to say about the topic: leave it. The platform's topic wins when it has one; a learning
    // it holds without a topic keeps the local one (a topic is never wiped by a platform that does not know any).
    if (have?.text.trim() === l.learning.trim() && (!l.topic || have.topic === l.topic)) continue;
    if (have) retractLearning({ kitDir, id: have.id, reason: 'redacted on the platform', meta });
    // A fresh local id when the platform's was used before (retracted since): the log keeps one event per id.
    const keep = !inLog.has(l.id) && UUID.test(l.id);
    const r = recordLearning({ kitDir, id: keep ? l.id : undefined, text: l.learning, topic: l.topic ?? have?.topic, scope: 'repo', tags: keep ? ['platform'] : ['platform', `platform:${l.id}`], meta });
    if (r.duplicate) continue; // the same text is already there under another learning
    if (have) updated++; else added++;
  }
  for (const [id, l] of local) {
    if (onPlatform.has(id) || !(l.tags?.includes('platform') || shared.has(l.id))) continue;
    retractLearning({ kitDir, id: l.id, reason: 'reverted on the platform', meta });
    removed++;
  }
  writeState(kitDir, { ...readState(kitDir), version: Number(version ?? 0), appliedAt: new Date().toISOString(), learningsUrl: learningsPageUrl(cfg) });
  syncLearnings({ kitDir }); // patches AGENTS.md with the new events only; a summarized or edited file is not regenerated
  return { added, updated, removed, total: learnings.length, version: Number(version ?? 0) };
}

/** Once at loop start (only with sharing on): is the platform ahead of what this kit applied? Returns
 *  { newer, platform, applied }. Never throws — an unreachable platform is not a reason to stop the loop. */
export async function checkPlatformLearnings({ kitDir, cfg }) {
  if (!credentialed(cfg)) return { newer: false };
  try {
    const platform = await fetchPlatformVersion(cfg);
    const state = readState(kitDir);
    const applied = state.version ?? 0;
    // "No" to an offer is remembered for that version only, so the question is not repeated until it changes again.
    return { newer: platform > applied && state.declined !== platform, platform, applied };
  } catch (err) {
    console.log(`[ralph] could not check the platform's learnings (${err.message}) — continuing.`);
    return { newer: false };
  }
}

export function declinePlatformLearnings(kitDir, platform) {
  writeState(kitDir, { ...readState(kitDir), declined: platform });
}
