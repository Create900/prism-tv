import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { LiquidGlassContainer, LiquidGlassSurface } from './LiquidGlassSurface';
import { PrismIcon, PrismSymbolName } from './PrismIcon';
import { PrismPressable } from './PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { PRISM_COLORS } from '@/theme/prismTheme';

interface DockTab {
  href: '/' | '/movies' | '/series' | '/downloads' | '/settings';
  label: string;
  icon: PrismSymbolName;
  activeIcon: PrismSymbolName;
}

const TABS: DockTab[] = [
  { href: '/', label: 'Canlı', icon: 'tv', activeIcon: 'tv.fill' },
  { href: '/movies', label: 'Filmler', icon: 'film', activeIcon: 'film.fill' },
  {
    href: '/series',
    label: 'Diziler',
    icon: 'square.stack.3d.up',
    activeIcon: 'square.stack.3d.up.fill',
  },
  {
    href: '/downloads',
    label: 'Arşiv',
    icon: 'arrow.down.circle',
    activeIcon: 'arrow.down.circle.fill',
  },
  {
    href: '/settings',
    label: 'Ayarlar',
    icon: 'gearshape',
    activeIcon: 'gearshape.fill',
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
      {nowPlaying ? (
        <LiquidGlassSurface
          style={styles.miniPlayer}
          tintColor="rgba(22, 22, 24, 0.78)"
          interactive
        >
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
                  <PrismIcon name="play.fill" size={14} color={PRISM_COLORS.textSecondary} />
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
              <PrismIcon name={isPlaying ? 'pause.fill' : 'play.fill'} size={14} color="#000000" />
            </PrismPressable>

            <PrismPressable
              style={styles.miniCloseBtn}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setNowPlaying(null);
              }}
              accessibilityLabel="Mini oynatıcıyı kapat"
            >
              <PrismIcon name="xmark" size={14} color={PRISM_COLORS.textSecondary} />
            </PrismPressable>
          </View>
        </LiquidGlassSurface>
      ) : null}

      <LiquidGlassContainer spacing={8} style={styles.splitRow}>
        <LiquidGlassSurface
          style={styles.tabBarCapsule}
          tintColor="rgba(22, 22, 24, 0.70)"
          interactive
        >
          <View style={styles.tabsRow}>
            {TABS.map((t) => {
              const active =
                t.href === '/'
                  ? pathname === '/' || pathname === '/index'
                  : pathname === t.href || pathname.endsWith(t.href);
              const color = active ? '#FFFFFF' : '#8E8E93';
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
                  <PrismIcon
                    name={active ? t.activeIcon : t.icon}
                    size={19}
                    color={color}
                    weight={active ? 'semibold' : 'regular'}
                  />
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
          accessibilityLabel="Evrensel Arama"
          style={styles.searchBtnWrap}
        >
          <LiquidGlassSurface
            style={styles.searchOrb}
            tintColor="rgba(22, 22, 24, 0.70)"
            interactive
          >
            <PrismIcon name="magnifyingglass" size={19} color="#FFFFFF" weight="semibold" />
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
    zIndex: 50,
    gap: 8,
  },
  miniPlayer: {
    borderRadius: 9999,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  miniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  miniMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  miniThumb: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#1C1C1E',
  },
  miniThumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniMeta: {
    flex: 1,
    minWidth: 0,
  },
  miniTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  miniSub: {
    color: '#8E8E93',
    fontSize: 11,
    marginTop: 1,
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
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  splitRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tabBarCapsule: {
    flex: 1,
    borderRadius: 9999,
    padding: 4,
  },
  searchBtnWrap: {
    flexShrink: 0,
  },
  searchOrb: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 9999,
    gap: 2,
    borderWidth: 0.5,
    borderColor: 'transparent',
  },
  tabItemActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  tabLabel: {
    fontSize: 11,
    letterSpacing: -0.1,
  },
});
