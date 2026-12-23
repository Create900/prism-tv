import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePrismStore } from '@/store/usePrismStore';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismIcon } from '@/components/PrismIcon';
import { syncNativeBackgroundDownloads } from '@/services/downloadManager';
import { syncDefaultOrientation } from '@/utils/responsive';

function DeltaSyncToast() {
  const insets = useSafeAreaInsets();
  const notice = usePrismStore((s) => s.deltaSyncNotice);
  const setNotice = usePrismStore((s) => s.setDeltaSyncNotice);

  if (!notice) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[toastStyles.wrap, { top: Math.max(insets.top + 8, 16) }]}
    >
      <Pressable onPress={() => setNotice(null)}>
        <LiquidGlassSurface style={toastStyles.pill} tintColor="rgba(20, 20, 24, 0.85)" interactive>
          <PrismIcon name="sparkles" size={14} color="#D4AF7A" />
          <Text style={toastStyles.text}>{notice}</Text>
        </LiquidGlassSurface>
      </Pressable>
    </View>
  );
}

const toastStyles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 999,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  text: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
});

export default function RootLayout() {
  const isHydrated = usePrismStore((s) => s.isHydrated);
  const hydrate = usePrismStore((s) => s.hydrate);
  const hydrationError = usePrismStore((s) => s.hydrationError);
  const profilesCount = usePrismStore((s) => s.profiles.length);
  const activeProfileId = usePrismStore((s) => s.activeProfileId);
  const triggerBackgroundDeltaSync = usePrismStore((s) => s.triggerBackgroundDeltaSync);
  const uiAnimationMode = usePrismStore((s) => s.uiAnimationMode);
  const noAnim = uiAnimationMode === 'off';
  const lastDeltaProfileRef = useRef<string | null>(null);

  useEffect(() => {
    syncDefaultOrientation();
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        syncNativeBackgroundDownloads((id, progress, status, extra) =>
          usePrismStore.getState().updateDownloadProgress(id, progress, status, extra)
        ).catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!isHydrated || !activeProfileId || lastDeltaProfileRef.current === activeProfileId) return;
    const timer = setTimeout(() => {
      lastDeltaProfileRef.current = activeProfileId;
      triggerBackgroundDeltaSync().catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [isHydrated, activeProfileId, triggerBackgroundDeltaSync]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000000' }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        {!isHydrated ? (
          <View
            style={{
              flex: 1,
              backgroundColor: '#000000',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ActivityIndicator color="#FFFFFF" size="large" />
          </View>
        ) : hydrationError && profilesCount === 0 ? (
          <View
            style={{
              flex: 1,
              backgroundColor: '#000000',
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 32,
              gap: 14,
            }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '700', textAlign: 'center' }}>
              Veritabanı yüklenemedi
            </Text>
            <Text style={{ color: 'rgba(255,255,255,0.65)', fontSize: 13, textAlign: 'center' }}>
              {hydrationError}
            </Text>
            <Pressable
              onPress={() => hydrate()}
              style={{
                paddingHorizontal: 20,
                paddingVertical: 11,
                borderRadius: 999,
                backgroundColor: '#FFFFFF',
              }}
            >
              <Text style={{ color: '#000000', fontSize: 14, fontWeight: '600' }}>Tekrar Dene</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: '#000000' },
                animation: noAnim ? 'none' : 'default',
              }}
            >
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="onboarding" options={{ animation: noAnim ? 'none' : 'fade' }} />
              <Stack.Screen
                name="player"
                options={{
                  presentation: 'fullScreenModal',
                  animation: noAnim ? 'none' : 'slide_from_bottom',
                }}
              />
              <Stack.Screen
                name="multiview"
                options={{
                  presentation: 'fullScreenModal',
                  animation: noAnim ? 'none' : 'fade',
                }}
              />
              <Stack.Screen
                name="detail"
                options={{
                  presentation: 'modal',
                  animation: noAnim ? 'none' : 'slide_from_bottom',
                }}
              />
              <Stack.Screen
                name="settings"
                options={{
                  presentation: 'modal',
                  animation: noAnim ? 'none' : 'slide_from_bottom',
                }}
              />
            </Stack>
            <DeltaSyncToast />
          </>
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
