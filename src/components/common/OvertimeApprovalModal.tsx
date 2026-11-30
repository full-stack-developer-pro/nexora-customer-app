import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  AppState,
  DeviceEventEmitter,
} from 'react-native';
import { Clock, ShieldCheck, X, CheckCircle2, AlertCircle } from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { io, Socket } from 'socket.io-client';
import { useAuth } from '@/context/AuthContext';
import { API_BASE_URL } from '@/services/api';
import bookingService, { OvertimeCharge } from '@/services/bookingService';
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

interface PendingOvertimePayload {
  bookingId: string;
  bookingNumber: string;
  serviceTitle: string;
  providerName: string;
  charge: OvertimeCharge;
}

export function OvertimeApprovalModal() {
  const { user } = useAuth();
  const stripe = useStripeSafe();
  const [pendingRequest, setPendingRequest] = useState<PendingOvertimePayload | null>(null);
  const [processing, setProcessing] = useState(false);

  const checkPendingOvertime = useCallback(async () => {
    if (!user) return;
    try {
      const bookings = await bookingService.getCustomerBookings('active');
      for (const b of bookings) {
        const pending = (b.pricing?.extraCharges || []).find(
          (c: OvertimeCharge) => c.status === 'pending'
        );
        if (pending) {
          setPendingRequest({
            bookingId: b._id,
            bookingNumber: b.bookingNumber,
            serviceTitle: b.serviceTitle,
            providerName: b.technician?.name || 'Service Specialist',
            charge: pending,
          });
          return;
        }
      }
    } catch {
      // Silent fail on background check
    }
  }, [user]);

  // Connect Socket.IO & listen for real-time overtime requests
  useEffect(() => {
    if (!user) {
      setPendingRequest(null);
      return;
    }

    let socket: Socket | null = null;
    let isMounted = true;

    const connectSocket = async () => {
      try {
        const token = await AsyncStorage.getItem('nexora_customer_token');
        if (!token || !isMounted) return;
        const socketUrl = API_BASE_URL.replace(/\/api\/?$/, '');
        socket = io(socketUrl, {
          auth: { token },
          transports: ['websocket', 'polling'],
        });

        socket.on('booking:overtime_requested', (payload: PendingOvertimePayload) => {
          if (isMounted && payload?.charge) {
            setPendingRequest(payload);
          }
        });
      } catch {
        // Ignore socket error
      }
    };

    connectSocket();
    checkPendingOvertime();

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkPendingOvertime();
      }
    });

    const manualSub = DeviceEventEmitter.addListener(
      'open_overtime_approval',
      (payload: PendingOvertimePayload) => {
        if (payload?.charge) setPendingRequest(payload);
      }
    );

    return () => {
      isMounted = false;
      if (socket) socket.disconnect();
      appStateSub.remove();
      manualSub.remove();
    };
  }, [user, checkPendingOvertime]);

  const handleApproveAndPay = async () => {
    if (!pendingRequest) return;
    setProcessing(true);
    try {
      const { bookingId, charge } = pendingRequest;
      const intentRes = await bookingService.createOvertimePaymentIntent(bookingId, charge._id);

      if (isExpoGo) {
        Alert.alert(
          'Development Build Required',
          'Stripe PaymentSheet requires a native APK/Dev build. Please use your installed Nexora app build to complete payment.'
        );
        setProcessing(false);
        return;
      }

      const initRes = await stripe.initPaymentSheet({
        merchantDisplayName: 'Nexora Marketplace',
        paymentIntentClientSecret: intentRes.clientSecret,
      });

      if (initRes.error) {
        Alert.alert('Payment Setup Error', initRes.error.message);
        setProcessing(false);
        return;
      }

      const presentRes = await stripe.presentPaymentSheet();
      if (presentRes.error) {
        if (presentRes.error.code !== 'Canceled') {
          Alert.alert('Payment Failed', presentRes.error.message);
        }
        setProcessing(false);
        return;
      }

      await bookingService.confirmOvertimePayment(bookingId, charge._id, intentRes.paymentIntentId);
      Alert.alert(
        'Overtime Approved & Paid',
        `+${charge.hours} extra hr(s) confirmed via Stripe. Thank you!`
      );
      setPendingRequest(null);
      DeviceEventEmitter.emit('refresh_customer_bookings');
    } catch (err: any) {
      Alert.alert('Payment Error', err?.message || 'Could not process overtime payment.');
    } finally {
      setProcessing(false);
    }
  };

  const handleDecline = async () => {
    if (!pendingRequest) return;
    Alert.alert(
      'Decline Extra Hours?',
      'Are you sure you want to decline this overtime request? The technician will be notified.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Decline',
          style: 'destructive',
          onPress: async () => {
            setProcessing(true);
            try {
              await bookingService.declineOvertimeRequest(
                pendingRequest.bookingId,
                pendingRequest.charge._id
              );
              setPendingRequest(null);
              DeviceEventEmitter.emit('refresh_customer_bookings');
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Unable to decline request.');
            } finally {
              setProcessing(false);
            }
          },
        },
      ]
    );
  };

  if (!pendingRequest) return null;

  const { charge } = pendingRequest;
  const ratePct = charge.commissionRate ?? 10;

  return (
    <Modal
      visible={Boolean(pendingRequest)}
      transparent
      animationType="fade"
      onRequestClose={() => setPendingRequest(null)}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.badge}>
              <Clock size={14} color="#0284c7" />
              <Text style={styles.badgeText}>OVERTIME APPROVAL REQUEST</Text>
            </View>
            <TouchableOpacity onPress={() => setPendingRequest(null)} hitSlop={8}>
              <X size={20} color="#64748b" />
            </TouchableOpacity>
          </View>

          <Text style={styles.title}>Additional Time Requested</Text>
          <Text style={styles.subtitle}>
            <Text style={{ fontWeight: '700', color: '#0f172a' }}>
              {pendingRequest.providerName}
            </Text>{' '}
            logged extra time for{' '}
            <Text style={{ fontWeight: '700', color: '#0f172a' }}>
              {pendingRequest.serviceTitle}
            </Text>{' '}
            (#{pendingRequest.bookingNumber}).
          </Text>

          {charge.note ? (
            <View style={styles.noteBox}>
              <AlertCircle size={14} color="#0369a1" />
              <Text style={styles.noteText}>&ldquo;{charge.note}&rdquo;</Text>
            </View>
          ) : null}

          <View style={styles.breakdownCard}>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>
                Extra Time (+{charge.hours} hr @ ${Number(charge.rate).toFixed(2)}/hr)
              </Text>
              <Text style={styles.rowVal}>${Number(charge.baseAmount).toFixed(2)}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Platform Fee ({ratePct}%)</Text>
              <Text style={styles.rowVal}>+${Number(charge.platformFee).toFixed(2)}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.totalLabel}>Total Additional Charge</Text>
              <Text style={styles.totalVal}>${Number(charge.totalAmount).toFixed(2)}</Text>
            </View>
          </View>

          <View style={styles.trustRow}>
            <ShieldCheck size={14} color="#059669" />
            <Text style={styles.trustText}>
              Protected by Nexora Escrow • You are only charged upon approval.
            </Text>
          </View>

          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.declineBtn}
              disabled={processing}
              onPress={handleDecline}
            >
              <Text style={styles.declineText}>Decline</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.approveBtn}
              disabled={processing}
              onPress={handleApproveAndPay}
            >
              {processing ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <>
                  <CheckCircle2 size={16} color="#ffffff" />
                  <Text style={styles.approveText}>
                    Approve &amp; Pay ${Number(charge.totalAmount).toFixed(2)}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(4, 20, 39, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#ffffff',
    borderRadius: Radius.xl || 20,
    padding: 20,
    gap: 12,
    ...(Shadows.card || {}),
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#e0f2fe',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0284c7',
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    color: '#0f172a',
  },
  subtitle: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 19,
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#f0f9ff',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#bae6fd',
  },
  noteText: {
    flex: 1,
    fontSize: 12,
    color: '#0369a1',
    fontStyle: 'italic',
  },
  breakdownCard: {
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowLabel: {
    fontSize: 13,
    color: '#475569',
  },
  rowVal: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0f172a',
  },
  divider: {
    height: 1,
    backgroundColor: '#e2e8f0',
    marginVertical: 2,
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0f172a',
  },
  totalVal: {
    fontSize: 16,
    fontWeight: '800',
    color: NexoraColors.primary,
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  trustText: {
    fontSize: 11,
    color: '#059669',
    fontWeight: '600',
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  declineBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  declineText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  approveBtn: {
    flex: 2,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: NexoraColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  approveText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#ffffff',
  },
});
