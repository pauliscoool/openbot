'use client';

import { Suspense } from 'react';
import { DesktopShell } from './desktop/desktop-shell';

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="ob-shell" />}>
      <DesktopShell>{children}</DesktopShell>
    </Suspense>
  );
}
