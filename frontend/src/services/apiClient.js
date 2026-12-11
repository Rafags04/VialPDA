import { userError } from '../models/userErrors.js';

let csrfToken = '';
let unauthorizedHandler = null;

export function setCsrfToken(token) {
  csrfToken = String(token || '');
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === 'function' ? fn : null;
}

async function request(path, options = {}) {
  const { method = 'GET', body = undefined, keepalive = false, skipAuthHandler = false } = options;
  const headers = {};
  const fetchOptions = {
    method,
    headers,
    keepalive,
    credentials: 'same-origin'
  };

  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method.toUpperCase()) && csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    fetchOptions.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, fetchOptions);
  } catch (cause) {
    throw userError('No se pudo conectar con el servidor de la aplicación.', {
      title: 'Sin conexión con el servidor',
      code: 'NETWORK_ERROR',
      cause
    });
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : null;

  if (response.status === 401 && !skipAuthHandler && !path.startsWith('/api/auth/')) {
    unauthorizedHandler?.(data);
  }

  if (!response.ok) {
    const message = data?.error || `Error del servidor (HTTP ${response.status}).`;
    const code = data?.code || 'API_ERROR';
    throw userError(message, {
      title: response.status === 401
        ? 'Sesión requerida'
        : response.status === 403
          ? 'Acceso denegado'
          : response.status === 404
            ? 'Elemento no encontrado'
            : 'No se pudo completar la operación',
      code,
      status: response.status
    });
  }

  return data;
}

export const apiClient = {
  getAuthMe() {
    return request('/api/auth/me', { skipAuthHandler: true });
  },

  setupAdmin(payload) {
    return request('/api/auth/setup', { method: 'POST', body: payload, skipAuthHandler: true });
  },

  login(payload) {
    return request('/api/auth/login', { method: 'POST', body: payload, skipAuthHandler: true });
  },

  verify2fa(payload) {
    return request('/api/auth/2fa/verify', { method: 'POST', body: payload, skipAuthHandler: true });
  },

  cancel2fa() {
    return request('/api/auth/2fa/cancel', { method: 'POST', skipAuthHandler: true });
  },

  logout() {
    return request('/api/auth/logout', { method: 'POST', skipAuthHandler: true });
  },

  changeOwnPassword(payload) {
    return request('/api/auth/change-password', { method: 'POST', body: payload });
  },

  listUsers() {
    return request('/api/users');
  },

  createUser(payload) {
    return request('/api/users', { method: 'POST', body: payload });
  },

  updateUser(userId, payload) {
    return request(`/api/users/${encodeURIComponent(userId)}`, { method: 'PUT', body: payload });
  },

  deleteUser(userId) {
    return request(`/api/users/${encodeURIComponent(userId)}`, { method: 'DELETE' });
  },

  getCatalog() {
    return request('/api/catalog');
  },

  listStudents(query = '') {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    return request(`/api/students${qs}`);
  },

  createStudent(payload) {
    return request('/api/students', { method: 'POST', body: payload });
  },

  getStudentDetail(studentId) {
    return request(`/api/students/${encodeURIComponent(studentId)}`);
  },

  updateStudent(studentId, payload) {
    return request(`/api/students/${encodeURIComponent(studentId)}`, { method: 'PUT', body: payload });
  },

  deleteStudent(studentId) {
    return request(`/api/students/${encodeURIComponent(studentId)}`, { method: 'DELETE' });
  },

  exportStudent(studentId) {
    return request(`/api/students/${encodeURIComponent(studentId)}/export`);
  },

  listExams(params = {}) {
    const search = new URLSearchParams();
    if (params.studentId) search.set('studentId', params.studentId);
    if (params.status) search.set('status', params.status);
    const qs = search.toString() ? `?${search.toString()}` : '';
    return request(`/api/exams${qs}`);
  },

  createExam(payload) {
    return request('/api/exams', { method: 'POST', body: payload });
  },

  getExam(examId) {
    return request(`/api/exams/${encodeURIComponent(examId)}`);
  },

  updateExam(examId, payload) {
    return request(`/api/exams/${encodeURIComponent(examId)}`, { method: 'PUT', body: payload });
  },

  finalizeExam(examId, payload = {}) {
    return request(`/api/exams/${encodeURIComponent(examId)}/finalize`, { method: 'POST', body: payload });
  },

  deleteExam(examId) {
    return request(`/api/exams/${encodeURIComponent(examId)}`, { method: 'DELETE' });
  },

  flushExamKeepalive(examId, payload) {
    return request(`/api/exams/${encodeURIComponent(examId)}`, {
      method: 'PUT',
      body: payload,
      keepalive: true,
      skipAuthHandler: true
    });
  },

  exportBackup() {
    return request('/api/backup/export');
  },

  importBackup(payload) {
    return request('/api/backup/import', { method: 'POST', body: payload });
  },

  getLegalInfo() {
    return request('/api/legal', { skipAuthHandler: true });
  },

  updateLegalConfig(payload) {
    return request('/api/legal', { method: 'PUT', body: payload });
  },

  getRetentionSummary() {
    return request('/api/rgpd/retention');
  },

  purgeExpiredStudents() {
    return request('/api/rgpd/purge-expired', { method: 'POST', body: {} });
  },

  getPresets() {
    return request('/api/presets');
  },

  updatePresets(payload) {
    return request('/api/presets', { method: 'PUT', body: payload });
  }
};
