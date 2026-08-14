'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';

type TaskDetail = {
  task: {
    id: string;
    title: string;
    status: string;
    objective: string;
    errorMessage?: string | null;
    vmId?: string | null;
    finalReport?: Record<string, unknown> | null;
  };
  plan?: { plan: { goal: string; steps: { id: string; title: string; approved: boolean }[]; risks: string[]; verificationStrategy: string } };
  events: { id: string; type: string; summary: string; payload?: Record<string, unknown> }[];
  artifacts: { id: string; filename: string }[];
  approvals: { id: string; toolName: string; status: string; reason: string; params: Record<string, unknown>; riskLevel: string }[];
};

export default function TaskDetailPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<TaskDetail | null>(null);
  const [files, setFiles] = useState<{ entries?: string[]; path?: string } | null>(null);

  async function refresh() {
    const d = await api<TaskDetail>(`/api/v1/tasks/${params.id}`);
    setData(d);
    if (d.task.vmId) {
      api<{ entries?: string[]; path?: string }>(`/api/v1/vms/${d.task.vmId}/files`)
        .then(setFiles)
        .catch(() => undefined);
    }
  }

  useEffect(() => {
    refresh().catch(() => undefined);
    const es = new EventSource(`/api/v1/events/tasks/${params.id}`, { withCredentials: true });
    es.addEventListener('message', () => refresh().catch(() => undefined));
    const t = setInterval(() => refresh().catch(() => undefined), 2500);
    return () => {
      es.close();
      clearInterval(t);
    };
  }, [params.id]);

  if (!data) return <div className="p-8 text-[#71717a]">Loading task…</div>;
  const { task, plan, events, artifacts, approvals } = data;
  const working = ['EXECUTING', 'TOOL_CALL', 'OBSERVING', 'PLANNING', 'VERIFYING', 'RECOVERING'].includes(task.status);

  return (
    <div className="grid h-[calc(100vh-48px)] grid-cols-1 lg:grid-cols-[1fr_320px]">
      <div className="overflow-auto p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-semibold">{task.title}</h1>
            <p className="font-mono text-[12px] text-[#14b8a6]">{task.status}</p>
            {working ? (
              <p className="mt-1 flex items-center gap-2 text-[13px] text-[#14b8a6]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#14b8a6]" />
                Agent is working
              </p>
            ) : null}
          </div>
          <div className="flex gap-2 text-[12px]">
            <button className="rounded-full border border-[#2e2e38] px-3 py-1" onClick={() => api(`/api/v1/tasks/${task.id}/pause`, { method: 'POST' })}>
              Pause
            </button>
            <button className="rounded-full border border-[#2e2e38] px-3 py-1" onClick={() => api(`/api/v1/tasks/${task.id}/resume`, { method: 'POST' })}>
              Resume
            </button>
            <button className="rounded-full border border-[#ef4444]/40 px-3 py-1 text-[#ef4444]" onClick={() => api(`/api/v1/tasks/${task.id}/cancel`, { method: 'POST' })}>
              Cancel
            </button>
          </div>
        </div>
        {task.errorMessage ? (
          <div className="mt-4 rounded-[14px] border border-[#ef4444]/40 bg-[#ef4444]/10 p-4 text-[13px]">
            <p className="font-medium">{task.errorMessage}</p>
            <p className="mt-2 text-[#a1a1aa]">OpenBot keeps checkpoints. Resume the task or inspect the activity log.</p>
          </div>
        ) : null}
        {plan ? (
          <section className="mt-6 rounded-[14px] border border-[#2e2e38] bg-[#111114] p-4">
            <h2 className="font-medium">Plan</h2>
            <p className="mt-1 text-[13px] text-[#a1a1aa]">{plan.plan.goal}</p>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-[13px]">
              {plan.plan.steps.map((s) => (
                <li key={s.id}>
                  {s.title} {s.approved ? '✓' : ''}
                </li>
              ))}
            </ol>
            {task.status === 'AWAITING_APPROVAL' ? (
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  className="rounded-full bg-[#14b8a6] px-4 py-2 text-[13px] text-[#042f2e]"
                  onClick={() => api(`/api/v1/tasks/${task.id}/plan/approve`, { method: 'POST', body: '{}' }).then(refresh)}
                >
                  Approve plan
                </button>
                <button
                  className="rounded-full border border-[#2e2e38] px-4 py-2 text-[13px]"
                  onClick={() => {
                    const instruction = window.prompt('How should the plan change?');
                    if (instruction) api(`/api/v1/tasks/${task.id}/plan/revise`, { method: 'POST', body: JSON.stringify({ instruction }) }).then(refresh);
                  }}
                >
                  Revise
                </button>
                <button
                  className="rounded-full border border-[#ef4444]/40 px-4 py-2 text-[13px] text-[#ef4444]"
                  onClick={() => api(`/api/v1/tasks/${task.id}/plan/reject`, { method: 'POST', body: '{}' }).then(refresh)}
                >
                  Reject
                </button>
              </div>
            ) : null}
          </section>
        ) : null}
        <section className="mt-6 space-y-2">
          <h2 className="font-medium">Activity</h2>
          {events.map((e) => (
            <div key={e.id} className="rounded-[10px] bg-[#111114] px-3 py-2 text-[13px]">
              <span className="text-[#14b8a6]">{e.type}</span>
              <span className="ml-2">{e.summary}</span>
              {Array.isArray(e.payload?.artifacts) && (e.payload.artifacts as string[]).map((id) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={id} alt="" className="mt-2 max-h-40 rounded-[8px]" src={`/api/v1/artifacts/${id}`} />
              ))}
            </div>
          ))}
        </section>
        {approvals.filter((a) => a.status === 'PENDING').map((a) => (
          <div key={a.id} className="mt-4 rounded-[14px] border border-[#f59e0b]/40 bg-[#1a1a1f] p-4">
            <div className="text-[12px] uppercase tracking-wide text-[#f59e0b]">{a.riskLevel}</div>
            <h3 className="mt-1 text-[16px]">{a.toolName}</h3>
            <p className="text-[13px] text-[#a1a1aa]">{a.reason}</p>
            <pre className="mt-2 overflow-auto text-[12px] text-[#71717a]">{JSON.stringify(a.params, null, 2)}</pre>
            <div className="mt-3 flex gap-2">
              <button className="rounded-full bg-[#14b8a6] px-3 py-1 text-[#042f2e]" onClick={() => api(`/api/v1/approvals/${a.id}/decide`, { method: 'POST', body: JSON.stringify({ decision: 'approve' }) }).then(refresh)}>
                Approve once
              </button>
              <button className="rounded-full border border-[#2e2e38] px-3 py-1" onClick={() => api(`/api/v1/approvals/${a.id}/decide`, { method: 'POST', body: JSON.stringify({ decision: 'always' }) }).then(refresh)}>
                Always allow for this task
              </button>
              <button className="rounded-full border border-[#ef4444]/40 px-3 py-1 text-[#ef4444]" onClick={() => api(`/api/v1/approvals/${a.id}/decide`, { method: 'POST', body: JSON.stringify({ decision: 'reject' }) }).then(refresh)}>
                Reject
              </button>
            </div>
          </div>
        ))}
        {task.finalReport ? (
          <section className="mt-6 rounded-[14px] border border-[#22c55e]/30 p-4">
            <h2 className="font-medium">Final report</h2>
            <pre className="mt-2 overflow-auto text-[12px] text-[#a1a1aa]">{JSON.stringify(task.finalReport, null, 2)}</pre>
          </section>
        ) : null}
      </div>
      <aside className="hidden overflow-auto border-l border-[#1f1f26] p-4 lg:block">
        <h2 className="text-[13px] font-medium">Computer</h2>
        {task.vmId ? (
          <>
            <Link href={`/computers/${task.vmId}`} className="text-[12px] text-[#14b8a6]">
              Open computer
            </Link>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="vm" className="mt-2 rounded-[10px] border border-[#2e2e38]" src={`/api/v1/vms/${task.vmId}/screenshot`} />
          </>
        ) : (
          <p className="mt-2 text-[12px] text-[#71717a]">No computer attached yet.</p>
        )}
        <h2 className="mt-6 text-[13px] font-medium">Files</h2>
        <ul className="mt-2 font-mono text-[12px] text-[#a1a1aa]">
          {(files?.entries ?? []).map((f) => (
            <li key={f}>{f || files?.path}</li>
          ))}
        </ul>
        <h2 className="mt-6 text-[13px] font-medium">Artifacts</h2>
        <ul className="mt-2 text-[13px]">
          {artifacts.map((a) => (
            <li key={a.id}>
              <a className="text-[#14b8a6]" href={`/api/v1/artifacts/${a.id}`}>
                {a.filename}
              </a>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
