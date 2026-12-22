import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { LiquidGlassContainer, LiquidGlassSurface } from './LiquidGlassSurface';
import { PrismPressable } from './PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { PRISM_COLORS } from '@/theme/prismTheme';

const TABS = [
  { href: '/' as const, label: 'Canlı', icon: 'tv-outline' as const, activeIcon: 'tv' as const },
  { href: '/movies' as const, label: 'Filmler', icon: 'film-outline' as const, activeIcon: 'film' as const },
  { href: '/series' as const, label: 'Diziler', icon: 'albums-outline' as const, activeIcon: 'albums' as const },
  {
    href: '/downloads' as const,
    label: 'İndirilenler',
    icon: 'arrow-down-circle-outline' as const,
    activeIcon: 'arrow-down-circle' as const,
  },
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

  const bottomOffset = Math.max(insets.bottom, 10);

  return (
    <View style={[styles.dockHost, { bottom: bottomOffset }]} pointerEvents="box-none">
      {nowPlaying ? (
        <LiquidGlassSurface style={styles.miniPlayer} tintColor="rgba(22, 22, 24, 0.88)" interactive>
          <View style={styles.miniRow}>
            <PrismPressable
              style={styles.miniMain}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                router.push('/player');
              }}
              accessibilityLabel={`${nowPlaying.name} oynatıcısını aç`}
            >
              {nowPlaying.logoUrl || nowPlaying.backdropUrl ? (
                <Image
                  source={{ uri: nowPlaying.backdropUrl || nowPlaying.logoUrl }}
                  style={styles.miniThumb}
                  contentFit="cover"
                />
              ) : (
                <View style={[styles.miniThumb, styles.miniThumbPlaceholder]}>
                  <Ionicons name="play" size={14} color={PRISM_COLORS.textSecondary} />
                </View>
              )}
              <View style={styles.miniMeta}>
                <Text style={styles.miniTitle} numberOfLines={1}>
                  {nowPlaying.name}
                </Text>
                <Text style={styles.miniSub} numberOfLines={1}>
                  {activeEngine} · {nowPlaying.epgNow || nowPlaying.genre || 'Oynatılıyor'}
                </Text>
              </View>
            </PrismPressable>

            <PrismPressable
              style={styles.miniControlBtn}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setIsPlaying(!isPlaying);
              }}
              accessibilityLabel={isPlaying ? 'Duraklat' : 'Oynat'}
            >
              <Ionicons name={isPlaying ? 'pause' : 'play'} size={15} color="#000000" />
            </PrismPressable>

            <PrismPressable
              style={styles.miniCloseBtn}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setNowPlaying(null);
              }}
              accessibilityLabel="Mini oynatıcıyı kapat"
            >
              <Ionicons name="close" size={15} color={PRISM_COLORS.textSecondary} />
            </PrismPressable>
          </View>
        </LiquidGlassSurface>
      ) : null}

      <LiquidGlassContainer spacing={10} style={styles.splitRow}>
        <LiquidGlassSurface
          style={styles.tabBarCapsule}
          tintColor="rgba(22, 22, 24, 0.86)"
          interactive
        >
          <View style={styles.tabsRow}>
            {TABS.map((t) => {
              const active =
                t.href === '/' ? pathname === '/' || pathname === '/index' : pathname === t.href;
              const color = active ? '#FFFFFF' : 'rgba(255, 255, 255, 0.45)';
              return (
                <PrismPressable
                  key={t.href}
                  style={[styles.tabItem, active && styles.tabItemActive]}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    router.navigate(t.href);
                  }}
                  accessibilityLabel={t.label}
                  accessibilityState={{ selected: active }}
                >
                  <Ionicons name={active ? t.activeIcon : t.icon} size={20} color={color} />
                  <Text
                    style={[styles.tabLabel, { color, fontWeight: active ? '600' : '500' }]}
                    numberOfLines={1}
                  >
                    {t.label}
                  </Text>
                </PrismPressable>
              );
            })}
          </View>
        </LiquidGlassSurface>

        <PrismPressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            router.push('/search');
          }}
          accessibilityLabel="Ara"
          style={styles.searchBtnWrap}
        >
          <LiquidGlassSurface
            style={styles.searchOrb}
            tintColor="rgba(22, 22, 24, 0.86)"
            interactive
          >
            <View style={styles.searchOrbInner}>
              <Ionicons name="search" size={20} color="#FFFFFF" />
            </View>
          </LiquidGlassSurface>
        </PrismPressable>
      </LiquidGlassContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  dockHost: {
    position: 'absolute',
    left: 16,
    right: 16,
    gap: 8,
    zIndex: 40,
  },
  miniPlayer: {
    height: 54,
    borderRadius: 16,
    justifyContent: 'center',
  },
  miniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 10,
  },
  miniMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  miniThumb: {
    width: 42,
    height: 32,
    borderRadius: 8,
    backgroundColor: PRISM_COLORS.bentoElevated,
  },
  miniThumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniMeta: {
    flex: 1,
    gap: 2,
  },
  miniTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  miniSub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 11,
    fontWeight: '400',
  },
  miniControlBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  tabBarCapsule: {
    flex: 1,
    height: 54,
    borderRadius: 27,
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 44,
  },
  tabItem: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 2,
  },
  tabItemActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  tabLabel: {
    fontSize: 10,
    lineHeight: 12,
    letterSpacing: 0.1,
    textAlign: 'center',
  },
  searchBtnWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  searchOrb: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchOrbInner: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
