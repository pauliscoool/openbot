'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { IconCheck, IconChevronDown, IconComputer, IconSpinner } from './icons';
import type { EventRow, TaskRow } from './types';

type PlanStep = {
  id: string;
  title: string;
  detail?: string;
  approved?: boolean;
  status?: 'pending' | 'running' | 'done' | 'skipped' | 'failed';
};

type PlanPayload = {
  goal?: string;
  steps?: PlanStep[];
};

const ACTIVE = new Set([
  'CREATED',
  'QUEUED',
  'PLANNING',
  'AWAITING_APPROVAL',
  'EXECUTING',
  'TOOL_CALL',
  'OBSERVING',
  'VERIFYING',
  'RECOVERING',
  'WAITING_FOR_APPROVAL',
  'WAITING_FOR_USER',
  'WAITING_FOR_AUTH',
  'PAUSED',
]);

const DONE = new Set(['COMPLETED', 'CANCELLED', 'FAILED']);

function headlineStatus(status: string): { label: string; tone: 'done' | 'active' | 'wait' | 'fail' } {
  if (status === 'COMPLETED') return { label: 'Done', tone: 'done' };
  if (status === 'FAILED' || status === 'CANCELLED') return { label: status === 'FAILED' ? 'Failed' : 'Cancelled', tone: 'fail' };
  if (status === 'AWAITING_APPROVAL' || status === 'PLANNING') return { label: 'Plan', tone: 'wait' };
  if (status === 'PAUSED' || status.startsWith('WAITING')) return { label: 'Waiting', tone: 'wait' };
  return { label: 'Working', tone: 'active' };
}

function planFromEvents(events: EventRow[], taskId: string): PlanPayload | null {
  const relevant = events.filter(
    (e) =>
      e.taskId === taskId &&
      (e.type === 'plan.created' || e.type === 'plan.approved' || e.type === 'plan.updated'),
  );
  if (!relevant.length) return null;
  // Prefer latest plan.updated / approved for live step statuses
  for (let i = relevant.length - 1; i >= 0; i--) {
    const p = relevant[i]?.payload as PlanPayload | undefined;
    if (p?.steps?.length) return p;
  }
  return null;
}

function inferSteps(task: TaskRow, plan: PlanPayload | null): PlanStep[] {
  if (plan?.steps?.length) {
    if (DONE.has(task.status) && task.status === 'COMPLETED') {
      return plan.steps.map((s) => ({ ...s, status: s.status === 'failed' ? 'failed' : 'done' }));
    }
    return plan.steps;
  }
  // Fallback single step when plan not yet available
  if (task.status === 'PLANNING' || task.status === 'CREATED' || task.status === 'QUEUED') {
    return [{ id: 'planning', title: 'Drafting plan…', status: 'running' }];
  }
  if (task.status === 'COMPLETED') {
    return [{ id: 'done', title: task.title || task.objective.slice(0, 80), status: 'done' }];
  }
  if (ACTIVE.has(task.status)) {
    return [{ id: 'work', title: task.title || task.objective.slice(0, 80), status: 'running' }];
  }
  return [{ id: 'obj', title: task.title || task.objective.slice(0, 80), status: 'pending' }];
}

function StepIcon({ status }: { status?: PlanStep['status'] }) {
  if (status === 'done') {
    return (
      <span className="ob-todo-step-icon is-done" aria-hidden>
        <IconCheck size={12} />
      </span>
    );
  }
  if (status === 'running') {
    return (
      <span className="ob-todo-step-icon is-running" aria-hidden>
        <IconSpinner size={12} />
      </span>
    );
  }
  if (status === 'failed') {
    return <span className="ob-todo-step-icon is-failed" aria-hidden />;
  }
  return <span className="ob-todo-step-icon is-pending" aria-hidden />;
}

function TaskCard(props: {
  task: TaskRow;
  events: EventRow[];
  expanded: boolean;
  onToggle: () => void;
  onOpenComputer: () => void;
  showComputer: boolean;
}) {
  const plan = planFromEvents(props.events, props.task.id);
  const steps = inferSteps(props.task, plan);
  const head = headlineStatus(props.task.status);
  const awaiting = props.task.status === 'AWAITING_APPROVAL';
  const [approving, setApproving] = useState(false);
  const autoStarted = useRef(false);

  // Show plan as todos first, then auto-continue so execution only starts after the plan is visible.
  useEffect(() => {
    if (!awaiting || !plan?.steps?.length || autoStarted.current || approving) return;
    autoStarted.current = true;
    const t = window.setTimeout(() => {
      setApproving(true);
      void api(`/api/v1/tasks/${props.task.id}/plan/approve`, { method: 'POST', body: '{}' })
        .catch(() => {
          autoStarted.current = false;
        })
        .finally(() => setApproving(false));
    }, 900);
    return () => clearTimeout(t);
  }, [awaiting, plan?.steps?.length, approving, props.task.id]);

  const doneCount = steps.filter((s) => s.status === 'done').length;

  return (
    <div className={`ob-todo-card tone-${head.tone}${props.expanded ? ' is-open' : ''}`}>
      <button type="button" className="ob-todo-card-head" onClick={props.onToggle} aria-expanded={props.expanded}>
        <div className="ob-todo-card-meta">
          <span className="ob-todo-card-kind">
            <IconComputer size={14} />
            Computer
          </span>
          <span className={`ob-todo-card-status tone-${head.tone}`}>
            {head.tone === 'done' ? <IconCheck size={12} /> : null}
            {head.tone === 'active' || head.tone === 'wait' ? <IconSpinner size={12} /> : null}
            {head.label}
          </span>
        </div>
        <p className="ob-todo-card-objective">{props.task.objective}</p>
        <div className="ob-todo-card-foot">
          <span className="ob-todo-card-progress">
            {doneCount}/{steps.length} steps
          </span>
          <IconChevronDown size={14} />
        </div>
      </button>

      {props.expanded ? (
        <div className="ob-todo-card-body">
          {plan?.goal ? <p className="ob-todo-goal">{plan.goal}</p> : null}
          <ul className="ob-todo-steps">
            {steps.map((s) => (
              <li key={s.id} className={`ob-todo-step status-${s.status ?? 'pending'}`}>
                <StepIcon status={s.status} />
                <span>{s.title}</span>
              </li>
            ))}
          </ul>
          {awaiting ? (
            <div className="ob-todo-actions">
              <button
                type="button"
                className="ob-btn primary"
                disabled={approving}
                onClick={() => {
                  autoStarted.current = true;
                  setApproving(true);
                  void api(`/api/v1/tasks/${props.task.id}/plan/approve`, { method: 'POST', body: '{}' }).finally(() =>
                    setApproving(false),
                  );
                }}
              >
                {approving ? 'Starting…' : 'Run plan'}
              </button>
              <button
                type="button"
                className="ob-btn"
                onClick={() => {
                  autoStarted.current = true;
                  void api(`/api/v1/tasks/${props.task.id}/plan/reject`, { method: 'POST', body: '{}' });
                }}
              >
                Cancel
              </button>
            </div>
          ) : null}
          {props.showComputer ? (
            <button type="button" className="ob-todo-open-computer" onClick={props.onOpenComputer}>
              <IconComputer size={16} />
              Open computer
            </button>
          ) : null}
        </div>
      ) : props.showComputer && (ACTIVE.has(props.task.status) || props.task.status === 'COMPLETED') ? (
        <button type="button" className="ob-todo-open-computer" onClick={props.onOpenComputer}>
          <IconComputer size={16} />
          Open computer
        </button>
      ) : null}
    </div>
  );
}

/**
 * Codex-style task panel: expandable multi-task todo lists with live SSE-driven steps.
 */
export function TaskTodoPanel(props: {
  tasks: TaskRow[];
  events: EventRow[];
  onOpenComputer: () => void;
  hasComputer?: boolean;
}) {
  const visible = useMemo(() => {
    const sorted = props.tasks.slice().sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    const active = sorted.filter((t) => ACTIVE.has(t.status));
    const recentDone = sorted.filter((t) => DONE.has(t.status)).slice(0, 3);
    // Prefer active tasks; always show at least the latest couple so multi-task work is visible.
    const merged = [...active];
    for (const t of recentDone) {
      if (!merged.find((x) => x.id === t.id)) merged.push(t);
    }
    return merged.slice(0, 6);
  }, [props.tasks]);

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setExpanded((prev) => {
      const next = { ...prev };
      for (const t of visible) {
        if (next[t.id] === undefined) {
          next[t.id] = ACTIVE.has(t.status) || t.status === 'AWAITING_APPROVAL';
        }
      }
      return next;
    });
  }, [visible]);

  if (!visible.length) return null;

  return (
    <div className="ob-todo-panel" aria-label="Task progress">
      {visible.map((task) => (
        <TaskCard
          key={task.id}
          task={task}
          events={props.events}
          expanded={Boolean(expanded[task.id])}
          onToggle={() => setExpanded((p) => ({ ...p, [task.id]: !p[task.id] }))}
          onOpenComputer={props.onOpenComputer}
          showComputer={Boolean(props.hasComputer)}
        />
      ))}
    </div>
  );
}
