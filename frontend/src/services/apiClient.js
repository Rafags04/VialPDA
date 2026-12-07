import { userError } from '../models/userErrors.js';

async function request(path, options = {}) {
  const { method = 'GET', body = undefined, keepalive = false } = options;
  const headers = {};
  const fetchOptions = { method, headers, keepalive };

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

  if (!response.ok) {
    const message = data?.error || `Error del servidor (HTTP ${response.status}).`;
    const code = data?.code || 'API_ERROR';
    throw userError(message, {
      title: response.status === 404 ? 'Elemento no encontrado' : 'No se pudo completar la operación',
      code,
      status: response.status
    });
  }

  return data;
}

export const apiClient = {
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
      keepalive: true
    });
  },

  exportBackup() {
    return request('/api/backup/export');
  },

  importBackup(payload) {
    return request('/api/backup/import', { method: 'POST', body: payload });
  }
};
