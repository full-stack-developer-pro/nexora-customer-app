import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { io, Socket } from 'socket.io-client';
import {
  ArrowLeft,
  Bell,
  CalendarCheck,
  Package,
  MessageSquare,
  CheckCheck,
  Zap,
} from 'lucide-react-native';
import { NexoraColors } from '@/constants/theme';
import { ListRowSkeleton } from '@/components/common/NexoraShimmer';
import { API_BASE_URL } from '@/services/api';
import { notificationService, NotificationItem } from '@/services/notificationService';

const formatTimeAgo = (iso?: string) => {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const getNotificationIcon = (type: string) => {
  if (type === 'chat_message') return { Icon: MessageSquare, bg: '#eef5fc', color: '#084e8a' };
  if (type.startsWith('order_')) return { Icon: Package, bg: '#ecfdf5', color: '#059669' };
  if (type === 'booking_extra_charge') return { Icon: Zap, bg: '#fef3c7', color: '#d97706' };
  if (type.startsWith('booking_')) return { Icon: CalendarCheck, bg: '#eff6ff', color: '#0284c7' };
  return { Icon: Bell, bg: '#f1f5f9', color: '#475569' };
};

export default function CustomerNotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await notificationService.listNotifications(1, 20);
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
      setPage(1);
      setHasMore(res.notifications.length >= 20);
    } catch (err) {
      console.warn('Failed to fetch notifications:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMoreNotifications = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await notificationService.listNotifications(nextPage, 20);
      setNotifications((prev) => {
        const seen = new Set(prev.map((n) => n._id));
        return [...prev, ...res.notifications.filter((n) => !seen.has(n._id))];
      });
      setPage(nextPage);
      setHasMore(res.notifications.length >= 20);
    } catch {
      // Ignore
    } finally {
      setLoadingMore(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchNotifications();
    }, [fetchNotifications])
  );

  useEffect(() => {
    let socket: Socket | null = null;
    let isMounted = true;
    const connect = async () => {
      try {
        const token = await AsyncStorage.getItem('nexora_customer_token');
        if (!token || !isMounted) return;
        const socketUrl = API_BASE_URL.replace(/\/api\/?$/, '');
        socket = io(socketUrl, { auth: { token }, transports: ['websocket', 'polling'] });
        socket.on('notification:new', (payload: { notification: NotificationItem }) => {
          if (!isMounted || !payload?.notification) return;
          setNotifications((prev) => {
            if (prev.some((n) => n._id === payload.notification._id)) return prev;
            return [payload.notification, ...prev];
          });
          setUnreadCount((c) => c + 1);
        });
      } catch {
        // Ignore
      }
    };
    connect();
    return () => {
      isMounted = false;
      if (socket) socket.disconnect();
    };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchNotifications();
    setRefreshing(false);
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    try {
      await notificationService.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Ignore
    }
  };

  const handlePressItem = async (item: NotificationItem) => {
    if (!item.isRead) {
      notificationService.markAsRead(item._id).catch(() => {});
      setNotifications((prev) =>
        prev.map((n) => (n._id === item._id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    }

    const screen = item.data?.screen;
    if (screen === 'chat' && item.data?.conversationId) {
      router.push(`/chat/${item.data.conversationId}` as any);
    } else if (screen === 'orders') {
      router.push('/(tabs)/orders' as any);
    } else if (screen === 'bookings') {
      router.push('/(tabs)/bookings' as any);
    } else if (screen === 'disputes') {
      router.push('/(tabs)/disputes' as any);
    }
  };

  return (
    <View style={styles.container}>
      {/* Unified Midnight Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 24) + 12 }]}>
        <View style={styles.headerTopRow}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
            activeOpacity={0.8}
          >
            <ArrowLeft size={20} color="#ffffff" />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.headerTitle}>Notifications</Text>
            <Text style={styles.headerSubtitle}>
              {unreadCount > 0 ? `${unreadCount} unread alert${unreadCount > 1 ? 's' : ''}` : 'All caught up'}
            </Text>
          </View>
          {unreadCount > 0 && (
            <TouchableOpacity style={styles.markAllBtn} onPress={handleMarkAllRead} activeOpacity={0.8}>
              <CheckCheck size={14} color="#ffffff" />
              <Text style={styles.markAllText}>Mark Read</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {loading ? (
        <View style={styles.listContent}>
          {[1, 2, 3, 4, 5].map((k) => (
            <ListRowSkeleton key={k} />
          ))}
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item._id}
          contentContainerStyle={notifications.length === 0 ? styles.emptyList : styles.listContent}
          onEndReached={loadMoreNotifications}
          onEndReachedThreshold={0.4}
          ListFooterComponent={loadingMore ? <ListRowSkeleton /> : undefined}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={NexoraColors.primary}
            />
          }
          renderItem={({ item }) => {
            const { Icon, bg, color } = getNotificationIcon(item.type);
            return (
              <TouchableOpacity
                style={[styles.card, !item.isRead && styles.cardUnread]}
                onPress={() => handlePressItem(item)}
                activeOpacity={0.85}
              >
                <View style={[styles.iconCircle, { backgroundColor: bg }]}>
                  <Icon size={18} color={color} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={styles.cardTopRow}>
                    <Text style={[styles.cardTitle, !item.isRead && styles.cardTitleUnread]} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text style={styles.timeText}>{formatTimeAgo(item.createdAt)}</Text>
                  </View>
                  <Text style={styles.cardBody} numberOfLines={2}>
                    {item.body}
                  </Text>
                </View>
                {!item.isRead && <View style={styles.unreadDot} />}
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <View style={styles.emptyIconCircle}>
                <Bell size={28} color={NexoraColors.primary} />
              </View>
              <Text style={styles.emptyTitle}>No notifications yet</Text>
              <Text style={styles.emptyDesc}>
                Booking updates, order statuses, and chat alerts will appear here in real time.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  header: {
    backgroundColor: NexoraColors.midnightDark,
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 12 : 8,
    paddingBottom: 16,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  headerTopRow: { flexDirection: 'row', alignItems: 'center' },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#ffffff' },
  headerSubtitle: { fontSize: 12, color: '#94a3b8', marginTop: 2 },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  markAllText: { fontSize: 12, fontWeight: '700', color: '#ffffff' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { padding: 14, paddingBottom: 100, gap: 10 },
  emptyList: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  cardUnread: {
    backgroundColor: '#f0f7ff',
    borderColor: '#93c5fd',
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontSize: 14.5, fontWeight: '700', color: '#0f172a', flex: 1 },
  cardTitleUnread: { fontWeight: '800' },
  timeText: { fontSize: 11, color: '#94a3b8', fontWeight: '600' },
  cardBody: { fontSize: 13, color: '#64748b', marginTop: 4, lineHeight: 18 },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: NexoraColors.primary,
    marginLeft: 8,
  },
  emptyBox: { alignItems: 'center', paddingHorizontal: 20 },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#e0f2fe',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a' },
  emptyDesc: { fontSize: 13, color: '#64748b', textAlign: 'center', marginTop: 6, lineHeight: 19 },
});
