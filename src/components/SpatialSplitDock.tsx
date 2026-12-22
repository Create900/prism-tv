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

  const bottomOffset = Math.max(insets.bottom, 12);

  return (
    <View style={[styles.dockHost, { bottom: bottomOffset }]} pointerEvents="box-none">
      {/* Dynamic Mini-Player */}
      {nowPlaying ? (
        <LiquidGlassSurface style={styles.miniPlayer} interactive>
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
                  <Ionicons name="play" size={16} color={PRISM_COLORS.titanium} />
                </View>
              )}
              <View style={styles.miniMeta}>
                <View style={styles.miniTitleRow}>
                  <View style={styles.liveDot} />
                  <Text style={styles.miniTitle} numberOfLines={1}>
                    {nowPlaying.name}
                  </Text>
                </View>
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
              <Ionicons name={isPlaying ? 'pause' : 'play'} size={16} color="#000000" />
            </PrismPressable>

            <PrismPressable
              style={styles.miniCloseBtn}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setNowPlaying(null);
              }}
              accessibilityLabel="Mini oynatıcıyı kapat"
            >
              <Ionicons name="close" size={16} color={PRISM_COLORS.textSecondary} />
            </PrismPressable>
          </View>
          <View style={styles.miniTitaniumLine} pointerEvents="none" />
        </LiquidGlassSurface>
      ) : null}

      {/* Expanding Pill Dock + Floating Search Orb */}
      <LiquidGlassContainer spacing={10} style={styles.splitRow}>
        <LiquidGlassSurface style={styles.dockCapsule} interactive>
          <View style={styles.tabsRow}>
            {TABS.map((t) => {
              const active =
                t.href === '/' ? pathname === '/' || pathname === '/index' : pathname === t.href;
              return (
                <PrismPressable
                  key={t.href}
                  style={[styles.tabPill, active && styles.tabPillActive]}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    router.navigate(t.href);
                  }}
                  accessibilityLabel={t.label}
                >
                  <Ionicons
                    name={active ? t.activeIcon : t.icon}
                    size={19}
                    color={active ? '#000000' : PRISM_COLORS.iconInactive}
                  />
                  {active ? (
                    <Text style={styles.tabLabelActive} numberOfLines={1}>
                      {t.label}
                    </Text>
                  ) : null}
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
          accessibilityLabel="Hızlı Arama"
        >
          <LiquidGlassSurface style={styles.searchOrb} interactive>
            <View style={styles.searchOrbInner}>
              <Ionicons name="search" size={20} color={PRISM_COLORS.titanium} />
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
    left: 14,
    right: 14,
    gap: 10,
    zIndex: 40,
  },
  miniPlayer: {
    height: 60,
    borderRadius: 20,
    justifyContent: 'center',
    borderColor: PRISM_COLORS.titaniumBorder,
  },
  miniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 8,
  },
  miniMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  miniThumb: {
    width: 48,
    height: 36,
    borderRadius: 10,
    backgroundColor: PRISM_COLORS.bentoElevated,
  },
  miniThumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
  },
  miniMeta: {
    flex: 1,
    gap: 2,
  },
  miniTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PRISM_COLORS.titanium,
  },
  miniTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  miniSub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 11,
    fontWeight: '500',
  },
  miniControlBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: PRISM_COLORS.titanium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: PRISM_COLORS.bentoElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniTitaniumLine: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 0,
    height: 2,
    borderRadius: 1,
    backgroundColor: PRISM_COLORS.titanium,
    opacity: 0.85,
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dockCapsule: {
    flex: 1,
    height: 58,
    borderRadius: 29,
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  tabPill: {
    height: 44,
    minWidth: 48,
    paddingHorizontal: 14,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  tabPillActive: {
    flex: 1,
    backgroundColor: PRISM_COLORS.titanium,
    paddingHorizontal: 14,
  },
  tabLabelActive: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  searchOrb: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: PRISM_COLORS.titaniumBorder,
  },
  searchOrbInner: {
    width: 58,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
