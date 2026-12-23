import { apiClient } from './api';

export interface ChatParticipant {
  _id: string;
  name: string;
  businessName?: string;
  displayName: string;
  avatar?: string;
  role?: string;
  isVerified?: boolean;
}

export interface ChatContext {
  contextType: 'general' | 'service' | 'product' | 'booking' | 'order';
  contextId?: string | null;
  title?: string;
}

export interface ChatConversation {
  _id: string;
  participants: string[];
  context?: ChatContext;
  lastMessage?: {
    text: string;
    sender: string;
    createdAt: string;
  };
  unreadCount: number;
  otherParticipant: ChatParticipant;
  updatedAt: string;
  createdAt: string;
}

export interface ChatMessage {
  _id: string;
  conversation: string;
  sender: string;
  text: string;
  imageUrl?: string;
  readBy: string[];
  createdAt: string;
}

export const chatService = {
  listConversations: async (): Promise<ChatConversation[]> => {
    const res: any = await apiClient.get('/chat/conversations');
    const data = res?.data || res;
    return Array.isArray(data?.conversations) ? data.conversations : [];
  },

  getOrCreateConversation: async (
    recipientId: string,
    context?: { contextType?: ChatContext['contextType']; contextId?: string; contextTitle?: string }
  ): Promise<ChatConversation> => {
    const res: any = await apiClient.post('/chat/conversations', {
      recipientId,
      contextType: context?.contextType || 'general',
      contextId: context?.contextId || null,
      contextTitle: context?.contextTitle || '',
    });
    const data = res?.data || res;
    return data?.conversation;
  },

  getMessages: async (
    conversationId: string,
    page = 1,
    limit = 50
  ): Promise<{ conversation: ChatConversation; messages: ChatMessage[] }> => {
    const res: any = await apiClient.get(`/chat/conversations/${conversationId}/messages`, {
      params: { page, limit },
    });
    const data = res?.data || res;
    return {
      conversation: data?.conversation,
      messages: Array.isArray(data?.messages) ? data.messages : [],
    };
  },

  sendMessage: async (
    conversationId: string,
    text: string,
    imageUri?: string
  ): Promise<ChatMessage> => {
    if (imageUri) {
      const formData = new FormData();
      const filename = imageUri.split('/').pop() || `chat_${Date.now()}.jpg`;
      const ext = filename.split('.').pop()?.toLowerCase() || 'jpg';
      const mimeType = ext === 'png' ? 'image/png' : 'image/jpeg';
      formData.append('image', {
        uri: imageUri,
        name: filename,
        type: mimeType,
      } as any);
      if (text) formData.append('text', text);
      const res: any = await apiClient.post(
        `/chat/conversations/${conversationId}/messages`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      );
      const data = res?.data || res;
      return data?.message;
    }
    const res: any = await apiClient.post(`/chat/conversations/${conversationId}/messages`, { text });
    const data = res?.data || res;
    return data?.message;
  },

  markAsRead: async (conversationId: string): Promise<void> => {
    await apiClient.patch(`/chat/conversations/${conversationId}/read`);
  },

  getUnreadCount: async (): Promise<number> => {
    const res: any = await apiClient.get('/chat/unread-count');
    const data = res?.data || res;
    return Number(data?.unreadCount || 0);
  },
};

export default chatService;
