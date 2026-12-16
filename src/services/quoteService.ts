import { apiClient } from './api';

export interface CustomerQuoteRequest {
  _id: string;
  quoteNumber: string;
  service: {
    _id: string;
    title: string;
    images?: Array<{ url?: string } | string>;
    pricingType?: string;
  };
  provider: {
    _id: string;
    name: string;
    phone?: string;
  };
  providerBusinessName?: string;
  description: string;
  preferredDate: string;
  serviceAddress?: {
    label?: string;
    street?: string;
    city?: string;
    state?: string;
    zipCode?: string;
  };
  status: 'requested' | 'quoted' | 'accepted' | 'declined' | 'cancelled';
  quotedPrice: number;
  estimatedDuration?: string;
  providerNotes?: string;
  quotedAt?: string;
  booking?: {
    _id: string;
    bookingNumber: string;
    status: string;
  } | null;
  createdAt: string;
}

export const quoteService = {
  createQuoteRequest: async (input: {
    serviceId: string;
    description: string;
    preferredDate?: string;
    serviceAddress?: any;
    photos?: string[];
  }): Promise<CustomerQuoteRequest> => {
    const res: any = await apiClient.post('/quotes', input);
    const data = res?.data || res;
    return data?.quote;
  },

  getMyQuotes: async (page = 1, limit = 20): Promise<{ quotes: CustomerQuoteRequest[]; pagination: any }> => {
    const res: any = await apiClient.get('/quotes/my-quotes', { params: { page, limit } });
    const data = res?.data || res;
    return {
      quotes: Array.isArray(data?.quotes) ? data.quotes : [],
      pagination: data?.pagination || { page: 1, pages: 1, total: 0 },
    };
  },

  acceptQuote: async (quoteId: string): Promise<{ quote: any; booking: any; clientSecret: string }> => {
    const res: any = await apiClient.post(`/quotes/${quoteId}/accept`);
    return res?.data || res;
  },

  cancelQuote: async (quoteId: string): Promise<void> => {
    await apiClient.patch(`/quotes/${quoteId}/cancel`);
  },
};

export default quoteService;
