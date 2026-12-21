import React, { useState, useRef, useEffect } from 'react';
import { Bell, Check, CheckCircle2, MessageSquare, AlertCircle, Clock, FileText } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { formatDistanceToNow } from 'date-fns';
import { fr } from 'date-fns/locale';
import { NotificationType, Notification } from '../../types';
import { useNavigate } from 'react-router-dom';

export function NotificationsDropdown() {
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread' | 'critical' | 'comments'>('all');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { notifications, currentUser, markNotificationAsRead, markAllNotificationsAsRead } = useStore();

  const userNotifications = (notifications || []).filter((n) => n.userId === currentUser?.id);
  const unreadCount = (userNotifications || []).filter((n) => !n.isRead).length;

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const getIcon = (type: NotificationType) => {
    switch (type) {
      case 'TASK_ASSIGNED':
        return <FileText className="h-4 w-4 text-blue-500" aria-hidden="true" />;
      case 'WORKFLOW_STEP_COMPLETED':
        return <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-hidden="true" />;
      case 'VALIDATION_REQUIRED':
        return <AlertCircle className="h-4 w-4 text-amber-500" aria-hidden="true" />;
      case 'TASK_OVERDUE':
        return <Clock className="h-4 w-4 text-red-500" aria-hidden="true" />;
      case 'NEW_COMMENT':
        return <MessageSquare className="h-4 w-4 text-slate-400" aria-hidden="true" />;
      case 'TASK_COMPLETED':
        return <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />;
      default:
        return <Bell className="h-4 w-4 text-slate-400" aria-hidden="true" />;
    }
  };

  const filteredNotifications = userNotifications.filter((n) => {
    if (filter === 'unread') return !n.isRead;
    if (filter === 'critical') return n.type === 'VALIDATION_REQUIRED' || n.type === 'TASK_OVERDUE';
    if (filter === 'comments') return n.type === 'NEW_COMMENT';
    return true;
  });

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfWeek = new Date(today);
  startOfWeek.setDate(today.getDate() - today.getDay());

  const groups = {
    today: [] as Notification[],
    thisWeek: [] as Notification[],
    older: [] as Notification[]
  };

  filteredNotifications.forEach((n) => {
    const d = new Date(n.createdAt);
    if (d >= today) {
      groups.today.push(n);
    } else if (d >= startOfWeek) {
      groups.thisWeek.push(n);
    } else {
      groups.older.push(n);
    }
  });

  const renderNotificationList = (list: Notification[]) => (
    <div className="divide-y divide-[var(--surface-hairline)]">
      {list.map((notification) => (
        <button
          key={notification.id}
          type="button"
          className={`flex w-full cursor-pointer gap-3 p-3.5 text-left transition-colors hover:bg-[var(--surface-subtle)] ${
            !notification.isRead ? 'bg-emerald-500/[0.04]' : 'opacity-75'
          }`}
          onClick={() => {
            if (!notification.isRead) {
              markNotificationAsRead(notification.id);
            }
            if (notification.relatedTaskId) {
              navigate(`/tasks?taskId=${notification.relatedTaskId}`);
              setIsOpen(false);
            }
          }}
        >
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
              !notification.isRead
                ? 'border-[var(--surface-hairline-strong)] bg-[var(--surface-glass-strong)]'
                : 'border-[var(--surface-hairline)] bg-[var(--surface-subtle)]'
            }`}
          >
            {getIcon(notification.type)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="mb-0.5 flex items-start justify-between gap-2">
              <p className={`truncate text-xs font-semibold ${!notification.isRead ? 'text-slate-50' : 'text-slate-300'}`}>
                {notification.title}
              </p>
              <span className="shrink-0 whitespace-nowrap text-[10px] text-slate-400 tabular-nums">
                {formatDistanceToNow(new Date(notification.createdAt), { addSuffix: true, locale: fr })}
              </span>
            </div>
            <p className="line-clamp-2 text-xs leading-relaxed text-slate-400">{notification.message}</p>
          </div>
          {!notification.isRead && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />}
        </button>
      ))}
    </div>
  );

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} non lues)` : 'Notifications'}
        title="Notifications"
        className={`relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl transition-colors ${
          isOpen
            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
            : 'text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50'
        }`}
      >
        <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            role="status"
            aria-atomic="true"
            className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white shadow-sm tabular-nums"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Centre de notifications"
          className="liquid-glass-strong absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl animate-in fade-in slide-in-from-top-2 duration-150 sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-[var(--surface-hairline)] px-4 py-3.5">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-50">Notifications</h3>
              {unreadCount > 0 && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {unreadCount}
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsAsRead}
                className="flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-emerald-600 transition-colors hover:bg-emerald-500/10 dark:text-emerald-400"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Tout lire
              </button>
            )}
          </div>

          <div className="flex gap-1 overflow-x-auto border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)] p-2 select-none no-scrollbar">
            {(['all', 'unread', 'critical', 'comments'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilter(cat)}
                className={`cursor-pointer whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  filter === cat
                    ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs ring-1 ring-[var(--surface-hairline-strong)] dark:text-emerald-300'
                    : 'text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-100'
                }`}
              >
                {cat === 'all' && 'Toutes'}
                {cat === 'unread' && 'Non lues'}
                {cat === 'critical' && 'Critiques'}
                {cat === 'comments' && 'Commentaires'}
              </button>
            ))}
          </div>

          <div className="max-h-[380px] overflow-y-auto custom-scrollbar">
            {filteredNotifications.length === 0 ? (
              <div className="flex flex-col items-center gap-2 p-8 text-center text-slate-400">
                <Bell className="h-8 w-8 opacity-30" aria-hidden="true" />
                <p className="text-xs">Aucune notification dans cette catégorie.</p>
              </div>
            ) : (
              <div>
                {groups.today.length > 0 && (
                  <div>
                    <div className="bg-[var(--surface-subtle)] px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Aujourd’hui
                    </div>
                    {renderNotificationList(groups.today)}
                  </div>
                )}
                {groups.thisWeek.length > 0 && (
                  <div>
                    <div className="bg-[var(--surface-subtle)] px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Cette semaine
                    </div>
                    {renderNotificationList(groups.thisWeek)}
                  </div>
                )}
                {groups.older.length > 0 && (
                  <div>
                    <div className="bg-[var(--surface-subtle)] px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Plus anciennes
                    </div>
                    {renderNotificationList(groups.older)}
                  </div>
                )}
              </div>
            )}
          </div>

          {userNotifications.length > 0 && (
            <div className="border-t border-[var(--surface-hairline)] bg-[var(--surface-subtle)] p-2 text-center">
              <button
                type="button"
                onClick={() => {
                  navigate('/tasks');
                  setIsOpen(false);
                }}
                className="w-full cursor-pointer rounded-lg py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-[var(--surface-glass)] hover:text-slate-50"
              >
                Voir toutes les opérations liées
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
