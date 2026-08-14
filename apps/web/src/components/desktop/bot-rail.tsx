'use client';

import { Blob, parseBlobAvatar, type BlobStatus } from '@openbot/ui';
import { ProfileMenu } from './profile-menu';
import {
  IconChevronLeft,
  IconClipboard,
  IconExpand,
  IconGrid,
  IconPlus,
  IconPlug,
  IconSearch,
} from './icons';
import type { AgentRow, Me, TaskRow } from './types';
import type { RailPrefs } from './rail-prefs';

const WORKING_TASK = new Set([
  'CREATED',
  'QUEUED',
  'PLANNING',
  'EXECUTING',
  'TOOL_CALL',
  'OBSERVING',
  'VERIFYING',
  'RECOVERING',
  'WORKING',
]);

const WAITING_TASK = new Set([
  'WAITING_FOR_USER',
  'WAITING_FOR_AUTH',
  'WAITING_FOR_APPROVAL',
  'AWAITING_APPROVAL',
  'WAITING',
  'PAUSED',
]);

/** Badge only for active work (green) or waiting-on-user (amber). Idle → no badge. */
function railStatusDot(agent: AgentRow, tasks: TaskRow[]): BlobStatus | null {
  const mine = tasks.filter((t) => t.agentId === agent.id);
  if (mine.some((t) => WORKING_TASK.has(t.status)) || agent.status === 'WORKING') return 'working';
  if (mine.some((t) => WAITING_TASK.has(t.status)) || agent.status === 'WAITING' || agent.status === 'PAUSED') {
    return 'waiting';
  }
  if (agent.status === 'ERROR') return 'error';
  return null;
}

function timeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function sortRailAgents(agents: AgentRow[], prefs: RailPrefs): AgentRow[] {
  const pinRank = new Map(prefs.pinned.map((id, i) => [id, i]));
  return [...agents].sort((a, b) => {
    const ap = pinRank.has(a.id);
    const bp = pinRank.has(b.id);
    if (ap && bp) return (pinRank.get(a.id)! - pinRank.get(b.id)!);
    if (ap) return -1;
    if (bp) return 1;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
}

export function BotRail(props: {
  me: Me | null;
  agents: AgentRow[];
  tasks: TaskRow[];
  selectedId: string | null;
  query: string;
  collapsed: boolean;
  shortcut: 'approvals' | 'computers' | null;
  profileOpen: boolean;
  railPrefs: RailPrefs;
  onQuery: (q: string) => void;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onApprovals: () => void;
  onComputers: () => void;
  onPlugins: () => void;
  onToggleRail: () => void;
  onToggleProfile: () => void;
  onSettings: () => void;
  onAbout: () => void;
  onHelp: () => void;
  onLogout: () => void;
  onContextMenu: (agentId: string, x: number, y: number) => void;
}) {
  const visible = props.agents.filter((a) => !props.railPrefs.hidden.includes(a.id));
  const filtered = sortRailAgents(
    visible.filter((a) => a.name.toLowerCase().includes(props.query.toLowerCase())),
    props.railPrefs,
  );
  const latestByAgent = new Map<string, TaskRow>();
  for (const t of props.tasks) {
    if (!latestByAgent.has(t.agentId)) latestByAgent.set(t.agentId, t);
  }

  const openCtx = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    props.onContextMenu(id, e.clientX, e.clientY);
  };

  const profile = (
    <ProfileMenu
      me={props.me}
      open={props.profileOpen}
      collapsed={props.collapsed}
      onToggle={props.onToggleProfile}
      onSettings={props.onSettings}
      onAbout={props.onAbout}
      onHelp={props.onHelp}
      onLogout={props.onLogout}
    />
  );

  if (props.collapsed) {
    return (
      <aside className="ob-rail">
        <div className="ob-rail-top ob-drag">
          <button type="button" className="ob-icon-btn ob-no-drag" title="Expand" onClick={props.onToggleRail}>
            <IconExpand />
          </button>
        </div>
        <div className="ob-collapsed-stack ob-no-drag">
          <button type="button" title="Create new Bot" onClick={props.onCreate}>
            <IconPlus />
          </button>
          <button type="button" title="Approvals" onClick={props.onApprovals}>
            <IconClipboard size={20} />
          </button>
          <button type="button" title="Computers" onClick={props.onComputers}>
            <IconGrid size={20} />
          </button>
          {filtered.map((a) => {
            const avatar = parseBlobAvatar(a.avatar);
            const status = railStatusDot(a, props.tasks);
            const unread = props.railPrefs.unread.includes(a.id);
            return (
              <button
                key={a.id}
                type="button"
                className={`${a.id === props.selectedId ? 'selected' : ''}${unread ? ' unread' : ''}`}
                title={a.name}
                onClick={() => props.onSelect(a.id)}
                onContextMenu={(e) => openCtx(e, a.id)}
              >
                <Blob
                  shape={avatar.shape}
                  color={a.accent}
                  eyes={avatar.eyes}
                  size="sm"
                  statusDot={status}
                  animate={status === 'working' ? 'work' : 'idle'}
                />
              </button>
            );
          })}
        </div>
        {profile}
      </aside>
    );
  }

  return (
    <aside className="ob-rail">
      <div className="ob-rail-top ob-drag">
        <button type="button" className="ob-icon-btn ob-no-drag" title="Collapse sidebar" onClick={props.onToggleRail}>
          <IconChevronLeft />
        </button>
        <label className="ob-search ob-no-drag">
          <IconSearch />
          <input
            value={props.query}
            onChange={(e) => props.onQuery(e.target.value)}
            placeholder="Search"
          />
        </label>
        <button type="button" className="ob-icon-btn ob-no-drag" title="Create new Bot" onClick={props.onCreate}>
          <IconPlus />
        </button>
      </div>
      <div className="ob-tiles ob-no-drag">
        <button
          type="button"
          className={`ob-tile${props.shortcut === 'approvals' ? ' active' : ''}`}
          title="Approvals"
          onClick={props.onApprovals}
        >
          <IconClipboard />
        </button>
        <button
          type="button"
          className={`ob-tile${props.shortcut === 'computers' ? ' active' : ''}`}
          title="Computers"
          onClick={props.onComputers}
        >
          <IconGrid />
        </button>
      </div>
      <div className="ob-bot-list ob-no-drag">
        {filtered.length === 0 ? (
          <p className="ob-bot-snip" style={{ padding: '12px 8px' }}>
            {props.agents.length === 0
              ? 'No bots yet. Press + to create one.'
              : visible.length === 0
                ? 'All bots are hidden. Create a new one or restore from prefs.'
                : 'No matches.'}
          </p>
        ) : (
          filtered.map((a) => {
            const avatar = parseBlobAvatar(a.avatar);
            const latest = latestByAgent.get(a.id);
            const status = railStatusDot(a, props.tasks);
            const unread = props.railPrefs.unread.includes(a.id);
            const pinned = props.railPrefs.pinned.includes(a.id);
            return (
              <button
                key={a.id}
                type="button"
                className={`ob-bot-row${a.id === props.selectedId ? ' selected' : ''}${unread ? ' unread' : ''}${pinned ? ' pinned' : ''}`}
                onClick={() => props.onSelect(a.id)}
                onContextMenu={(e) => openCtx(e, a.id)}
              >
                <Blob
                  shape={avatar.shape}
                  color={a.accent}
                  eyes={avatar.eyes}
                  size="sm"
                  statusDot={status}
                  animate={status === 'working' ? 'work' : 'idle'}
                />
                <div className="ob-bot-meta">
                  <div className="ob-bot-name">
                    <span>{a.name}</span>
                    <span className="ob-bot-time">{timeLabel(latest?.createdAt ?? a.updatedAt)}</span>
                  </div>
                  <div className="ob-bot-snip">{latest?.title || a.title || 'Good to meet you.'}</div>
                </div>
                {unread ? <span className="ob-unread-dot" aria-hidden /> : null}
              </button>
            );
          })
        )}
      </div>
      <button type="button" className="ob-plugins ob-no-drag" onClick={props.onPlugins}>
        <IconPlug /> Plugins
      </button>
      {profile}
    </aside>
  );
}
