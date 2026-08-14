'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { EmbeddedBrowser } from './embedded-browser';
import { LocalTerminal } from './local-terminal';
import { providerDisplayName } from './provider-label';

type Vm = { id: string; name: string; lifecycle: string; demo: boolean; provider: string; agentId?: string | null };

type Tab = 'browser' | 'terminal' | 'files';

export function ComputerWorkspace(props: { vmId: string }) {
  const [vm, setVm] = useState<Vm | null>(null);
  const [tab, setTab] = useState<Tab>('terminal');
  const [files, setFiles] = useState<string[]>([]);
  const [fileBody, setFileBody] = useState('');
  const [filePath, setFilePath] = useState('');
  const [error, setError] = useState<string | null>(null);

  const refreshFiles = useCallback(async () => {
    const listed = await api<{ entries?: string[] }>(`/api/v1/vms/${props.vmId}/files`).catch(() => ({
      entries: [] as string[],
    }));
    setFiles(listed.entries ?? []);
  }, [props.vmId]);

  const refresh = useCallback(async () => {
    await api(`/api/v1/vms/${props.vmId}/ensure`, { method: 'POST' }).catch(() => undefined);
    const d = await api<{ computer: Vm }>(`/api/v1/vms/${props.vmId}`);
    setVm(d.computer);
    await refreshFiles();
  }, [props.vmId, refreshFiles]);

  useEffect(() => {
    refresh().catch((err) => setError(err instanceof Error ? err.message : 'Failed to load computer'));
  }, [refresh]);

  if (error) {
    return (
      <div className="p-8">
        <p className="text-[#f87171]">{error}</p>
        <Link href="/computers" className="mt-4 inline-block text-[13px] text-[#71717a]">
          Back to computers
        </Link>
      </div>
    );
  }

  if (!vm) {
    return <div className="p-8 text-[#71717a]">Opening workspace…</div>;
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'browser', label: 'Browser' },
    { id: 'terminal', label: 'Terminal' },
    { id: 'files', label: 'Files' },
  ];

  return (
    <div className="flex h-[calc(100vh-48px)] flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-[#1f1f26] px-6 py-4">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[20px] font-semibold tracking-tight">{vm.name}</h1>
          <p className="text-[12px] text-[#71717a]">
            {providerDisplayName(vm.provider)} · {vm.lifecycle}
          </p>
        </div>
        <div className="flex rounded-full border border-[#2e2e38] bg-[#141418] p-0.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors ${
                tab === t.id ? 'bg-[#14b8a6] text-[#042f2e]' : 'text-[#a1a1aa] hover:text-[#e4e4e7]'
              }`}
              onClick={() => {
                setTab(t.id);
                if (t.id === 'files') void refreshFiles();
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <Link href="/computers" className="text-[12px] text-[#71717a] hover:text-[#a1a1aa]">
          All computers
        </Link>
      </header>

      <div className="min-h-0 flex-1 p-4 md:p-6">
        {tab === 'browser' ? <EmbeddedBrowser /> : null}
        {tab === 'terminal' ? <LocalTerminal vmId={vm.id} /> : null}
        {tab === 'files' ? (
          <div className="grid h-full min-h-[320px] grid-cols-1 gap-4 lg:grid-cols-[240px_1fr]">
            <aside className="overflow-auto rounded-[12px] border border-[#2e2e38] bg-[#141418] p-3">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-mono text-[12px] text-[#71717a]">/workspace</h2>
                <button
                  type="button"
                  className="text-[11px] text-[#14b8a6]"
                  onClick={() => void refreshFiles()}
                >
                  Refresh
                </button>
              </div>
              <ul className="space-y-1 font-mono text-[12px]">
                {files.length === 0 ? <li className="text-[#52525b]">(empty)</li> : null}
                {files.map((f) => (
                  <li key={f}>
                    <button
                      type="button"
                      className={`w-full truncate text-left ${
                        filePath === f ? 'text-[#14b8a6]' : 'text-[#a1a1aa] hover:text-[#e4e4e7]'
                      }`}
                      onClick={() => {
                        setFilePath(f);
                        api<{ content: string }>(
                          `/api/v1/vms/${vm.id}/file?path=${encodeURIComponent(`/workspace/${f}`)}`,
                        )
                          .then((r) => setFileBody(r.content))
                          .catch(() => setFileBody('Unable to read file'));
                      }}
                    >
                      {f}
                    </button>
                  </li>
                ))}
              </ul>
            </aside>
            <pre className="overflow-auto rounded-[12px] border border-[#2e2e38] bg-[#0a0a0c] p-4 font-mono text-[12px] text-[#a1a1aa]">
              {fileBody || 'Select a file to preview.'}
            </pre>
          </div>
        ) : null}
      </div>
    </div>
  );
}
