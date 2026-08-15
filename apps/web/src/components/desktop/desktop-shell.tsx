'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Blob,
  DEFAULT_BOT_ACCENT,
  DEFAULT_BOT_AVATAR,
  OPENBOT_BRAND_COLOR,
  serializeBlobAvatar,
  type BlobAvatar,
} from '@openbot/ui';
import { api } from '@/lib/api';
import { ComputerDock } from '../computer/computer-dock';
import { CommandPalette } from '../command-palette';
import { BotContextMenu, type BotContextMenuState } from './bot-context-menu';
import { BotRail } from './bot-rail';
import { ChatColumn } from './chat-column';
import { CreateBotWidget } from './create-bot-widget';
import { IconComputer } from './icons';
import { readRailPrefs, setPinned, toggleId, writeRailPrefs, type RailPrefs } from './rail-prefs';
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
  const searchParams = useSearchParams();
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
    'plugins' | 'about' | 'help' | 'trigger' | 'settings' | 'providers-gate' | 'create-bot' | null
  >(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [models, setModels] = useState<SelectableModel[]>([]);
  const [pendingImage, setPendingImage] = useState<{ name: string; dataUrl: string } | null>(null);
  const [settingsSection, setSettingsSection] = useState<'profile' | 'providers' | 'about'>('profile');
  const [pendingCreateAfterGate, setPendingCreateAfterGate] = useState(false);
  const [skipProviderGate, setSkipProviderGate] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createTitle, setCreateTitle] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createAvatar, setCreateAvatar] = useState<BlobAvatar>({ ...DEFAULT_BOT_AVATAR });
  const [createAccent, setCreateAccent] = useState(DEFAULT_BOT_ACCENT);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [railPrefs, setRailPrefs] = useState<RailPrefs>({ pinned: [], unread: [], hidden: [] });
  const [ctxMenu, setCtxMenu] = useState<BotContextMenuState | null>(null);
  const [computerOpen, setComputerOpen] = useState(false);
  const [computerVmId, setComputerVmId] = useState<string | null>(null);

  const agent = agents.find((a) => a.id === selectedId) ?? null;
  const hasRight = chatRoute && Boolean(agent);
  const showRight = hasRight && !rightCollapsed && !computerOpen;
  const showComputerDock = chatRoute && Boolean(agent) && computerOpen && Boolean(computerVmId);

  useEffect(() => {
    setRailCollapsed(readFlag('openbot.railCollapsed'));
    setRightCollapsed(readFlag('openbot.inspectorCollapsed'));
    setComputerOpen(readFlag('openbot.computerOpen'));
    try {
      const vm = localStorage.getItem('openbot.computerVmId');
      if (vm) setComputerVmId(vm);
    } catch {
      /* ignore */
    }
  }, []);

  // Restore in-shell computer when returning to a chat with a remembered VM.
  useEffect(() => {
    if (!selectedId) return;
    if (readFlag('openbot.computerOpen')) {
      setComputerOpen(true);
      try {
        const vm = localStorage.getItem('openbot.computerVmId');
        if (vm) setComputerVmId(vm);
      } catch {
        /* ignore */
      }
    }
  }, [selectedId]);

  useEffect(() => {
    if (!agent) {
      return;
    }
    if (computerOpen && agent.vmId && (!computerVmId || computerVmId !== agent.vmId)) {
      setComputerVmId(agent.vmId);
      try {
        localStorage.setItem('openbot.computerVmId', agent.vmId);
      } catch {
        /* ignore */
      }
    }
  }, [agent, computerOpen, computerVmId]);

  useEffect(() => {
    setRailPrefs(readRailPrefs(me?.id));
  }, [me?.id]);

  useEffect(() => {
    if (searchParams.get('createBot') === '1') {
      openCreateDialog();
      router.replace(path === '/' ? '/' : path.split('?')[0] || '/');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open once from query
  }, [searchParams]);

  useEffect(() => {
    if (!profileOpen) return;
    const close = () => setProfileOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [profileOpen]);

  function persistRailPrefs(next: RailPrefs) {
    setRailPrefs(next);
    writeRailPrefs(me?.id, next);
  }

  function openCreateDialog() {
    setCreateName('');
    setCreateTitle('');
    setCreateDescription('');
    setCreateAvatar({ ...DEFAULT_BOT_AVATAR });
    setCreateAccent(DEFAULT_BOT_ACCENT);
    setCreateError(null);
    setModal('create-bot');
  }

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
      .then((r) => {
        // Replace (do not append) — avoids duplicating history on remount / Strict Mode.
        const seen = new Set<string>();
        setEvents(
          r.events.filter((e) => {
            if (!e?.id || seen.has(e.id)) return false;
            seen.add(e.id);
            return true;
          }),
        );
      })
      .catch(() => undefined);
    api<{ routines: RoutineRow[] }>(`/api/v1/agents/${selectedId}/routines`)
      .then((r) => setRoutines(r.routines))
      .catch(() => undefined);
    loadTasks(selectedId).catch(() => undefined);
    const es = new EventSource(`/api/v1/events/agents/${selectedId}`, { withCredentials: true });
    es.onmessage = (m) => {
      try {
        const ev = JSON.parse(m.data) as EventRow;
        if (!ev?.id) return;
        setEvents((prev) => (prev.some((x) => x.id === ev.id) ? prev : [...prev, ev]));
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

  async function ensureProvidersOrGate(): Promise<boolean> {
    try {
      const status = await api<{ configuredCount: number; demo: boolean }>('/api/v1/providers');
      if (status.configuredCount === 0) {
        setPendingCreateAfterGate(true);
        setSettingsSection('providers');
        setModal('providers-gate');
        return false;
      }
    } catch {
      /* proceed if providers API unavailable */
    }
    return true;
  }

  async function createBot(opts?: {
    allowDemo?: boolean;
    name?: string;
    title?: string;
    description?: string;
    accent?: string;
    avatar?: BlobAvatar;
    openSettings?: boolean;
  }) {
    if (!opts?.allowDemo && !skipProviderGate) {
      const ok = await ensureProvidersOrGate();
      if (!ok) return;
    }
    const name = (opts?.name ?? createName).trim();
    const description = (opts?.description ?? createDescription).trim();
    const title = (opts?.title ?? createTitle).trim();
    const accent = opts?.accent ?? createAccent;
    const avatar = opts?.avatar ?? createAvatar;
    if (!name) {
      setCreateError('Name is required.');
      setModal('create-bot');
      return;
    }
    if (!description) {
      setCreateError('Description is required.');
      setModal('create-bot');
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const res = await api<{ id: string; agent: AgentRow }>('/api/v1/agents', {
        method: 'POST',
        body: JSON.stringify({
          name,
          title,
          description,
          accent,
          avatar: serializeBlobAvatar(avatar),
          systemInstructions: 'You are a careful OpenBot teammate. Prefer small verified steps.',
        }),
      });
      await loadAgents();
      setMode(opts?.openSettings ? 'settings' : 'computer');
      setRightCollapsed(false);
      writeFlag('openbot.inspectorCollapsed', false);
      setModal(null);
      setPendingCreateAfterGate(false);
      setSkipProviderGate(false);
      setCreateName('');
      setCreateTitle('');
      setCreateDescription('');
      setCreateAvatar({ ...DEFAULT_BOT_AVATAR });
      setCreateAccent(DEFAULT_BOT_ACCENT);
      router.push(`/agents/${res.id}`);
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : 'Could not create bot.');
      setModal('create-bot');
    } finally {
      setCreating(false);
    }
  }

  async function duplicateBot(source: AgentRow) {
    setCtxMenu(null);
    const ok = await ensureProvidersOrGate();
    if (!ok) return;
    const res = await api<{ id: string; agent: AgentRow }>('/api/v1/agents', {
      method: 'POST',
      body: JSON.stringify({
        name: `${source.name} copy`,
        title: source.title ?? '',
        description: source.description || `Copy of ${source.name}`,
        accent: source.accent,
        avatar: source.avatar ?? serializeBlobAvatar(DEFAULT_BOT_AVATAR),
        systemInstructions: 'You are a careful OpenBot teammate. Prefer small verified steps.',
        modelProvider: source.modelProvider,
        model: source.model,
      }),
    });
    await loadAgents();
    setMode('computer');
    setRightCollapsed(false);
    writeFlag('openbot.inspectorCollapsed', false);
    router.push(`/agents/${res.id}`);
  }

  async function deleteBot(id: string) {
    setCtxMenu(null);
    const target = agents.find((a) => a.id === id);
    const label = target?.name ?? 'this bot';
    if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return;
    await api(`/api/v1/agents/${id}`, { method: 'DELETE' });
    persistRailPrefs({
      pinned: railPrefs.pinned.filter((x) => x !== id),
      unread: railPrefs.unread.filter((x) => x !== id),
      hidden: railPrefs.hidden.filter((x) => x !== id),
    });
    await loadAgents();
    if (selectedId === id) {
      setMode('computer');
      router.push('/');
    }
  }

  function markSelectedRead(id: string) {
    if (!railPrefs.unread.includes(id)) return;
    persistRailPrefs({ ...railPrefs, unread: railPrefs.unread.filter((x) => x !== id) });
  }

  async function openComputer() {
    if (!agent) return;
    let vmId = agent.vmId ?? computerVmId;
    if (!vmId) {
      const created = await api<{ id?: string }>(`/api/v1/agents/${agent.id}/computer`, {
        method: 'POST',
      }).catch(() => ({ id: undefined }));
      vmId = created.id ?? null;
      if (vmId) {
        setAgents((prev) => prev.map((a) => (a.id === agent.id ? { ...a, vmId } : a)));
      }
    }
    if (!vmId) {
      setMode('computer');
      setRightCollapsed(false);
      writeFlag('openbot.inspectorCollapsed', false);
      return;
    }
    setComputerVmId(vmId);
    setComputerOpen(true);
    writeFlag('openbot.computerOpen', true);
    try {
      localStorage.setItem('openbot.computerVmId', vmId);
    } catch {
      /* ignore */
    }
    // Ensure chat route so dock stays in-shell (never navigate away to /computers/:id).
    if (!selectedId) router.push(`/agents/${agent.id}`);
  }

  function closeComputer() {
    setComputerOpen(false);
    writeFlag('openbot.computerOpen', false);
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
          // Plan must pass before any tool/computer execution.
          planFirst: true,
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
    hasRight || showComputerDock ? '' : 'right-hidden',
    hasRight && !showRight && !showComputerDock ? 'right-collapsed' : '',
    showComputerDock ? 'computer-open' : '',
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
        railPrefs={railPrefs}
        onQuery={setQuery}
        onSelect={(id) => {
          setProfileOpen(false);
          setCtxMenu(null);
          markSelectedRead(id);
          setMode('computer');
          router.push(`/agents/${id}`);
        }}
        onCreate={() => {
          setCtxMenu(null);
          openCreateDialog();
        }}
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
        onContextMenu={(agentId, x, y) => {
          setProfileOpen(false);
          markSelectedRead(agentId);
          setCtxMenu({
            agentId,
            x,
            y,
            pinned: railPrefs.pinned.includes(agentId),
            unread: railPrefs.unread.includes(agentId),
          });
          if (selectedId !== agentId) {
            setMode('computer');
            router.push(`/agents/${agentId}`);
          }
        }}
      />
      {chatRoute ? (
        <ChatColumn
          me={me}
          agent={agent}
          tasks={tasks.filter((t) => t.agentId === selectedId)}
          events={events}
          draft={draft}
          sending={sending}
          models={models}
          pendingImageName={pendingImage?.name ?? null}
          onDraft={setDraft}
          onSend={() => void send()}
          onOpenComputer={() => void openComputer()}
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
      {agent && !showRight && !showComputerDock ? (
        <button
          type="button"
          className="ob-titlebar-computer ob-no-drag"
          title={`Open ${agent.name}'s computer`}
          aria-label="Open computer"
          onClick={() => void openComputer()}
        >
          <IconComputer size={16} />
        </button>
      ) : null}
      {showComputerDock && computerVmId ? (
        <ComputerDock
          vmId={computerVmId}
          agentName={agent?.name}
          onClose={closeComputer}
        />
      ) : (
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
          onOpenComputer={() => void openComputer()}
          onPatchRoutine={(p) => void patchRoutine(p)}
          onDeleteRoutine={() => void deleteRoutine()}
          onTestRun={() => void testRun()}
          onAddTrigger={() => setModal('trigger')}
        />
      )}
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
                setSkipProviderGate(true);
                setPendingCreateAfterGate(false);
                setModal('create-bot');
              }}
            />
            {modal === 'providers-gate' && pendingCreateAfterGate ? (
              <div style={{ padding: '0 20px 16px', display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="ob-btn primary"
                  onClick={() => {
                    void loadModels().then(() => {
                      setSkipProviderGate(true);
                      setPendingCreateAfterGate(false);
                      setModal('create-bot');
                    });
                  }}
                >
                  Continue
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
              OpenBot — created by Paul Dimov. Persistent AI bots with isolated virtual computers. This is a local
              desktop build.
            </p>
            <p style={{ margin: 0, color: 'var(--color-text-muted)', fontSize: 12 }}>© Paul Dimov</p>
          </div>
        </Modal>
      ) : null}
      {modal === 'help' ? (
        <Modal title="Help" onClose={() => setModal(null)}>
          Create a bot with + (name and description required), message it in the center, and use Routines on the right for recurring tasks. Right-click a bot in the sidebar for pin, edit, duplicate, or delete. Approvals and Computers are in the shortcut tiles.
        </Modal>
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
      {modal === 'create-bot' ? (
        <div className="ob-modal-back" onClick={() => !creating && setModal(null)}>
          <CreateBotWidget
            name={createName}
            title={createTitle}
            description={createDescription}
            avatar={createAvatar}
            accent={createAccent}
            error={createError}
            creating={creating}
            onName={setCreateName}
            onTitle={setCreateTitle}
            onDescription={setCreateDescription}
            onIdentity={(next) => {
              setCreateAvatar(next.avatar);
              setCreateAccent(next.accent);
            }}
            onCancel={() => setModal(null)}
            onCreate={() => void createBot({ openSettings: true })}
          />
        </div>
      ) : null}
      {ctxMenu ? (
        <BotContextMenu
          menu={ctxMenu}
          onClose={() => setCtxMenu(null)}
          onPin={() => {
            const id = ctxMenu.agentId;
            persistRailPrefs({
              ...railPrefs,
              pinned: setPinned(railPrefs.pinned, id, !railPrefs.pinned.includes(id)),
            });
            setCtxMenu(null);
          }}
          onUnread={() => {
            const id = ctxMenu.agentId;
            persistRailPrefs({ ...railPrefs, unread: toggleId(railPrefs.unread, id) });
            setCtxMenu(null);
          }}
          onEditProfile={() => {
            const id = ctxMenu.agentId;
            setCtxMenu(null);
            setMode('settings');
            setRightCollapsed(false);
            writeFlag('openbot.inspectorCollapsed', false);
            if (selectedId !== id) router.push(`/agents/${id}`);
          }}
          onDuplicate={() => {
            const source = agents.find((a) => a.id === ctxMenu.agentId);
            if (source) void duplicateBot(source);
            else setCtxMenu(null);
          }}
          onCopyId={() => {
            const id = ctxMenu.agentId;
            void navigator.clipboard?.writeText(id).catch(() => undefined);
            setCtxMenu(null);
          }}
          onHide={() => {
            const id = ctxMenu.agentId;
            persistRailPrefs({ ...railPrefs, hidden: [...railPrefs.hidden.filter((x) => x !== id), id] });
            setCtxMenu(null);
            if (selectedId === id) router.push('/');
          }}
          onDelete={() => void deleteBot(ctxMenu.agentId)}
        />
      ) : null}
      <CommandPalette onCreateBot={openCreateDialog} />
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
