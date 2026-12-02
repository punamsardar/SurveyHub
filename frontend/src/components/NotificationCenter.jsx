import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, CheckCheck, Loader2, X } from 'lucide-react';
import api from '../services/api';

export default function NotificationCenter({ role }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const { data } = await api.get('/notifications');
        if (active) {
          setNotifications(data.notifications);
          setUnreadCount(data.unreadCount);
          setError('');
        }
      } catch (err) {
        if (active) setError(err.response?.data?.message || 'Unable to load notifications');
      }
    }
    refresh();
    const timer = window.setInterval(refresh, 60000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  async function markAllRead() {
    setLoading(true);
    setError('');
    try {
      await api.patch('/notifications/read-all');
      setNotifications((items) => items.map((item) => ({ ...item, readAt: item.readAt || new Date().toISOString() })));
      setUnreadCount(0);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to mark notifications as read');
    } finally {
      setLoading(false);
    }
  }

  async function openNotification(notification) {
    if (!notification.readAt) {
      try {
        const { data } = await api.patch(`/notifications/${notification._id}/read`);
        setNotifications((items) => items.map((item) =>
          item._id === notification._id ? data.notification : item
        ));
        setUnreadCount((count) => Math.max(0, count - 1));
      } catch (err) {
        setError(err.response?.data?.message || 'Unable to update notification');
        return;
      }
    }
    setOpen(false);
    if (role === 'admin' && notification.surveyId) {
      navigate(`/admin/surveys/${notification.surveyId}/results`);
    } else {
      navigate('/surveys');
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="relative rounded-xl p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <div
          className="absolute right-0 top-12 z-50 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
          role="dialog"
          aria-label="Notifications"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
              <p className="text-xs text-slate-500">{unreadCount} unread</p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={markAllRead}
                disabled={!unreadCount || loading}
                className="rounded-lg p-2 text-slate-500 hover:bg-brand-50 hover:text-brand-700 disabled:opacity-40"
                aria-label="Mark all notifications as read"
                title="Mark all as read"
              >
                {loading ? <Loader2 size={16} className="animate-spin" /> : <CheckCheck size={16} />}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close notifications"
              >
                <X size={16} />
              </button>
            </div>
          </div>
          {error && <p className="border-b border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700">{error}</p>}
          {notifications.length ? (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {notifications.map((notification) => (
                <li key={notification._id}>
                  <button
                    type="button"
                    onClick={() => openNotification(notification)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 ${
                      notification.readAt ? '' : 'bg-brand-50/40'
                    }`}
                  >
                    <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      notification.readAt ? 'bg-slate-100 text-slate-500' : 'bg-brand-100 text-brand-700'
                    }`}>
                      {notification.readAt ? <Check size={14} /> : <Bell size={14} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs leading-5 text-slate-800">{notification.message}</span>
                      <time className="mt-1 block text-[10px] text-slate-400" dateTime={notification.createdAt}>
                        {new Date(notification.createdAt).toLocaleString()}
                      </time>
                    </span>
                    {!notification.readAt && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand-600" />}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="px-5 py-10 text-center">
              <Bell size={20} className="mx-auto text-slate-300" />
              <p className="mt-3 text-sm font-medium text-slate-800">You’re all caught up</p>
              <p className="mt-1 text-xs text-slate-500">Updates will appear here.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
