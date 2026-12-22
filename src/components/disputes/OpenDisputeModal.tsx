import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { X, AlertTriangle } from 'lucide-react-native';
import { NexoraColors } from '@/constants/theme';
import disputeService, { DisputeReason, DisputeTargetType } from '@/services/disputeService';

interface OpenDisputeModalProps {
  visible: boolean;
  onClose: () => void;
  targetType: DisputeTargetType;
  targetId: string;
  referenceNumber: string;
  paidTotal: number;
  onSuccess?: () => void;
}

const BOOKING_REASONS: Array<{ key: DisputeReason; label: string }> = [
  { key: 'service_not_completed', label: 'Service Not Completed' },
  { key: 'poor_quality', label: 'Poor Service Quality' },
  { key: 'no_show', label: 'Provider No-Show' },
  { key: 'overcharged', label: 'Overcharged' },
  { key: 'other', label: 'Other Issue' },
];

const ORDER_REASONS: Array<{ key: DisputeReason; label: string }> = [
  { key: 'item_not_received', label: 'Item Not Received' },
  { key: 'damaged_or_defective', label: 'Damaged / Defective' },
  { key: 'wrong_item', label: 'Wrong Item Delivered' },
  { key: 'overcharged', label: 'Overcharged' },
  { key: 'other', label: 'Other Issue' },
];

export const OpenDisputeModal: React.FC<OpenDisputeModalProps> = ({
  visible,
  onClose,
  targetType,
  targetId,
  referenceNumber,
  paidTotal,
  onSuccess,
}) => {
  const reasons = targetType === 'booking' ? BOOKING_REASONS : ORDER_REASONS;
  const [reason, setReason] = useState<DisputeReason>(reasons[0].key);
  const [requestedAmount, setRequestedAmount] = useState(String(paidTotal.toFixed(2)));
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (visible) {
      setReason(reasons[0].key);
      setRequestedAmount(String(Number(paidTotal || 0).toFixed(2)));
      setDescription('');
    }
  }, [visible, paidTotal, targetType]);

  const handleSubmit = async () => {
    const amt = Number(requestedAmount);
    if (Number.isNaN(amt) || amt <= 0 || amt > paidTotal) {
      Alert.alert(
        'Invalid Amount',
        `Please enter a refund amount between $0.01 and $${Number(paidTotal).toFixed(2)}.`
      );
      return;
    }
    if (!description.trim()) {
      Alert.alert('Description Required', 'Please explain the issue so our team can review it.');
      return;
    }

    setSubmitting(true);
    try {
      const dispute = await disputeService.createDispute({
        targetType,
        targetId,
        reason,
        description: description.trim(),
        requestedAmount: amt,
      });
      Alert.alert(
        'Dispute Submitted',
        `Dispute ${dispute?.disputeNumber || ''} has been opened. Our team and the partner have been notified.`
      );
      onClose();
      onSuccess?.();
    } catch (err: any) {
      Alert.alert('Submission Failed', err?.message || 'Could not submit your dispute.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={styles.iconCircle}>
                <AlertTriangle size={18} color="#d97706" />
              </View>
              <View>
                <Text style={styles.title}>Request Refund / Dispute</Text>
                <Text style={styles.subtitle}>
                  #{referenceNumber} • Paid ${Number(paidTotal || 0).toFixed(2)}
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} disabled={submitting} style={styles.closeBtn}>
              <X size={20} color="#64748b" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
            <Text style={styles.label}>Select Reason</Text>
            <View style={styles.chipGrid}>
              {reasons.map((r) => {
                const active = reason === r.key;
                return (
                  <TouchableOpacity
                    key={r.key}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setReason(r.key)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {r.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>Requested Refund Amount (USD)</Text>
            <TextInput
              style={styles.input}
              value={requestedAmount}
              onChangeText={setRequestedAmount}
              keyboardType="decimal-pad"
              placeholder={`Max $${Number(paidTotal || 0).toFixed(2)}`}
              placeholderTextColor="#94a3b8"
            />

            <Text style={styles.label}>Describe the Issue</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={description}
              onChangeText={setDescription}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
              placeholder="Explain what went wrong..."
              placeholderTextColor="#94a3b8"
            />
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose} disabled={submitting}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.submitBtn, submitting && { opacity: 0.7 }]}
              onPress={handleSubmit}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <Text style={styles.submitBtnText}>Submit Dispute</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 28,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#fef3c7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0f172a',
  },
  subtitle: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 8,
    marginTop: 10,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  chipActive: {
    backgroundColor: '#eff6ff',
    borderColor: NexoraColors.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  chipTextActive: {
    color: NexoraColors.primary,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0f172a',
    backgroundColor: '#f8fafc',
  },
  textArea: {
    minHeight: 96,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  submitBtn: {
    flex: 1.5,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: NexoraColors.primary,
    alignItems: 'center',
  },
  submitBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#ffffff',
  },
});

export default OpenDisputeModal;
