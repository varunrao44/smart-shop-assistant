import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Sparkles } from 'lucide-react-native';
import type { Session } from '@supabase/supabase-js';

import AddProductScreen from '../screens/Onboarding/AddProductScreen';
import ManualAddProductScreen from '../screens/Onboarding/ManualAddProductScreen';
import ShelfPhotoScreen from '../screens/Onboarding/ShelfPhotoScreen';
import ShelfAnalysisScreen from '../screens/Onboarding/ShelfAnalysisScreen';
import SuggestionsScreen from '../screens/Main/SuggestionsScreen';
import RestockHistoryScreen from '../screens/Product/RestockHistoryScreen';
import AlertDetailsScreen from '../screens/Main/AlertDetailsScreen';
import AllTransactionsScreen from '../screens/Main/AllTransactionsScreen';
import DetectorSettingsScreen from '../screens/Main/DetectorSettingsScreen';
import DetectorQAScreen from '../screens/Main/DetectorQAScreen';
import OnboardingModal from '../components/OnboardingModal';
import MicIndicator from '../components/MicIndicator';
import MainTabs from './MainTabs';
import AuthScreen from '../screens/AuthScreen';
import { useInventoryStore } from '../store/inventoryStore';
import { useSalesStore } from '../store/salesStore';
import { useRestockStore } from '../store/restockStore';
import { useShopContextStore } from '../store/shopContextStore';
import { useChatStore } from '../store/chatStore';
import { useDetectorStore } from '../store/detectorStore';
import { detectorHandler } from '../utils/detectorHandler';
import {
  setActiveStorageUser,
  subscribeToCloudSyncStatus,
} from '../services/accountStorage';
import { getSupabaseClient, isSupabaseConfigured, supabase } from '../services/supabase';

const Stack = createNativeStackNavigator();

function SplashScreen() {
  return (
    <View style={styles.splash}>
      <Sparkles size={64} color="#4F46E5" />
      <Text style={styles.splashText}>Smart Shop Assistant</Text>
      <ActivityIndicator color="#4F46E5" style={styles.splashLoader} />
    </View>
  );
}

function AuthenticatedApp({ session }: { session: Session }) {
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [reloadCounter, setReloadCounter] = useState(0);
  const [signOutError, setSignOutError] = useState('');
  const [hasSyncError, setHasSyncError] = useState(false);

  useEffect(() => {
    let active = true;
    setActiveStorageUser(session.user.id);
    const unsubscribeSyncStatus = subscribeToCloudSyncStatus(setHasSyncError);
    setIsLoading(true);
    setLoadError('');

    const initializeApp = async () => {
      try {
        await Promise.all([
          useInventoryStore.getState().loadFromStorage(),
          useSalesStore.getState().loadFromStorage(),
          useRestockStore.getState().loadFromStorage(),
          useDetectorStore.getState().loadFromStorage(),
          useShopContextStore.getState().loadFromStorage(),
          useChatStore.getState().loadFromStorage(),
        ]);
        if (Platform.OS !== 'web') {
          await detectorHandler.initialize();
        }
        if (active) {
          setShowOnboarding(
            useShopContextStore.getState().context.shopName === 'My Kirana Store' &&
              useShopContextStore.getState().context.ownerName === 'Owner'
          );
          setIsLoading(false);
        }
      } catch (error) {
        console.error('Failed to load account data:', error);
        if (active) {
          setLoadError(
            error instanceof Error ? error.message : 'Could not load your shop data.'
          );
          setIsLoading(false);
        }
      }
    };

    void initializeApp();
    return () => {
      active = false;
      unsubscribeSyncStatus();
      setActiveStorageUser(null);
      if (Platform.OS !== 'web') {
        detectorHandler.cleanup();
      }
    };
  }, [session.user.id, reloadCounter]);

  const handleSignOut = async () => {
    setSignOutError('');
    try {
      const { error } = await getSupabaseClient().auth.signOut();
      if (error) setSignOutError(error.message);
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : 'Could not sign out.');
    }
  };

  if (isLoading) return <SplashScreen />;

  if (loadError) {
    return (
      <View style={styles.errorScreen}>
        <Text style={styles.errorTitle}>Could not load your shop</Text>
        <Text style={styles.errorMessage}>{loadError}</Text>
        <TouchableOpacity
          style={styles.retryButton}
          onPress={() => setReloadCounter((count) => count + 1)}
        >
          <Text style={styles.retryButtonText}>Try again</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut}>
          <Text style={styles.signOutText}>Sign out</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.appContainer}>
      <View style={styles.accountBar}>
        <Text style={styles.accountEmail} numberOfLines={1}>
          {session.user.email}
        </Text>
        <TouchableOpacity onPress={handleSignOut} style={styles.signOutButton}>
          <Text style={styles.signOutText}>Sign out</Text>
        </TouchableOpacity>
      </View>
      {hasSyncError ? (
        <Text style={styles.syncWarning}>
          Cloud sync is unavailable. Changes are saved on this device and will sync when reconnected.
        </Text>
      ) : null}
      {signOutError ? <Text style={styles.signOutError}>{signOutError}</Text> : null}
      <OnboardingModal
        visible={showOnboarding}
        onComplete={() => setShowOnboarding(false)}
      />
      <NavigationContainer>
        <Stack.Navigator
          screenOptions={{
            headerShown: true,
            headerStyle: { backgroundColor: '#4F46E5' },
            headerTintColor: '#fff',
          }}
          initialRouteName="Main"
        >
          <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
          <Stack.Screen
            name="AddProduct"
            component={AddProductScreen}
            options={{ title: 'Add Product' }}
          />
          <Stack.Screen
            name="ManualAddProduct"
            component={ManualAddProductScreen}
            options={{ title: 'Add Product Manually' }}
          />
          <Stack.Screen
            name="ShelfPhoto"
            component={ShelfPhotoScreen}
            options={{ title: 'Add Products' }}
          />
          <Stack.Screen
            name="ShelfAnalysis"
            component={ShelfAnalysisScreen}
            options={{ title: 'AI Analysis' }}
          />
          <Stack.Screen
            name="Suggestions"
            component={SuggestionsScreen}
            options={{ title: 'Product Suggestions' }}
          />
          <Stack.Screen
            name="RestockHistory"
            component={RestockHistoryScreen}
            options={{ title: 'Restock History' }}
          />
          <Stack.Screen
            name="AlertDetails"
            component={AlertDetailsScreen}
            options={{ title: 'Alert Details' }}
          />
          <Stack.Screen
            name="AllTransactions"
            component={AllTransactionsScreen}
            options={{ title: 'All Transactions' }}
          />
          <Stack.Screen
            name="DetectorSettings"
            component={DetectorSettingsScreen}
            options={{ title: 'Auto-Listen Settings' }}
          />
          <Stack.Screen
            name="DetectorQA"
            component={DetectorQAScreen}
            options={{ title: 'Detector QA' }}
          />
        </Stack.Navigator>
        <MicIndicator />
      </NavigationContainer>
    </View>
  );
}

export default function RootNavigator() {
  const [session, setSession] = useState<Session | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setIsAuthLoading(false);
      return;
    }

    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession);
        setAuthError('');
      }
    });

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setAuthError(error.message);
        } else {
          setSession(data.session);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setAuthError(error instanceof Error ? error.message : 'Could not restore your session.');
        }
      })
      .finally(() => {
        if (active) setIsAuthLoading(false);
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  if (isAuthLoading) return <SplashScreen />;
  if (!isSupabaseConfigured) return <AuthScreen />;
  if (authError) {
    return (
      <View style={styles.errorScreen}>
        <Text style={styles.errorTitle}>Could not restore your session</Text>
        <Text style={styles.errorMessage}>{authError}</Text>
        <TouchableOpacity
          style={styles.retryButton}
          onPress={() => {
            setAuthError('');
            setIsAuthLoading(true);
            void supabase?.auth
              .getSession()
              .then(({ data, error }) => {
                if (error) setAuthError(error.message);
                else setSession(data.session);
              })
              .catch((error: unknown) => {
                setAuthError(
                  error instanceof Error ? error.message : 'Could not restore your session.'
                );
              })
              .finally(() => setIsAuthLoading(false));
          }}
        >
          <Text style={styles.retryButtonText}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }
  if (!session) return <AuthScreen />;

  return <AuthenticatedApp key={session.user.id} session={session} />;
}

const styles = StyleSheet.create({
  appContainer: {
    flex: 1,
  },
  splash: {
    flex: 1,
    minHeight: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  splashText: {
    fontSize: 24,
    fontWeight: 'bold',
    marginTop: 16,
    color: '#1F2937',
  },
  splashLoader: {
    marginTop: 20,
  },
  accountBar: {
    minHeight: 44,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  accountEmail: {
    maxWidth: '75%',
    color: '#4B5563',
    fontSize: 13,
  },
  signOutButton: {
    paddingVertical: 8,
  },
  signOutText: {
    color: '#4F46E5',
    fontWeight: '600',
  },
  signOutError: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    color: '#B91C1C',
    backgroundColor: '#FEF2F2',
  },
  syncWarning: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    color: '#92400E',
    backgroundColor: '#FFFBEB',
    fontSize: 13,
  },
  errorScreen: {
    flex: 1,
    minHeight: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#fff',
  },
  errorTitle: {
    color: '#111827',
    fontSize: 22,
    fontWeight: '700',
  },
  errorMessage: {
    color: '#6B7280',
    fontSize: 15,
    textAlign: 'center',
    marginTop: 12,
    maxWidth: 520,
  },
  retryButton: {
    marginTop: 20,
    borderRadius: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: '#4F46E5',
  },
  retryButtonText: {
    color: '#fff',
    fontWeight: '700',
  },
});
