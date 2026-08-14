'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  Blob,
  DEFAULT_BOT_ACCENT,
  DEFAULT_BOT_AVATAR,
  OPENBOT_BRAND_COLOR,
  serializeBlobAvatar,
} from '@openbot/ui';
import { api } from '@/lib/api';
import { updateActionVisible, useDesktopUpdateStatus } from '@/lib/desktop-update';
import { CommandPalette } from '../command-palette';
import { BotRail } from './bot-rail';
import { ChatColumn } from './chat-column';
import { IconCloudUpload } from './icons';
import { RightPanel } from './right-panel';
import { SettingsPanel } from './settings-panel';
import type { AgentRow, EventRow, Me, RightMode, RoutineRow, SelectableModel, TaskRow } from './types';
import './desktop-shell.css';

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    /* ignore */
  }
}

export function DesktopShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const selectedId = useMemo(() => {
    const m = path.match(/^\/agents\/([^/]+)$/);
    return m?.[1] && m[1] !== 'new' ? m[1] : null;
  }, [path]);
  const shortcut = path.startsWith('/approvals') ? 'approvals' : path.startsWith('/computers') ? 'computers' : null;
  const chatRoute = path === '/' || Boolean(selectedId);

  const [me, setMe] = useState<Me | null>(null);
  const [agents, setAgents] = useState<AgentRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [routines, setRoutines] = useState<RoutineRow[]>([]);
  const [routine, setRoutine] = useState<RoutineRow | null>(null);
  const [runs, setRuns] = useState<TaskRow[]>([]);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [mode, setMode] = useState<RightMode>('computer');
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [modal, setModal] = useState<
    'plugins' | 'about' | 'help' | 'trigger' | 'settings' | 'providers-gate' | 'update' | null
  >(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [models, setModels] = useState<SelectableModel[]>([]);
  const [pendingImage, setPendingImage] = useState<{ name: string; dataUrl: string } | null>(null);
  const [settingsSection, setSettingsSection] = useState<'profile' | 'providers' | 'about'>('profile');
  const [pendingCreateAfterGate, setPendingCreateAfterGate] = useState(false);
  const { status: updateStatus, downloadUpdate, installUpdate } = useDesktopUpdateStatus();

  const agent = agents.find((a) => a.id === selectedId) ?? null;
  const showRight = chatRoute && Boolean(agent) && !rightCollapsed;

  async function openUpdateFlow() {
    setProfileOpen(false);
    if (updateStatus.state === 'available') {
      await downloadUpdate();
    }
    setModal('update');
  }

  useEffect(() => {
    setRailCollapsed(readFlag('openbot.railCollapsed'));
    setRightCollapsed(readFlag('openbot.inspectorCollapsed'));
  }, []);

  useEffect(() => {
    if (!profileOpen) return;
    const close = () => setProfileOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [profileOpen]);

  async function loadAgents() {
    const r = await api<{ agents: AgentRow[] }>('/api/v1/agents');
    setAgents(r.agents);
    return r.agents;
  }

  async function loadTasks(agentId?: string) {
    const q = agentId ? `?agentId=${encodeURIComponent(agentId)}` : '';
    const r = await api<{ tasks: TaskRow[] }>(`/api/v1/tasks${q}`);
    setTasks(r.tasks);
  }

  async function loadModels() {
    const r = await api<{ models: SelectableModel[] }>('/api/v1/providers/models');
    setModels(r.models);
  }

  useEffect(() => {
    api<{ user: Me }>('/api/v1/me')
      .then((r) => {
        setMe(r.user);
        setAuthError(null);
      })
      .catch((e: Error) => setAuthError(e.message));
    loadAgents().catch(() => undefined);
    loadTasks().catch(() => undefined);
    loadModels().catch(() => undefined);
  }, []);

  // Keep rail badges fresh for active work across agents.
  useEffect(() => {
    const id = window.setInterval(() => {
      void loadTasks().catch(() => undefined);
      void loadAgents().catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setEvents([]);
      setRoutines([]);
      setRoutine(null);
      setMode('computer');
      return;
    }
    api<{ events: EventRow[] }>(`/api/v1/agents/${selectedId}/events`)
      .then((r) => setEvents(r.events))
      .catch(() => undefined);
    api<{ routines: RoutineRow[] }>(`/api/v1/agents/${selectedId}/routines`)
      .then((r) => setRoutines(r.routines))
      .catch(() => undefined);
    loadTasks(selectedId).catch(() => undefined);
    const es = new EventSource(`/api/v1/events/agents/${selectedId}`, { withCredentials: true });
    es.onmessage = (m) => {
      try {
        const ev = JSON.parse(m.data) as EventRow;
        setEvents((prev) => [...prev, ev]);
        // Keep task status fresh so the typing bubble clears when work settles.
        void loadTasks(selectedId);
      } catch {
        /* ignore */
      }
    };
    return () => es.close();
  }, [selectedId]);

  useEffect(() => {
    if (!routine) return;
    api<{ routine: RoutineRow; runs: TaskRow[] }>(`/api/v1/routines/${routine.id}`)
      .then((r) => {
        setRoutine(r.routine);
        setRuns(r.runs);
      })
      .catch(() => undefined);
  }, [routine?.id]);

  async function createBot(opts?: { allowDemo?: boolean }) {
    if (!opts?.allowDemo) {
      try {
        const status = await api<{ configuredCount: number; demo: boolean }>('/api/v1/providers');
        if (status.configuredCount === 0) {
          setPendingCreateAfterGate(true);
          setSettingsSection('providers');
          setModal('providers-gate');
          return;
        }
      } catch {
        /* proceed if providers API unavailable */
      }
    }
    const res = await api<{ id: string; agent: AgentRow }>('/api/v1/agents', {
      method: 'POST',
      body: JSON.stringify({
        name: 'New Bot',
        accent: DEFAULT_BOT_ACCENT,
        avatar: serializeBlobAvatar(DEFAULT_BOT_AVATAR),
        systemInstructions: 'You are a careful OpenBot teammate. Prefer small verified steps.',
      }),
    });
    await loadAgents();
    setMode('computer');
    setRightCollapsed(false);
    writeFlag('openbot.inspectorCollapsed', false);
    setModal(null);
    setPendingCreateAfterGate(false);
    router.push(`/agents/${res.id}`);
  }

  async function send() {
    if (!agent || (!draft.trim() && !pendingImage) || sending) return;
    setSending(true);
    const text = draft.trim();
    const image = pendingImage;
    const objective = image
      ? `${text || 'Please look at this image.'}\n\n(Image attached: ${image.name})`
      : text;
    setDraft('');
    setPendingImage(null);
    try {
      await api('/api/v1/tasks', {
        method: 'POST',
        body: JSON.stringify({
          agentId: agent.id,
          objective,
          title: (text || image?.name || 'Task').slice(0, 80),
          planFirst: false,
          vmId: agent.vmId,
        }),
      });
      await loadTasks(agent.id);
    } finally {
      setSending(false);
    }
  }

  async function patchAgent(patch: Partial<AgentRow> & { avatar?: string }) {
    if (!agent) return;
    const r = await api<{ agent: AgentRow }>(`/api/v1/agents/${agent.id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (r.agent) setAgents((prev) => prev.map((a) => (a.id === r.agent.id ? { ...a, ...r.agent } : a)));
  }

  async function createRoutine() {
    if (!agent) return;
    const r = await api<{ id: string; routine: RoutineRow }>('/api/v1/routines', {
      method: 'POST',
      body: JSON.stringify({ agentId: agent.id, enabled: true }),
    });
    setRoutines((prev) => [r.routine, ...prev]);
    setRoutine(r.routine);
    setRuns([]);
    setMode('routine');
  }

  async function patchRoutine(patch: Partial<RoutineRow>) {
    if (!routine) return;
    const r = await api<{ routine: RoutineRow }>(`/api/v1/routines/${routine.id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (r.routine) {
      setRoutine(r.routine);
      setRoutines((prev) => prev.map((x) => (x.id === r.routine.id ? r.routine : x)));
    }
  }

  async function deleteRoutine() {
    if (!routine) return;
    await api(`/api/v1/routines/${routine.id}`, { method: 'DELETE' });
    setRoutines((prev) => prev.filter((x) => x.id !== routine.id));
    setRoutine(null);
    setMode('computer');
  }

  async function testRun() {
    if (!routine) return;
    await api(`/api/v1/routines/${routine.id}/test-run`, { method: 'POST' });
    const r = await api<{ routine: RoutineRow; runs: TaskRow[] }>(`/api/v1/routines/${routine.id}`);
    setRoutine(r.routine);
    setRuns(r.runs);
    if (agent) await loadTasks(agent.id);
  }

  async function addTrigger(minutes: number) {
    if (!routine) return;
    await patchRoutine({
      triggers: [...routine.triggers, { id: `trg_${Date.now()}`, type: 'interval', minutes }],
    });
    setModal(null);
  }

  async function logout() {
    await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'include' }).catch(() => undefined);
    window.location.href = '/login';
  }

  const shellClass = [
    'ob-shell',
    railCollapsed ? 'rail-collapsed' : '',
    showRight ? '' : 'right-hidden',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={shellClass}>
      <BotRail
        me={me}
        agents={agents}
        tasks={tasks}
        selectedId={selectedId}
        query={query}
        collapsed={railCollapsed}
        shortcut={shortcut}
        profileOpen={profileOpen}
        onQuery={setQuery}
        onSelect={(id) => {
          setProfileOpen(false);
          setMode('computer');
          router.push(`/agents/${id}`);
        }}
        onCreate={() => void createBot()}
        onApprovals={() => router.push('/approvals')}
        onComputers={() => router.push('/computers')}
        onPlugins={() => setModal('plugins')}
        onToggleRail={() => {
          const next = !railCollapsed;
          setRailCollapsed(next);
          writeFlag('openbot.railCollapsed', next);
        }}
        onToggleProfile={() => setProfileOpen((v) => !v)}
        onSettings={() => {
          setProfileOpen(false);
          setSettingsSection('profile');
          setModal('settings');
        }}
        onAbout={() => {
          setProfileOpen(false);
          setModal('about');
        }}
        onHelp={() => {
          setProfileOpen(false);
          setModal('help');
        }}
        onLogout={() => void logout()}
        updateStatus={updateStatus}
        onDownloadUpdate={() => void openUpdateFlow()}
      />
      {chatRoute ? (
        <ChatColumn
          me={me}
          agent={agent}
          tasks={tasks.filter((t) => t.agentId === selectedId)}
          events={events}
          draft={draft}
          sending={sending}
          rightCollapsed={rightCollapsed}
          models={models}
          pendingImageName={pendingImage?.name ?? null}
          onDraft={setDraft}
          onSend={() => void send()}
          onOpenRight={() => {
            setRightCollapsed(false);
            writeFlag('openbot.inspectorCollapsed', false);
          }}
          onSelectModel={(providerId, modelId) => {
            void patchAgent({ modelProvider: providerId, model: modelId });
          }}
          onPickImage={(file) => {
            const reader = new FileReader();
            reader.onload = () => {
              setPendingImage({ name: file.name, dataUrl: String(reader.result ?? '') });
            };
            reader.readAsDataURL(file);
          }}
        />
      ) : (
        <div className="ob-page">{children}</div>
      )}
      <RightPanel
        agent={agent}
        mode={mode}
        collapsed={!showRight}
        routines={routines}
        routine={routine}
        runs={runs}
        onMode={setMode}
        onCollapse={() => {
          setRightCollapsed(true);
          writeFlag('openbot.inspectorCollapsed', true);
        }}
        onPatchAgent={(p) => void patchAgent(p)}
        onCreateRoutine={() => void createRoutine()}
        onOpenRoutine={(id) => {
          const found = routines.find((r) => r.id === id) ?? null;
          setRoutine(found);
          setMode('routine');
        }}
        onPatchRoutine={(p) => void patchRoutine(p)}
        onDeleteRoutine={() => void deleteRoutine()}
        onTestRun={() => void testRun()}
        onAddTrigger={() => setModal('trigger')}
      />
      {authError && !me ? (
        <div className="ob-modal-back">
          <div className="ob-modal">
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>Sign in required</h2>
            <p style={{ marginTop: 8, color: 'var(--color-text-secondary)', fontSize: 13 }}>{authError}</p>
            <button type="button" className="ob-btn primary" style={{ marginTop: 16 }} onClick={() => router.push('/login')}>
              Sign in
            </button>
          </div>
        </div>
      ) : null}
      {modal === 'settings' || modal === 'providers-gate' ? (
        <div className="ob-modal-back" onClick={() => setModal(null)}>
          <div className="ob-modal ob-modal-wide" onClick={(e) => e.stopPropagation()}>
            <SettingsPanel
              me={me}
              initialSection={settingsSection}
              gateMode={modal === 'providers-gate'}
              onMe={setMe}
              onClose={() => {
                setModal(null);
                setPendingCreateAfterGate(false);
                void loadModels();
              }}
              onContinueDemo={() => {
                void createBot({ allowDemo: true });
              }}
            />
            {modal === 'providers-gate' && pendingCreateAfterGate ? (
              <div style={{ padding: '0 20px 16px', display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="ob-btn primary"
                  onClick={() => {
                    void loadModels().then(() => createBot({ allowDemo: true }));
                  }}
                >
                  Create bot
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
      {modal === 'plugins' ? (
        <Modal title="Plugins" onClose={() => setModal(null)}>
          Plugins are not enabled in this build.
        </Modal>
      ) : null}
      {modal === 'about' ? (
        <Modal title="About OpenBot" onClose={() => setModal(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
            <Blob shape="cloud" color={OPENBOT_BRAND_COLOR} eyes="dashes" size="md" animate={false} />
            <p style={{ margin: 0 }}>
              Persistent AI bots with isolated virtual computers. This is a local desktop build.
            </p>
          </div>
        </Modal>
      ) : null}
      {modal === 'help' ? (
        <Modal title="Help" onClose={() => setModal(null)}>
          Create a bot with +, message it in the center, and use Routines on the right for recurring tasks. Approvals and Computers are in the shortcut tiles.
        </Modal>
      ) : null}
      {modal === 'update' ? (
        <div className="ob-modal-back" onClick={() => setModal(null)}>
          <div className="ob-modal ob-update-modal" onClick={(e) => e.stopPropagation()}>
            <h2>Update ready</h2>
            <p>
              Restart to finish installing OpenBot {updateStatus.version || 'update'}. Your agents and work will be right
              where you left them.
            </p>
            {updateStatus.state === 'downloading' ? (
              <p className="ob-update-progress">
                Downloading{updateStatus.percent != null ? `… ${updateStatus.percent}%` : '…'}
              </p>
            ) : null}
            {updateStatus.state === 'error' && updateStatus.message ? (
              <p className="ob-update-progress">{updateStatus.message}</p>
            ) : null}
            <div className="ob-update-actions">
              <button type="button" className="ob-btn ghost" onClick={() => setModal(null)}>
                Not now
              </button>
              <button
                type="button"
                className="ob-btn primary ob-update-restart"
                disabled={updateStatus.state === 'downloading' || !updateActionVisible(updateStatus)}
                onClick={() => {
                  if (updateStatus.state === 'available') {
                    void downloadUpdate();
                    return;
                  }
                  void installUpdate();
                }}
              >
                <IconCloudUpload size={15} /> Restart to update
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {modal === 'trigger' ? (
        <div className="ob-modal-back" onClick={() => setModal(null)}>
          <div className="ob-modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>When to run</h2>
            <p style={{ margin: '8px 0 12px', color: 'var(--color-text-secondary)', fontSize: 13 }}>
              Interval triggers fire while OpenBot is running.
            </p>
            {[
              { label: 'Every 5 minutes', minutes: 5 },
              { label: 'Every 15 minutes', minutes: 15 },
              { label: 'Every 30 minutes', minutes: 30 },
              { label: 'Every hour', minutes: 60 },
            ].map((opt) => (
              <button
                key={opt.minutes}
                type="button"
                className="ob-add"
                style={{ marginBottom: 6 }}
                onClick={() => void addTrigger(opt.minutes)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <CommandPalette />
    </div>
  );
}

function Modal(props: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="ob-modal-back" onClick={props.onClose}>
      <div className="ob-modal" onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>{props.title}</h2>
        <p style={{ marginTop: 8, color: 'var(--color-text-secondary)', fontSize: 13, lineHeight: 1.45 }}>{props.children}</p>
        <button type="button" className="ob-btn primary" style={{ marginTop: 16 }} onClick={props.onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
