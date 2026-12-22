import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { usePrismStore } from '@/store/usePrismStore';

export default function RootLayout() {
  const isHydrated = usePrismStore((s) => s.isHydrated);
  const hydrate = usePrismStore((s) => s.hydrate);
  const uiAnimationMode = usePrismStore((s) => s.uiAnimationMode);
  const noAnim = uiAnimationMode === 'off';

  useEffect(() => {
    hydrate();
  }, [hydrate]);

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
        ) : (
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
              name="search"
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
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
