import { StateCreator } from 'zustand';
import { Notification } from '../../types';
import { api } from '../../lib/api';

export interface NotificationSlice {
  notifications: Notification[];
  markNotificationAsRead: (notificationId: string) => Promise<void>;
  markAllNotificationsAsRead: () => Promise<void>;
  deleteNotification: (notificationId: string) => Promise<void>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createNotificationSlice: StateCreator<NotificationSlice & any, [], [], NotificationSlice> = (set, get) => ({
  notifications: [],

  markNotificationAsRead: async (notificationId) => {
    const previous = get().notifications;
    set((state) => ({
      notifications: state.notifications.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
    }));
    try {
      await api.patch(`/notifications/${notificationId}/read`, { isRead: true });
    } catch (err) {
      console.error('Failed to mark notification as read:', err);
      set({ notifications: previous });
    }
  },

  markAllNotificationsAsRead: async () => {
    const previous = get().notifications;
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, isRead: true }))
    }));
    try {
      await api.post('/notifications/mark-all-read', {});
    } catch (err) {
      console.error('Failed to mark all notifications as read:', err);
      set({ notifications: previous });
    }
  },

  deleteNotification: async (notificationId) => {
    const previous = get().notifications;
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== notificationId)
    }));
    try {
      await api.delete(`/notifications/${notificationId}`);
    } catch (err) {
      console.error('Failed to delete notification:', err);
      set({ notifications: previous });
    }
  }
});
