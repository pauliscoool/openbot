'use client';

import { useEffect, useState } from 'react';
import { Blob, BlobPicker, parseBlobAvatar, serializeBlobAvatar, type BlobAvatar } from '@openbot/ui';
import { IconChevronLeft, IconChevrons, IconGear } from './icons';
import type { AgentRow, RightMode, RoutineRow, TaskRow } from './types';

function Switch(props: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" className="ob-toggle" onClick={props.onClick}>
      <span className={`ob-switch${props.on ? ' on' : ''}`} aria-checked={props.on} role="switch">
        <i />
      </span>
      {props.label}
    </button>
  );
}

export function RightPanel(props: {
  agent: AgentRow | null;
  mode: RightMode;
  collapsed: boolean;
  routines: RoutineRow[];
  routine: RoutineRow | null;
  runs: TaskRow[];
  onMode: (mode: RightMode) => void;
  onCollapse: () => void;
  onPatchAgent: (patch: Partial<AgentRow> & { avatar?: string }) => void;
  onCreateRoutine: () => void;
  onOpenRoutine: (id: string) => void;
  onPatchRoutine: (patch: Partial<RoutineRow>) => Promise<void> | void;
  onDeleteRoutine: () => void;
  onTestRun: () => void;
  onAddTrigger: () => void;
  onOpenComputer?: () => void;
}) {
  if (!props.agent) return null;
  const agent = props.agent;

  return (
    <aside className={`ob-right${props.collapsed ? ' is-collapsed' : ''}`} aria-hidden={props.collapsed}>
      {props.mode === 'routine' ? (
        <header className="ob-right-head edit ob-drag">
          <button type="button" className="ob-icon-btn ob-no-drag" onClick={() => props.onMode('computer')}>
            <IconChevronLeft />
          </button>
          <div className="ob-right-title">Routine</div>
          <button type="button" className="ob-icon-btn ob-no-drag" title="Collapse" onClick={props.onCollapse}>
            <IconChevrons />
          </button>
        </header>
      ) : (
        <header className="ob-right-head ob-drag">
          <button
            type="button"
            className="ob-icon-btn ob-no-drag"
            title="Settings"
            onClick={() => props.onMode(props.mode === 'settings' ? 'computer' : 'settings')}
          >
            <IconGear />
          </button>
          <button type="button" className="ob-icon-btn ob-no-drag" title="Collapse" onClick={props.onCollapse}>
            <IconChevrons />
          </button>
        </header>
      )}
      {props.mode === 'computer' ? (
        <ComputerPane
          agent={agent}
          routines={props.routines}
          onCreate={props.onCreateRoutine}
          onOpen={props.onOpenRoutine}
          onOpenComputer={props.onOpenComputer}
        />
      ) : null}
      {props.mode === 'settings' ? (
        <SettingsPane agent={agent} onPatch={props.onPatchAgent} />
      ) : null}
      {props.mode === 'routine' && props.routine ? (
        <RoutinePane
          routine={props.routine}
          runs={props.runs}
          onPatch={props.onPatchRoutine}
          onDelete={props.onDeleteRoutine}
          onTestRun={props.onTestRun}
          onAddTrigger={props.onAddTrigger}
        />
      ) : null}
    </aside>
  );
}

const VM_SCREEN_READY = new Set(['READY', 'RUNNING', 'IDLE']);

function ComputerPane(props: {
  agent: AgentRow;
  routines: RoutineRow[];
  onCreate: () => void;
  onOpen: (id: string) => void;
  onOpenComputer?: () => void;
}) {
  const [tick, setTick] = useState(0);
  const [vmId, setVmId] = useState(props.agent.vmId);
  const [lifecycle, setLifecycle] = useState<string | null>(null);
  const [shotOk, setShotOk] = useState(false);

  useEffect(() => {
    setVmId(props.agent.vmId);
    setLifecycle(null);
    setShotOk(false);
    let cancelled = false;
    async function boot() {
      let id = props.agent.vmId;
      if (!id) {
        const created = await fetch(`/api/v1/agents/${props.agent.id}/computer`, {
          method: 'POST',
          credentials: 'include',
        })
          .then((r) => r.json() as Promise<{ id?: string }>)
          .catch(() => ({ id: undefined }));
        if (cancelled) return;
        if (created.id) {
          id = created.id;
          setVmId(created.id);
        }
      }
      if (!id) return;
      const ensured = await fetch(`/api/v1/vms/${id}/ensure`, { method: 'POST', credentials: 'include' })
        .then((r) => (r.ok ? (r.json() as Promise<{ computer?: { lifecycle?: string; id?: string } }>) : null))
        .catch(() => null);
      if (cancelled) return;
      if (ensured?.computer?.lifecycle) setLifecycle(ensured.computer.lifecycle);
      else setLifecycle('READY');
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, [props.agent.id, props.agent.vmId]);

  useEffect(() => {
    if (!vmId) return;
    let cancelled = false;
    const poll = () => {
      fetch(`/api/v1/vms/${vmId}/ensure`, { method: 'POST', credentials: 'include' })
        .then((r) => (r.ok ? (r.json() as Promise<{ computer?: { lifecycle?: string } }>) : null))
        .then((d) => {
          if (cancelled || !d?.computer?.lifecycle) return;
          setLifecycle(d.computer.lifecycle);
        })
        .catch(() => undefined);
    };
    poll();
    const statusTimer = setInterval(poll, 4000);
    const shotTimer = setInterval(() => setTick((n) => n + 1), 2500);
    return () => {
      cancelled = true;
      clearInterval(statusTimer);
      clearInterval(shotTimer);
    };
  }, [vmId]);

  const ready = Boolean(vmId && lifecycle && VM_SCREEN_READY.has(lifecycle) && shotOk);

  return (
    <>
      <div className={`ob-vm${ready ? '' : ' is-loading'}`}>
        {!ready ? <div className="ob-vm-shimmer" aria-hidden /> : null}
        {vmId && lifecycle && VM_SCREEN_READY.has(lifecycle) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt={`${props.agent.name}'s workspace`}
            className={ready ? 'is-ready' : 'is-pending'}
            src={`/api/v1/vms/${vmId}/screenshot?t=${tick}`}
            onLoad={() => setShotOk(true)}
            onError={() => setShotOk(false)}
          />
        ) : null}
        {!ready ? (
          <div className="ob-vm-loading-label" role="status">
            Starting desktop…
          </div>
        ) : null}
      </div>
      <div className="ob-vm-caption">{props.agent.name}&apos;s computer</div>
      {vmId ? (
        <button
          type="button"
          className="ob-btn primary"
          style={{ display: 'block', width: '100%', marginBottom: 12 }}
          onClick={() => props.onOpenComputer?.()}
        >
          Open computer
        </button>
      ) : null}
      <div className="ob-routines">
        {props.routines.length ? (
          <div className="ob-routine-list">
            {props.routines.map((r) => (
              <button key={r.id} type="button" className="ob-routine-row" onClick={() => props.onOpen(r.id)}>
                <span>{r.name || 'Untitled routine'}</span>
                <span style={{ color: 'var(--color-text-muted)' }}>{r.enabled ? 'Active' : 'Off'}</span>
              </button>
            ))}
          </div>
        ) : (
          <p>Routines are recurring tasks this agent runs on a schedule.</p>
        )}
        <button type="button" className="ob-btn primary" onClick={props.onCreate}>
          Create Routine
        </button>
      </div>
    </>
  );
}

function SettingsPane(props: { agent: AgentRow; onPatch: (patch: Partial<AgentRow> & { avatar?: string }) => void }) {
  const [picker, setPicker] = useState(false);
  const [name, setName] = useState(props.agent.name);
  const [title, setTitle] = useState(props.agent.title ?? '');
  const [description, setDescription] = useState(props.agent.description ?? '');
  const avatar = parseBlobAvatar(props.agent.avatar);

  useEffect(() => {
    setName(props.agent.name);
    setTitle(props.agent.title ?? '');
    setDescription(props.agent.description ?? '');
  }, [props.agent.id, props.agent.name, props.agent.title, props.agent.description]);

  return (
    <div className="ob-settings">
      <button type="button" className="ob-hero" onClick={() => setPicker((v) => !v)} title="Change blob">
        <Blob
          shape={avatar.shape}
          color={props.agent.accent}
          eyes={avatar.eyes}
          size="xl"
          animate={false}
          morph
          particles
        />
      </button>
      {picker ? (
        <BlobPicker
          avatar={avatar}
          accent={props.agent.accent}
          chrome
          onChange={(next: { avatar: BlobAvatar; accent: string }) => {
            props.onPatch({ avatar: serializeBlobAvatar(next.avatar), accent: next.accent });
          }}
        />
      ) : null}
      <div className="ob-field" style={{ width: '100%' }}>
        <label>Name</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && props.onPatch({ name: name.trim() })}
        />
      </div>
      <div className="ob-field" style={{ width: '100%' }}>
        <label>Title</label>
        <input
          value={title}
          placeholder="What this bot is for"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => props.onPatch({ title })}
        />
      </div>
      <div className="ob-field" style={{ width: '100%' }}>
        <label>Description</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={() => props.onPatch({ description })}
        />
      </div>
      <Switch
        on={props.agent.notifyEnabled}
        label="Notifications"
        onClick={() => props.onPatch({ notifyEnabled: !props.agent.notifyEnabled })}
      />
    </div>
  );
}

function RoutinePane(props: {
  routine: RoutineRow;
  runs: TaskRow[];
  onPatch: (patch: Partial<RoutineRow>) => void;
  onDelete: () => void;
  onTestRun: () => void;
  onAddTrigger: () => void;
}) {
  const [name, setName] = useState(props.routine.name);
  const [instruction, setInstruction] = useState(props.routine.instruction);
  useEffect(() => {
    setName(props.routine.name);
    setInstruction(props.routine.instruction);
  }, [props.routine.id, props.routine.name, props.routine.instruction]);

  return (
    <div className="ob-editor">
      <div className="ob-editor-actions">
        <Switch on={props.routine.enabled} label="Active" onClick={() => props.onPatch({ enabled: !props.routine.enabled })} />
        <span className="spacer" />
        <button type="button" className="ob-btn ghost" onClick={props.onDelete}>
          Delete
        </button>
        <button
          type="button"
          className="ob-btn primary"
          disabled={!instruction.trim()}
          onClick={() => {
            void Promise.resolve(props.onPatch({ name, instruction })).then(() => props.onTestRun());
          }}
        >
          Test run
        </button>
      </div>
      <div className="ob-field">
        <label>Name</label>
        <input
          value={name}
          placeholder="Name this routine"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => props.onPatch({ name })}
        />
      </div>
      <div className="ob-field">
        <label>Instruction</label>
        <textarea
          value={instruction}
          placeholder="What should this routine do each time it runs?"
          onChange={(e) => setInstruction(e.target.value)}
          onBlur={() => props.onPatch({ instruction })}
        />
      </div>
      <div className="ob-field">
        <label>When to run</label>
        {props.routine.triggers.map((t) => (
          <div key={t.id} className="ob-history" style={{ marginBottom: 6 }}>
            {t.type === 'interval' ? `Every ${t.minutes} minute${t.minutes === 1 ? '' : 's'}` : t.expr}
          </div>
        ))}
        <button type="button" className="ob-add" onClick={props.onAddTrigger}>
          + Add trigger
        </button>
      </div>
      <div className="ob-field">
        <label>Run history</label>
        {props.runs.length === 0 ? (
          <div className="ob-history">No runs yet</div>
        ) : (
          props.runs.map((run) => (
            <div key={run.id} className="ob-history" style={{ marginBottom: 6 }}>
              {new Date(run.createdAt).toLocaleString()} · {run.status}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
