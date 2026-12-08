import { apiClient } from './api';

export interface ReviewItem {
  _id: string;
  customer: {
    _id: string;
    name: string;
    avatar?: string;
  };
  targetType: 'service' | 'product';
  service?: { _id: string; title: string } | null;
  product?: { _id: string; name: string } | null;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface ReviewsSummary {
  average: number;
  count: number;
  breakdown: Record<1 | 2 | 3 | 4 | 5, number>;
}

export interface ReviewsResponse {
  reviews: ReviewItem[];
  summary: ReviewsSummary;
  pagination: { page: number; limit: number; total: number; pages: number };
}

export const reviewService = {
  getServiceReviews: async (serviceId: string, page = 1, limit = 10): Promise<ReviewsResponse> => {
    const res: any = await apiClient.get(`/reviews/service/${serviceId}`, { params: { page, limit } });
    return res?.data || res;
  },

  getProductReviews: async (productId: string, page = 1, limit = 10): Promise<ReviewsResponse> => {
    const res: any = await apiClient.get(`/reviews/product/${productId}`, { params: { page, limit } });
    return res?.data || res;
  },

  getProviderReviews: async (providerId: string, page = 1, limit = 10): Promise<ReviewsResponse> => {
    const res: any = await apiClient.get(`/reviews/provider/${providerId}`, { params: { page, limit } });
    return res?.data || res;
  },

  rateOrder: async (orderId: string, rating: number, comment = ''): Promise<any> => {
    const res: any = await apiClient.post(`/reviews/order/${orderId}`, { rating, comment });
    return res?.data || res;
  },

  getMyReviews: async (
    page = 1,
    limit = 15
  ): Promise<{ reviews: ReviewItem[]; pagination: { page: number; limit: number; total: number; pages: number } }> => {
    const res: any = await apiClient.get('/reviews/my-reviews', { params: { page, limit } });
    return res?.data || res;
  },
};

export default reviewService;
