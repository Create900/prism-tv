import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { Icon, Label, NativeTabs } from 'expo-router/unstable-native-tabs';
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

  if (Platform.OS === 'ios' && !isTablet) {
    return (
      <NativeTabs tintColor="#FFFFFF" minimizeBehavior="onScrollDown">
        <NativeTabs.Trigger name="index">
          <Icon sf={{ default: 'tv', selected: 'tv.fill' }} />
          <Label>Canlı</Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="movies">
          <Icon sf={{ default: 'film', selected: 'film.fill' }} />
          <Label>Filmler</Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="series">
          <Icon sf={{ default: 'square.stack.3d.up', selected: 'square.stack.3d.up.fill' }} />
          <Label>Diziler</Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="downloads">
          <Icon sf={{ default: 'arrow.down.circle', selected: 'arrow.down.circle.fill' }} />
          <Label>Arşiv</Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="search" role="search">
          <Icon sf={{ default: 'magnifyingglass', selected: 'magnifyingglass' }} />
          <Label>Ara</Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    );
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
          <Tabs.Screen name="search" />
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
