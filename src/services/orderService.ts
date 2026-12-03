import { apiClient } from './api';

export interface ProductOrder {
  _id: string;
  orderNumber: string;
  customer: any;
  seller: any;
  items: Array<{
    _id: string;
    product: string;
    name: string;
    sku?: string;
    image?: string;
    price: number;
    quantity: number;
    subtotal: number;
  }>;
  fulfillmentType: 'pickup' | 'delivery';
  deliveryAddress?: {
    label?: string;
    street: string;
    city: string;
    state?: string;
    zipCode?: string;
  };
  pickupAddress?: {
    businessName?: string;
    street?: string;
    city?: string;
    state?: string;
  };
  status: 'placed' | 'processing' | 'ready_for_pickup' | 'shipped' | 'delivered' | 'cancelled';
  statusLabel: string;
  trackingNumber?: string;
  carrier?: string;
  notes?: string;
  pricing: {
    itemsSubtotal: number;
    deliveryFee: number;
    commissionRate: number;
    platformFee: number;
    total: number;
    paymentMethod: string;
    paymentStatus: string;
  };
  createdAt: string;
}

export const orderService = {
  createProductOrders: async (payload: {
    items: Array<{ productId: string; quantity: number }>;
    fulfillmentType: 'pickup' | 'delivery';
    deliveryAddress?: any;
    notes?: string;
  }): Promise<{ orders: ProductOrder[]; clientSecret: string; paymentIntentId: string; grandTotal: number }> => {
    const res: any = await apiClient.post('/orders', payload);
    return res?.data || res;
  },

  confirmOrderPayment: async (paymentIntentId: string, orderIds: string[]): Promise<{ orders: ProductOrder[] }> => {
    const res: any = await apiClient.post('/orders/confirm-payment', { paymentIntentId, orderIds });
    return res?.data || res;
  },

  getCustomerOrders: async (): Promise<ProductOrder[]> => {
    const res: any = await apiClient.get('/orders/my-orders');
    const data = res?.data || res;
    return Array.isArray(data) ? data : [];
  },

  retryOrderPayment: async (orderId: string): Promise<{ clientSecret: string; paymentIntentId: string; order: ProductOrder }> => {
    const res: any = await apiClient.post(`/orders/${orderId}/retry-payment`);
    return res?.data || res;
  },
};

export default orderService;
