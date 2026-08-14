'use client';

import { useParams } from 'next/navigation';
import { ComputerWorkspace } from '@/components/computer/computer-workspace';

export default function ComputerDetailPage() {
  const params = useParams<{ id: string }>();
  return <ComputerWorkspace vmId={params.id} />;
}
