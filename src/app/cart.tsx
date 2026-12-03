import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import {
  ArrowLeft,
  Trash2,
  Plus,
  Minus,
  ShoppingCart,
  Truck,
  Store,
  MapPin,
  ShieldCheck,
  CreditCard,
} from 'lucide-react-native';
import { useCart } from '@/context/CartContext';
import { useLocation } from '@/context/LocationContext';
import { useAuth } from '@/context/AuthContext';
import orderService from '@/services/orderService';
import { NexoraColors, Radius, Shadows } from '@/constants/theme';

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

let useStripeSafe: any = () => ({
  initPaymentSheet: async () => ({ error: { message: 'Stripe requires a development/production build.' } }),
  presentPaymentSheet: async () => ({ error: { message: 'Stripe requires a development/production build.' } }),
});

if (!isExpoGo) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    useStripeSafe = require('@stripe/stripe-react-native').useStripe;
  } catch {
    // Fallback
  }
}

export default function CartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const stripe = useStripeSafe();
  const { user } = useAuth();
  const { items, itemsSubtotal, updateQuantity, removeFromCart, clearCart } = useCart();
  const { activeLocation: location, openLocationModal: openPicker } = useLocation();

  const [fulfillmentType, setFulfillmentType] = useState<'delivery' | 'pickup'>('delivery');
  const [notes, setNotes] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);

  const commissionRate = 8; // Standard 8% Physical SKU Platform Fee

  // Group items by seller to calculate per-seller delivery fee accurately
  const sellerGroups = useMemo(() => {
    const map = new Map<string, { sellerName: string; items: typeof items; maxDeliveryFee: number }>();
    items.forEach((item) => {
      if (!map.has(item.sellerId)) {
        map.set(item.sellerId, {
          sellerName: item.sellerName,
          items: [],
          maxDeliveryFee: 0,
        });
      }
      const grp = map.get(item.sellerId)!;
      grp.items.push(item);
      const fee = Number(item.fulfillment?.deliveryFee || 0);
      if (fee > grp.maxDeliveryFee) grp.maxDeliveryFee = fee;
    });
    return Array.from(map.entries());
  }, [items]);

  const totalDeliveryFee = useMemo(() => {
    if (fulfillmentType === 'pickup') return 0;
    return Number(
      sellerGroups.reduce((sum, [, grp]) => sum + grp.maxDeliveryFee, 0).toFixed(2)
    );
  }, [fulfillmentType, sellerGroups]);

  const platformFee = useMemo(
    () => Number(((itemsSubtotal * commissionRate) / 100).toFixed(2)),
    [itemsSubtotal]
  );

  const grandTotal = useMemo(
    () => Number((itemsSubtotal + totalDeliveryFee + platformFee).toFixed(2)),
    [itemsSubtotal, totalDeliveryFee, platformFee]
  );

  const handleCheckout = async () => {
    if (!user) {
      Alert.alert('Sign In Required', 'Please sign in to place your product order.');
      router.push('/(auth)/login');
      return;
    }

    if (items.length === 0) return;

    if (fulfillmentType === 'delivery' && (!location?.street || !location?.city)) {
      Alert.alert('Delivery Address Required', 'Please select your delivery address first.', [
        { text: 'Select Address', onPress: () => openPicker() },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }

    setCheckingOut(true);
    try {
      const payload = {
        items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        fulfillmentType,
        deliveryAddress:
          fulfillmentType === 'delivery'
            ? {
                label: location?.label || 'Home',
                street: location?.street || '',
                city: location?.city || '',
                state: location?.state || 'TX',
                zipCode: location?.zipCode || '',
              }
            : undefined,
        notes: notes.trim(),
      };

      const initData = await orderService.createProductOrders(payload);

      if (isExpoGo) {
        Alert.alert(
          'Native Build Required',
          'Stripe PaymentSheet requires a native APK/Dev build. Please use your Nexora app build to complete checkout.'
        );
        setCheckingOut(false);
        return;
      }

      const initRes = await stripe.initPaymentSheet({
        merchantDisplayName: 'Nexora Marketplace',
        paymentIntentClientSecret: initData.clientSecret,
      });

      if (initRes.error) {
        Alert.alert('Checkout Error', initRes.error.message);
        setCheckingOut(false);
        return;
      }

      const presentRes = await stripe.presentPaymentSheet();
      if (presentRes.error) {
        if (presentRes.error.code === 'Canceled') {
          clearCart();
          Alert.alert(
            'Payment Pending',
            `Your order (${initData.orders.map((o) => o.orderNumber).join(', ')}) was saved as Pending Payment. Complete payment anytime from My Orders.`,
            [{ text: 'Go to My Orders', onPress: () => router.replace('/(tabs)/orders' as any) }]
          );
        } else {
          Alert.alert('Payment Failed', presentRes.error.message);
        }
        setCheckingOut(false);
        return;
      }

      const orderIds = initData.orders.map((o) => o._id);
      await orderService.confirmOrderPayment(initData.paymentIntentId, orderIds);

      clearCart();
      Alert.alert(
        'Order Confirmed!',
        `Your order (${initData.orders.map((o) => o.orderNumber).join(', ')}) has been sent to the seller.`,
        [{ text: 'Track Orders', onPress: () => router.replace('/(tabs)/orders' as any) }]
      );
    } catch (err: any) {
      Alert.alert('Order Failed', err?.message || 'Unable to process checkout.');
    } finally {
      setCheckingOut(false);
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      {/* Midnight Dark Header (Matches App Theme) */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 24) + 12 }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={20} color="#ffffff" />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerTitle}>Shopping Cart</Text>
          <Text style={styles.headerSub}>Multi-seller checkout &amp; fulfillment</Text>
        </View>
      </View>

      {items.length === 0 ? (
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconBox}>
            <ShoppingCart size={36} color="#084e8a" />
          </View>
          <Text style={styles.emptyTitle}>Your Cart is Empty</Text>
          <Text style={styles.emptySubtitle}>
            Browse tools, hardware supplies, and electrical parts from verified local merchants.
          </Text>
          <TouchableOpacity
            style={styles.browseBtn}
            onPress={() => router.push('/(tabs)/search')}
          >
            <Text style={styles.browseBtnText}>Browse Products</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <ScrollView
            contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 120 }]}
            showsVerticalScrollIndicator={false}
          >
            {/* Fulfillment Toggle */}
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Fulfillment Method</Text>
              <View style={styles.fulfillmentRow}>
                <TouchableOpacity
                  style={[
                    styles.fulfillmentPill,
                    fulfillmentType === 'delivery' && styles.fulfillmentPillActive,
                  ]}
                  onPress={() => setFulfillmentType('delivery')}
                >
                  <Truck
                    size={16}
                    color={fulfillmentType === 'delivery' ? '#ffffff' : '#475569'}
                  />
                  <Text
                    style={[
                      styles.fulfillmentText,
                      fulfillmentType === 'delivery' && styles.fulfillmentTextActive,
                    ]}
                  >
                    Local Delivery
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.fulfillmentPill,
                    fulfillmentType === 'pickup' && styles.fulfillmentPillActive,
                  ]}
                  onPress={() => setFulfillmentType('pickup')}
                >
                  <Store
                    size={16}
                    color={fulfillmentType === 'pickup' ? '#ffffff' : '#475569'}
                  />
                  <Text
                    style={[
                      styles.fulfillmentText,
                      fulfillmentType === 'pickup' && styles.fulfillmentTextActive,
                    ]}
                  >
                    Store Pickup (Free)
                  </Text>
                </TouchableOpacity>
              </View>

              {fulfillmentType === 'delivery' && (
                <TouchableOpacity style={styles.addressRow} onPress={openPicker}>
                  <MapPin size={16} color="#084e8a" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.addressLabel}>
                      Deliver to: {location?.label || 'Selected Location'}
                    </Text>
                    <Text style={styles.addressText} numberOfLines={1}>
                      {location?.street
                        ? `${location.street}, ${location.city}`
                        : 'Tap to choose delivery address'}
                    </Text>
                  </View>
                  <Text style={styles.changeLink}>Change</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Seller-Grouped Cart Items */}
            {sellerGroups.map(([sellerId, grp]) => (
              <View key={sellerId} style={styles.sectionCard}>
                <View style={styles.sellerHeader}>
                  <Store size={14} color="#084e8a" />
                  <Text style={styles.sellerName}>{grp.sellerName}</Text>
                </View>

                {grp.items.map((item) => (
                  <View key={item.productId} style={styles.cartItemRow}>
                    {item.image ? (
                      <Image source={{ uri: item.image }} style={styles.itemImage} />
                    ) : (
                      <View style={styles.itemImagePlaceholder}>
                        <ShoppingCart size={20} color="#94a3b8" />
                      </View>
                    )}

                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={styles.itemName} numberOfLines={2}>
                        {item.name}
                      </Text>
                      <Text style={styles.itemPrice}>${item.price.toFixed(2)}</Text>

                      <View style={styles.qtyRow}>
                        <TouchableOpacity
                          style={styles.qtyBtn}
                          onPress={() => updateQuantity(item.productId, item.quantity - 1)}
                        >
                          <Minus size={14} color="#334155" />
                        </TouchableOpacity>
                        <Text style={styles.qtyText}>{item.quantity}</Text>
                        <TouchableOpacity
                          style={styles.qtyBtn}
                          onPress={() => updateQuantity(item.productId, item.quantity + 1)}
                        >
                          <Plus size={14} color="#334155" />
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.removeBtn}
                          onPress={() => removeFromCart(item.productId)}
                        >
                          <Trash2 size={15} color="#ef4444" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            ))}

            {/* Order Notes */}
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Order Notes (Optional)</Text>
              <TextInput
                style={styles.notesInput}
                placeholder="Delivery instructions or pickup time notes..."
                placeholderTextColor="#94a3b8"
                value={notes}
                onChangeText={setNotes}
                multiline
              />
            </View>

            {/* Price Breakdown */}
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Order Summary</Text>
              <View style={styles.priceRow}>
                <Text style={styles.priceLabel}>Items Subtotal</Text>
                <Text style={styles.priceVal}>${itemsSubtotal.toFixed(2)}</Text>
              </View>
              <View style={styles.priceRow}>
                <Text style={styles.priceLabel}>
                  {fulfillmentType === 'pickup' ? 'Store Pickup' : 'Delivery Fee'}
                </Text>
                <Text style={styles.priceVal}>
                  {totalDeliveryFee > 0 ? `+$${totalDeliveryFee.toFixed(2)}` : 'Free ($0.00)'}
                </Text>
              </View>
              <View style={styles.priceRow}>
                <Text style={styles.priceLabel}>Platform Fee ({commissionRate}%)</Text>
                <Text style={[styles.priceVal, { color: '#084e8a', fontWeight: '700' }]}>
                  +${platformFee.toFixed(2)}
                </Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.priceRow}>
                <Text style={styles.totalLabel}>Total</Text>
                <Text style={styles.totalVal}>${grandTotal.toFixed(2)}</Text>
              </View>
              <View style={styles.trustRow}>
                <ShieldCheck size={14} color="#059669" />
                <Text style={styles.trustText}>
                  Protected by Nexora Escrow • Funds release after verified delivery.
                </Text>
              </View>
            </View>
          </ScrollView>

          {/* Bottom Checkout Bar */}
          <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View>
              <Text style={styles.bottomTotalLabel}>Total Due</Text>
              <Text style={styles.bottomTotalVal}>${grandTotal.toFixed(2)}</Text>
            </View>
            <TouchableOpacity
              style={styles.checkoutBtn}
              disabled={checkingOut}
              onPress={handleCheckout}
            >
              {checkingOut ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <>
                  <CreditCard size={17} color="#ffffff" />
                  <Text style={styles.checkoutBtnText}>Pay with Stripe</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </>
      )}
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
  emptyContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  emptyIconBox: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: '#eff6ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: '#0f172a' },
  emptySubtitle: { fontSize: 13, color: '#64748b', textAlign: 'center', lineHeight: 19 },
  browseBtn: {
    backgroundColor: NexoraColors.primary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
    marginTop: 6,
  },
  browseBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  scrollContent: { padding: 16, gap: 14 },
  sectionCard: {
    backgroundColor: '#ffffff',
    borderRadius: Radius.lg || 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 12,
    ...(Shadows.card || {}),
  },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: '#0f172a' },
  fulfillmentRow: { flexDirection: 'row', gap: 10 },
  fulfillmentPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  fulfillmentPillActive: {
    backgroundColor: NexoraColors.primary,
    borderColor: NexoraColors.primary,
  },
  fulfillmentText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  fulfillmentTextActive: { color: '#ffffff' },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#f8fafc',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  addressLabel: { fontSize: 12, fontWeight: '700', color: '#0f172a' },
  addressText: { fontSize: 12, color: '#64748b' },
  changeLink: { fontSize: 12, fontWeight: '700', color: '#084e8a' },
  sellerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  sellerName: { fontSize: 13, fontWeight: '700', color: '#084e8a' },
  cartItemRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  itemImage: { width: 68, height: 68, borderRadius: 10, backgroundColor: '#f1f5f9' },
  itemImagePlaceholder: {
    width: 68,
    height: 68,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemName: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  itemPrice: { fontSize: 14, fontWeight: '800', color: '#084e8a' },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  qtyBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyText: { fontSize: 13, fontWeight: '800', color: '#0f172a', minWidth: 18, textAlign: 'center' },
  removeBtn: { marginLeft: 'auto', padding: 4 },
  notesInput: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    padding: 10,
    fontSize: 13,
    color: '#0f172a',
    minHeight: 60,
    textAlignVertical: 'top',
  },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  priceLabel: { fontSize: 13, color: '#475569' },
  priceVal: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  divider: { height: 1, backgroundColor: '#e2e8f0', marginVertical: 4 },
  totalLabel: { fontSize: 15, fontWeight: '800', color: '#0f172a' },
  totalVal: { fontSize: 17, fontWeight: '800', color: '#084e8a' },
  trustRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  trustText: { fontSize: 11, color: '#059669', fontWeight: '600', flex: 1 },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    paddingHorizontal: 20,
    paddingTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bottomTotalLabel: { fontSize: 11, color: '#64748b', fontWeight: '600' },
  bottomTotalVal: { fontSize: 19, fontWeight: '800', color: '#0f172a' },
  checkoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: NexoraColors.primary,
    paddingVertical: 13,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  checkoutBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
});
