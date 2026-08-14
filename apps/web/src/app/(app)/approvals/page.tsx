'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

type Approval = {
  id: string;
  toolName: string;
  reason: string;
  expectedConsequence: string;
  riskLevel: string;
  params: Record<string, unknown>;
  taskId: string;
};

export default function ApprovalsPage() {
  const [rows, setRows] = useState<Approval[]>([]);
  const load = () => api<{ approvals: Approval[] }>('/api/v1/approvals').then((r) => setRows(r.approvals));
  useEffect(() => {
    load().catch(() => undefined);
  }, []);
  return (
    <div className="p-8">
      <h1 className="text-[22px] font-semibold">Approvals</h1>
      {rows.length === 0 ? <p className="mt-8 text-[#71717a]">Nothing waiting. High-risk tool calls pause here.</p> : null}
      <div className="mt-6 space-y-3">
        {rows.map((a) => (
          <div key={a.id} className="rounded-[14px] border border-[#2e2e38] bg-[#1a1a1f] p-4">
            <div className="text-[12px] text-[#f59e0b]">{a.riskLevel}</div>
            <h2 className="text-[16px] font-medium">{a.toolName}</h2>
            <p className="text-[13px] text-[#a1a1aa]">{a.reason}</p>
            <p className="mt-1 text-[12px] text-[#71717a]">{a.expectedConsequence}</p>
            <div className="mt-3 flex gap-2">
              <button className="rounded-full bg-[#14b8a6] px-3 py-1 text-[#042f2e]" onClick={() => api(`/api/v1/approvals/${a.id}/decide`, { method: 'POST', body: JSON.stringify({ decision: 'approve' }) }).then(load)}>
                Approve once
              </button>
              <button className="rounded-full border border-[#2e2e38] px-3 py-1" onClick={() => api(`/api/v1/approvals/${a.id}/decide`, { method: 'POST', body: JSON.stringify({ decision: 'always' }) }).then(load)}>
                Always allow for this task
              </button>
              <button className="rounded-full border border-[#ef4444]/40 px-3 py-1 text-[#ef4444]" onClick={() => api(`/api/v1/approvals/${a.id}/decide`, { method: 'POST', body: JSON.stringify({ decision: 'reject' }) }).then(load)}>
                Reject
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
