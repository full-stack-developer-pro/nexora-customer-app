import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import customerAuthService, { CustomerUser } from '../services/customerAuthService';
import notificationService from '../services/notificationService';

interface AuthContextType {
  user: CustomerUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<CustomerUser>;
  register: (payload: { name: string; email: string; password: string; phone?: string }) => Promise<CustomerUser>;
  loginWithGoogle: (idToken: string) => Promise<CustomerUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<CustomerUser | null>;
  updateProfile: (payload: { name?: string; phone?: string; avatar?: string }) => Promise<CustomerUser>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<CustomerUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    const initAuth = async () => {
      try {
        const token = await customerAuthService.getToken();
        const cached = await customerAuthService.getCachedUser();
        if (token && cached) {
          if (cached.role && (cached.role as any) !== 'customer') {
            await customerAuthService.logout();
            setUser(null);
          } else {
            setUser(cached);
          }
        } else if (token && !cached) {
          await customerAuthService.logout();
          setUser(null);
        }

        if (token) {
          customerAuthService
            .getMe()
            .then((fresh) => {
              if (fresh && fresh.role === 'customer') {
                setUser(fresh);
              } else if (fresh && (fresh.role as any) !== 'customer') {
                customerAuthService.logout().then(() => setUser(null));
              }
            })
            .catch(() => {});
        }
      } catch (err) {
        console.warn('Failed to load customer session:', err);
      } finally {
        setIsLoading(false);
      }
    };

    initAuth();
  }, []);

  const syncPushRegistration = async () => {
    try {
      const enabled = await AsyncStorage.getItem('nexora_push_alerts_enabled');
      if (enabled === 'false') return;
      await notificationService.registerDeviceForPushNotifications();
    } catch {
      // Non-blocking push registration
    }
  };

  const login = async (email: string, password: string): Promise<CustomerUser> => {
    setIsLoading(true);
    try {
      const res = await customerAuthService.login(email, password);
      setUser(res.user);
      void syncPushRegistration();
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (payload: { name: string; email: string; password: string; phone?: string }): Promise<CustomerUser> => {
    setIsLoading(true);
    try {
      const res = await customerAuthService.register(payload);
      setUser(res.user);
      void syncPushRegistration();
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithGoogle = async (idToken: string): Promise<CustomerUser> => {
    setIsLoading(true);
    try {
      const res = await customerAuthService.loginWithGoogle(idToken);
      setUser(res.user);
      void syncPushRegistration();
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    await customerAuthService.logout();
    setUser(null);
  };

  const refreshUser = async (): Promise<CustomerUser | null> => {
    const fresh = await customerAuthService.getMe();
    if (fresh) setUser(fresh);
    return fresh;
  };

  const updateProfile = async (payload: { name?: string; phone?: string; avatar?: string }): Promise<CustomerUser> => {
    setIsLoading(true);
    try {
      const updated = await customerAuthService.updateProfile(payload);
      setUser(updated);
      return updated;
    } finally {
      setIsLoading(false);
    }
  };

  const value: AuthContextType = {
    user,
    isLoading,
    isAuthenticated: Boolean(user),
    login,
    register,
    loginWithGoogle,
    logout,
    refreshUser,
    updateProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;

