'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';

export default function NewTaskPage() {
  return (
    <Suspense fallback={<div className="p-8 text-[#71717a]">Loading…</div>}>
      <NewTaskForm />
    </Suspense>
  );
}

function NewTaskForm() {
  const search = useSearchParams();
  const [agents, setAgents] = useState<{ id: string; name: string }[]>([]);
  const [agentId, setAgentId] = useState(search.get('agentId') ?? '');
  const [objective, setObjective] = useState('');
  const [planFirst, setPlanFirst] = useState(true);
  const router = useRouter();

  useEffect(() => {
    api<{ agents: { id: string; name: string }[] }>('/api/v1/agents').then((r) => {
      setAgents(r.agents);
      if (!agentId && r.agents[0]) setAgentId(r.agents[0].id);
    });
  }, [agentId]);

  async function start() {
    const res = await api<{ id: string }>('/api/v1/tasks', {
      method: 'POST',
      body: JSON.stringify({ agentId, objective, planFirst, title: objective.slice(0, 80) }),
    });
    router.push(`/tasks/${res.id}`);
  }

  return (
    <div className="mx-auto max-w-2xl p-8">
      <h1 className="text-[22px] font-semibold">What should OpenBot do?</h1>
      <textarea className="mt-4 min-h-40 w-full rounded-[14px] bg-[#2a2a32] p-3" value={objective} onChange={(e) => setObjective(e.target.value)} />
      <label className="mt-4 block text-[12px] text-[#71717a]">Agent</label>
      <select className="mt-1 w-full rounded-[10px] bg-[#2a2a32] px-3 py-2" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
        {agents.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      <label className="mt-4 flex items-center gap-2 text-[14px]">
        <input type="checkbox" checked={planFirst} onChange={(e) => setPlanFirst(e.target.checked)} />
        Plan first
      </label>
      <p className="mt-2 text-[12px] text-[#71717a]">Ask before external actions. Attachments can be added in a later iteration.</p>
      <button className="mt-6 rounded-full bg-[#14b8a6] px-5 py-2 text-[#042f2e]" onClick={start} disabled={!agentId || !objective}>
        Start task
      </button>
    </div>
  );
}
