import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  RefreshControl,
  Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { io, Socket } from 'socket.io-client';
import {
  ArrowLeft,
  MessageSquare,
  Search,
  CheckCircle2,
  ChevronRight,
  X,
} from 'lucide-react-native';
import { NexoraColors } from '@/constants/theme';
import { ListRowSkeleton } from '@/components/common/NexoraShimmer';
import { API_BASE_URL } from '@/services/api';
import { chatService, ChatConversation } from '@/services/chatService';

const formatTimeAgo = (iso?: string | null) => {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

export default function CustomerMessagesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const fetchConversations = useCallback(async () => {
    try {
      const list = await chatService.listConversations();
      setConversations(list);
    } catch (err) {
      console.warn('Failed to fetch conversations:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchConversations();
    }, [fetchConversations])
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
        socket.on('chat:new_message', () => {
          if (isMounted) fetchConversations();
        });
        socket.on('chat:messages_read', () => {
          if (isMounted) fetchConversations();
        });
      } catch {
        // Ignore socket failure
      }
    };
    connect();
    return () => {
      isMounted = false;
      if (socket) socket.disconnect();
    };
  }, [fetchConversations]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchConversations();
    setRefreshing(false);
  };

  const filtered = conversations.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const name = (c.otherParticipant?.displayName || '').toLowerCase();
    const last = (c.lastMessage?.text || '').toLowerCase();
    const ctx = (c.context?.title || '').toLowerCase();
    return name.includes(q) || last.includes(q) || ctx.includes(q);
  });

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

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
            <Text style={styles.headerTitle}>Messages</Text>
            <Text style={styles.headerSubtitle}>
              {totalUnread > 0 ? `${totalUnread} unread message${totalUnread > 1 ? 's' : ''}` : 'Direct chats with pros & sellers'}
            </Text>
          </View>
        </View>

        <View style={styles.searchBar}>
          <Search size={16} color="#94a3b8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search conversations..."
            placeholderTextColor="#94a3b8"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <X size={16} color="#94a3b8" />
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
          data={filtered}
          keyExtractor={(item) => item._id}
          contentContainerStyle={filtered.length === 0 ? styles.emptyList : styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={NexoraColors.primary}
            />
          }
          renderItem={({ item }) => {
            const other = item.otherParticipant;
            const displayName = other?.displayName || 'Nexora Pro';
            const initial = displayName.charAt(0).toUpperCase();
            const hasUnread = (item.unreadCount || 0) > 0;
            const timeLabel = formatTimeAgo(item.lastMessage?.createdAt || item.updatedAt);

            return (
              <TouchableOpacity
                style={[styles.convCard, hasUnread && styles.convCardUnread]}
                activeOpacity={0.85}
                onPress={() => router.push(`/chat/${item._id}` as any)}
              >
                <View style={styles.avatarCircle}>
                  <Text style={styles.avatarInitial}>{initial}</Text>
                </View>

                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={styles.convTopRow}>
                    <View style={styles.nameRow}>
                      <Text style={styles.convName} numberOfLines={1}>
                        {displayName}
                      </Text>
                      {other?.isVerified && <CheckCircle2 size={13} color="#059669" />}
                    </View>
                    <Text style={[styles.timeText, hasUnread && styles.timeTextUnread]}>
                      {timeLabel}
                    </Text>
                  </View>

                  {item.context?.title ? (
                    <Text style={styles.contextTag} numberOfLines={1}>
                      Re: {item.context.title}
                    </Text>
                  ) : null}

                  <View style={styles.previewRow}>
                    <Text
                      style={[styles.previewText, hasUnread && styles.previewTextUnread]}
                      numberOfLines={1}
                    >
                      {item.lastMessage?.text || 'No messages yet — tap to start chatting'}
                    </Text>
                    {hasUnread ? (
                      <View style={styles.unreadBadge}>
                        <Text style={styles.unreadBadgeText}>{item.unreadCount}</Text>
                      </View>
                    ) : (
                      <ChevronRight size={15} color="#cbd5e1" />
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <View style={styles.emptyIconCircle}>
                <MessageSquare size={28} color={NexoraColors.primary} />
              </View>
              <Text style={styles.emptyTitle}>No conversations yet</Text>
              <Text style={styles.emptyDesc}>
                Tap "In-App Chat" on any service, booking, or provider profile to message them directly.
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
  headerTopRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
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
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: '#0f172a' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { padding: 14, paddingBottom: 100, gap: 10 },
  emptyList: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  convCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  convCardUnread: {
    borderColor: '#93c5fd',
    backgroundColor: '#f0f7ff',
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: NexoraColors.midnightDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: { fontSize: 18, fontWeight: '800', color: '#ffffff' },
  convTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1, marginRight: 8 },
  convName: { fontSize: 15, fontWeight: '700', color: '#0f172a', flexShrink: 1 },
  timeText: { fontSize: 11, color: '#94a3b8', fontWeight: '600' },
  timeTextUnread: { color: NexoraColors.primary, fontWeight: '700' },
  contextTag: { fontSize: 11, color: NexoraColors.primary, fontWeight: '600', marginTop: 2 },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    gap: 8,
  },
  previewText: { flex: 1, fontSize: 13, color: '#64748b' },
  previewTextUnread: { color: '#0f172a', fontWeight: '700' },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: NexoraColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  unreadBadgeText: { fontSize: 11, fontWeight: '800', color: '#ffffff' },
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
