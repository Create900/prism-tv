import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { PrismIcon, PrismSymbolName } from './PrismIcon';
import { PrismPressable } from './PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { PRISM_COLORS } from '@/theme/prismTheme';

interface SidebarTab {
  href: '/' | '/movies' | '/series' | '/downloads' | '/settings';
  label: string;
  icon: PrismSymbolName;
  activeIcon: PrismSymbolName;
}

const TABS: SidebarTab[] = [
  { href: '/', label: 'Canlı TV', icon: 'tv', activeIcon: 'tv.fill' },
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

export function TabletSidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const nowPlaying = usePrismStore((s) => s.nowPlaying);
  const activeEngine = usePrismStore((s) => s.activeEngine);
  const isPlaying = usePrismStore((s) => s.isPlaying);
  const setIsPlaying = usePrismStore((s) => s.setIsPlaying);
  const setNowPlaying = usePrismStore((s) => s.setNowPlaying);

  return (
    <View
      style={[
        styles.sidebar,
        {
          paddingTop: Math.max(insets.top + 16, 24),
          paddingBottom: Math.max(insets.bottom + 16, 20),
          paddingLeft: Math.max(insets.left + 12, 16),
        },
      ]}
    >
      <View style={styles.topSection}>
        <View style={styles.brandRow}>
          <View style={styles.brandDot} />
          <Text style={styles.brandTitle}>PrismTV</Text>
        </View>

        <PrismPressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            router.push('/search');
          }}
          accessibilityLabel="Evrensel Arama"
        >
          <LiquidGlassSurface style={styles.searchPill} tintColor="rgba(255, 255, 255, 0.08)" interactive>
            <PrismIcon name="magnifyingglass" size={16} color={PRISM_COLORS.textSecondary} />
            <Text style={styles.searchText}>Ara...</Text>
          </LiquidGlassSurface>
        </PrismPressable>

        <View style={styles.navList}>
          {TABS.map((t) => {
            const active =
              t.href === '/'
                ? pathname === '/' || pathname === '/index'
                : pathname === t.href || pathname.endsWith(t.href);
            const color = active ? '#FFFFFF' : '#8E8E93';
            return (
              <PrismPressable
                key={t.href}
                style={[styles.navItem, active && styles.navItemActive]}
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
                  style={[styles.navLabel, { color, fontWeight: active ? '600' : '500' }]}
                  numberOfLines={1}
                >
                  {t.label}
                </Text>
              </PrismPressable>
            );
          })}
        </View>
      </View>

      {nowPlaying ? (
        <LiquidGlassSurface style={styles.miniCard} tintColor="rgba(22, 22, 24, 0.85)" interactive>
          <PrismPressable
            style={styles.miniHeader}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              router.push('/player');
            }}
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
                {activeEngine}
              </Text>
            </View>
          </PrismPressable>

          <View style={styles.miniActions}>
            <PrismPressable
              style={styles.miniControlBtn}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setIsPlaying(!isPlaying);
              }}
              accessibilityLabel={isPlaying ? 'Duraklat' : 'Oynat'}
            >
              <PrismIcon name={isPlaying ? 'pause.fill' : 'play.fill'} size={13} color="#000000" />
            </PrismPressable>
            <PrismPressable
              style={styles.miniCloseBtn}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setNowPlaying(null);
              }}
              accessibilityLabel="Mini oynatıcıyı kapat"
            >
              <PrismIcon name="xmark" size={13} color={PRISM_COLORS.textSecondary} />
            </PrismPressable>
          </View>
        </LiquidGlassSurface>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    width: 228,
    backgroundColor: '#07080D',
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: 'rgba(255, 255, 255, 0.12)',
    paddingRight: 14,
    justifyContent: 'space-between',
  },
  topSection: {
    gap: 18,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
  },
  brandDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
  },
  brandTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  searchText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
  navList: {
    gap: 6,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 0.5,
    borderColor: 'transparent',
  },
  navItemActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  navLabel: {
    fontSize: 15,
    letterSpacing: -0.1,
  },
  miniCard: {
    borderRadius: 16,
    padding: 10,
    gap: 10,
  },
  miniHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  miniThumb: {
    width: 36,
    height: 36,
    borderRadius: 10,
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
  miniActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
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
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
