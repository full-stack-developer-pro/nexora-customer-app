import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  RefreshControl,
  Alert,
  TextInput,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { io, Socket } from 'socket.io-client';
import {
  ArrowLeft,
  Package,
  Truck,
  Store,
  CheckCircle2,
  Clock,
  XCircle,
  ShoppingCart,
  CreditCard,
  Search,
  X,
  Star,
  AlertTriangle,
} from 'lucide-react-native';
import orderService, { ProductOrder } from '@/services/orderService';
import reviewService from '@/services/reviewService';
import { OpenDisputeModal } from '@/components/disputes/OpenDisputeModal';
import { API_BASE_URL } from '@/services/api';
import { useCart } from '@/context/CartContext';
import { CustomerBookingCardSkeleton } from '@/components/common/NexoraShimmer';
import { NexoraColors, Radius, Shadows } from '@/constants/theme';

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

let useStripeSafe: any = () => ({
  initPaymentSheet: async () => ({ error: { message: 'Stripe requires a native build.' } }),
  presentPaymentSheet: async () => ({ error: { message: 'Stripe requires a native build.' } }),
});

if (!isExpoGo) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    useStripeSafe = require('@stripe/stripe-react-native').useStripe;
  } catch {
    // Fallback
  }
}

export default function CustomerOrdersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const stripe = useStripeSafe();
  const { cartCount } = useCart();

  const [orders, setOrders] = useState<ProductOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [payingOrderId, setPayingOrderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'active' | 'delivered' | 'cancelled'>('all');
  const [ratingOrder, setRatingOrder] = useState<ProductOrder | null>(null);
  const [reviewStars, setReviewStars] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [disputeOrder, setDisputeOrder] = useState<ProductOrder | null>(null);

  const handleSubmitOrderReview = async () => {
    if (!ratingOrder) return;
    setSubmittingReview(true);
    try {
      await reviewService.rateOrder(ratingOrder._id, reviewStars, reviewComment.trim());
      Alert.alert('Thank You!', 'Your product & merchant review has been published.');
      setRatingOrder(null);
      setReviewComment('');
      setReviewStars(5);
      await fetchOrders();
    } catch (err: any) {
      Alert.alert('Review Failed', err?.message || 'Unable to submit review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const filteredOrders = React.useMemo(() => {
    return orders.filter((o) => {
      const isUnpaid = o.pricing?.paymentStatus === 'pending' && o.status !== 'cancelled';
      const matchStatus =
        statusFilter === 'all' ||
        (statusFilter === 'unpaid' && isUnpaid) ||
        (statusFilter === 'active' && !isUnpaid && ['placed', 'processing', 'ready_for_pickup', 'shipped'].includes(o.status)) ||
        (statusFilter === 'delivered' && o.status === 'delivered') ||
        (statusFilter === 'cancelled' && o.status === 'cancelled');

      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        o.orderNumber?.toLowerCase().includes(q) ||
        o.seller?.name?.toLowerCase().includes(q) ||
        o.items?.some((i) => i.name?.toLowerCase().includes(q));

      return matchStatus && matchSearch;
    });
  }, [orders, statusFilter, searchQuery]);

  const fetchOrders = useCallback(async () => {
    try {
      const data = await orderService.getCustomerOrders();
      setOrders(data);
    } catch (err) {
      console.warn('Failed to fetch customer orders:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    let socket: Socket | null = null;
    let isMounted = true;
    const connect = async () => {
      try {
        const token = await AsyncStorage.getItem('nexora_customer_token');
        if (!token || !isMounted) return;
        const socketUrl = API_BASE_URL.replace(/\/api\/?$/, '');
        socket = io(socketUrl, { auth: { token }, transports: ['websocket', 'polling'] });
        socket.on('order:status_updated', () => {
          if (isMounted) fetchOrders();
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
  }, [fetchOrders]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchOrders();
    setRefreshing(false);
  };

  const handleRetryOrderPayment = async (order: ProductOrder) => {
    setPayingOrderId(order._id);
    try {
      const res = await orderService.retryOrderPayment(order._id);

      if (isExpoGo) {
        Alert.alert(
          'Native Build Required',
          'Stripe PaymentSheet requires a native APK/Dev build to complete payment.'
        );
        return;
      }

      const initRes = await stripe.initPaymentSheet({
        merchantDisplayName: 'Nexora Marketplace',
        paymentIntentClientSecret: res.clientSecret,
      });
      if (initRes.error) {
        Alert.alert('Payment Setup Error', initRes.error.message);
        return;
      }

      const presentRes = await stripe.presentPaymentSheet();
      if (presentRes.error) {
        if (presentRes.error.code !== 'Canceled') {
          Alert.alert('Payment Failed', presentRes.error.message);
        }
        return;
      }

      await orderService.confirmOrderPayment(res.paymentIntentId, [order._id]);
      Alert.alert(
        'Order Paid & Confirmed!',
        `Order ${order.orderNumber} has been dispatched to the seller.`
      );
      await fetchOrders();
    } catch (err: any) {
      Alert.alert('Payment Error', err?.message || 'Unable to process payment.');
    } finally {
      setPayingOrderId(null);
    }
  };

  const getStatusStyle = (order: ProductOrder) => {
    if (order.pricing?.paymentStatus === 'pending' && order.status !== 'cancelled') {
      return {
        bg: '#fffbeb',
        color: '#b45309',
        label: 'Payment Pending',
        icon: <CreditCard size={13} color="#b45309" />,
      };
    }
    switch (order.status) {
      case 'delivered':
        return {
          bg: '#ecfdf5',
          color: '#059669',
          label: order.statusLabel || 'Delivered',
          icon: <CheckCircle2 size={13} color="#059669" />,
        };
      case 'cancelled':
        return {
          bg: '#fef2f2',
          color: '#dc2626',
          label: order.statusLabel || 'Cancelled',
          icon: <XCircle size={13} color="#dc2626" />,
        };
      case 'shipped':
      case 'ready_for_pickup':
        return {
          bg: '#eff6ff',
          color: '#0284c7',
          label: order.statusLabel || order.status,
          icon: <Truck size={13} color="#0284c7" />,
        };
      default:
        return {
          bg: '#fffbeb',
          color: '#d97706',
          label: order.statusLabel || order.status,
          icon: <Clock size={13} color="#d97706" />,
        };
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 24) + 10 }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={20} color="#ffffff" />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerTitle}>My Product Orders</Text>
          <Text style={styles.headerSub}>Storefront purchases &amp; delivery tracking</Text>
        </View>
        <TouchableOpacity style={styles.cartBtn} onPress={() => router.push('/cart')}>
          <ShoppingCart size={16} color="#ffffff" />
          {cartCount > 0 && <Text style={styles.cartBadgeText}>{cartCount}</Text>}
        </TouchableOpacity>
      </View>

      {/* Search & Status Filters */}
      <View style={styles.filterBar}>
        <View style={styles.searchWrap}>
          <Search size={15} color="#94a3b8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search Order #, item, or seller..."
            placeholderTextColor="#94a3b8"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <X size={14} color="#64748b" />
            </TouchableOpacity>
          ) : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {[
            { key: 'all', label: `All (${orders.length})` },
            { key: 'unpaid', label: 'Payment Pending' },
            { key: 'active', label: 'In Progress' },
            { key: 'delivered', label: 'Delivered' },
            { key: 'cancelled', label: 'Cancelled' },
          ].map((f) => (
            <TouchableOpacity
              key={f.key}
              style={[styles.filterChip, statusFilter === f.key && styles.filterChipActive]}
              onPress={() => setStatusFilter(f.key as any)}
            >
              <Text
                style={[
                  styles.filterChipText,
                  statusFilter === f.key && styles.filterChipTextActive,
                ]}
              >
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 95 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {loading ? (
          <View>
            <CustomerBookingCardSkeleton />
            <CustomerBookingCardSkeleton />
            <CustomerBookingCardSkeleton />
          </View>
        ) : filteredOrders.length === 0 ? (
          <View style={styles.emptyBox}>
            <Package size={40} color="#94a3b8" />
            <Text style={styles.emptyTitle}>
              {orders.length === 0 ? 'No Product Orders Yet' : 'No Matching Orders'}
            </Text>
            <Text style={styles.emptySub}>
              {orders.length === 0
                ? 'Orders you place for hardware, parts, and tools will appear here with live tracking.'
                : 'Try adjusting your search query or status filter.'}
            </Text>
          </View>
        ) : (
          filteredOrders.map((order) => {
            const st = getStatusStyle(order);
            const isUnpaid = order.pricing?.paymentStatus === 'pending' && order.status !== 'cancelled';

            return (
              <View key={order._id} style={styles.orderCard}>
                <View style={styles.orderTop}>
                  <View>
                    <Text style={styles.orderNumber}>{order.orderNumber}</Text>
                    <Text style={styles.sellerName}>
                      Seller: {order.seller?.name || 'Nexora Merchant'}
                    </Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: st.bg }]}>
                    {st.icon}
                    <Text style={[styles.statusText, { color: st.color }]}>{st.label}</Text>
                  </View>
                </View>

                <View style={styles.fulfillmentStrip}>
                  {order.fulfillmentType === 'pickup' ? (
                    <Store size={13} color="#084e8a" />
                  ) : (
                    <Truck size={13} color="#084e8a" />
                  )}
                  <Text style={styles.fulfillmentLabel}>
                    {order.fulfillmentType === 'pickup' ? 'Store Pickup' : 'Local Delivery'}
                    {order.trackingNumber ? ` • Tracking: ${order.trackingNumber}` : ''}
                  </Text>
                </View>

                {order.items.map((item) => (
                  <View key={item._id} style={styles.itemRow}>
                    {item.image ? (
                      <Image source={{ uri: item.image }} style={styles.itemImg} />
                    ) : (
                      <View style={styles.itemImgPlaceholder}>
                        <Package size={16} color="#94a3b8" />
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={styles.itemQty}>
                        Qty: {item.quantity} × ${Number(item.price).toFixed(2)}
                      </Text>
                    </View>
                    <Text style={styles.itemSub}>${Number(item.subtotal).toFixed(2)}</Text>
                  </View>
                ))}

                {isUnpaid && (
                  <TouchableOpacity
                    style={styles.unpaidBanner}
                    disabled={payingOrderId === order._id}
                    onPress={() => handleRetryOrderPayment(order)}
                    activeOpacity={0.85}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <CreditCard size={15} color="#d97706" />
                      <Text style={styles.unpaidText}>
                        Payment incomplete • Complete checkout to ship
                      </Text>
                    </View>
                    <View style={styles.payNowPill}>
                      <Text style={styles.payNowText}>
                        {payingOrderId === order._id
                          ? 'Opening...'
                          : `Pay $${Number(order.pricing?.total || 0).toFixed(2)}`}
                      </Text>
                    </View>
                  </TouchableOpacity>
                )}

                <View style={styles.footerRow}>
                  <Text style={styles.feeHint}>
                    Includes {order.pricing.commissionRate}% Platform Fee ($
                    {Number(order.pricing.platformFee).toFixed(2)})
                  </Text>
                  <Text style={styles.totalVal}>
                    Total: ${Number(order.pricing.total).toFixed(2)}
                  </Text>
                </View>

                {order.status === 'delivered' && (
                  <TouchableOpacity
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      paddingVertical: 9,
                      borderRadius: 10,
                      backgroundColor: (order as any).ratingGiven ? '#fffbeb' : '#eff6ff',
                      borderWidth: 1,
                      borderColor: (order as any).ratingGiven ? '#fde68a' : '#bfdbfe',
                    }}
                    onPress={() => {
                      setRatingOrder(order);
                      setReviewStars((order as any).ratingGiven || 5);
                      setReviewComment((order as any).reviewComment || '');
                    }}
                  >
                    <Star
                      size={14}
                      color={(order as any).ratingGiven ? '#f59e0b' : '#084e8a'}
                      fill={(order as any).ratingGiven ? '#f59e0b' : 'transparent'}
                    />
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: (order as any).ratingGiven ? '#b45309' : '#084e8a',
                      }}
                    >
                      {(order as any).ratingGiven
                        ? `Rated ${(order as any).ratingGiven}.0 ★ • Edit Review`
                        : 'Rate Order & Seller'}
                    </Text>
                  </TouchableOpacity>
                )}

                {['paid', 'paid_out'].includes(order.pricing?.paymentStatus) && (
                  <TouchableOpacity
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      paddingVertical: 9,
                      marginTop: 8,
                      borderRadius: 10,
                      backgroundColor: '#fef2f2',
                      borderWidth: 1,
                      borderColor: '#fecaca',
                    }}
                    onPress={() => setDisputeOrder(order)}
                  >
                    <AlertTriangle size={14} color="#dc2626" />
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#dc2626' }}>
                      Request Refund / Open Dispute
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      {disputeOrder && (
        <OpenDisputeModal
          visible={Boolean(disputeOrder)}
          onClose={() => setDisputeOrder(null)}
          targetType="order"
          targetId={disputeOrder._id}
          referenceNumber={disputeOrder.orderNumber}
          paidTotal={Number(disputeOrder.pricing?.total || 0)}
          onSuccess={fetchOrders}
        />
      )}

      {/* Rate Order Modal */}
      <Modal
        visible={Boolean(ratingOrder)}
        transparent
        animationType="fade"
        onRequestClose={() => setRatingOrder(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(4,20,39,0.6)',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 20,
          }}
        >
          <View
            style={{
              width: '100%',
              maxWidth: 400,
              backgroundColor: '#ffffff',
              borderRadius: 20,
              padding: 20,
              gap: 14,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontSize: 17, fontWeight: '800', color: '#0f172a' }}>
                Rate Order #{ratingOrder?.orderNumber}
              </Text>
              <TouchableOpacity onPress={() => setRatingOrder(null)}>
                <X size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10, paddingVertical: 6 }}>
              {[1, 2, 3, 4, 5].map((s) => (
                <TouchableOpacity key={s} onPress={() => setReviewStars(s)}>
                  <Star
                    size={32}
                    color={s <= reviewStars ? '#f59e0b' : '#cbd5e1'}
                    fill={s <= reviewStars ? '#f59e0b' : 'transparent'}
                  />
                </TouchableOpacity>
              ))}
            </View>

            <TextInput
              style={{
                backgroundColor: '#f8fafc',
                borderWidth: 1,
                borderColor: '#cbd5e1',
                borderRadius: 12,
                padding: 12,
                minHeight: 80,
                textAlignVertical: 'top',
                fontSize: 13,
                color: '#0f172a',
              }}
              placeholder="Share feedback on product quality, packaging, and delivery..."
              placeholderTextColor="#94a3b8"
              value={reviewComment}
              onChangeText={setReviewComment}
              multiline
            />

            <TouchableOpacity
              style={{
                backgroundColor: NexoraColors.primary,
                paddingVertical: 13,
                borderRadius: 12,
                alignItems: 'center',
              }}
              disabled={submittingReview}
              onPress={handleSubmitOrderReview}
            >
              {submittingReview ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <Text style={{ color: '#ffffff', fontSize: 14, fontWeight: '700' }}>
                  Submit Review
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: NexoraColors.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 16,
    backgroundColor: NexoraColors.midnightHeader,
    ...Shadows.sm,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 22, fontWeight: '800', color: '#ffffff', letterSpacing: -0.3 },
  headerSub: { fontSize: 12, color: '#cbd5e1', marginTop: 2 },
  cartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  cartBadgeText: { fontSize: 12, fontWeight: '800', color: '#38bdf8' },
  filterBar: {
    backgroundColor: '#ffffff',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    gap: 10,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 13, color: '#0f172a', padding: 0 },
  filterChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  filterChipActive: { backgroundColor: NexoraColors.primary, borderColor: NexoraColors.primary },
  filterChipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  filterChipTextActive: { color: '#ffffff' },
  scrollContent: { padding: 16, gap: 14 },
  emptyBox: { alignItems: 'center', paddingVertical: 60, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  emptySub: { fontSize: 13, color: '#64748b', textAlign: 'center', maxWidth: 280 },
  orderCard: {
    backgroundColor: '#ffffff',
    borderRadius: Radius.lg || 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 10,
    ...(Shadows.card || {}),
  },
  orderTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  orderNumber: { fontSize: 15, fontWeight: '800', color: '#084e8a' },
  sellerName: { fontSize: 12, color: '#64748b', marginTop: 2 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  statusText: { fontSize: 11, fontWeight: '700' },
  fulfillmentStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#f8fafc',
    padding: 8,
    borderRadius: 8,
  },
  fulfillmentLabel: { fontSize: 12, fontWeight: '600', color: '#334155' },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  itemImg: { width: 44, height: 44, borderRadius: 8, backgroundColor: '#f1f5f9' },
  itemImgPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemName: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  itemQty: { fontSize: 11, color: '#64748b' },
  itemSub: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  unpaidBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  unpaidText: { fontSize: 11, fontWeight: '700', color: '#92400e', flex: 1 },
  payNowPill: {
    backgroundColor: NexoraColors.primary,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  payNowText: { fontSize: 11, fontWeight: '800', color: '#ffffff' },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 10,
  },
  feeHint: { fontSize: 11, color: '#64748b' },
  totalVal: { fontSize: 15, fontWeight: '800', color: '#0f172a' },
});
