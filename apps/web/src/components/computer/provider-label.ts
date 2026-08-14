/** Honest labels for computer providers — never market fake terminals as “Simulated · READY”. */
export function providerDisplayName(provider: string | null | undefined): string {
  const p = (provider ?? '').toLowerCase();
  if (p === 'simulated' || p === 'local' || p === 'demo') return 'Local computer';
  if (p === 'docker') return 'Docker';
  if (p === 'firecracker') return 'Firecracker';
  return provider || 'Computer';
}

export function isLocalProvider(provider: string | null | undefined): boolean {
  const p = (provider ?? '').toLowerCase();
  return p === 'simulated' || p === 'local' || p === 'demo' || !p;
}
