'use client';

import type { ReactNode } from 'react';
import { Blob, parseBlobAvatar, type BlobAvatar } from '@openbot/ui';
import { ComposerPlusMenu } from './composer-plus-menu';
import { IconGear, IconMic } from './icons';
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

function hasBotReply(events: EventRow[], taskId: string): boolean {
  return events.some((e) => e.taskId === taskId && e.type !== 'task.created');
}

function showTyping(tasks: TaskRow[], events: EventRow[], sending: boolean): boolean {
  if (sending) return true;
  return tasks.some((t) => RESPONDING_STATUSES.has(t.status) && !hasBotReply(events, t.id));
}

function BotRow(props: {
  avatar: BlobAvatar;
  accent: string;
  children?: ReactNode;
  typing?: boolean;
}) {
  return (
    <div className={`ob-msg bot${props.typing ? ' typing' : ''}`}>
      <Blob shape={props.avatar.shape} color={props.accent} eyes={props.avatar.eyes} size="xs" />
      {props.typing ? (
        <div className="ob-bubble bot ob-typing" aria-label="Responding" role="status">
          <span />
          <span />
          <span />
        </div>
      ) : (
        <div className="ob-bubble bot">{props.children}</div>
      )}
    </div>
  );
}

function UserRow(props: { children: ReactNode }) {
  return (
    <div className="ob-msg user">
      <div className="ob-bubble user">{props.children}</div>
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
  rightCollapsed?: boolean;
  models?: SelectableModel[];
  pendingImageName?: string | null;
  onDraft: (v: string) => void;
  onSend: () => void;
  onOpenRight?: () => void;
  onSelectModel?: (providerId: string, modelId: string) => void;
  onPickImage?: (file: File) => void;
}) {
  const agent = props.agent;
  const avatar = agent ? parseBlobAvatar(agent.avatar) : null;
  const lines = agent ? greeting(agent, props.me) : [];
  const agentTasks = props.tasks.filter((t) => t.agentId === agent?.id).slice().reverse();
  const stamp = agentTasks[0]?.createdAt ?? agent?.createdAt;
  const typing = agent ? showTyping(agentTasks, props.events, props.sending) : false;

  return (
    <section className="ob-center">
      <header className="ob-chat-head ob-drag">
        {agent && avatar ? (
          <span className="ob-no-drag" style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <Blob shape={avatar.shape} color={agent.accent} eyes={avatar.eyes} size="sm" />
            {agent.name}
          </span>
        ) : (
          <span style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>OpenBot</span>
        )}
        <span style={{ flex: 1 }} />
        {agent && props.rightCollapsed && props.onOpenRight ? (
          <button type="button" className="ob-icon-btn ob-no-drag" title="Show computer" onClick={props.onOpenRight}>
            <IconGear />
          </button>
        ) : null}
      </header>
      {!agent ? (
        <div className="ob-empty-chat">Create a bot with + to start chatting.</div>
      ) : (
        <>
          <div className="ob-thread">
            {stamp ? <div className="ob-date">{formatStamp(stamp)}</div> : null}
            {lines.map((line) => (
              <BotRow key={line} avatar={avatar!} accent={agent.accent}>
                {line}
              </BotRow>
            ))}
            {agentTasks.map((task) => {
              const related = props.events.filter((e) => e.taskId === task.id && e.type !== 'task.created');
              return (
                <div key={task.id} style={{ display: 'contents' }}>
                  <UserRow>{task.objective}</UserRow>
                  {related.map((e) => (
                    <BotRow key={e.id} avatar={avatar!} accent={agent.accent}>
                      {e.summary || e.type}
                    </BotRow>
                  ))}
                </div>
              );
            })}
            {typing && avatar ? <BotRow avatar={avatar} accent={agent.accent} typing /> : null}
          </div>
          <div className="ob-composer-wrap">
            <form
              className="ob-composer"
              onSubmit={(e) => {
                e.preventDefault();
                props.onSend();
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
                  props.pendingImageName
                    ? `Image ready: ${props.pendingImageName} — add a message`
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
    </section>
  );
}
