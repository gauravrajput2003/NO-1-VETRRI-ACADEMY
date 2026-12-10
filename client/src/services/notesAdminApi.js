import api from './api';

// Admin side of the notes store. Uses the normal admin session (api.js), not the student token.
const data = (promise) => promise.then((response) => response.data);
const multipart = (onUploadProgress) => ({ headers: { 'Content-Type': 'multipart/form-data' }, timeout: 180000, onUploadProgress });

export const adminListNotes = (params) => data(api.get('/admin/notes', { params }));
export const adminCreateNote = (form, onProgress) => data(api.post('/admin/notes', form, multipart(onProgress)));
export const adminUpdateNote = (id, form, onProgress) => data(api.patch(`/admin/notes/${id}`, form, multipart(onProgress)));
export const adminSetFlags = (id, flags) => data(api.patch(`/admin/notes/${id}/flags`, flags));
export const adminReorder = (items) => data(api.patch('/admin/notes/reorder', { items }));
export const adminDeleteNote = (id) => data(api.delete(`/admin/notes/${id}`));
export const adminListSubjects = () => data(api.get('/admin/notes/subjects'));
export const adminAddSubject = (name) => data(api.post('/admin/notes/subjects', { name }));
export const adminUsage = () => data(api.get('/admin/notes/usage'));

export const adminGetSettings = () => data(api.get('/admin/notes/settings'));
export const adminSaveSettings = (body) => data(api.put('/admin/notes/settings', body));
export const adminUploadQr = (form) => data(api.post('/admin/notes/settings/qr', form, multipart()));

export const adminListOrders = (params) => data(api.get('/admin/notes/orders', { params }));
export const adminPendingCount = () => data(api.get('/admin/notes/orders/pending-count'));
export const adminGetOrder = (id) => data(api.get(`/admin/notes/orders/${id}`));
export const adminOrderScreenshot = (id) => data(api.get(`/admin/notes/orders/${id}/screenshot`));
export const adminApprove = (id) => data(api.patch(`/admin/notes/orders/${id}/approve`));
export const adminReject = (id, reason) => data(api.patch(`/admin/notes/orders/${id}/reject`, { reason }));
export const adminDeleteOrder = (id) => data(api.delete(`/admin/notes/orders/${id}`));

export const adminGrant = (body) => data(api.post('/admin/notes/access/grant', body));
export const adminRevoke = (accessId) => data(api.post('/admin/notes/access/revoke', { accessId }));
export const adminListStudents = (q) => data(api.get('/admin/notes/students', { params: { q } }));
export const adminResetPassword = (id) => data(api.post(`/admin/notes/students/${id}/reset-password`));