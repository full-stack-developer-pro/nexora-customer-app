import { apiClient } from './api';

export type FavoriteTargetType = 'service' | 'product' | 'provider';

export interface SavedFavoritesResponse {
  services: any[];
  products: any[];
  providers: any[];
}

export const favoriteService = {
  listFavorites: async (): Promise<SavedFavoritesResponse> => {
    const res: any = await apiClient.get('/favorites');
    const data = res?.data || res;
    return {
      services: Array.isArray(data?.services) ? data.services : [],
      products: Array.isArray(data?.products) ? data.products : [],
      providers: Array.isArray(data?.providers) ? data.providers : [],
    };
  },

  checkFavorite: async (targetType: FavoriteTargetType, targetId: string): Promise<boolean> => {
    try {
      const res: any = await apiClient.get('/favorites/check', {
        params: { targetType, targetId },
      });
      const data = res?.data || res;
      return Boolean(data?.isSaved);
    } catch {
      return false;
    }
  },

  toggleFavorite: async (targetType: FavoriteTargetType, targetId: string): Promise<boolean> => {
    const res: any = await apiClient.post('/favorites/toggle', { targetType, targetId });
    const data = res?.data || res;
    return Boolean(data?.isSaved);
  },
};

export default favoriteService;
