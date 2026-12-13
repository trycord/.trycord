import { request } from './api';

export interface Capability {
  id: string;
  label: string;
  description: string;
  risk?: string;
}
export interface RegistryEntry {
  id: string;
  name: string;
  version: string;
  description?: string;
  author?: string;
  requestedCapabilities?: string[];
  trusted?: boolean;
  reviewStatus?: string;
  signature?: { valid?: boolean; reason?: string; status?: string };
  installable: boolean;
  reason?: string | null;
}
export interface InstalledEntry {
  id: string;
  name: string;
  version: string;
  description?: string;
  state: string;
  trusted?: boolean;
  requestedCapabilities?: string[];
  grants?: string[];
  signature?: { status?: string };
  lastError?: string | null;
  versions?: { version: string }[];
}
export interface Policy {
  registryMode: 'disabled' | 'builtin' | 'mirror';
  registryUrl?: string | null;
  allowlist?: string[];
  allowUnreviewed?: boolean;
  requireSignature?: boolean;
  allowTrusted?: boolean;
  signingKeys?: Record<string, string>;
}
export interface Workflow {
  id: string;
  name: string;
  description?: string | null;
  ownerId?: string;
  source?: string;
  state?: string;
  trigger?: unknown;
  steps?: unknown[];
  conditions?: unknown[];
  grants?: string[];
  limits?: Record<string, number>;
  onError?: string;
}
export interface Run {
  id: string;
  status: string;
  createdAt?: string;
  reason?: string | null;
  dryRun?: boolean;
}
interface PlanStep {
  index: number;
  type: string;
  action?: string;
  status: string;
  description?: string | null;
  note?: string | null;
}
const base = '/api/extensions';
const at = (id: string) => encodeURIComponent(id);
const ext = (id: string) => base + '/' + at(id);
const flow = (id: string) => base + '/workflows/' + at(id);
const run = (id: string) => base + '/workflows/runs/' + at(id);

export const ExtensionsApi = {
  capabilities: (signal?: AbortSignal) => request<{ capabilities: Capability[] }>('GET', base + '/capabilities', { signal }),
  registry: (refresh: boolean, signal?: AbortSignal) => request<{ registry: {
    available: boolean; source: string; stale?: boolean; error?: string | null; extensions: RegistryEntry[];
  } }>('GET', base + '/registry' + (refresh ? '?refresh=1' : ''), { signal }),
  package: (id: string) => request<{ package: RegistryEntry }>('GET', base + '/registry/' + at(id)),
  installed: (signal?: AbortSignal) => request<{ extensions: InstalledEntry[] }>('GET', base + '/installed', { signal }),
  detail: (id: string) => request<{ extension: InstalledEntry }>('GET', ext(id)),
  install: (entry: RegistryEntry, grants: string[]) => request<{ granted: string[]; refused: { capability: string; reason: string }[] }>(
    'POST', base + '/install', { body: { id: entry.id, version: entry.version, grants } }),
  enable: (id: string, value: boolean) => request('POST', ext(id) + (value ? '/enable' : '/disable')),
  update: (id: string) => request('POST', ext(id) + '/update', { body: {} }),
  rollback: (id: string, version: string) => request('POST', ext(id) + '/rollback', { body: { version } }),
  remove: (id: string) => request('DELETE', ext(id)),
  grant: (id: string, capability: string) => request('POST', ext(id) + '/grants', { body: { capability } }),
  revoke: (id: string, capability: string) => request('DELETE', ext(id) + '/grants/' + at(capability)),
  policy: (signal?: AbortSignal) => request<{ policy: Policy }>('GET', base + '/policy', { signal }),
  savePolicy: (body: Partial<Policy>) => request<{ policy: Policy }>('PUT', base + '/policy', { body }),
  workflows: (signal?: AbortSignal) => request<{ workflows: Workflow[] }>('GET', base + '/workflows', { signal }),
  saveWorkflow: (body: Record<string, unknown>, id?: string) =>
    request<{ workflow: Workflow; grants?: { refused?: { capability: string; reason: string }[] } }>(
      id ? 'PUT' : 'POST', id ? flow(id) : base + '/workflows', { body }),
  pause: (id: string, paused: boolean) => request('POST', flow(id) + (paused ? '/pause' : '/resume')),
  execute: (id: string, dry: boolean, payload: Record<string, unknown>, idempotencyKey?: string) =>
    request<{ run: Run; plan?: PlanStep[] }>('POST', flow(id) + (dry ? '/dry-run' : '/run'), { body: { payload, idempotencyKey } }),
  runs: (id: string, signal?: AbortSignal) => request<{ runs: Run[] }>('GET', flow(id) + '/runs?limit=20', { signal }),
  runDetail: (id: string) => request<{ run: Run; steps?: PlanStep[] }>('GET', run(id)),
  approve: (id: string, approved: boolean) => request('POST', run(id) + '/approve', { body: { approved } }),
};
