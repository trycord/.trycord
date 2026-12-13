import { request } from './api';

export const INCIDENT_STATUSES = ['investigating', 'identified', 'monitoring', 'resolved', 'scheduled'] as const;
export type IncidentStatus = typeof INCIDENT_STATUSES[number];
export type IncidentKind = 'incident' | 'maintenance';
export type IncidentInput = {
  status: IncidentStatus; title: string; summary: string; body: string;
};
export type NewIncident = IncidentInput & { kind: IncidentKind; scheduledFor?: string };
export type IncidentRow = Omit<IncidentInput, 'body'> & {
  id: string; kind: IncidentKind; body: string | null; startedAt: string;
  scheduledFor: string | null; resolvedAt: string | null; updatedAt: string;
};

const root = '/api/incidents';
export const incidentsApi = {
  status: (signal?: AbortSignal) => request<{
    incidents: IncidentRow[]; maintenance: IncidentRow[]; openIncidents: number; summary: string;
  }>('GET', root + '/status', { auth: false, signal }),
  list: (signal?: AbortSignal) => request<IncidentRow[]>('GET', root + '?limit=100', { auth: false, signal }),
  get: (id: string, signal?: AbortSignal) => request<IncidentRow>('GET', root + '/' + encodeURIComponent(id), { auth: false, signal }),
  create: (body: NewIncident) => request<IncidentRow>('POST', root, { body }),
  update: (id: string, body: IncidentInput) => request<IncidentRow>('PATCH', root + '/' + encodeURIComponent(id), { body }),
};
