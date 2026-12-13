import axios from 'axios';
import { API_BASE_URL } from '../config/apiOrigin';
import { COPY } from '../pages/notes/notesCopy';

// Notes-store students have their own token + client. It never touches the school-portal `token`.
export const NOTES_TOKEN_KEY = 'notesToken';

export const notesApi = axios.create({ baseURL: `${API_BASE_URL}`, timeout: 30000 });

notesApi.interceptors.request.use((config) => {
  const token = localStorage.getItem(NOTES_TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

notesApi.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error.config?.url || '';
    if (error.response?.status === 401 && localStorage.getItem(NOTES_TOKEN_KEY) && !url.includes('/auth/login')) {
      localStorage.removeItem(NOTES_TOKEN_KEY);
      window.dispatchEvent(new Event('notes-session-expired'));
    }
    return Promise.reject(error);
  },
);

export const errorMessage = (error, fallback = COPY.errors.generic) => {
  if (error?.response?.data?.message) return error.response.data.message;
  if (error?.code === 'ECONNABORTED') return COPY.errors.timeout;
  if (error?.message === 'Network Error') return COPY.errors.network;
  return fallback;
};

const data = (promise) => promise.then((response) => response.data);

export const fetchNotes = (classLevel) => data(notesApi.get('/notes', { params: classLevel ? { classLevel } : {} }));
export const fetchPublicSettings = () => data(notesApi.get('/notes/settings'));
export const registerNoteStudent = (body) => data(notesApi.post('/notes/auth/register', body));
export const loginNoteStudent = (body) => data(notesApi.post('/notes/auth/login', body));
export const fetchNoteMe = () => data(notesApi.get('/notes/auth/me'));
export const changeNotePassword = (body) => data(notesApi.post('/notes/auth/change-password', body));
export const fetchCheckoutInfo = (classLevel) => data(notesApi.get('/notes/checkout-info', { params: { classLevel } }));
export const fetchLibrary = () => data(notesApi.get('/notes/mine'));
export const fetchMyOrders = () => data(notesApi.get('/note-orders/mine'));
export const openNote = (id) => data(notesApi.get(`/notes/${id}/access`));

export const submitOrder = (form, onUploadProgress) => data(notesApi.post('/note-orders', form, { onUploadProgress, timeout: 90000 }));
export const resubmitOrder = (id, form, onUploadProgress) => data(notesApi.post(`/note-orders/${id}/resubmit`, form, { onUploadProgress, timeout: 90000 }));

// ── WhatsApp (number always comes from Settings; never hardcoded) ──
export const whatsappLink = (number, text = '') => {
  if (!number) return '';
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};

// Anonymous free-sample click counter. Fire and forget: it never blocks or delays opening the sample.
export const trackSampleClick = (source, board = 'cbse') => { notesApi.post('/notes/sample-click', { board, source }).catch(() => {}); };
