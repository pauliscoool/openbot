'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Blob, parseBlobAvatar } from '@openbot/ui';
import { loadChatImage, stripImageAttachNote, type ChatImage } from './chat-images';
import { ComposerPlusMenu } from './composer-plus-menu';
import { IconClose, IconMic } from './icons';
import { ImageLightbox, type LightboxTarget } from './image-lightbox';
import { sanitizeErrorMessage } from './sanitize-error';
import type { AgentRow, EventRow, Me, SelectableModel, TaskRow } from './types';

/** Task statuses where the bot is still “responding” (not waiting on the user / terminal). */
const RESPONDING_STATUSES = new Set([
  'CREATED',
  'QUEUED',
  'PLANNING',
  'EXECUTING',
  'TOOL_CALL',
  'OBSERVING',
  'VERIFYING',
  'RECOVERING',
]);

const STATUS_TRANSITION = /^[A-Z_]+ → [A-Z_]+$/;

function firstName(me: Me | null): string {
  const n = me?.name?.trim() || 'there';
  return n.split(/\s+/)[0] ?? n;
}

function greeting(agent: AgentRow, me: Me | null): string[] {
  return [
    `Hey ${firstName(me)}, I'm ${agent.name}. Good to meet you.`,
    'What do you want me around for? Something specific, or more of a general extra pair of hands?',
  ];
}

function formatStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const sameDay = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return sameDay ? `Today ${time}` : `${d.toLocaleDateString()} ${time}`;
}

function payloadSummary(e: EventRow): string | null {
  const p = e.payload;
  if (!p || typeof p !== 'object') return null;
  const s = (p as { summary?: unknown }).summary;
  return typeof s === 'string' && s.trim() ? s.trim() : null;
}

type BotReply = { id: string; text: string; error?: boolean };

/** Map runtime events → user-facing chat bubbles (no tool/status spam). */
function botRepliesForTask(events: EventRow[], task: TaskRow): BotReply[] {
  const related = events.filter((e) => e.taskId === task.id);
  const out: BotReply[] = [];
  const seen = new Set<string>();

  const push = (id: string, text: string, error = false) => {
    const t = text.trim();
    if (!t || seen.has(id)) return;
    if (out.length && out[out.length - 1]?.text === t) return;
    seen.add(id);
    out.push({ id, text: t, error });
  };

  if (task.status === 'FAILED') {
    const failed = related.find((e) => e.type === 'task.failed');
    const raw = failed?.summary || task.errorMessage || 'Something went wrong.';
    push(failed?.id ?? `fail-${task.id}`, sanitizeErrorMessage(raw), true);
    return out;
  }

  const completed = related.find((e) => e.type === 'task.completed');
  if (completed) {
    const text =
      payloadSummary(completed) ||
      (completed.summary !== 'Task completed' ? completed.summary : null) ||
      related
        .filter((e) => e.type === 'task.status' && e.actor === 'agent' && e.summary && !STATUS_TRANSITION.test(e.summary))
        .map((e) => e.summary)
        .filter((s) => s && s !== 'Working')
        .at(-1) ||
      'Done.';
    push(completed.id, text);
    return out;
  }

  const failed = related.find((e) => e.type === 'task.failed');
  if (failed) {
    push(failed.id, sanitizeErrorMessage(failed.summary || task.errorMessage || 'Something went wrong.'), true);
    return out;
  }

  const narrations = related.filter(
    (e) =>
      e.type === 'task.status' &&
      e.actor === 'agent' &&
      e.summary &&
      e.summary !== 'Working' &&
      !STATUS_TRANSITION.test(e.summary),
  );
  const last = narrations.at(-1);
  if (last) push(last.id, last.summary);

  const approval = related.filter((e) => e.type === 'approval.requested').at(-1);
  if (approval) push(approval.id, approval.summary);

  return out;
}

function hasBotReply(events: EventRow[], task: TaskRow): boolean {
  return botRepliesForTask(events, task).length > 0;
}

function showThinking(tasks: TaskRow[], events: EventRow[], sending: boolean): boolean {
  if (sending) return true;
  return tasks.some((t) => RESPONDING_STATUSES.has(t.status) && !hasBotReply(events, t));
}

function BotBubble(props: { children?: ReactNode; error?: boolean }) {
  return <div className={`ob-bubble bot${props.error ? ' error' : ''}`}>{props.children}</div>;
}

function UserBubble(props: {
  text: string;
  image?: ChatImage | null;
  onOpenImage: (src: string, name: string, el: HTMLElement) => void;
}) {
  return (
    <div className="ob-msg user">
      <div className="ob-bubble user">
        {props.text ? <div className="ob-msg-text">{props.text}</div> : null}
        {props.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className="ob-msg-image"
            src={props.image.dataUrl}
            alt={props.image.name}
            role="button"
            tabIndex={0}
            onClick={(e) => props.onOpenImage(props.image!.dataUrl, props.image!.name, e.currentTarget)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                props.onOpenImage(props.image!.dataUrl, props.image!.name, e.currentTarget);
              }
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

export function ChatColumn(props: {
  me: Me | null;
  agent: AgentRow | null;
  tasks: TaskRow[];
  events: EventRow[];
  draft: string;
  sending: boolean;
  models?: SelectableModel[];
  pendingImage?: ChatImage | null;
  localErrors?: string[];
  onDraft: (v: string) => void;
  onSend: () => void;
  onSelectModel?: (providerId: string, modelId: string) => void;
  onPickImage?: (file: File) => void;
  onClearPendingImage?: () => void;
}) {
  const agent = props.agent;
  const avatar = agent ? parseBlobAvatar(agent.avatar) : null;
  const lines = agent ? greeting(agent, props.me) : [];
  const agentTasks = props.tasks.filter((t) => t.agentId === agent?.id).slice().reverse();
  const stamp = agentTasks[0]?.createdAt ?? agent?.createdAt;
  const thinking = agent ? showThinking(agentTasks, props.events, props.sending) : false;
  const [lightbox, setLightbox] = useState<LightboxTarget | null>(null);
  const centerRef = useRef<HTMLElement>(null);
  const focusedRef = useRef(false);

  function openLightbox(src: string, name: string, el: HTMLElement) {
    setLightbox({ src, name, originEl: el });
  }

  function takeImageFile(file: File | null | undefined) {
    if (!file || !file.type.startsWith('image/')) return;
    props.onPickImage?.(file);
  }

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!agent || !focusedRef.current) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            takeImageFile(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- takeImageFile closes over onPickImage
  }, [agent, props.onPickImage]);

  return (
    <section
      className="ob-center"
      ref={centerRef}
      tabIndex={-1}
      onFocusCapture={() => {
        focusedRef.current = true;
      }}
      onBlurCapture={(e) => {
        const next = e.relatedTarget as Node | null;
        if (!centerRef.current?.contains(next)) focusedRef.current = false;
      }}
    >
      <header className="ob-chat-head ob-drag">
        {agent && avatar ? (
          <span className="ob-no-drag" style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <Blob shape={avatar.shape} color={agent.accent} eyes={avatar.eyes} size="sm" animate={false} />
            {agent.name}
          </span>
        ) : (
          <span style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>OpenBot</span>
        )}
        <span style={{ flex: 1 }} />
      </header>
      {!agent ? (
        <div className="ob-empty-chat">Create a bot with + to start chatting.</div>
      ) : (
        <>
          <div className="ob-thread">
            {stamp ? <div className="ob-date">{formatStamp(stamp)}</div> : null}
            {lines.map((line) => (
              <div key={line} className="ob-msg bot">
                <BotBubble>{line}</BotBubble>
              </div>
            ))}
            {agentTasks.map((task) => {
              const replies = botRepliesForTask(props.events, task);
              const image = loadChatImage(task.id);
              const text = stripImageAttachNote(task.objective);
              return (
                <div key={task.id} style={{ display: 'contents' }}>
                  <UserBubble text={text} image={image} onOpenImage={openLightbox} />
                  {replies.map((r) => (
                    <div key={r.id} className="ob-msg bot">
                      <BotBubble error={r.error}>{r.text}</BotBubble>
                    </div>
                  ))}
                </div>
              );
            })}
            {(props.localErrors ?? []).map((err, i) => (
              <div key={`local-err-${i}`} className="ob-msg bot">
                <BotBubble error>{sanitizeErrorMessage(err)}</BotBubble>
              </div>
            ))}
          </div>
          {thinking && avatar ? (
            <div className="ob-think-dock" role="status" aria-live="polite">
              <Blob shape={avatar.shape} color={agent.accent} eyes={avatar.eyes} size="xs" animate="work" />
              <span>Thinking…</span>
            </div>
          ) : null}
          <div className="ob-composer-wrap">
            {props.pendingImage ? (
              <div className="ob-attach-chip">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  className="ob-attach-thumb"
                  src={props.pendingImage.dataUrl}
                  alt=""
                  role="button"
                  tabIndex={0}
                  onClick={(e) =>
                    openLightbox(props.pendingImage!.dataUrl, props.pendingImage!.name, e.currentTarget)
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openLightbox(props.pendingImage!.dataUrl, props.pendingImage!.name, e.currentTarget);
                    }
                  }}
                />
                <span className="ob-attach-meta">{props.pendingImage.name}</span>
                <button
                  type="button"
                  className="ob-icon-btn ob-attach-remove"
                  title="Remove image"
                  aria-label="Remove image"
                  onClick={() => props.onClearPendingImage?.()}
                >
                  <IconClose size={14} />
                </button>
              </div>
            ) : null}
            <form
              className="ob-composer"
              onSubmit={(e) => {
                e.preventDefault();
                props.onSend();
              }}
              onPaste={(e) => {
                const items = e.clipboardData?.items;
                if (!items) return;
                for (const item of items) {
                  if (item.type.startsWith('image/')) {
                    const file = item.getAsFile();
                    if (file) {
                      e.preventDefault();
                      takeImageFile(file);
                      return;
                    }
                  }
                }
              }}
            >
              <ComposerPlusMenu
                models={props.models ?? []}
                currentModel={agent.model}
                currentProvider={agent.modelProvider}
                onSelectModel={(providerId, modelId) => props.onSelectModel?.(providerId, modelId)}
                onPickImage={(file) => props.onPickImage?.(file)}
              />
              <input
                value={props.draft}
                onChange={(e) => props.onDraft(e.target.value)}
                placeholder={
                  props.pendingImage
                    ? `Image ready: ${props.pendingImage.name} — add a message`
                    : `Message ${agent.name}`
                }
                disabled={props.sending}
              />
              <button type="button" className="ob-icon-btn" title="Voice coming later" disabled>
                <IconMic />
              </button>
            </form>
          </div>
        </>
      )}
      <ImageLightbox target={lightbox} onClose={() => setLightbox(null)} />
    </section>
  );
}
