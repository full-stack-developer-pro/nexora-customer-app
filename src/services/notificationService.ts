import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient } from './api';

export interface NotificationItem {
  _id: string;
  type: string;
  title: string;
  body: string;
  data?: {
    screen?: string;
    entityId?: string;
    conversationId?: string;
    bookingId?: string;
    orderId?: string;
  };
  isRead: boolean;
  createdAt: string;
}

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

export const notificationService = {
  listNotifications: async (
    page = 1,
    limit = 30
  ): Promise<{ notifications: NotificationItem[]; unreadCount: number }> => {
    const res: any = await apiClient.get('/notifications', { params: { page, limit } });
    const data = res?.data || res;
    return {
      notifications: Array.isArray(data?.notifications) ? data.notifications : [],
      unreadCount: Number(data?.unreadCount || 0),
    };
  },

  getUnreadCount: async (): Promise<number> => {
    const res: any = await apiClient.get('/notifications/unread-count');
    const data = res?.data || res;
    return Number(data?.unreadCount || 0);
  },

  markAsRead: async (id: string): Promise<void> => {
    await apiClient.patch(`/notifications/${id}/read`);
  },

  markAllAsRead: async (): Promise<void> => {
    await apiClient.patch('/notifications/read-all');
  },

  registerPushToken: async (token: string): Promise<void> => {
    await apiClient.post('/notifications/push-token', { token });
  },

  removePushToken: async (token: string): Promise<void> => {
    await apiClient.delete('/notifications/push-token', { data: { token } } as any);
  },

  /**
   * Safely request permission, obtain Expo Push Token on physical builds, and register it with backend.
   */
  registerDeviceForPushNotifications: async (): Promise<string | null> => {
    try {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Nexora Updates',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#084e8a',
        });
      }

      if (!Device.isDevice) {
        return null;
      }

      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') {
        return null;
      }

      // Expo Go on Android SDK 53+ does not support remote push tokens; fail gracefully
      if (isExpoGo && Platform.OS === 'android') {
        return null;
      }

      const projectId =
        Constants.expoConfig?.extra?.eas?.projectId ||
        Constants.easConfig?.projectId;

      const tokenRes = await Notifications.getExpoPushTokenAsync(
        projectId ? { projectId } : undefined
      );
      const token = tokenRes?.data;
      if (token) {
        await AsyncStorage.setItem('nexora_expo_push_token', token).catch(() => {});
        await notificationService.registerPushToken(token);
        return token;
      }
      return null;
    } catch {
      return null;
    }
  },
};

export default notificationService;
