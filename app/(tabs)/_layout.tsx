import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { SpatialSplitDock } from '@/components/SpatialSplitDock';
import { usePrismStore } from '@/store/usePrismStore';

export default function TabsLayout() {
  const isHydrated = usePrismStore((s) => s.isHydrated);
  const profilesCount = usePrismStore((s) => s.profiles.length);

  if (isHydrated && profilesCount === 0) {
    return <Redirect href="/onboarding" />;
  }

  return (
    <View style={styles.root}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: { display: 'none' },
          sceneStyle: { backgroundColor: '#000000' },
        }}
      >
        <Tabs.Screen name="index" />
        <Tabs.Screen name="movies" />
        <Tabs.Screen name="series" />
        <Tabs.Screen name="downloads" />
        <Tabs.Screen name="settings" />
      </Tabs>
      <SpatialSplitDock />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
});
