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
  Image,
  Alert,
  ScrollView,
  Modal,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { io, Socket } from 'socket.io-client';
import {
  ArrowLeft,
  Send,
  CheckCircle2,
  CheckCheck,
  Check,
  Image as ImageIcon,
  X,
  Briefcase,
  ChevronRight,
} from 'lucide-react-native';
import { NexoraColors, Shadows } from '@/constants/theme';
import { API_BASE_URL } from '@/services/api';
import { chatService, ChatConversation, ChatMessage } from '@/services/chatService';

const QUICK_REPLIES = [
  "What's your ETA?",
  'Please share a photo',
  'Sounds good, thanks!',
];

const formatMessageTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

const getDateLabel = (iso: string) => {
  const d = new Date(iso);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  if (isToday) return 'Today';
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const resolveImageUrl = (url?: string) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  const host = API_BASE_URL.replace(/\/api\/?$/, '');
  return `${host}/${url.replace(/^\/+/, '')}`;
};

export default function CustomerChatThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [conversation, setConversation] = useState<ChatConversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [inputText, setInputText] = useState('');
  const [pendingImageUri, setPendingImageUri] = useState<string | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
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
        // Non-blocking
      }
    };
    connect();
    return () => {
      isMounted = false;
      socketRef.current?.disconnect();
    };
  }, [id]);

  const handleTextChange = (text: string) => {
    setInputText(text);
    const recipientId = conversation?.otherParticipant?._id;
    if (!socketRef.current || !recipientId) return;
    socketRef.current.emit('chat:typing', { recipientId, conversationId: id });
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socketRef.current?.emit('chat:stop_typing', { recipientId, conversationId: id });
    }, 1500);
  };

  const handlePickPhoto = () => {
    Alert.alert('Attach Photo', 'Choose an option to share a photo in chat', [
      {
        text: 'Camera',
        onPress: async () => {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) {
            Alert.alert('Permission Needed', 'Please allow camera access to take a photo.');
            return;
          }
          const res = await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: 0.75,
          });
          if (!res.canceled && res.assets?.[0]?.uri) {
            setPendingImageUri(res.assets[0].uri);
          }
        },
      },
      {
        text: 'Photo Library',
        onPress: async () => {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) {
            Alert.alert('Permission Needed', 'Please allow photo library access.');
            return;
          }
          const res = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.75,
          });
          if (!res.canceled && res.assets?.[0]?.uri) {
            setPendingImageUri(res.assets[0].uri);
          }
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleSend = async (overrideText?: string) => {
    const trimmed = (overrideText ?? inputText).trim();
    const imgUri = pendingImageUri || undefined;
    if ((!trimmed && !imgUri) || !id || sending) return;

    setSending(true);
    if (!overrideText) setInputText('');
    setPendingImageUri(null);

    const recipientId = conversation?.otherParticipant?._id;
    if (socketRef.current && recipientId) {
      socketRef.current.emit('chat:stop_typing', { recipientId, conversationId: id });
    }

    try {
      const sent = await chatService.sendMessage(String(id), trimmed, imgUri);
      setMessages((prev) => (prev.some((m) => m._id === sent._id) ? prev : [...prev, sent]));
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      if (!overrideText) setInputText(trimmed);
      if (imgUri) setPendingImageUri(imgUri);
      console.warn('Send message error:', err);
    } finally {
      setSending(false);
    }
  };

  const handleContextPress = () => {
    const ctx = conversation?.context;
    if (!ctx) return;
    if (ctx.contextType === 'booking') router.push('/(tabs)/bookings' as any);
    else if (ctx.contextType === 'order') router.push('/(tabs)/orders' as any);
    else if (ctx.contextType === 'service' && ctx.contextId) {
      router.push(`/service/${ctx.contextId}` as any);
    } else if (ctx.contextType === 'product' && ctx.contextId) {
      router.push(`/product/${ctx.contextId}` as any);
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
            {otherTyping ? 'Typing...' : 'Verified Marketplace Partner'}
          </Text>
        </View>
      </View>

      {/* Linked Context Banner */}
      {conversation?.context?.title ? (
        <TouchableOpacity style={styles.contextBanner} onPress={handleContextPress} activeOpacity={0.8}>
          <View style={styles.contextIconWrap}>
            <Briefcase size={14} color={NexoraColors.primary} />
          </View>
          <Text style={styles.contextText} numberOfLines={1}>
            {conversation.context.title}
          </Text>
          <View style={styles.contextViewPill}>
            <Text style={styles.contextViewText}>View</Text>
            <ChevronRight size={12} color={NexoraColors.primary} />
          </View>
        </TouchableOpacity>
      ) : null}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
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
            renderItem={({ item, index }) => {
              const isMine = String(item.sender) === currentUserId;
              const isReadByOther = Boolean(
                other?._id && item.readBy?.some((r) => String(r) === String(other._id))
              );
              const dateLabel = getDateLabel(item.createdAt);
              const prevDateLabel =
                index > 0 ? getDateLabel(messages[index - 1].createdAt) : null;
              const showDateDivider = dateLabel !== prevDateLabel;
              const fullImg = resolveImageUrl(item.imageUrl);

              return (
                <View>
                  {showDateDivider && (
                    <View style={styles.dateDividerWrap}>
                      <View style={styles.dateDividerPill}>
                        <Text style={styles.dateDividerText}>{dateLabel}</Text>
                      </View>
                    </View>
                  )}
                  <View style={[styles.bubbleRow, isMine ? styles.bubbleRowMine : styles.bubbleRowOther]}>
                    {!isMine && (
                      <View style={styles.msgAvatar}>
                        <Text style={styles.msgAvatarText}>{displayName.charAt(0).toUpperCase()}</Text>
                      </View>
                    )}
                    <View style={[styles.bubble, isMine ? styles.bubbleMine : styles.bubbleOther]}>
                      {fullImg ? (
                        <TouchableOpacity
                          onPress={() => setPreviewImageUrl(fullImg)}
                          activeOpacity={0.9}
                        >
                          <Image source={{ uri: fullImg }} style={styles.bubbleImage} />
                        </TouchableOpacity>
                      ) : null}
                      {item.text ? (
                        <Text style={[styles.bubbleText, isMine ? styles.bubbleTextMine : styles.bubbleTextOther]}>
                          {item.text}
                        </Text>
                      ) : null}
                      <View style={styles.metaRow}>
                        <Text style={[styles.timeText, isMine ? styles.timeTextMine : styles.timeTextOther]}>
                          {formatMessageTime(item.createdAt)}
                        </Text>
                        {isMine &&
                          (isReadByOther ? (
                            <CheckCheck size={13} color="#93c5fd" />
                          ) : (
                            <Check size={13} color="rgba(255,255,255,0.65)" />
                          ))}
                      </View>
                    </View>
                  </View>
                </View>
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyThread}>
                <Text style={styles.emptyThreadText}>
                  Send a message or photo to start your conversation with {displayName}.
                </Text>
              </View>
            }
          />
        )}

        {/* Quick Reply Chips */}
        <View style={styles.quickReplyBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickReplyScroll}>
            {QUICK_REPLIES.map((q) => (
              <TouchableOpacity
                key={q}
                style={styles.quickChip}
                onPress={() => handleSend(q)}
                activeOpacity={0.75}
              >
                <Text style={styles.quickChipText}>{q}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Pending Image Preview */}
        {pendingImageUri && (
          <View style={styles.pendingImgBar}>
            <Image source={{ uri: pendingImageUri }} style={styles.pendingImgThumb} />
            <Text style={styles.pendingImgLabel}>Photo ready to send</Text>
            <TouchableOpacity onPress={() => setPendingImageUri(null)} style={styles.pendingImgClose}>
              <X size={16} color="#475569" />
            </TouchableOpacity>
          </View>
        )}

        {/* Composer */}
        <View style={[styles.composerBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          <TouchableOpacity style={styles.attachBtn} onPress={handlePickPhoto} activeOpacity={0.8}>
            <ImageIcon size={20} color={NexoraColors.primary} />
          </TouchableOpacity>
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
            style={[
              styles.sendBtn,
              ((!inputText.trim() && !pendingImageUri) || sending) && styles.sendBtnDisabled,
            ]}
            onPress={() => handleSend()}
            disabled={(!inputText.trim() && !pendingImageUri) || sending}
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

      {/* Fullscreen Photo Viewer */}
      <Modal visible={Boolean(previewImageUrl)} transparent animationType="fade">
        <View style={styles.imageModalBackdrop}>
          <TouchableOpacity
            style={[styles.imageModalClose, { top: Math.max(insets.top, 20) + 12 }]}
            onPress={() => setPreviewImageUrl(null)}
          >
            <X size={24} color="#ffffff" />
          </TouchableOpacity>
          {previewImageUrl && (
            <Image source={{ uri: previewImageUrl }} style={styles.imageModalFull} resizeMode="contain" />
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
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
  contextBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#eff6ff',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#dbeafe',
    gap: 8,
  },
  contextIconWrap: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#dbeafe',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextText: { flex: 1, fontSize: 12.5, fontWeight: '700', color: '#1e3a8a' },
  contextViewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#ffffff',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  contextViewText: { fontSize: 11, fontWeight: '700', color: NexoraColors.primary },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  messagesList: { padding: 14, paddingBottom: 16, gap: 6, flexGrow: 1 },
  dateDividerWrap: { alignItems: 'center', marginVertical: 10 },
  dateDividerPill: {
    backgroundColor: '#e2e8f0',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  dateDividerText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', marginVertical: 2, gap: 6 },
  bubbleRowMine: { justifyContent: 'flex-end' },
  bubbleRowOther: { justifyContent: 'flex-start' },
  msgAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#cbd5e1',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  msgAvatarText: { fontSize: 11, fontWeight: '800', color: '#334155' },
  bubble: {
    maxWidth: '76%',
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 9,
    ...Shadows.sm,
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
  bubbleImage: {
    width: 210,
    height: 160,
    borderRadius: 10,
    marginBottom: 6,
    backgroundColor: '#e2e8f0',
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
  quickReplyBar: {
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingVertical: 8,
  },
  quickReplyScroll: { paddingHorizontal: 12, gap: 8 },
  quickChip: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  quickChipText: { fontSize: 12, fontWeight: '600', color: NexoraColors.primary },
  pendingImgBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  pendingImgThumb: { width: 44, height: 44, borderRadius: 8 },
  pendingImgLabel: { flex: 1, fontSize: 12.5, fontWeight: '600', color: '#334155' },
  pendingImgClose: { padding: 6 },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: '#ffffff',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    gap: 8,
  },
  attachBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#eff6ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 110,
    backgroundColor: '#f8fafc',
    borderRadius: 21,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    paddingHorizontal: 15,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 14.5,
    color: '#0f172a',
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
  imageModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageModalClose: {
    position: 'absolute',
    right: 20,
    zIndex: 10,
    padding: 8,
  },
  imageModalFull: { width: '94%', height: '80%' },
});
