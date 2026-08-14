export type Me = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
};

export type AgentRow = {
  id: string;
  name: string;
  title: string | null;
  description: string;
  avatar: string | null;
  accent: string;
  notifyEnabled: boolean;
  status: string;
  model?: string;
  modelProvider?: string;
  vmId: string | null;
  updatedAt: string;
  createdAt: string;
};

export type ProviderRow = {
  id: string;
  name: string;
  kind: 'builtin' | 'custom';
  configured: boolean;
  baseUrl?: string;
  models: { id: string; name: string }[];
  keyHint?: string | null;
};

export type SelectableModel = {
  providerId: string;
  providerName: string;
  modelId: string;
  modelName: string;
};

export type TaskRow = {
  id: string;
  agentId: string;
  routineId?: string | null;
  title: string;
  objective: string;
  status: string;
  createdAt: string;
  completedAt?: string | null;
  errorMessage?: string | null;
  errorCode?: string | null;
};

export type EventRow = {
  id: string;
  type: string;
  summary: string;
  actor?: string | null;
  agentId?: string | null;
  taskId?: string | null;
  payload?: Record<string, unknown> | null;
  createdAt: string;
};

export type RoutineRow = {
  id: string;
  agentId: string;
  name: string;
  instruction: string;
  enabled: boolean;
  triggers: { id: string; type: 'interval' | 'cron'; minutes?: number; expr?: string }[];
  lastRunAt: string | null;
  nextRunAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RightMode = 'computer' | 'settings' | 'routine';
