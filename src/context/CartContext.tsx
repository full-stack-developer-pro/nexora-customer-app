import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const CART_STORAGE_KEY = 'nexora_customer_cart';

export interface CartItem {
  productId: string;
  name: string;
  price: number;
  image?: string;
  sku?: string;
  stock: number;
  quantity: number;
  sellerId: string;
  sellerName: string;
  fulfillment?: {
    pickup?: boolean;
    localDelivery?: boolean;
    shipping?: boolean;
    deliveryFee?: number;
  };
}

interface CartContextValue {
  items: CartItem[];
  cartCount: number;
  itemsSubtotal: number;
  addToCart: (product: any, quantity?: number) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export const CartProvider = ({ children }: { children: React.ReactNode }) => {
  const [items, setItems] = useState<CartItem[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const loadCart = async () => {
      try {
        const raw = await AsyncStorage.getItem(CART_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setItems(parsed);
        }
      } catch {
        // Ignore storage error
      } finally {
        setHydrated(true);
      }
    };
    loadCart();
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items)).catch(() => {});
  }, [items, hydrated]);

  const addToCart = useCallback((product: any, quantity = 1) => {
    const prodId = String(product._id || product.id);
    const primaryImage =
      product.images?.find((img: any) => img.isPrimary)?.url || product.images?.[0]?.url || product.image || '';
    const sellerId = String(product.seller?._id || product.seller || 'seller_default');
    const sellerName =
      product.seller?.businessName || product.seller?.name || product.sellerName || 'Nexora Merchant';

    setItems((prev) => {
      const existing = prev.find((i) => i.productId === prodId);
      const maxStock = Number(product.stock ?? 99);
      if (existing) {
        return prev.map((i) =>
          i.productId === prodId
            ? { ...i, quantity: Math.min(maxStock, i.quantity + quantity) }
            : i
        );
      }
      return [
        ...prev,
        {
          productId: prodId,
          name: product.name || 'Product',
          price: Number(product.price || 0),
          image: primaryImage,
          sku: product.sku || '',
          stock: maxStock,
          quantity: Math.min(maxStock, Math.max(1, quantity)),
          sellerId,
          sellerName,
          fulfillment: product.fulfillment || { pickup: true, localDelivery: true, deliveryFee: 0 },
        },
      ];
    });
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setItems((prev) => prev.filter((i) => i.productId !== productId));
  }, []);

  const updateQuantity = useCallback((productId: string, quantity: number) => {
    if (quantity <= 0) {
      setItems((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    setItems((prev) =>
      prev.map((i) =>
        i.productId === productId ? { ...i, quantity: Math.min(i.stock || 99, quantity) } : i
      )
    );
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const cartCount = useMemo(() => items.reduce((sum, i) => sum + i.quantity, 0), [items]);
  const itemsSubtotal = useMemo(
    () => Number(items.reduce((sum, i) => sum + i.price * i.quantity, 0).toFixed(2)),
    [items]
  );

  return (
    <CartContext.Provider
      value={{ items, cartCount, itemsSubtotal, addToCart, removeFromCart, updateQuantity, clearCart }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
};
