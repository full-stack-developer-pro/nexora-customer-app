import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  RefreshControl,
  Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Heart,
  Wrench,
  Package,
  UserCheck,
  Star,
  CheckCircle2,
} from 'lucide-react-native';
import { NexoraColors } from '@/constants/theme';
import { ListRowSkeleton } from '@/components/common/NexoraShimmer';
import { favoriteService, FavoriteTargetType } from '@/services/favoriteService';

const getImageUrl = (img: any): string | null => {
  if (!img) return null;
  if (typeof img === 'string') return img;
  return img.url || img.uri || null;
};

export default function CustomerSavedScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<FavoriteTargetType>('service');
  const [services, setServices] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [providers, setProviders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchFavorites = useCallback(async () => {
    try {
      const data = await favoriteService.listFavorites();
      setServices(data.services);
      setProducts(data.products);
      setProviders(data.providers);
    } catch (err) {
      console.warn('Failed to load favorites:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchFavorites();
    }, [fetchFavorites])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchFavorites();
    setRefreshing(false);
  };

  const handleRemove = async (type: FavoriteTargetType, targetId: string) => {
    try {
      await favoriteService.toggleFavorite(type, targetId);
      if (type === 'service') setServices((prev) => prev.filter((s) => s._id !== targetId));
      if (type === 'product') setProducts((prev) => prev.filter((p) => p._id !== targetId));
      if (type === 'provider') {
        setProviders((prev) => prev.filter((pr) => pr.userId !== targetId && pr._id !== targetId));
      }
    } catch {
      // Ignore
    }
  };

  const activeData =
    activeTab === 'service' ? services : activeTab === 'product' ? products : providers;

  const totalCount = services.length + products.length + providers.length;

  return (
    <View style={styles.container}>
      {/* Unified Midnight Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 24) + 12 }]}>
        <View style={styles.headerTopRow}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
            activeOpacity={0.8}
          >
            <ArrowLeft size={20} color="#ffffff" />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.headerTitle}>Saved Listings</Text>
            <Text style={styles.headerSubtitle}>
              {totalCount} saved item{totalCount === 1 ? '' : 's'}
            </Text>
          </View>
        </View>

        {/* Segment Tabs */}
        <View style={styles.tabBar}>
          {[
            { key: 'service' as const, label: `Services (${services.length})`, Icon: Wrench },
            { key: 'product' as const, label: `Products (${products.length})`, Icon: Package },
            { key: 'provider' as const, label: `Pros (${providers.length})`, Icon: UserCheck },
          ].map(({ key, label, Icon }) => {
            const active = activeTab === key;
            return (
              <TouchableOpacity
                key={key}
                style={[styles.tabBtn, active && styles.tabBtnActive]}
                onPress={() => setActiveTab(key)}
                activeOpacity={0.8}
              >
                <Icon size={13} color={active ? NexoraColors.midnightDark : '#cbd5e1'} />
                <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {loading ? (
        <View style={styles.listContent}>
          {[1, 2, 3, 4, 5].map((k) => (
            <ListRowSkeleton key={k} />
          ))}
        </View>
      ) : (
        <FlatList
          data={activeData}
          keyExtractor={(item) => String(item.favoriteId || item._id)}
          contentContainerStyle={activeData.length === 0 ? styles.emptyList : styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={NexoraColors.primary}
            />
          }
          renderItem={({ item }) => {
            if (activeTab === 'service') {
              const imgUrl = getImageUrl(item.images?.[0]);
              const avg = Number(item.ratings?.average || 0);
              const cnt = Number(item.ratings?.count || 0);
              return (
                <TouchableOpacity
                  style={styles.card}
                  onPress={() => router.push(`/service/${item._id}` as any)}
                  activeOpacity={0.85}
                >
                  {imgUrl ? (
                    <Image source={{ uri: imgUrl }} style={styles.thumb} />
                  ) : (
                    <View style={styles.thumbPlaceholder}>
                      <Wrench size={20} color="#94a3b8" />
                    </View>
                  )}
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
                    <View style={styles.metaRow}>
                      <Text style={styles.priceText}>
                        {item.pricingType === 'custom_quote'
                          ? 'Custom Quote'
                          : `$${item.price}${item.pricingType === 'hourly' ? '/hr' : ''}`}
                      </Text>
                      <View style={styles.ratingBadge}>
                        <Star size={12} color="#f59e0b" fill={cnt > 0 && avg > 0 ? '#f59e0b' : 'transparent'} />
                        <Text style={styles.ratingText}>
                          {cnt > 0 && avg > 0 ? `${avg.toFixed(1)} (${cnt})` : 'New'}
                        </Text>
                      </View>
                    </View>
                  </View>
                  <TouchableOpacity
                    style={styles.heartBtn}
                    onPress={() => handleRemove('service', item._id)}
                  >
                    <Heart size={18} color="#ef4444" fill="#ef4444" />
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            }

            if (activeTab === 'product') {
              const imgUrl = getImageUrl(item.images?.[0]);
              const avg = Number(item.rating || 0);
              const cnt = Number(item.reviewsCount || 0);
              return (
                <TouchableOpacity
                  style={styles.card}
                  onPress={() => router.push(`/product/${item._id}` as any)}
                  activeOpacity={0.85}
                >
                  {imgUrl ? (
                    <Image source={{ uri: imgUrl }} style={styles.thumb} />
                  ) : (
                    <View style={styles.thumbPlaceholder}>
                      <Package size={20} color="#94a3b8" />
                    </View>
                  )}
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.cardTitle} numberOfLines={2}>{item.name}</Text>
                    <View style={styles.metaRow}>
                      <Text style={styles.priceText}>${Number(item.price || 0).toFixed(2)}</Text>
                      <View style={styles.ratingBadge}>
                        <Star size={12} color="#f59e0b" fill={cnt > 0 && avg > 0 ? '#f59e0b' : 'transparent'} />
                        <Text style={styles.ratingText}>
                          {cnt > 0 && avg > 0 ? `${avg.toFixed(1)} (${cnt})` : 'New'}
                        </Text>
                      </View>
                    </View>
                  </View>
                  <TouchableOpacity
                    style={styles.heartBtn}
                    onPress={() => handleRemove('product', item._id)}
                  >
                    <Heart size={18} color="#ef4444" fill="#ef4444" />
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            }

            const avg = Number(item.rating || 0);
            const cnt = Number(item.reviewsCount || 0);
            return (
              <TouchableOpacity
                style={styles.card}
                onPress={() => router.push(`/provider/${item.userId || item._id}` as any)}
                activeOpacity={0.85}
              >
                <View style={styles.proAvatar}>
                  <Text style={styles.proAvatarText}>
                    {(item.businessName || item.name || 'P').charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {item.businessName || item.name}
                    </Text>
                    {item.isVerified && <CheckCircle2 size={13} color="#059669" />}
                  </View>
                  <Text style={styles.subText} numberOfLines={1}>
                    {item.trade} {item.city ? `• ${item.city}` : ''}
                  </Text>
                  <View style={[styles.ratingBadge, { marginTop: 4 }]}>
                    <Star size={12} color="#f59e0b" fill={cnt > 0 && avg > 0 ? '#f59e0b' : 'transparent'} />
                    <Text style={styles.ratingText}>
                      {cnt > 0 && avg > 0 ? `${avg.toFixed(1)} (${cnt})` : 'New'}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  style={styles.heartBtn}
                  onPress={() => handleRemove('provider', item.userId || item._id)}
                >
                  <Heart size={18} color="#ef4444" fill="#ef4444" />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <View style={styles.emptyIconCircle}>
                <Heart size={28} color="#ef4444" />
              </View>
              <Text style={styles.emptyTitle}>Nothing saved here yet</Text>
              <Text style={styles.emptyDesc}>
                Tap the heart icon on any service, product, or provider profile to save it for quick access.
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
    paddingTop: Platform.OS === 'android' ? 12 : 8,
    paddingBottom: 14,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  headerTopRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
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
  tabBar: { flexDirection: 'row', gap: 8 },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  tabBtnActive: { backgroundColor: '#ffffff' },
  tabText: { fontSize: 11.5, fontWeight: '700', color: '#cbd5e1' },
  tabTextActive: { color: NexoraColors.midnightDark },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { padding: 14, paddingBottom: 100, gap: 10 },
  emptyList: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: '#f1f5f9' },
  thumbPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  proAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: NexoraColors.midnightDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proAvatarText: { fontSize: 18, fontWeight: '800', color: '#ffffff' },
  cardTitle: { fontSize: 14.5, fontWeight: '700', color: '#0f172a' },
  subText: { fontSize: 12, color: '#64748b', marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6 },
  priceText: { fontSize: 13.5, fontWeight: '800', color: NexoraColors.primary },
  ratingBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ratingText: { fontSize: 12, color: '#475569', fontWeight: '600' },
  heartBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#fef2f2',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  emptyBox: { alignItems: 'center', paddingHorizontal: 20 },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#fee2e2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a' },
  emptyDesc: { fontSize: 13, color: '#64748b', textAlign: 'center', marginTop: 6, lineHeight: 19 },
});
