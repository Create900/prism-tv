import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { LiquidGlassContainer, LiquidGlassSurface } from './LiquidGlassSurface';
import { PrismPressable } from './PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { PRISM_COLORS, PRISM_SPECTRUM_GRADIENT } from '@/theme/prismTheme';

const TABS = [
  { href: '/' as const, label: 'Canlı', icon: 'tv-outline' as const, activeIcon: 'tv' as const },
  { href: '/movies' as const, label: 'Filmler', icon: 'film-outline' as const, activeIcon: 'film' as const },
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

  const bottomOffset = Math.max(insets.bottom, 10);

  return (
    <View style={[styles.dockHost, { bottom: bottomOffset }]} pointerEvents="box-none">
      {nowPlaying ? (
        <LiquidGlassSurface style={styles.miniAccessory} interactive>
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
                  <Ionicons name="tv" size={16} color={PRISM_COLORS.textPrimary} />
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
              style={styles.miniIconBtn}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setIsPlaying(!isPlaying);
              }}
              accessibilityLabel={isPlaying ? 'Duraklat' : 'Oynat'}
            >
              <Ionicons name={isPlaying ? 'pause' : 'play'} size={18} color="#FFFFFF" />
            </PrismPressable>
            <PrismPressable
              style={styles.miniIconBtn}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setNowPlaying(null);
              }}
              accessibilityLabel="Mini oynatıcıyı kapat"
            >
              <Ionicons name="close" size={18} color="rgba(255,255,255,0.82)" />
            </PrismPressable>
          </View>
          <LinearGradient
            colors={[...PRISM_SPECTRUM_GRADIENT]}
            locations={[0, 0.35, 0.68, 1]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.miniSpectrumLine}
            pointerEvents="none"
          />
        </LiquidGlassSurface>
      ) : null}

      <LiquidGlassContainer spacing={10} style={styles.splitRow}>
        <LiquidGlassSurface style={styles.mainCapsule} interactive>
          <View style={styles.tabsGrid}>
            {TABS.map((t) => {
              const active =
                t.href === '/' ? pathname === '/' || pathname === '/index' : pathname === t.href;
              return (
                <PrismPressable
                  key={t.href}
                  style={[styles.tabBtn, active && styles.tabBtnActive]}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    router.navigate(t.href);
                  }}
                >
                  <Ionicons
                    name={active ? t.activeIcon : t.icon}
                    size={20}
                    color={active ? PRISM_COLORS.iconActive : PRISM_COLORS.iconInactive}
                  />
                  <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{t.label}</Text>
                  {active ? (
                    <LinearGradient
                      colors={[...PRISM_SPECTRUM_GRADIENT]}
                      locations={[0, 0.34, 0.68, 1]}
                      start={{ x: 0, y: 0.5 }}
                      end={{ x: 1, y: 0.5 }}
                      style={styles.activeSpectrumBeam}
                    />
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
            <View style={styles.orbInner}>
              <Ionicons name="search" size={22} color="#FFFFFF" />
            </View>
          </LiquidGlassSurface>
        </PrismPressable>
      </LiquidGlassContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  dockHost: { position: 'absolute', left: 14, right: 14, gap: 10, zIndex: 40 },
  miniAccessory: { height: 58, borderRadius: 20, justifyContent: 'center' },
  miniRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 6 },
  miniMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  miniThumb: {
    width: 54,
    height: 38,
    borderRadius: 10,
    backgroundColor: PRISM_COLORS.prismSurface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PRISM_COLORS.crystalBorder,
  },
  miniThumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  miniMeta: { flex: 1 },
  miniTitle: { color: PRISM_COLORS.textPrimary, fontSize: 13, fontWeight: '700' },
  miniSub: { color: PRISM_COLORS.textSecondary, fontSize: 11, marginTop: 1 },
  miniIconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  miniSpectrumLine: {
    position: 'absolute',
    left: 18,
    right: 18,
    bottom: 0,
    height: 1.5,
    opacity: 0.72,
    borderRadius: 1,
  },
  splitRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mainCapsule: { flex: 1, height: 62, borderRadius: 31 },
  tabsGrid: { flex: 1, flexDirection: 'row', alignItems: 'center', padding: 5, gap: 3 },
  tabBtn: {
    flex: 1,
    height: '100%',
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    overflow: 'hidden',
  },
  tabBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  tabLabel: { color: PRISM_COLORS.iconInactive, fontSize: 10, fontWeight: '600' },
  tabLabelActive: { color: PRISM_COLORS.textPrimary, fontWeight: '700' },
  activeSpectrumBeam: {
    position: 'absolute',
    bottom: 3,
    width: 24,
    height: 2.2,
    borderRadius: 2,
  },
  searchOrb: { width: 62, height: 62, borderRadius: 31 },
  orbInner: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
