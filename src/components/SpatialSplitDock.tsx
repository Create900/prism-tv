import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { usePrismStore } from '@/store/usePrismStore';

const TABS = [
  { href: '/' as const, label: 'Canlı', icon: 'tv-outline' as const, activeIcon: 'tv' as const },
  { href: '/movies' as const, label: 'Sinema', icon: 'film-outline' as const, activeIcon: 'film' as const },
  { href: '/series' as const, label: 'Diziler', icon: 'albums-outline' as const, activeIcon: 'albums' as const },
  { href: '/downloads' as const, label: 'Arşiv', icon: 'arrow-down-circle-outline' as const, activeIcon: 'arrow-down-circle' as const },
];

export function SpatialSplitDock() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const nowPlaying = usePrismStore((s) => s.nowPlaying);
  const activeEngine = usePrismStore((s) => s.activeEngine);
  const isPlaying = usePrismStore((s) => s.isPlaying);
  const setIsPlaying = usePrismStore((s) => s.setIsPlaying);
  const setNowPlaying = usePrismStore((s) => s.setNowPlaying);

  const bottomOffset = Math.max(insets.bottom, 12);

  return (
    <View style={[styles.dockHost, { bottom: bottomOffset }]} pointerEvents="box-none">
      {/* Persistent Now-Playing Media Accessory */}
      {nowPlaying ? (
        <LiquidGlassSurface style={styles.miniAccessory} interactive>
          <View style={styles.miniRow}>
            <Pressable
              style={styles.miniMain}
              onPress={() => router.push('/player')}
              accessibilityLabel={`${nowPlaying.name} oynatıcısını tam ekran aç`}
            >
              <Image
                source={{ uri: nowPlaying.backdropUrl || nowPlaying.logoUrl }}
                style={styles.miniThumb}
                contentFit="cover"
              />
              <View style={styles.miniMeta}>
                <Text style={styles.miniTitle} numberOfLines={1}>
                  {nowPlaying.name}
                </Text>
                <Text style={styles.miniSub} numberOfLines={1}>
                  {activeEngine} · {nowPlaying.epgNow || nowPlaying.genre || '4K HDR'}
                </Text>
              </View>
            </Pressable>
            <Pressable
              style={styles.miniIconBtn}
              onPress={() => setIsPlaying(!isPlaying)}
              accessibilityLabel={isPlaying ? 'Duraklat' : 'Oynat'}
            >
              <Ionicons name={isPlaying ? 'pause' : 'play'} size={18} color="#FFFFFF" />
            </Pressable>
            <Pressable
              style={styles.miniIconBtn}
              onPress={() => setNowPlaying(null)}
              accessibilityLabel="Mini oynatıcıyı kapat"
            >
              <Ionicons name="close" size={18} color="rgba(255,255,255,0.75)" />
            </Pressable>
          </View>
        </LiquidGlassSurface>
      ) : null}

      {/* WWDC25 Signature Split Liquid Glass Capsule + Detached Search Orb */}
      <View style={styles.splitRow}>
        <LiquidGlassSurface style={styles.mainCapsule} interactive>
          <View style={styles.tabsGrid}>
            {TABS.map((t) => {
              const active =
                t.href === '/' ? pathname === '/' || pathname === '/index' : pathname === t.href;
              return (
                <Pressable
                  key={t.href}
                  style={[styles.tabBtn, active && styles.tabBtnActive]}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    router.replace(t.href);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={t.label}
                >
                  <Ionicons
                    name={active ? t.activeIcon : t.icon}
                    size={20}
                    color={active ? '#FFFFFF' : 'rgba(255,255,255,0.62)'}
                  />
                  <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </LiquidGlassSurface>

        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            router.push('/search');
          }}
          accessibilityLabel="Hızlı Arama"
        >
          <LiquidGlassSurface style={styles.searchOrb} interactive>
            <View style={styles.orbInner}>
              <Ionicons name="search" size={22} color="#FFFFFF" />
            </View>
          </LiquidGlassSurface>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dockHost: {
    position: 'absolute',
    left: 14,
    right: 14,
    gap: 10,
    zIndex: 40,
  },
  miniAccessory: {
    height: 56,
    borderRadius: 20,
    justifyContent: 'center',
  },
  miniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 6,
  },
  miniMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  miniThumb: {
    width: 60,
    height: 40,
    borderRadius: 11,
    backgroundColor: '#111218',
  },
  miniMeta: {
    flex: 1,
  },
  miniTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  miniSub: {
    color: 'rgba(255,255,255,0.68)',
    fontSize: 11,
    marginTop: 1,
  },
  miniIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  mainCapsule: {
    flex: 1,
    height: 60,
    borderRadius: 30,
  },
  tabsGrid: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 5,
    gap: 2,
  },
  tabBtn: {
    flex: 1,
    height: '100%',
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabBtnActive: {
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  tabLabel: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 10,
    fontWeight: '600',
  },
  tabLabelActive: {
    color: '#FFFFFF',
  },
  searchOrb: {
    width: 60,
    height: 60,
    borderRadius: 30,
  },
  orbInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
