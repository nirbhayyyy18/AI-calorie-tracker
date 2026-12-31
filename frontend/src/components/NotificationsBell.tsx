'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
}

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>(
        '/api/v1/notifications',
      );
      setItems(res.notifications ?? []);
      setUnreadCount(res.unreadCount ?? 0);
    } catch {
      // Silently ignore polling errors
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 60_000);
    return () => clearInterval(timer);
  }, [load]);

  const markAllRead = async () => {
    await apiFetch('/api/v1/notifications/read-all', { method: 'POST' });
    void load();
  };

  const markOneRead = async (id: string) => {
    await apiFetch(`/api/v1/notifications/${id}/read`, { method: 'PATCH' });
    void load();
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void load();
        }}
        className="relative rounded-lg p-2 text-slate-600 transition hover:bg-slate-100"
        aria-label="Notifications"
      >
        <Bell className="h-4.5 w-4.5" />
        {unreadCount > 0 ? (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <span className="text-xs font-bold text-slate-900">
                Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
              </span>
              {unreadCount > 0 ? (
                <button
                  onClick={() => void markAllRead()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                </button>
              ) : null}
            </div>
            <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
              {items.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">
                  No notifications yet. 1 kg milestone alerts appear here!
                </p>
              ) : (
                items.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      if (!n.readAt) void markOneRead(n.id);
                    }}
                    className={`w-full px-4 py-3 text-left transition hover:bg-slate-50 ${
                      !n.readAt ? 'bg-brand-50/40' : ''
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900">{n.title}</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">{n.message}</p>
                    <p className="mt-1 text-[10px] text-slate-400">
                      {new Date(n.createdAt).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
