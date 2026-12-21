import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Haptics from 'expo-haptics';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { usePrismStore } from '@/store/usePrismStore';
import { StreamItem } from '@/types/iptv';

export default function LiveTabScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [selectedCat, setSelectedCat] = useState('all');

  const categories = usePrismStore((s) => s.categories);
  const streams = usePrismStore((s) => s.streams);
  const unlockedIds = usePrismStore((s) => s.unlockedCategoryIds);
  const unlockCategory = usePrismStore((s) => s.unlockCategory);
  const setNowPlaying = usePrismStore((s) => s.setNowPlaying);

  const liveCats = useMemo(
    () => categories.filter((c) => c.kind === 'live' && !c.isHidden),
    [categories]
  );

  const activeCat = liveCats.find((c) => c.id === selectedCat) || liveCats[0];
  const isLocked = Boolean(activeCat?.isLocked && !unlockedIds[activeCat.id]);

  const liveChannels = useMemo(() => {
    const allLive = streams.filter((s) => s.kind === 'live');
    return allLive.filter((ch) => {
      const cat = categories.find((c) => c.id === ch.categoryId);
      if (cat?.isHidden) return false;
      if (selectedCat === 'all') {
        if (cat?.isLocked && !unlockedIds[cat.id]) return false;
        return true;
      }
      return ch.categoryId === selectedCat;
    });
  }, [streams, categories, selectedCat, unlockedIds]);

  const hero = liveChannels[0] || streams.find((s) => s.kind === 'live');

  const handlePlay = (item: StreamItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setNowPlaying(item);
    router.push('/player');
  };

  const handleUnlock = async (catId: string) => {
    try {
      const hasHw = await LocalAuthentication.hasHardwareAsync();
      if (!hasHw) {
        unlockCategory(catId);
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Kilitli IPTV kategorisini aç',
        cancelLabel: 'Vazgeç',
      });
      if (res.success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        unlockCategory(catId);
      }
    } catch {
      Alert.alert('Face ID Hatası', 'Doğrulama tamamlanamadı.');
    }
  };

  return (
    <View style={styles.root}>
      <SpatialBackdrop />
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: insets.top + 8, paddingBottom: 170 + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Spatial Aurora Floating Header */}
        <View style={styles.header}>
          <LiquidGlassSurface style={styles.brandPill}>
            <View style={styles.brandInner}>
              <LinearGradient
                colors={['#FFFFFF', '#93C5FD', '#FB7185']}
                style={styles.brandGem}
              />
              <Text style={styles.brandText}>Prism Spatial</Text>
            </View>
          </LiquidGlassSurface>

          <View style={styles.headerActions}>
            <Pressable
              onPress={() => router.push('/multiview')}
              accessibilityLabel="2x2 Multiview Aç"
            >
              <LiquidGlassSurface style={styles.circleBtn} interactive>
                <Ionicons name="grid-outline" size={18} color="#FFFFFF" />
              </LiquidGlassSurface>
            </Pressable>
            <Pressable
              onPress={() => router.push('/settings')}
              accessibilityLabel="Ayarlar"
            >
              <LiquidGlassSurface style={styles.circleBtn} interactive>
                <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
              </LiquidGlassSurface>
            </Pressable>
          </View>
        </View>

        {/* visionOS Floating Window Hero */}
        {hero ? (
          <View style={styles.heroWindow}>
            <Image
              source={{ uri: hero.snapshotUri || hero.backdropUrl || hero.logoUrl }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />
            <LinearGradient
              colors={['rgba(0,0,0,0.32)', 'transparent', 'rgba(0,0,0,0.58)']}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.heroTopBadges}>
              <View style={styles.liveBadge}>
                <View style={styles.liveDot} />
                <Text style={styles.liveBadgeText}>CANLI</Text>
              </View>
              <View style={styles.specBadge}>
                <Text style={styles.specBadgeText}>
                  {(hero.specs || ['4K HDR', '50 FPS']).join(' · ')}
                </Text>
              </View>
            </View>

            <LiquidGlassSurface style={styles.heroGlassFooter}>
              <View style={styles.heroFooterRow}>
                <View style={styles.heroMeta}>
                  <Text style={styles.heroEyebrow} numberOfLines={1}>
                    {hero.name} · {hero.engineHint || 'AVPlayer'}
                  </Text>
                  <Text style={styles.heroTitle} numberOfLines={1}>
                    {hero.epgNow || hero.name}
                  </Text>
                </View>
                <Pressable
                  style={styles.heroPlayOrb}
                  onPress={() => handlePlay(hero)}
                  accessibilityLabel="Canlı yayını başlat"
                >
                  <Ionicons name="play" size={19} color="#000000" style={{ marginLeft: 2 }} />
                </Pressable>
              </View>
            </LiquidGlassSurface>
          </View>
        ) : null}

        {/* Category Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRail}
        >
          {liveCats.map((cat) => {
            const active = selectedCat === cat.id;
            const locked = cat.isLocked && !unlockedIds[cat.id];
            return (
              <Pressable
                key={cat.id}
                onPress={() => setSelectedCat(cat.id)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                {locked ? (
                  <Ionicons
                    name="lock-closed"
                    size={12}
                    color={active ? '#000000' : '#FFFFFF'}
                  />
                ) : null}
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {cat.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {isLocked && activeCat ? (
          <LiquidGlassSurface style={styles.lockedCard}>
            <Ionicons name="scan-outline" size={34} color="#FFFFFF" />
            <Text style={styles.lockedTitle}>{activeCat.name} Kilitli</Text>
            <Text style={styles.lockedDesc}>
              Bu kategori Face ID koruması altındadır. Açmak için doğrulayın.
            </Text>
            <Pressable
              style={styles.unlockBtn}
              onPress={() => handleUnlock(activeCat.id)}
            >
              <Text style={styles.unlockBtnText}>Face ID ile Aç</Text>
            </Pressable>
          </LiquidGlassSurface>
        ) : (
          <>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>Canlı Görsel Mozaik</Text>
              <Text style={styles.sectionMeta}>{liveChannels.length} Akış</Text>
            </View>

            <View style={styles.mosaicList}>
              {liveChannels.map((ch) => (
                <Pressable
                  key={ch.id}
                  style={styles.streamCard}
                  onPress={() => handlePlay(ch)}
                >
                  {/* Smart Fallback: Last snapshot > Backdrop > Logo-color ambient gradient */}
                  {ch.snapshotUri || ch.backdropUrl ? (
                    <Image
                      source={{ uri: ch.snapshotUri || ch.backdropUrl }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                    />
                  ) : (
                    <LinearGradient
                      colors={[ch.accentColor || '#1D4ED8', '#0C0E16']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                  )}
                  <LinearGradient
                    colors={['rgba(0,0,0,0.34)', 'transparent', 'rgba(0,0,0,0.62)']}
                    style={StyleSheet.absoluteFill}
                  />

                  <View style={styles.cardTopRow}>
                    <LiquidGlassSurface style={styles.channelPill}>
                      <View style={styles.channelPillInner}>
                        <View
                          style={[
                            styles.accentDot,
                            { backgroundColor: ch.accentColor || '#FB7185' },
                          ]}
                        />
                        <Text style={styles.channelPillText}>{ch.name}</Text>
                      </View>
                    </LiquidGlassSurface>
                    <View style={styles.specBadge}>
                      <Text style={styles.specBadgeText}>
                        {ch.engineHint || 'AVPlayer'}
                      </Text>
                    </View>
                  </View>

                  <LiquidGlassSurface style={styles.cardBottomGlass}>
                    <View style={styles.cardBottomInner}>
                      <Text style={styles.cardEpg} numberOfLines={1}>
                        {ch.epgNow || 'Canlı Yayın Akışı'}
                      </Text>
                      <View style={styles.epgTrack}>
                        <View
                          style={[
                            styles.epgFill,
                            { width: `${Math.round((ch.epgProgress || 0.5) * 100)}%` },
                          ]}
                        />
                      </View>
                    </View>
                  </LiquidGlassSurface>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#08090F' },
  scrollContent: { paddingHorizontal: 14 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  brandPill: { height: 38, borderRadius: 19, justifyContent: 'center' },
  brandInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  brandGem: { width: 20, height: 20, borderRadius: 10 },
  brandText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800', letterSpacing: -0.3 },
  headerActions: { flexDirection: 'row', gap: 8 },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroWindow: {
    height: 290,
    borderRadius: 28,
    overflow: 'hidden',
    marginBottom: 14,
    justifyContent: 'space-between',
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  heroTopBadges: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E11D48',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  liveDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#FFFFFF' },
  liveBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  specBadge: {
    backgroundColor: 'rgba(12,14,22,0.62)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  specBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  heroGlassFooter: { borderRadius: 22 },
  heroFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  heroMeta: { flex: 1 },
  heroEyebrow: { color: 'rgba(255,255,255,0.82)', fontSize: 11, fontWeight: '700' },
  heroTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', marginTop: 2 },
  heroPlayOrb: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRail: { gap: 8, paddingBottom: 14 },
  filterPill: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterPillActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  filterText: { color: 'rgba(255,255,255,0.78)', fontSize: 13, fontWeight: '600' },
  filterTextActive: { color: '#000000' },
  lockedCard: {
    borderRadius: 24,
    padding: 26,
    alignItems: 'center',
    gap: 10,
    marginTop: 6,
  },
  lockedTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  lockedDesc: { color: 'rgba(255,255,255,0.72)', fontSize: 13, textAlign: 'center' },
  unlockBtn: {
    marginTop: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 22,
  },
  unlockBtnText: { color: '#000000', fontSize: 14, fontWeight: '700' },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 10,
  },
  sectionTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  sectionMeta: { color: 'rgba(255,255,255,0.52)', fontSize: 12, fontWeight: '600' },
  mosaicList: { gap: 12 },
  streamCard: {
    height: 162,
    borderRadius: 24,
    overflow: 'hidden',
    padding: 10,
    justifyContent: 'space-between',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  channelPill: { borderRadius: 14 },
  channelPillInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    gap: 6,
  },
  accentDot: { width: 7, height: 7, borderRadius: 4 },
  channelPillText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '700' },
  cardBottomGlass: { borderRadius: 16 },
  cardBottomInner: { paddingHorizontal: 12, paddingVertical: 9, gap: 5 },
  cardEpg: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  epgTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
  },
  epgFill: { height: '100%', backgroundColor: '#FFFFFF', borderRadius: 2 },
});
