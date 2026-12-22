import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { SpatialSplitDock } from '@/components/SpatialSplitDock';
import { TabletSidebar } from '@/components/TabletSidebar';
import { usePrismStore } from '@/store/usePrismStore';
import { useTabletLayout } from '@/utils/responsive';

export default function TabsLayout() {
  const isHydrated = usePrismStore((s) => s.isHydrated);
  const profilesCount = usePrismStore((s) => s.profiles.length);
  const { isTablet } = useTabletLayout();

  if (isHydrated && profilesCount === 0) {
    return <Redirect href="/onboarding" />;
  }

  return (
    <View style={[styles.root, isTablet && styles.rootTablet]}>
      {isTablet ? <TabletSidebar /> : null}
      <View style={styles.contentWrap}>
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
      </View>
      {!isTablet ? <SpatialSplitDock /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  rootTablet: { flexDirection: 'row' },
  contentWrap: { flex: 1, backgroundColor: '#000000' },
});
