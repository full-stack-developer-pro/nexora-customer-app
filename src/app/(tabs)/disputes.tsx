import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, AlertTriangle, Wrench, Package, CheckCircle2 } from 'lucide-react-native';
import { NexoraColors } from '@/constants/theme';
import disputeService, { CustomerDispute } from '@/services/disputeService';
import { ListRowSkeleton } from '@/components/common/NexoraShimmer';

const STATUS_BADGE: Record<string, { bg: string; color: string; label: string }> = {
  open: { bg: '#fef3c7', color: '#b45309', label: 'Open' },
  under_review: { bg: '#e0f2fe', color: '#0369a1', label: 'Under Review' },
  provider_responded: { bg: '#ede9fe', color: '#6d28d9', label: 'Partner Responded' },
  resolved_refunded: { bg: '#dcfce7', color: '#166534', label: 'Refunded' },
  resolved_rejected: { bg: '#fee2e2', color: '#991b1b', label: 'Declined' },
  closed: { bg: '#f1f5f9', color: '#475569', label: 'Closed' },
};

const REASON_LABELS: Record<string, string> = {
  service_not_completed: 'Service Not Completed',
  poor_quality: 'Poor Quality',
  item_not_received: 'Item Not Received',
  damaged_or_defective: 'Damaged / Defective',
  wrong_item: 'Wrong Item Delivered',
  overcharged: 'Overcharged',
  no_show: 'Provider No-Show',
  other: 'Other Issue',
};

const formatDateLabel = (iso?: string) => {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

export default function CustomerDisputesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [disputes, setDisputes] = useState<CustomerDispute[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchDisputes = useCallback(async () => {
    try {
      const res = await disputeService.getMyDisputes(1, 30);
      setDisputes(Array.isArray(res?.disputes) ? res.disputes : []);
    } catch (err) {
      console.warn('Failed to load disputes:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchDisputes();
    }, [fetchDisputes])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchDisputes();
    setRefreshing(false);
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 24) + 12 }]}>
        <View style={styles.headerTopRow}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile'))}
            activeOpacity={0.8}
          >
            <ArrowLeft size={20} color="#ffffff" />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.headerTitle}>Disputes &amp; Refunds</Text>
            <Text style={styles.headerSubtitle}>
              {disputes.length} refund request{disputes.length === 1 ? '' : 's'}
            </Text>
          </View>
        </View>
      </View>

      {loading ? (
        <View style={styles.listContent}>
          {[1, 2, 3].map((k) => (
            <ListRowSkeleton key={k} />
          ))}
        </View>
      ) : (
        <FlatList
          data={disputes}
          keyExtractor={(item) => item._id}
          contentContainerStyle={disputes.length === 0 ? styles.emptyList : styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={NexoraColors.primary}
            />
          }
          renderItem={({ item }) => {
            const isBooking = item.targetType === 'booking';
            const badge = STATUS_BADGE[item.status] || STATUS_BADGE.open;
            return (
              <View style={styles.card}>
                <View style={styles.cardTopRow}>
                  <View style={styles.leftBadges}>
                    <Text style={styles.disputeNum}>{item.disputeNumber}</Text>
                    <View
                      style={[
                        styles.typeBadge,
                        { backgroundColor: isBooking ? '#e0f2fe' : '#ecfdf5' },
                      ]}
                    >
                      {isBooking ? (
                        <Wrench size={11} color="#0284c7" />
                      ) : (
                        <Package size={11} color="#059669" />
                      )}
                      <Text
                        style={[
                          styles.typeText,
                          { color: isBooking ? '#0284c7' : '#059669' },
                        ]}
                      >
                        #{item.referenceNumber}
                      </Text>
                    </View>
                  </View>
                  <View style={[styles.statusPill, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.statusText, { color: badge.color }]}>
                      {badge.label}
                    </Text>
                  </View>
                </View>

                <Text style={styles.reasonTitle}>
                  {REASON_LABELS[item.reason] || item.reason}
                </Text>
                <Text style={styles.descText}>{item.description}</Text>

                <View style={styles.amountRow}>
                  <Text style={styles.amountLabel}>
                    Requested: <Text style={styles.amountVal}>${Number(item.requestedAmount || 0).toFixed(2)}</Text>
                  </Text>
                  <Text style={styles.dateText}>{formatDateLabel(item.createdAt)}</Text>
                </View>

                {item.partnerResponse?.message ? (
                  <View style={styles.responseBox}>
                    <Text style={styles.responseTitle}>
                      Partner Response ({item.partner?.businessName || item.partner?.name || 'Partner'})
                    </Text>
                    <Text style={styles.responseBody}>{item.partnerResponse.message}</Text>
                  </View>
                ) : null}

                {item.status === 'resolved_refunded' && (
                  <View style={[styles.resolutionBox, { backgroundColor: '#ecfdf5', borderColor: '#bbf7d0' }]}>
                    <CheckCircle2 size={15} color="#16a34a" />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.resolutionTitle, { color: '#166534' }]}>
                        Refund Approved: ${Number(item.approvedRefundAmount || 0).toFixed(2)}
                      </Text>
                      {item.adminResolution?.note ? (
                        <Text style={styles.resolutionNote}>{item.adminResolution.note}</Text>
                      ) : null}
                    </View>
                  </View>
                )}

                {item.status === 'resolved_rejected' && (
                  <View style={[styles.resolutionBox, { backgroundColor: '#fef2f2', borderColor: '#fecaca' }]}>
                    <AlertTriangle size={15} color="#dc2626" />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.resolutionTitle, { color: '#991b1b' }]}>
                        Dispute Declined
                      </Text>
                      {item.adminResolution?.note ? (
                        <Text style={styles.resolutionNote}>{item.adminResolution.note}</Text>
                      ) : null}
                    </View>
                  </View>
                )}
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <AlertTriangle size={36} color="#94a3b8" />
              <Text style={styles.emptyTitle}>No Disputes or Refund Requests</Text>
              <Text style={styles.emptySub}>
                If you ever have an issue with a paid booking or order, you can open a dispute directly from Bookings or Orders.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  header: {
    backgroundColor: NexoraColors.midnightDark,
    paddingHorizontal: 18,
    paddingBottom: 18,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#ffffff',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#94a3b8',
    marginTop: 2,
  },
  listContent: {
    padding: 16,
    gap: 12,
    paddingBottom: 100,
  },
  emptyList: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  leftBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  disputeNum: {
    fontSize: 13,
    fontWeight: '800',
    color: NexoraColors.primary,
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  typeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  reasonTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 4,
  },
  descText: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 19,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  amountLabel: {
    fontSize: 12,
    color: '#64748b',
  },
  amountVal: {
    fontWeight: '800',
    color: '#0f172a',
  },
  dateText: {
    fontSize: 12,
    color: '#94a3b8',
  },
  responseBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#f5f3ff',
    borderWidth: 1,
    borderColor: '#ddd6fe',
  },
  responseTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#5b21b6',
    marginBottom: 3,
  },
  responseBody: {
    fontSize: 12,
    color: '#3b0764',
    lineHeight: 17,
  },
  resolutionBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  resolutionTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  resolutionNote: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2,
  },
  emptyBox: {
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1e293b',
    marginTop: 12,
  },
  emptySub: {
    fontSize: 13,
    color: '#64748b',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
});
