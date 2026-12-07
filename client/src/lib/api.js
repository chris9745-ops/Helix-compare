import axios from 'axios';
import { useAppStore } from './store';
import { AUTH_ENABLED, getIdToken } from './auth';

const api = axios.create({ baseURL: '/api' });

// Hosted site: attach the signed-in user's Firebase ID token to every API call.
// (Desktop/dev builds have AUTH_ENABLED=false and skip this entirely.)
api.interceptors.request.use(async (config) => {
  if (AUTH_ENABLED) {
    const token = await getIdToken();
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Inject connection ID header for all helix requests — unless the caller
// already set one explicitly (e.g. Compare's per-side connection pickers,
// which aren't tied to the sidebar's global instance selector).
api.interceptors.request.use((config) => {
  if (config.url?.startsWith('/helix') && !config.headers['X-Connection-Id']) {
    const id = useAppStore.getState().activeConnectionId;
    if (id) config.headers['X-Connection-Id'] = id;
  }
  return config;
});

// ── Who am I (also tells the sign-in gate whether this account is allowed) ──
export const getMe = () => api.get('/me').then(r => r.data);

// ── Connections ────────────────────────────────────────────────────────────
export const getConnections = () => api.get('/connections').then(r => r.data);
export const createConnection = (data) => api.post('/connections', data).then(r => r.data);
export const updateConnection = (id, data) => api.put(`/connections/${id}`, data).then(r => r.data);
export const deleteConnection = (id) => api.delete(`/connections/${id}`);
export const testConnection = (id) => api.post(`/connections/${id}/test`).then(r => r.data);

// ── Forms ──────────────────────────────────────────────────────────────────
// BMC's REST API can't list every form on a server — only fetch the fields of a
// form you name.
export const getFormFields = (formName) =>
  api.get(`/helix/forms/${encodeURIComponent(formName)}/fields`).then(r => r.data);

// ── Imported form list (pasted from the Mid-Tier "AR System Object List") ────
export const getFormList = (connId) =>
  api.get(`/connections/${connId}/forms`).then(r => r.data);
export const importFormList = (connId, text) =>
  api.put(`/connections/${connId}/forms`, { text }).then(r => r.data);
export const clearFormList = (connId) =>
  api.delete(`/connections/${connId}/forms`);

// ── Menus ──────────────────────────────────────────────────────────────────
// No bulk-list endpoint — lookup by exact known menu name only.
export const getMenu = (name) =>
  api.get(`/helix/menus/${encodeURIComponent(name)}`).then(r => r.data);

// ── Companies (per explicit connection, not the sidebar's global one) ──────
export const getCompanies = (connId) =>
  api.get('/helix/companies', { headers: { 'X-Connection-Id': connId } }).then(r => r.data);

// ── Compare (Dev vs Prod) ────────────────────────────────────────────────────
export const compareData = ({ leftConnId, rightConnId, formName, keyField, qLeft, qRight, fields }) =>
  api.post('/compare/data', { leftConnId, rightConnId, formName, keyField, qLeft, qRight, fields }).then(r => r.data);

export const compareFields = ({ leftConnId, rightConnId, formName, keyField }) =>
  api.post('/compare/fields', { leftConnId, rightConnId, formName, keyField }).then(r => r.data);

// ── Client Gateway (start/stop from the app) — desktop only ──────────────────
export const getGatewayStatus = () => api.get('/gateway/status').then(r => r.data);
export const startGateway = () => api.post('/gateway/start').then(r => r.data);
export const stopGateway = () => api.post('/gateway/stop').then(r => r.data);
export const getGatewayLog = (lines = 80) => api.get('/gateway/log', { params: { lines } }).then(r => r.data.lines);
export const saveGatewaySettings = (settings) => api.put('/gateway/settings', settings).then(r => r.data);

// ── Workflow (Active Links / Filters / Escalations) — desktop app only ─────────
// Goes through the native AR API via the BMC Client Gateway; REST can't see these objects.
export const getWorkflowStatus = () => api.get('/workflow/status').then(r => r.data);
export const saveWorkflowSettings = (settings) =>
  api.put('/workflow/settings', settings).then(r => r.data);
// ── Form layout (views and field placement) ──────────────────────────────────
export const getLayoutViews = (connId, form) =>
  api.get(`/workflow/${connId}/layout/views`, { params: { form } }).then(r => r.data.views);
export const getLayoutFields = (connId, form, view) =>
  api.get(`/workflow/${connId}/layout`, { params: { form, view } }).then(r => r.data.fields);
export const getLayoutCompare = ({ leftConnId, rightConnId, form, view }) =>
  api.get('/workflow/layout-compare', { params: { leftConnId, rightConnId, form, view } }).then(r => r.data);
// ── Recent changes + report downloads ────────────────────────────────────────
export const getRecentChanges = (connId, params) =>
  api.get(`/workflow/${connId}/recent`, { params }).then(r => r.data);

/** Report downloads are plain links (the server answers with a file attachment). */
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
export const compareExportUrl = (jobId, { format = 'md', details = false } = {}) =>
  `/api/workflow/compare/${jobId}/export?${qs({ format, details: details ? '1' : undefined })}`;
export const layoutExportUrl = ({ leftConnId, rightConnId, form, view, format = 'md' }) =>
  `/api/workflow/layout-compare/export?${qs({ leftConnId, rightConnId, form, view, format })}`;
export const recentExportUrl = (connId, params, format = 'md') =>
  `/api/workflow/${connId}/recent/export?${qs({ ...params, format })}`;

export const getWorkflowForms = (connId) =>
  api.get(`/workflow/${connId}/forms`).then(r => r.data.forms);
export const getFormWorkflow = (connId, form) =>
  api.get(`/workflow/${connId}/form-workflow`, { params: { form } }).then(r => r.data);
export const searchWorkflow = (connId, kind, q) =>
  api.get(`/workflow/${connId}/search`, { params: { kind, q } }).then(r => r.data);
export const getWorkflowObject = (connId, kind, name) =>
  api.get(`/workflow/${connId}/object`, { params: { kind, name } }).then(r => r.data);

// ── Definition export (.def / .xml) ────────────────────────────────────────────
export const getExportFolder = () => api.get('/workflow/export-folder').then(r => r.data);
export const setExportFolder = (dir) => api.put('/workflow/export-folder', { dir }).then(r => r.data);

/** Save to the export folder: JSON summary back. */
export const exportDefSave = (endpoint, body) => api.post(endpoint, { ...body, save: true }).then(r => r.data);

/** Download: the file comes back as the response. Errors are JSON even though we asked for a blob. */
export async function exportDefDownload(endpoint, body) {
  try {
    const r = await api.post(endpoint, { ...body, save: false }, { responseType: 'blob' });
    const cd = r.headers['content-disposition'] || '';
    const name = (/filename="([^"]+)"/.exec(cd) || [])[1] || 'export.def';
    const url = URL.createObjectURL(r.data);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return { name, objects: Number(r.headers['x-export-objects'] || 0) };
  } catch (e) {
    if (e.response && e.response.data instanceof Blob) {
      try { e.response.data = JSON.parse(await e.response.data.text()); } catch { /* not JSON */ }
    }
    throw e;
  }
}

// ── Workflow compare (Dev vs Prod) ───────────────────────────────────────────
export const startWorkflowCompare = (body) =>
  api.post('/workflow/compare', body).then(r => r.data);
export const getWorkflowCompare = (jobId) =>
  api.get(`/workflow/compare/${jobId}`).then(r => r.data);
export const getWorkflowCompareObject = (jobId, kind, name) =>
  api.get(`/workflow/compare/${jobId}/object`, { params: { kind, name } }).then(r => r.data);

// ── Diagnostics ────────────────────────────────────────────────────────────
// `forms` is an optional comma-separated list of form names to probe instead
// of the default set.
export const runDiagnostic = (forms) =>
  api.get('/helix/diagnostic', { params: forms ? { forms } : {} }).then(r => r.data);

// ── Environment gap report (one customer, source vs target) ──────────────────
export const getGapSections = () => api.get('/gap/sections').then(r => r.data.sections);
export const collectGapSection = ({ connId, section, profile }) =>
  api.post('/gap/collect', { connId, section, profile }).then(r => r.data);
export const compareGap = ({ left, right, profile }) =>
  api.post('/gap/compare', { left, right, profile }).then(r => r.data);

/** Download a gap report as Markdown or CSV (the server renders it from the report JSON). */
export async function downloadGapReport(report, format) {
  const r = await api.post('/gap/report', { report, format }, { responseType: 'blob' });
  const cd = r.headers['content-disposition'] || '';
  const name = (/filename="([^"]+)"/.exec(cd) || [])[1] || `gap-report.${format}`;
  saveBlob(r.data, name);
}

/** Save something the browser already holds (a Blob) as a file. */
export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
