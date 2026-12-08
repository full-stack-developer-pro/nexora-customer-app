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
import { ArrowLeft, Star, Wrench, Package } from 'lucide-react-native';
import { NexoraColors } from '@/constants/theme';
import reviewService, { ReviewItem } from '@/services/reviewService';
import { ListRowSkeleton } from '@/components/common/NexoraShimmer';

const formatDateLabel = (iso?: string) => {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

export default function MyReviewsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchMyReviews = useCallback(async () => {
    try {
      const res = await reviewService.getMyReviews(1, 15);
      const list = Array.isArray(res?.reviews) ? res.reviews : [];
      setReviews(list);
      setPage(1);
      setHasMore((res?.pagination?.page || 1) < (res?.pagination?.pages || 1));
    } catch (err) {
      console.warn('Failed to load my reviews:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchMyReviews();
    }, [fetchMyReviews])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchMyReviews();
    setRefreshing(false);
  };

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await reviewService.getMyReviews(nextPage, 15);
      const list = Array.isArray(res?.reviews) ? res.reviews : [];
      setReviews((prev) => {
        const seen = new Set(prev.map((r) => r._id));
        return [...prev, ...list.filter((r) => !seen.has(r._id))];
      });
      setPage(nextPage);
      setHasMore((res?.pagination?.page || nextPage) < (res?.pagination?.pages || 1));
    } catch {
      // Ignore
    } finally {
      setLoadingMore(false);
    }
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
            <Text style={styles.headerTitle}>My Reviews & Ratings</Text>
            <Text style={styles.headerSubtitle}>
              {reviews.length} submitted review{reviews.length === 1 ? '' : 's'}
            </Text>
          </View>
        </View>
      </View>

      {loading ? (
        <View style={styles.listContent}>
          {[1, 2, 3, 4].map((k) => (
            <ListRowSkeleton key={k} />
          ))}
        </View>
      ) : (
        <FlatList
          data={reviews}
          keyExtractor={(item) => item._id}
          contentContainerStyle={reviews.length === 0 ? styles.emptyList : styles.listContent}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          ListFooterComponent={loadingMore ? <ListRowSkeleton /> : undefined}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={NexoraColors.primary}
            />
          }
          renderItem={({ item }) => {
            const isService = item.targetType === 'service';
            const title = isService ? item.service?.title : item.product?.name;
            const targetId = isService ? item.service?._id : item.product?._id;
            return (
              <TouchableOpacity
                style={styles.card}
                activeOpacity={0.85}
                onPress={() => {
                  if (targetId) {
                    router.push((isService ? `/service/${targetId}` : `/product/${targetId}`) as any);
                  }
                }}
              >
                <View style={styles.cardTopRow}>
                  <View style={[styles.typeBadge, isService ? styles.typeService : styles.typeProduct]}>
                    {isService ? (
                      <Wrench size={11} color="#0284c7" />
                    ) : (
                      <Package size={11} color="#059669" />
                    )}
                    <Text style={[styles.typeText, { color: isService ? '#0284c7' : '#059669' }]}>
                      {isService ? 'Service' : 'Product'}
                    </Text>
                  </View>
                  <Text style={styles.dateText}>{formatDateLabel(item.createdAt)}</Text>
                </View>

                <Text style={styles.listingTitle} numberOfLines={2}>
                  {title || 'Marketplace Listing'}
                </Text>

                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      size={14}
                      color={s <= item.rating ? '#f59e0b' : '#cbd5e1'}
                      fill={s <= item.rating ? '#f59e0b' : 'transparent'}
                    />
                  ))}
                  <Text style={styles.ratingNum}>{Number(item.rating).toFixed(1)}</Text>
                </View>

                {item.comment ? (
                  <Text style={styles.commentText}>{item.comment}</Text>
                ) : (
                  <Text style={styles.noCommentText}>No written comment provided</Text>
                )}
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <View style={styles.emptyIconCircle}>
                <Star size={28} color="#d97706" fill="#f59e0b" />
              </View>
              <Text style={styles.emptyTitle}>No reviews submitted yet</Text>
              <Text style={styles.emptyDesc}>
                After completing a service booking or receiving a product order, your ratings and feedback will appear here.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  header: {
    backgroundColor: NexoraColors.midnightDark,
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  headerTopRow: { flexDirection: 'row', alignItems: 'center' },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#ffffff' },
  headerSubtitle: { fontSize: 12, color: '#94a3b8', marginTop: 2 },
  listContent: { padding: 14, paddingBottom: 100, gap: 10 },
  emptyList: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 8,
  },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  typeService: { backgroundColor: '#eff6ff' },
  typeProduct: { backgroundColor: '#ecfdf5' },
  typeText: { fontSize: 11, fontWeight: '700' },
  dateText: { fontSize: 11, color: '#94a3b8', fontWeight: '600' },
  listingTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  starsRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  ratingNum: { fontSize: 12.5, fontWeight: '700', color: '#b45309', marginLeft: 5 },
  commentText: { fontSize: 13.5, color: '#334155', lineHeight: 19 },
  noCommentText: { fontSize: 12.5, color: '#94a3b8', fontStyle: 'italic' },
  emptyBox: { alignItems: 'center', paddingHorizontal: 20 },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#fef3c7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a' },
  emptyDesc: { fontSize: 13, color: '#64748b', textAlign: 'center', marginTop: 6, lineHeight: 19 },
});
