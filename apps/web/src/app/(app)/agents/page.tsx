'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

type Agent = { id: string; name: string; status: string; model: string; description: string; accent: string };

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  useEffect(() => {
    api<{ agents: Agent[] }>('/api/v1/agents').then((r) => setAgents(r.agents)).catch(() => undefined);
  }, []);

  return (
    <div className="p-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-semibold">Agents</h1>
          <p className="text-[14px] text-[#a1a1aa]">AI teammates with their own computers and tools.</p>
        </div>
        <Link href="/agents/new" className="rounded-full bg-[#14b8a6] px-4 py-2 text-[13px] text-[#042f2e]">
          Create agent
        </Link>
      </div>
      {agents.length === 0 ? (
        <div className="mt-16 rounded-[14px] border border-dashed border-[#2e2e38] p-10 text-center">
          <p className="text-[16px] font-medium">No agents yet.</p>
          <p className="mt-2 text-[14px] text-[#a1a1aa]">Create an AI teammate with its own computer, tools, and workflow.</p>
          <Link href="/agents/new" className="mt-4 inline-block text-[#14b8a6]">
            Create Agent
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {agents.map((a) => (
            <Link key={a.id} href={`/agents/${a.id}`} className="rounded-[14px] border border-[#2e2e38] bg-[#1a1a1f] p-4">
              <div className="flex items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-full text-[12px]" style={{ background: a.accent }}>
                  {a.name.slice(0, 1)}
                </span>
                <div>
                  <div className="font-medium">{a.name}</div>
                  <div className="text-[12px] text-[#71717a]">
                    {a.status} · {a.model}
                  </div>
                </div>
              </div>
              <p className="mt-3 line-clamp-2 text-[13px] text-[#a1a1aa]">{a.description || 'No description'}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
