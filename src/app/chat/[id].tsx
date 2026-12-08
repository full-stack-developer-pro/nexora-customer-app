import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { io, Socket } from 'socket.io-client';
import { ArrowLeft, Send, CheckCircle2, CheckCheck, Check } from 'lucide-react-native';
import { NexoraColors } from '@/constants/theme';
import { API_BASE_URL } from '@/services/api';
import { chatService, ChatConversation, ChatMessage } from '@/services/chatService';

const formatMessageTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export default function CustomerChatThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [conversation, setConversation] = useState<ChatConversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [otherTyping, setOtherTyping] = useState(false);

  const flatListRef = useRef<FlatList<ChatMessage>>(null);
  const socketRef = useRef<Socket | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadThread = useCallback(async () => {
    if (!id) return;
    try {
      const storedUser = await AsyncStorage.getItem('nexora_customer_user');
      if (storedUser) {
        const parsed = JSON.parse(storedUser);
        setCurrentUserId(String(parsed?._id || parsed?.id || ''));
      }
      const data = await chatService.getMessages(String(id), 1, 80);
      setConversation(data.conversation);
      setMessages(data.messages);
    } catch (err) {
      console.warn('Failed to load chat thread:', err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadThread();
  }, [loadThread]);

  useEffect(() => {
    if (!id) return;
    let isMounted = true;
    const connect = async () => {
      try {
        const token = await AsyncStorage.getItem('nexora_customer_token');
        if (!token || !isMounted) return;
        const socketUrl = API_BASE_URL.replace(/\/api\/?$/, '');
        const socket = io(socketUrl, { auth: { token }, transports: ['websocket', 'polling'] });
        socketRef.current = socket;

        socket.on('chat:new_message', (payload: { conversationId: string; message: ChatMessage }) => {
          if (!isMounted || payload.conversationId !== String(id)) return;
          setMessages((prev) => {
            if (prev.some((m) => m._id === payload.message._id)) return prev;
            return [...prev, payload.message];
          });
          setOtherTyping(false);
          chatService.markAsRead(String(id)).catch(() => {});
        });

        socket.on('chat:typing', (payload: { conversationId: string }) => {
          if (isMounted && payload.conversationId === String(id)) setOtherTyping(true);
        });

        socket.on('chat:stop_typing', (payload: { conversationId: string }) => {
          if (isMounted && payload.conversationId === String(id)) setOtherTyping(false);
        });

        socket.on('chat:messages_read', (payload: { conversationId: string; readerId: string }) => {
          if (!isMounted || payload.conversationId !== String(id)) return;
          setMessages((prev) =>
            prev.map((m) =>
              m.readBy?.includes(payload.readerId)
                ? m
                : { ...m, readBy: [...(m.readBy || []), payload.readerId] }
            )
          );
        });
      } catch {
        // Ignore socket error
      }
    };
    connect();
    return () => {
      isMounted = false;
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, [id]);

  const handleTextChange = (text: string) => {
    setInputText(text);
    const recipientId = conversation?.otherParticipant?._id;
    if (!socketRef.current || !recipientId || !id) return;

    socketRef.current.emit('chat:typing', { recipientId, conversationId: id });
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socketRef.current?.emit('chat:stop_typing', { recipientId, conversationId: id });
    }, 1500);
  };

  const handleSend = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || !id || sending) return;

    setSending(true);
    setInputText('');
    const recipientId = conversation?.otherParticipant?._id;
    if (socketRef.current && recipientId) {
      socketRef.current.emit('chat:stop_typing', { recipientId, conversationId: id });
    }

    try {
      const sent = await chatService.sendMessage(String(id), trimmed);
      setMessages((prev) => (prev.some((m) => m._id === sent._id) ? prev : [...prev, sent]));
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      setInputText(trimmed);
      console.warn('Send message error:', err);
    } finally {
      setSending(false);
    }
  };

  const other = conversation?.otherParticipant;
  const displayName = other?.displayName || 'Nexora Pro';

  return (
    <View style={styles.container}>
      {/* Midnight Chat Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 24) + 10 }]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/messages' as any))}
          activeOpacity={0.8}
        >
          <ArrowLeft size={20} color="#ffffff" />
        </TouchableOpacity>
        <View style={styles.headerAvatar}>
          <Text style={styles.headerAvatarText}>{displayName.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, marginLeft: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Text style={styles.headerName} numberOfLines={1}>
              {displayName}
            </Text>
            {other?.isVerified && <CheckCircle2 size={14} color="#34d399" />}
          </View>
          <Text style={styles.headerSub} numberOfLines={1}>
            {otherTyping
              ? 'Typing...'
              : conversation?.context?.title
                ? `Re: ${conversation.context.title}`
                : 'Verified Marketplace Partner'}
          </Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={NexoraColors.primary} />
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item._id}
            contentContainerStyle={styles.messagesList}
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: false })}
            renderItem={({ item }) => {
              const isMine = String(item.sender) === currentUserId;
              const isReadByOther = Boolean(
                other?._id && item.readBy?.some((r) => String(r) === String(other._id))
              );
              return (
                <View style={[styles.bubbleRow, isMine ? styles.bubbleRowMine : styles.bubbleRowOther]}>
                  <View style={[styles.bubble, isMine ? styles.bubbleMine : styles.bubbleOther]}>
                    <Text style={[styles.bubbleText, isMine ? styles.bubbleTextMine : styles.bubbleTextOther]}>
                      {item.text}
                    </Text>
                    <View style={styles.metaRow}>
                      <Text style={[styles.timeText, isMine ? styles.timeTextMine : styles.timeTextOther]}>
                        {formatMessageTime(item.createdAt)}
                      </Text>
                      {isMine && (
                        isReadByOther ? (
                          <CheckCheck size={13} color="#93c5fd" />
                        ) : (
                          <Check size={13} color="rgba(255,255,255,0.65)" />
                        )
                      )}
                    </View>
                  </View>
                </View>
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyThread}>
                <Text style={styles.emptyThreadText}>
                  Send a message to start your conversation with {displayName}.
                </Text>
              </View>
            }
          />
        )}

        {/* Composer */}
        <View style={[styles.composerBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          <TextInput
            style={styles.composerInput}
            placeholder="Write a message..."
            placeholderTextColor="#94a3b8"
            value={inputText}
            onChangeText={handleTextChange}
            multiline
            maxLength={2000}
          />
          <TouchableOpacity
            style={[styles.sendBtn, (!inputText.trim() || sending) && styles.sendBtnDisabled]}
            onPress={handleSend}
            disabled={!inputText.trim() || sending}
            activeOpacity={0.85}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Send size={18} color="#ffffff" />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f1f5f9' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: NexoraColors.midnightDark,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#1e3a5f',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  headerAvatarText: { fontSize: 15, fontWeight: '800', color: '#ffffff' },
  headerName: { fontSize: 16, fontWeight: '800', color: '#ffffff', flexShrink: 1 },
  headerSub: { fontSize: 12, color: '#94a3b8', marginTop: 1 },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  messagesList: { padding: 14, paddingBottom: 20, gap: 8, flexGrow: 1 },
  bubbleRow: { flexDirection: 'row', marginVertical: 2 },
  bubbleRowMine: { justifyContent: 'flex-end' },
  bubbleRowOther: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '78%',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleMine: {
    backgroundColor: NexoraColors.primary,
    borderBottomRightRadius: 4,
  },
  bubbleOther: {
    backgroundColor: '#ffffff',
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  bubbleText: { fontSize: 14.5, lineHeight: 20 },
  bubbleTextMine: { color: '#ffffff' },
  bubbleTextOther: { color: '#0f172a' },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 4,
  },
  timeText: { fontSize: 10 },
  timeTextMine: { color: 'rgba(255,255,255,0.75)' },
  timeTextOther: { color: '#94a3b8' },
  emptyThread: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyThreadText: { fontSize: 13, color: '#64748b', textAlign: 'center', lineHeight: 19 },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: '#ffffff',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    gap: 10,
  },
  composerInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    backgroundColor: '#f8fafc',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14.5,
    color: '#0f172a',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: NexoraColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { backgroundColor: '#94a3b8' },
});
