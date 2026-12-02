import axios from 'axios';
import { dispatchApiErrorToast, getFriendlyApiErrorMessage } from '../utils/apiErrors';

const api = axios.create({ baseURL: '/api' });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message = getFriendlyApiErrorMessage(error);
    if (message) {
      if (error.response?.data && typeof error.response.data === 'object') {
        error.response.data.message = message;
      }
      dispatchApiErrorToast({
        message,
        dedupeKey: `api:${error.config?.method || ''}:${error.config?.url || ''}:${error.response?.status || 'network'}:${message}`
      });
    }
    if (error.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (!window.location.pathname.startsWith('/login')) window.location.assign('/login');
    }
    return Promise.reject(error);
  }
);

export default api;
