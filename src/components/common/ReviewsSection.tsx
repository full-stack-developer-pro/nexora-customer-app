import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Star, MessageSquare } from 'lucide-react-native';
import reviewService, { ReviewItem, ReviewsSummary } from '@/services/reviewService';
import { NexoraColors, Radius } from '@/constants/theme';
import { ListRowSkeleton } from '@/components/common/NexoraShimmer';

interface ReviewsSectionProps {
  targetType: 'service' | 'product' | 'provider';
  targetId?: string;
}

export const ReviewsSection: React.FC<ReviewsSectionProps> = ({ targetType, targetId }) => {
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [summary, setSummary] = useState<ReviewsSummary>({
    average: 0,
    count: 0,
    breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchReviewsPage = async (pageNum: number) => {
    return targetType === 'service'
      ? reviewService.getServiceReviews(targetId!, pageNum, 5)
      : targetType === 'product'
      ? reviewService.getProductReviews(targetId!, pageNum, 5)
      : reviewService.getProviderReviews(targetId!, pageNum, 5);
  };

  useEffect(() => {
    if (!targetId) {
      setLoading(false);
      return;
    }

    let mounted = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await fetchReviewsPage(1);

        if (mounted && res) {
          setReviews(Array.isArray(res.reviews) ? res.reviews : []);
          if (res.summary) setSummary(res.summary);
          setPage(res.pagination?.page || 1);
          setTotalPages(res.pagination?.pages || 1);
        }
      } catch {
        // Silent fail — show empty state
      } finally {
        if (mounted) setLoading(false);
      }
    };

    load();
    return () => {
      mounted = false;
    };
  }, [targetType, targetId]);

  const handleLoadMore = async () => {
    if (!targetId || loadingMore || page >= totalPages) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await fetchReviewsPage(nextPage);
      if (res && Array.isArray(res.reviews)) {
        setReviews((prev) => {
          const seen = new Set(prev.map((r) => r._id));
          return [...prev, ...res.reviews.filter((r) => !seen.has(r._id))];
        });
        setPage(res.pagination?.page || nextPage);
        setTotalPages(res.pagination?.pages || totalPages);
      }
    } catch {
      // Ignore
    } finally {
      setLoadingMore(false);
    }
  };

  const formatDateLabel = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return '';
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <ListRowSkeleton />
        <ListRowSkeleton />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.sectionTitle}>Customer Reviews</Text>
        {summary.count > 0 && (
          <View style={styles.avgPill}>
            <Star size={13} color="#f59e0b" fill="#f59e0b" />
            <Text style={styles.avgText}>
              {summary.average.toFixed(1)} ({summary.count})
            </Text>
          </View>
        )}
      </View>

      {summary.count === 0 ? (
        <View style={styles.emptyBox}>
          <MessageSquare size={22} color="#94a3b8" />
          <Text style={styles.emptyTitle}>No Reviews Yet</Text>
          <Text style={styles.emptySub}>
            Verified customer reviews will appear here after completed orders.
          </Text>
        </View>
      ) : (
        <>
          {/* Star Breakdown Bars */}
          <View style={styles.breakdownCard}>
            {[5, 4, 3, 2, 1].map((star) => {
              const count = summary.breakdown[star as 1 | 2 | 3 | 4 | 5] || 0;
              const pct = summary.count > 0 ? Math.round((count / summary.count) * 100) : 0;
              return (
                <View key={star} style={styles.barRow}>
                  <Text style={styles.barStar}>{star} ★</Text>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${pct}%` }]} />
                  </View>
                  <Text style={styles.barCount}>{count}</Text>
                </View>
              );
            })}
          </View>

          {/* Individual Review Cards */}
          <View style={{ gap: 10 }}>
            {reviews.map((rev) => (
              <View key={rev._id} style={styles.reviewCard}>
                <View style={styles.reviewTop}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {(rev.customer?.name || 'C').charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.reviewerName}>{rev.customer?.name || 'Verified Buyer'}</Text>
                    <Text style={styles.reviewDate}>{formatDateLabel(rev.createdAt)}</Text>
                  </View>
                  <View style={styles.starsRow}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        size={12}
                        color={s <= rev.rating ? '#f59e0b' : '#cbd5e1'}
                        fill={s <= rev.rating ? '#f59e0b' : 'transparent'}
                      />
                    ))}
                  </View>
                </View>
                {rev.comment ? <Text style={styles.commentText}>{rev.comment}</Text> : null}
              </View>
            ))}
            {page < totalPages && (
              <TouchableOpacity
                style={styles.loadMoreBtn}
                onPress={handleLoadMore}
                disabled={loadingMore}
                activeOpacity={0.8}
              >
                <Text style={styles.loadMoreText}>
                  {loadingMore ? 'Loading more...' : 'Load More Reviews'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { marginTop: 16, gap: 12 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  avgPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#fffbeb',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#fde68a',
  },
  avgText: { fontSize: 12, fontWeight: '800', color: '#b45309' },
  emptyBox: {
    backgroundColor: '#f8fafc',
    borderRadius: Radius.md || 12,
    padding: 18,
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  emptyTitle: { fontSize: 13, fontWeight: '700', color: '#334155' },
  emptySub: { fontSize: 12, color: '#64748b', textAlign: 'center' },
  breakdownCard: {
    backgroundColor: '#f8fafc',
    borderRadius: Radius.md || 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 6,
  },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barStar: { fontSize: 11, fontWeight: '700', color: '#475569', width: 26 },
  barTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: '#e2e8f0', overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: '#f59e0b', borderRadius: 3 },
  barCount: { fontSize: 11, fontWeight: '600', color: '#64748b', width: 22, textAlign: 'right' },
  reviewCard: {
    backgroundColor: '#ffffff',
    borderRadius: Radius.md || 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 8,
  },
  reviewTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: NexoraColors.primaryLight || '#eff6ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 13, fontWeight: '800', color: NexoraColors.primary },
  reviewerName: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  reviewDate: { fontSize: 11, color: '#64748b' },
  starsRow: { flexDirection: 'row', gap: 2 },
  commentText: { fontSize: 13, color: '#334155', lineHeight: 19 },
  loadMoreBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginTop: 4,
  },
  loadMoreText: { fontSize: 13, fontWeight: '700', color: NexoraColors.primary },
});
