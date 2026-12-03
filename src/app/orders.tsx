import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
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
} from 'lucide-react-native';
import orderService, { ProductOrder } from '@/services/orderService';
import { API_BASE_URL } from '@/services/api';
import { NexoraColors, Radius, Shadows } from '@/constants/theme';

export default function CustomerOrdersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [orders, setOrders] = useState<ProductOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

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

  // Real-time Socket.IO status updates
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

  const getStatusStyle = (status: ProductOrder['status']) => {
    switch (status) {
      case 'delivered':
        return { bg: '#ecfdf5', color: '#059669', icon: <CheckCircle2 size={13} color="#059669" /> };
      case 'cancelled':
        return { bg: '#fef2f2', color: '#dc2626', icon: <XCircle size={13} color="#dc2626" /> };
      case 'shipped':
      case 'ready_for_pickup':
        return { bg: '#eff6ff', color: '#0284c7', icon: <Truck size={13} color="#0284c7" /> };
      default:
        return { bg: '#fffbeb', color: '#d97706', icon: <Clock size={13} color="#d97706" /> };
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={20} color="#0f172a" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Product Orders</Text>
        <View style={{ width: 38 }} />
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={NexoraColors.primary} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 30 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          {orders.length === 0 ? (
            <View style={styles.emptyBox}>
              <Package size={40} color="#94a3b8" />
              <Text style={styles.emptyTitle}>No Product Orders Yet</Text>
              <Text style={styles.emptySub}>
                Orders you place for hardware, parts, and tools will appear here with live tracking.
              </Text>
            </View>
          ) : (
            orders.map((order) => {
              const st = getStatusStyle(order.status);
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
                      <Text style={[styles.statusText, { color: st.color }]}>
                        {order.statusLabel || order.status}
                      </Text>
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

                  <View style={styles.footerRow}>
                    <Text style={styles.feeHint}>
                      Includes {order.pricing.commissionRate}% Platform Fee ($
                      {Number(order.pricing.platformFee).toFixed(2)})
                    </Text>
                    <Text style={styles.totalVal}>
                      Total: ${Number(order.pricing.total).toFixed(2)}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: NexoraColors.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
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
