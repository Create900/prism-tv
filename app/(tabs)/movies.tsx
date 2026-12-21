import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { usePrismStore } from '@/store/usePrismStore';

export default function MoviesTabScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const streams = usePrismStore((s) => s.streams);
  const setNowPlaying = usePrismStore((s) => s.setNowPlaying);

  const movies = streams.filter((s) => s.kind === 'movie');
  const hero = movies[0];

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
        <View style={styles.header}>
          <LiquidGlassSurface style={styles.brandPill}>
            <View style={styles.brandInner}>
              <LinearGradient
                colors={['#FFFFFF', '#93C5FD', '#FB7185']}
                style={styles.brandGem}
              />
              <Text style={styles.brandText}>Spatial Sinema</Text>
            </View>
          </LiquidGlassSurface>
          <Pressable onPress={() => router.push('/settings')}>
            <LiquidGlassSurface style={styles.circleBtn} interactive>
              <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
            </LiquidGlassSurface>
          </Pressable>
        </View>

        {hero ? (
          <View style={styles.heroWindow}>
            <Image
              source={{ uri: hero.backdropUrl || hero.logoUrl }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />
            <LinearGradient
              colors={['rgba(0,0,0,0.22)', 'transparent', 'rgba(0,0,0,0.62)']}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.badgeRow}>
              {(hero.specs || ['4K']).map((s) => (
                <View key={s} style={styles.specBadge}>
                  <Text style={styles.specBadgeText}>{s}</Text>
                </View>
              ))}
              {hero.rating ? (
                <View style={styles.specBadge}>
                  <Text style={styles.specBadgeText}>IMDb {hero.rating}</Text>
                </View>
              ) : null}
            </View>
            <LiquidGlassSurface style={styles.heroFooter}>
              <View style={styles.heroFooterRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroSub}>{hero.genre} · {hero.engineHint || 'VLCKit'}</Text>
                  <Text style={styles.heroTitle} numberOfLines={1}>{hero.name}</Text>
                </View>
                <Pressable
                  style={styles.playOrb}
                  onPress={() => {
                    setNowPlaying(hero);
                    router.push('/player');
                  }}
                >
                  <Ionicons name="play" size={19} color="#000000" style={{ marginLeft: 2 }} />
                </Pressable>
              </View>
            </LiquidGlassSurface>
          </View>
        ) : null}

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>Kürasyon Koleksiyonu</Text>
          <Text style={styles.sectionMeta}>4K Dolby Vision · 60 FPS Modu</Text>
        </View>

        <View style={styles.bentoGrid}>
          {movies.map((m) => (
            <Pressable
              key={m.id}
              style={styles.bentoCard}
              onPress={() => router.push({ pathname: '/detail', params: { id: m.id } })}
            >
              <Image
                source={{ uri: m.logoUrl || m.backdropUrl }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
              />
              {m.rating ? (
                <View style={styles.ratingBadge}>
                  <Ionicons name="star" size={10} color="#FFD60A" />
                  <Text style={styles.ratingText}>{m.rating}</Text>
                </View>
              ) : null}
              <LiquidGlassSurface style={styles.captionGlass}>
                <View style={styles.captionInner}>
                  <Text style={styles.captionTitle} numberOfLines={1}>{m.name}</Text>
                  <Text style={styles.captionSub} numberOfLines={1}>
                    {m.year || '2026'} · {m.engineHint || 'VLCKit'}
                  </Text>
                </View>
              </LiquidGlassSurface>
            </Pressable>
          ))}
        </View>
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
  brandInner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 },
  brandGem: { width: 20, height: 20, borderRadius: 10 },
  brandText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },
  circleBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  heroWindow: {
    height: 290,
    borderRadius: 28,
    overflow: 'hidden',
    padding: 12,
    justifyContent: 'space-between',
    marginBottom: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  specBadge: {
    backgroundColor: 'rgba(12,14,22,0.6)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  specBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  heroFooter: { borderRadius: 22 },
  heroFooterRow: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 },
  heroSub: { color: 'rgba(255,255,255,0.8)', fontSize: 11, fontWeight: '700' },
  heroTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', marginTop: 2 },
  playOrb: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 12,
  },
  sectionTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  sectionMeta: { color: 'rgba(255,255,255,0.52)', fontSize: 11.5, fontWeight: '600' },
  bentoGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 },
  bentoCard: {
    width: '48%',
    aspectRatio: 0.72,
    borderRadius: 24,
    overflow: 'hidden',
    padding: 8,
    justifyContent: 'space-between',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  ratingBadge: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(10,12,18,0.72)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 99,
  },
  ratingText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '700' },
  captionGlass: { borderRadius: 16 },
  captionInner: { paddingHorizontal: 10, paddingVertical: 8 },
  captionTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  captionSub: { color: 'rgba(255,255,255,0.72)', fontSize: 10.5, marginTop: 1 },
});
