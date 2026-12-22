import { apiClient } from './api';

export type DisputeTargetType = 'booking' | 'order';

export type DisputeReason =
  | 'service_not_completed'
  | 'poor_quality'
  | 'item_not_received'
  | 'damaged_or_defective'
  | 'wrong_item'
  | 'overcharged'
  | 'no_show'
  | 'other';

export type DisputeStatus =
  | 'open'
  | 'under_review'
  | 'provider_responded'
  | 'resolved_refunded'
  | 'resolved_rejected'
  | 'closed';

export interface CustomerDispute {
  _id: string;
  disputeNumber: string;
  targetType: DisputeTargetType;
  referenceNumber: string;
  reason: DisputeReason;
  description: string;
  evidenceImages?: string[];
  paidTotal: number;
  requestedAmount: number;
  approvedRefundAmount: number;
  status: DisputeStatus;
  partner?: {
    _id: string;
    name?: string;
    businessName?: string;
    email?: string;
  };
  partnerResponse?: {
    message?: string;
    respondedAt?: string;
  };
  adminResolution?: {
    decision?: string;
    note?: string;
    resolvedAt?: string;
    stripeRefundId?: string;
  };
  createdAt: string;
}

export const disputeService = {
  createDispute: async (payload: {
    targetType: DisputeTargetType;
    targetId: string;
    reason: DisputeReason;
    description: string;
    requestedAmount?: number;
    evidenceImages?: string[];
  }): Promise<CustomerDispute> => {
    const res: any = await apiClient.post('/disputes', payload);
    return res?.data?.dispute || res?.dispute;
  },

  getMyDisputes: async (page = 1, limit = 20) => {
    const res = await apiClient.get(`/disputes/my?page=${page}&limit=${limit}`);
    return res?.data || res;
  },

  getDisputeById: async (id: string): Promise<CustomerDispute> => {
    const res: any = await apiClient.get(`/disputes/${id}`);
    return res?.data?.dispute || res?.dispute;
  },
};

export default disputeService;
