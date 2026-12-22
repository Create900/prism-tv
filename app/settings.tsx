import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismPressable } from '@/components/PrismPressable';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { PRISM_CARD_STYLE, PRISM_COLORS, PRISM_CRYSTAL_FACET_BORDER } from '@/theme/prismTheme';
import { Category, SmoothMotionMode, UiAnimationMode } from '@/types/iptv';
import {
  deleteProfileAndData,
  getAllCategoriesForProfile,
  listCategoryFlagsForBackup,
  listWatchProgress,
  updateCategoryFlags,
} from '@/db/database';
import { syncUnifiedProvider } from '@/providers/unifiedSync';
import { exportPrismBackup, importPrismBackup } from '@/services/backupService';

const USER_AGENTS = [
  'VLC/3.0.20 LibVLC',
  'IPTVSmartersPlayer/4.0',
  'MAG254/Stalker',
  'AppleCoreMedia/1.0 (iPhone16Pro)',
];

const MOTION_OPTIONS: Array<{ key: SmoothMotionMode; label: string }> = [
  { key: 'off', label: 'Doğal' },
  { key: 'cinema120', label: 'Sinema 120Hz' },
  { key: 'smooth60', label: 'Akıcı 60 FPS' },
];

const UI_ANIMATION_OPTIONS: Array<{ key: UiAnimationMode; label: string }> = [
  { key: 'off', label: 'Kapalı' },
  { key: 'subtle', label: 'Sade' },
  { key: 'dynamic', label: 'Dinamik' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    profiles,
    activeProfileId,
    favorites,
    yadif2xEnabled,
    smoothMotionMode,
    uiAnimationMode,
    liveFormat,
    userAgent,
    openSubtitlesApiKey,
    toggleYadif2x,
    setSmoothMotionMode,
    setUiAnimationMode,
    setLiveFormat,
    setUserAgent,
    setOpenSubtitlesApiKey,
    refreshProfiles,
    hydrate,
    setActiveProfileId,
    bumpCatalogVersion,
  } = usePrismStore();

  const [cats, setCats] = useState<Category[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null;

  useEffect(() => {
    if (!activeProfileId) {
      setCats([]);
      return;
    }
    getAllCategoriesForProfile(activeProfileId).then(setCats).catch(() => {});
  }, [activeProfileId]);

  const handleResync = async () => {
    const state = usePrismStore.getState();
    const targetProfile =
      state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0] ?? null;
    if (!targetProfile) return;
    setSyncing(true);
    try {
      const res = await syncUnifiedProvider(
        { ...targetProfile, userAgent: state.userAgent },
        state.liveFormat,
        (lbl) => setSyncMsg(lbl)
      );
      await refreshProfiles();
      setCats(await getAllCategoriesForProfile(targetProfile.id));
      bumpCatalogVersion();
      Alert.alert(
        'Güncellendi',
        `${res.liveCount.toLocaleString('tr-TR')} Kanal · ${res.movieCount.toLocaleString('tr-TR')} Film · ${res.seriesCount.toLocaleString('tr-TR')} Dizi`
      );
    } catch (e: any) {
      Alert.alert('Senkronizasyon Hatası', e?.message || 'Sunucuya bağlanılamadı.');
    } finally {
      setSyncing(false);
      setSyncMsg('');
    }
  };

  const handleDeleteProfile = (id: string, name: string) => {
    Alert.alert('Hesabı Sil', `${name} ve yerel listesi silinsin mi?`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          await deleteProfileAndData(id);
          await refreshProfiles();
        },
      },
    ]);
  };

  const handleToggleHidden = async (cat: Category) => {
    const next = !cat.isHidden;
    await updateCategoryFlags(cat.id, { isHidden: next });
    setCats((prev) => prev.map((c) => (c.id === cat.id ? { ...c, isHidden: next } : c)));
    bumpCatalogVersion();
  };

  const handleToggleLock = async (cat: Category) => {
    const next = !cat.isLocked;
    await updateCategoryFlags(cat.id, { isLocked: next });
    setCats((prev) => prev.map((c) => (c.id === cat.id ? { ...c, isLocked: next } : c)));
    bumpCatalogVersion();
  };

  const handleExport = async () => {
    try {
      const [wp, flags] = await Promise.all([
        listWatchProgress(),
        listCategoryFlagsForBackup(),
      ]);
      await exportPrismBackup({
        activeProfileId: activeProfileId ?? undefined,
        profiles,
        hiddenCategoryIds: flags.hiddenCategoryIds,
        lockedCategoryIds: flags.lockedCategoryIds,
        favorites,
        watchProgress: wp,
        preferences: {
          userAgent,
          yadif2xEnabled,
          smoothMotionMode,
          uiAnimationMode,
          liveFormat,
          openSubtitlesApiKey,
        },
      });
    } catch (e: any) {
      Alert.alert('Yedekleme Hatası', e?.message || 'Dışa aktarılamadı.');
    }
  };

  const handleImport = async () => {
    try {
      const restored = await importPrismBackup();
      if (restored) {
        await hydrate();
        bumpCatalogVersion();
        const favCount = Array.isArray(restored.favorites) ? restored.favorites.length : 0;
        const wpCount = Array.isArray(restored.watchProgress) ? restored.watchProgress.length : 0;
        Alert.alert(
          'Geri Yüklendi',
          `${restored.profiles.length} hesap, ${favCount} favori ve ${wpCount} izleme kaydı geri yüklendi. Kanal ve içerik listesini indirmek için senkronize etmek ister misiniz?`,
          [
            { text: 'Daha Sonra', style: 'cancel' },
            {
              text: 'Senkronize Et',
              onPress: () => {
                handleResync().catch(() => {});
              },
            },
          ]
        );
      }
    } catch (e: any) {
      Alert.alert('Geri Yükleme Hatası', e?.message || 'Geçersiz dosya.');
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: Math.max(insets.top + 8, 18) }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <SpatialBackdrop />
      <View style={styles.header}>
        <Text style={styles.title}>Ayarlar</Text>
        <PrismPressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Ayarları kapat"
        >
          <LiquidGlassSurface style={styles.closeBtn} interactive>
            <Ionicons name="close" size={20} color="#FFFFFF" />
          </LiquidGlassSurface>
        </PrismPressable>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 48 + insets.bottom }}
      >
        <Text style={styles.groupLabel}>IPTV HESAPLARI</Text>
        <View style={styles.card}>
          {profiles.map((p) => (
            <View key={p.id} style={styles.row}>
              <PrismPressable style={{ flex: 1 }} onPress={() => setActiveProfileId(p.id)}>
                <Text style={styles.rowTitle}>{p.name}</Text>
                <Text style={styles.rowSub}>
                  {p.type.toUpperCase()} · {p.statsLabel || p.serverUrl}
                </Text>
              </PrismPressable>
              {p.id === activeProfileId ? (
                <Ionicons name="checkmark-circle" size={20} color="#30D158" />
              ) : null}
              <PrismPressable
                onPress={() => handleDeleteProfile(p.id, p.name)}
                style={{ padding: 6 }}
                accessibilityRole="button"
                accessibilityLabel={`${p.name} hesabını sil`}
              >
                <Ionicons name="trash-outline" size={18} color="#FF453A" />
              </PrismPressable>
            </View>
          ))}
          <PrismPressable style={styles.row} onPress={handleResync} disabled={syncing || !activeProfile}>
            {syncing ? (
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <ActivityIndicator color="#FFFFFF" size="small" />
                <Text style={styles.rowTitle}>{syncMsg || 'Yenileniyor...'}</Text>
              </View>
            ) : (
              <Text style={{ color: '#30D158', fontSize: 15, fontWeight: '700' }}>
                Listeyi Şimdi Yenile
              </Text>
            )}
          </PrismPressable>
          <PrismPressable style={styles.row} onPress={() => router.push('/onboarding')}>
            <Text style={{ color: '#0A84FF', fontSize: 15, fontWeight: '700' }}>
              + Yeni IPTV Hesabı Ekle
            </Text>
          </PrismPressable>
        </View>

        <Text style={styles.groupLabel}>YAYIN FORMATI & 60 FPS</Text>
        <View style={styles.card}>
          <View style={[styles.row, { flexDirection: 'column', alignItems: 'stretch', gap: 8 }]}>
            <Text style={styles.rowTitle}>Canlı Yayın Akış Formatı</Text>
            <View style={styles.segRow}>
              <PrismPressable
                style={[styles.segBtn, liveFormat === 'ts' && styles.segBtnActive]}
                onPress={() => setLiveFormat('ts')}
              >
                <Text style={[styles.segText, liveFormat === 'ts' && styles.segTextActive]}>
                  MPEG-TS (VLCKit)
                </Text>
              </PrismPressable>
              <PrismPressable
                style={[styles.segBtn, liveFormat === 'm3u8' && styles.segBtnActive]}
                onPress={() => setLiveFormat('m3u8')}
              >
                <Text style={[styles.segText, liveFormat === 'm3u8' && styles.segTextActive]}>
                  HLS .m3u8 (AVPlayer)
                </Text>
              </PrismPressable>
            </View>
          </View>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Yadif 2x (Spor 50/60 FPS)</Text>
              <Text style={styles.rowSub}>Taramalı yayınları donanımsal 50/60 FPS yapar</Text>
            </View>
            <Switch value={yadif2xEnabled} onValueChange={toggleYadif2x} trackColor={{ true: '#30D158' }} />
          </View>
          <View style={[styles.row, { flexDirection: 'column', alignItems: 'stretch', gap: 8 }]}>
            <Text style={styles.rowTitle}>Dizi & Film Akıcı Hareket</Text>
            <View style={styles.segRow}>
              {MOTION_OPTIONS.map((opt) => (
                <PrismPressable
                  key={opt.key}
                  style={[styles.segBtn, smoothMotionMode === opt.key && styles.segBtnActive]}
                  onPress={() => setSmoothMotionMode(opt.key)}
                >
                  <Text style={[styles.segText, smoothMotionMode === opt.key && styles.segTextActive]}>
                    {opt.label}
                  </Text>
                </PrismPressable>
              ))}
            </View>
          </View>
          <View style={[styles.row, { flexDirection: 'column', alignItems: 'stretch', gap: 8 }]}>
            <View>
              <Text style={styles.rowTitle}>Dokunma ve Geçiş Animasyonları</Text>
              <Text style={styles.rowSub}>
                Kart basma tepkisi, cam etkileşimi ve ekran geçişleri
              </Text>
            </View>
            <View style={styles.segRow}>
              {UI_ANIMATION_OPTIONS.map((opt) => (
                <PrismPressable
                  key={opt.key}
                  style={[styles.segBtn, uiAnimationMode === opt.key && styles.segBtnActive]}
                  onPress={() => setUiAnimationMode(opt.key)}
                >
                  <Text style={[styles.segText, uiAnimationMode === opt.key && styles.segTextActive]}>
                    {opt.label}
                  </Text>
                </PrismPressable>
              ))}
            </View>
          </View>
        </View>

        <Text style={styles.groupLabel}>KATEGORİ GİZLEME & FACE ID ({cats.length})</Text>
        <View style={styles.card}>
          {cats.map((cat) => (
            <View key={cat.id} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>{cat.name}</Text>
                <Text style={styles.rowSub}>
                  {cat.kind === 'live' ? 'Canlı TV' : cat.kind === 'movie' ? 'Film' : 'Dizi'} · {cat.itemCount || 0} içerik
                </Text>
              </View>
              <PrismPressable
                style={styles.lockBtn}
                onPress={() => handleToggleLock(cat)}
                accessibilityRole="button"
                accessibilityLabel={`${cat.name} kategorisini ${cat.isLocked ? 'kilidini aç' : 'kilitle'}`}
              >
                <Ionicons
                  name={cat.isLocked ? 'lock-closed' : 'lock-open-outline'}
                  size={15}
                  color={cat.isLocked ? '#FFD60A' : 'rgba(255,255,255,0.45)'}
                />
              </PrismPressable>
              <Switch
                value={!cat.isHidden}
                onValueChange={() => handleToggleHidden(cat)}
                trackColor={{ true: '#30D158' }}
              />
            </View>
          ))}
        </View>

        <Text style={styles.groupLabel}>USER-AGENT & OPENSUBTITLES</Text>
        <View style={styles.card}>
          <PrismPressable
            style={styles.row}
            onPress={() => {
              const next = USER_AGENTS[(USER_AGENTS.indexOf(userAgent) + 1) % USER_AGENTS.length];
              setUserAgent(next);
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Özel User-Agent</Text>
              <Text style={styles.rowSub}>{userAgent}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.45)" />
          </PrismPressable>
          <View style={[styles.row, { flexDirection: 'column', alignItems: 'stretch', gap: 6 }]}>
            <Text style={styles.rowTitle}>OpenSubtitles API Anahtarı</Text>
            <TextInput
              style={styles.input}
              placeholder="Türkçe .srt indirmek için API anahtarı"
              placeholderTextColor="#666"
              value={openSubtitlesApiKey}
              onChangeText={setOpenSubtitlesApiKey}
              autoCapitalize="none"
            />
          </View>
        </View>

        <Text style={styles.groupLabel}>SIDELOADLY YEDEKLEME (iCLOUD DRIVE)</Text>
        <View style={styles.card}>
          <PrismPressable style={styles.row} onPress={handleExport}>
            <Ionicons name="cloud-upload-outline" size={18} color="#FFFFFF" />
            <Text style={[styles.rowTitle, { flex: 1, marginLeft: 10 }]}>
              iCloud Drive / Dosyalara Yedekle
            </Text>
            <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.45)" />
          </PrismPressable>
          <PrismPressable style={styles.row} onPress={handleImport}>
            <Ionicons name="cloud-download-outline" size={18} color="#FFFFFF" />
            <Text style={[styles.rowTitle, { flex: 1, marginLeft: 10 }]}>
              Yedekten Geri Yükle
            </Text>
            <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.45)" />
          </PrismPressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PRISM_COLORS.oledBlack },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, marginBottom: 10 },
  title: { color: PRISM_COLORS.textPrimary, fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  closeBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  groupLabel: { color: PRISM_COLORS.textMuted, fontSize: 11.5, fontWeight: '700', marginTop: 18, marginBottom: 7, marginLeft: 4 },
  card: { borderRadius: 18, ...PRISM_CARD_STYLE, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PRISM_COLORS.crystalBorderSubtle,
    gap: 10,
  },
  rowTitle: { color: PRISM_COLORS.textPrimary, fontSize: 14.5, fontWeight: '600' },
  rowSub: { color: PRISM_COLORS.textSecondary, fontSize: 11.5, marginTop: 2 },
  lockBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: PRISM_COLORS.prismElevated,
    ...PRISM_CRYSTAL_FACET_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segRow: { flexDirection: 'row', gap: 8 },
  segBtn: {
    flex: 1,
    minHeight: 38,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 11,
    backgroundColor: PRISM_COLORS.prismElevated,
    ...PRISM_CRYSTAL_FACET_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  segText: { color: PRISM_COLORS.textSecondary, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  segTextActive: { color: '#000000' },
  input: {
    height: 42,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: PRISM_COLORS.prismElevated,
    ...PRISM_CRYSTAL_FACET_BORDER,
    color: PRISM_COLORS.textPrimary,
    fontSize: 14,
  },
});
