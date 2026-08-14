'use client';

import { DesktopShell } from './desktop/desktop-shell';

export function AppShell({ children }: { children: React.ReactNode }) {
  return <DesktopShell>{children}</DesktopShell>;
}
