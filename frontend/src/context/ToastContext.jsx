import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { subscribeToApiErrorToasts } from '../utils/apiErrors';

const ToastContext = createContext(null);
const duration = 3600;
const exitDuration = 220;

const toastStyles = {
  success: {
    icon: CheckCircle2,
    iconClass: 'text-emerald-600',
    borderClass: 'border-emerald-200'
  },
  error: {
    icon: AlertCircle,
    iconClass: 'text-red-600',
    borderClass: 'border-red-200'
  },
  warning: {
    icon: AlertTriangle,
    iconClass: 'text-amber-600',
    borderClass: 'border-amber-200'
  },
  info: {
    icon: Info,
    iconClass: 'text-sky-600',
    borderClass: 'border-sky-200'
  }
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const lastShown = useRef(new Map());
  const timers = useRef(new Map());
  const closingIds = useRef(new Set());

  const dismiss = useCallback((id) => {
    if (closingIds.current.has(id)) return;
    closingIds.current.add(id);
    const timer = timers.current.get(id);
    if (timer) window.clearTimeout(timer);
    setToasts((items) => items.map((item) =>
      item.id === id ? { ...item, exiting: true } : item
    ));
    const removeTimer = window.setTimeout(() => {
      setToasts((items) => items.filter((item) => item.id !== id));
      timers.current.delete(id);
      closingIds.current.delete(id);
    }, exitDuration);
    timers.current.set(id, removeTimer);
  }, []);

  const notify = useCallback((type, message, options = {}) => {
    const style = toastStyles[type] ? type : 'info';
    const text = typeof message === 'string' ? message.trim() : '';
    if (!text) return;

    const now = Date.now();
    const key = options.dedupeKey || `${style}:${text}`;
    const previous = lastShown.current.get(key) || 0;
    if (now - previous < 1800) return;
    lastShown.current.set(key, now);
    for (const [entryKey, shownAt] of lastShown.current) {
      if (now - shownAt > 10000) lastShown.current.delete(entryKey);
    }

    const id = `${now}-${Math.random().toString(36).slice(2)}`;
    setToasts((items) => [...items.slice(-4), { id, type: style, message: text, exiting: false }]);
    timers.current.set(id, window.setTimeout(() => dismiss(id), duration));
  }, [dismiss]);

  useEffect(() => {
    function handleApiError({ message, dedupeKey } = {}) {
      notify('error', message, { dedupeKey });
    }
    return subscribeToApiErrorToasts(handleApiError);
  }, [notify]);

  useEffect(() => () => {
    for (const timer of timers.current.values()) window.clearTimeout(timer);
  }, []);

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div
        className="fixed right-4 top-4 z-[100] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3"
        aria-label="Notifications"
        aria-live="polite"
        aria-relevant="additions text"
      >
        {toasts.map((toast) => {
          const { icon: Icon, iconClass, borderClass } = toastStyles[toast.type];
          return (
            <div
              key={toast.id}
              role={toast.type === 'error' ? 'alert' : 'status'}
              className={`toast-notification flex items-start gap-3 rounded-xl border ${borderClass} bg-white px-4 py-3.5 text-sm text-slate-800 shadow-lg shadow-slate-900/10 ${
                toast.exiting ? 'toast-notification-exit' : ''
              }`}
            >
              <Icon size={19} className={`mt-0.5 shrink-0 ${iconClass}`} />
              <p className="min-w-0 flex-1 leading-5">{toast.message}</p>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="shrink-0 rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label="Dismiss notification"
              >
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within a ToastProvider');
  return context;
}
