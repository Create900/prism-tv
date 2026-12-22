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
import { PrismPressable } from '@/components/PrismPressable';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { BENTO_CARD_STYLE, PRISM_COLORS } from '@/theme/prismTheme';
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
  { key: 'smooth60', label: '60 FPS' },
  { key: 'cinema120', label: '120Hz' },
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

  const handleExportBackup = async () => {
    try {
      const [flags, watchProgress] = await Promise.all([
        listCategoryFlagsForBackup(),
        listWatchProgress(500),
      ]);
      const file = await exportPrismBackup({
        profiles,
        activeProfileId: activeProfileId ?? undefined,
        hiddenCategoryIds: flags.hiddenCategoryIds,
        lockedCategoryIds: flags.lockedCategoryIds,
        favorites,
        watchProgress,
        preferences: {
          userAgent,
          yadif2xEnabled,
          smoothMotionMode,
          uiAnimationMode,
          liveFormat,
          openSubtitlesApiKey,
        },
      });
      Alert.alert('Yedek Oluşturuldu', `${file} dışa aktarıldı.`);
    } catch (e: any) {
      Alert.alert('Yedekleme Hatası', e?.message || 'Yedek alınamadı.');
    }
  };

  const handleImportBackup = async () => {
    try {
      const payload = await importPrismBackup();
      if (!payload) return;
      const flags = await listCategoryFlagsForBackup();
      const prog = await listWatchProgress(10);
      await hydrate();
      Alert.alert(
        'Yedek Yüklendi',
        `${payload.profiles.length} profil, ${flags.hiddenCategoryIds.length} gizli kategori, ${prog.length} izleme kaydı aktarıldı.`
      );
    } catch (e: any) {
      Alert.alert('İçe Aktarma Hatası', e?.message || 'Dosya okunamadı.');
    }
  };

  return (
    <View style={styles.root}>
      <SpatialBackdrop />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 36 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={styles.header}>
            <PrismPressable style={styles.backOrb} onPress={() => router.back()}>
              <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
            </PrismPressable>
            <View style={{ flex: 1 }}>
              <Text style={styles.kicker}>SİSTEM KONTROLÜ</Text>
              <Text style={styles.title}>Ayarlar</Text>
            </View>
            <PrismPressable
              style={styles.addSourcePill}
              onPress={() => router.push('/onboarding')}
            >
              <Ionicons name="add" size={16} color="#000000" />
              <Text style={styles.addSourceText}>Kaynak</Text>
            </PrismPressable>
          </View>

          {/* Aktif Hesap Vitrin Kartı */}
          <View style={styles.accountShowcase}>
            <View style={styles.accountTop}>
              <View style={styles.statusPill}>
                <View style={styles.onlineDot} />
                <Text style={styles.statusText}>SUNUCU ÇEVRİMİÇİ</Text>
              </View>
              <Text style={styles.typeTag}>{(activeProfile?.type || 'XTREAM').toUpperCase()}</Text>
            </View>

            <Text style={styles.accountName}>{activeProfile?.name || 'Aktif Profil Yok'}</Text>
            <Text style={styles.accountStats} numberOfLines={1}>
              {activeProfile?.statsLabel || activeProfile?.serverUrl || 'Yeni kaynak ekleyin'}
            </Text>

            {/* Profil Değiştirici */}
            {profiles.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.profileSwitcher}
              >
                {profiles.map((p) => {
                  const active = p.id === activeProfileId;
                  return (
                    <PrismPressable
                      key={p.id}
                      style={[styles.profileChip, active && styles.profileChipActive]}
                      onPress={() => setActiveProfileId(p.id)}
                      onLongPress={() => handleDeleteProfile(p.id, p.name)}
                    >
                      <Text style={[styles.profileChipText, active && styles.profileChipTextActive]}>
                        {p.name}
                      </Text>
                    </PrismPressable>
                  );
                })}
              </ScrollView>
            ) : null}

            <View style={styles.accountActions}>
              <PrismPressable
                style={styles.syncBtn}
                onPress={handleResync}
                disabled={syncing || !activeProfile}
              >
                {syncing ? (
                  <ActivityIndicator size="small" color="#000000" />
                ) : (
                  <Ionicons name="refresh" size={16} color="#000000" />
                )}
                <Text style={styles.syncBtnText}>
                  {syncing ? syncMsg || 'Senkronize Ediliyor...' : 'Kataloğu Güncelle'}
                </Text>
              </PrismPressable>

              {activeProfile ? (
                <PrismPressable
                  style={styles.deleteBtn}
                  onPress={() => handleDeleteProfile(activeProfile.id, activeProfile.name)}
                >
                  <Ionicons name="trash-outline" size={17} color="#FCA5A5" />
                </PrismPressable>
              ) : null}
            </View>
          </View>

          {/* 1. Modüler Bento Kartı: Görünüm & Animasyon Seçici */}
          <View style={styles.bentoCard}>
            <View style={styles.cardHeader}>
              <View style={styles.cardIconBox}>
                <Ionicons name="sparkles-outline" size={18} color={PRISM_COLORS.titanium} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Görünüm & Animasyon</Text>
                <Text style={styles.cardSub}>Obsidian Bento geçiş ve hareket yoğunluğu</Text>
              </View>
            </View>

            <View style={styles.segmentedRow}>
              {UI_ANIMATION_OPTIONS.map((opt) => {
                const active = uiAnimationMode === opt.key;
                return (
                  <PrismPressable
                    key={opt.key}
                    style={[styles.segBtn, active && styles.segBtnActive]}
                    onPress={() => setUiAnimationMode(opt.key)}
                  >
                    <Text style={[styles.segText, active && styles.segTextActive]}>{opt.label}</Text>
                  </PrismPressable>
                );
              })}
            </View>
          </View>

          {/* 2. Modüler Bento Kartı: Video Motoru & 60FPS/Format */}
          <View style={styles.bentoCard}>
            <View style={styles.cardHeader}>
              <View style={styles.cardIconBox}>
                <Ionicons name="videocam-outline" size={18} color={PRISM_COLORS.titanium} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Video Motoru & 60FPS / Format</Text>
                <Text style={styles.cardSub}>VLCKit akıcılık, deinterlace ve canlı yayın formatı</Text>
              </View>
            </View>

            <Text style={styles.miniLabel}>KARE HIZI MODU</Text>
            <View style={styles.segmentedRow}>
              {MOTION_OPTIONS.map((opt) => {
                const active = smoothMotionMode === opt.key;
                return (
                  <PrismPressable
                    key={opt.key}
                    style={[styles.segBtn, active && styles.segBtnActive]}
                    onPress={() => setSmoothMotionMode(opt.key)}
                  >
                    <Text style={[styles.segText, active && styles.segTextActive]}>{opt.label}</Text>
                  </PrismPressable>
                );
              })}
            </View>

            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Yadif 2x Deinterlace</Text>
                <Text style={styles.rowSub}>50i/60i uydu yayınlarını 50/60 FPS pürüzsüzleştirir</Text>
              </View>
              <Switch
                value={yadif2xEnabled}
                onValueChange={toggleYadif2x}
                trackColor={{ false: '#262933', true: PRISM_COLORS.titanium }}
                thumbColor="#FFFFFF"
              />
            </View>

            <Text style={styles.miniLabel}>CANLI YAYIN AKIŞ FORMATI</Text>
            <View style={styles.segmentedRow}>
              {(['ts', 'm3u8'] as const).map((fmt) => {
                const active = liveFormat === fmt;
                return (
                  <PrismPressable
                    key={fmt}
                    style={[styles.segBtn, active && styles.segBtnActive]}
                    onPress={() => setLiveFormat(fmt)}
                  >
                    <Text style={[styles.segText, active && styles.segTextActive]}>
                      {fmt === 'ts' ? 'MPEG-TS (.ts)' : 'HLS (.m3u8)'}
                    </Text>
                  </PrismPressable>
                );
              })}
            </View>

            <Text style={styles.miniLabel}>USER-AGENT KİMLİĞİ</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.uaScroll}
            >
              {USER_AGENTS.map((ua) => {
                const active = userAgent === ua;
                return (
                  <PrismPressable
                    key={ua}
                    style={[styles.uaChip, active && styles.uaChipActive]}
                    onPress={() => setUserAgent(ua)}
                  >
                    <Text style={[styles.uaText, active && styles.uaTextActive]}>{ua}</Text>
                  </PrismPressable>
                );
              })}
            </ScrollView>
          </View>

          {/* 3. Modüler Bento Kartı: Gizlilik & Face ID */}
          <View style={styles.bentoCard}>
            <View style={styles.cardHeader}>
              <View style={styles.cardIconBox}>
                <Ionicons name="shield-checkmark-outline" size={18} color={PRISM_COLORS.titanium} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Gizlilik & Face ID</Text>
                <Text style={styles.cardSub}>Kategorileri kilitle veya listeden gizle ({cats.length})</Text>
              </View>
            </View>

            {cats.slice(0, 6).map((cat) => (
              <View key={cat.id} style={styles.catRow}>
                <Text style={styles.catName} numberOfLines={1}>
                  {cat.name}
                </Text>
                <View style={styles.catControls}>
                  <PrismPressable
                    style={[styles.catBadgeBtn, cat.isLocked && styles.catBadgeBtnActive]}
                    onPress={async () => {
                      const next = !cat.isLocked;
                      await updateCategoryFlags(cat.id, { isLocked: next });
                      setCats((prev) =>
                        prev.map((c) => (c.id === cat.id ? { ...c, isLocked: next } : c))
                      );
                      bumpCatalogVersion();
                    }}
                  >
                    <Ionicons
                      name={cat.isLocked ? 'lock-closed' : 'lock-open-outline'}
                      size={14}
                      color={cat.isLocked ? '#000000' : PRISM_COLORS.textSecondary}
                    />
                  </PrismPressable>
                  <PrismPressable
                    style={[styles.catBadgeBtn, cat.isHidden && styles.catBadgeBtnActive]}
                    onPress={async () => {
                      const next = !cat.isHidden;
                      await updateCategoryFlags(cat.id, { isHidden: next });
                      setCats((prev) =>
                        prev.map((c) => (c.id === cat.id ? { ...c, isHidden: next } : c))
                      );
                      bumpCatalogVersion();
                    }}
                  >
                    <Ionicons
                      name={cat.isHidden ? 'eye-off' : 'eye-outline'}
                      size={14}
                      color={cat.isHidden ? '#000000' : PRISM_COLORS.textSecondary}
                    />
                  </PrismPressable>
                </View>
              </View>
            ))}
          </View>

          {/* 4. Modüler Bento Kartı: Yedekleme .prismbackup */}
          <View style={styles.bentoCard}>
            <View style={styles.cardHeader}>
              <View style={styles.cardIconBox}>
                <Ionicons name="archive-outline" size={18} color={PRISM_COLORS.titanium} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Yedekleme (.prismbackup) & Altyazı</Text>
                <Text style={styles.cardSub}>
                  {favorites.length} favori, profiller ve izleme geçmişi
                </Text>
              </View>
            </View>

            <TextInput
              value={openSubtitlesApiKey}
              onChangeText={setOpenSubtitlesApiKey}
              placeholder="OpenSubtitles API Anahtarı (İsteğe bağlı)"
              placeholderTextColor={PRISM_COLORS.textMuted}
              style={styles.input}
            />

            <View style={styles.backupRow}>
              <PrismPressable style={styles.backupPrimary} onPress={handleExportBackup}>
                <Ionicons name="share-outline" size={16} color="#000000" />
                <Text style={styles.backupPrimaryText}>Dışa Aktar</Text>
              </PrismPressable>
              <PrismPressable style={styles.backupSecondary} onPress={handleImportBackup}>
                <Ionicons name="download-outline" size={16} color={PRISM_COLORS.titanium} />
                <Text style={styles.backupSecondaryText}>İçe Aktar</Text>
              </PrismPressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PRISM_COLORS.oledBlack },
  content: { paddingHorizontal: 14, gap: 14 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backOrb: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kicker: {
    color: PRISM_COLORS.titanium,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  title: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 24,
    fontWeight: '800',
  },
  addSourcePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PRISM_COLORS.titanium,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 999,
  },
  addSourceText: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '800',
  },
  accountShowcase: {
    ...BENTO_CARD_STYLE,
    borderColor: PRISM_COLORS.titaniumBorder,
    padding: 16,
    gap: 10,
  },
  accountTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(48, 209, 88, 0.14)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  onlineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PRISM_COLORS.emeraldOk,
  },
  statusText: {
    color: PRISM_COLORS.emeraldOk,
    fontSize: 10,
    fontWeight: '800',
  },
  typeTag: {
    color: PRISM_COLORS.titanium,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  accountName: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 20,
    fontWeight: '800',
  },
  accountStats: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
  },
  profileSwitcher: {
    gap: 8,
    paddingVertical: 4,
  },
  profileChip: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  profileChipActive: {
    backgroundColor: PRISM_COLORS.titaniumMuted,
    borderColor: PRISM_COLORS.titanium,
  },
  profileChipText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  profileChipTextActive: {
    color: PRISM_COLORS.titaniumBright,
    fontWeight: '800',
  },
  accountActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  syncBtn: {
    flex: 1,
    height: 42,
    borderRadius: 14,
    backgroundColor: PRISM_COLORS.titanium,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  syncBtnText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
  },
  deleteBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bentoCard: {
    ...BENTO_CARD_STYLE,
    padding: 16,
    gap: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: PRISM_COLORS.titaniumMuted,
    borderWidth: 1,
    borderColor: PRISM_COLORS.titaniumBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '800',
  },
  cardSub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 11,
    marginTop: 1,
  },
  miniLabel: {
    color: PRISM_COLORS.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 2,
  },
  segmentedRow: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: PRISM_COLORS.oledBlack,
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
  },
  segBtn: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: {
    backgroundColor: PRISM_COLORS.titanium,
  },
  segText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  segTextActive: {
    color: '#000000',
    fontWeight: '800',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 14,
    padding: 12,
  },
  rowTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  rowSub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  uaScroll: { gap: 8 },
  uaChip: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  uaChipActive: {
    backgroundColor: PRISM_COLORS.titaniumMuted,
    borderColor: PRISM_COLORS.titanium,
  },
  uaText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  uaTextActive: {
    color: PRISM_COLORS.titaniumBright,
    fontWeight: '800',
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: PRISM_COLORS.bentoElevated,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  catName: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
    marginRight: 10,
  },
  catControls: { flexDirection: 'row', gap: 8 },
  catBadgeBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: PRISM_COLORS.bentoBase,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catBadgeBtnActive: {
    backgroundColor: PRISM_COLORS.titanium,
    borderColor: PRISM_COLORS.titanium,
  },
  input: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 44,
    color: PRISM_COLORS.textPrimary,
    fontSize: 13,
  },
  backupRow: {
    flexDirection: 'row',
    gap: 10,
  },
  backupPrimary: {
    flex: 1,
    height: 42,
    borderRadius: 14,
    backgroundColor: PRISM_COLORS.titanium,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  backupPrimaryText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
  },
  backupSecondary: {
    flex: 1,
    height: 42,
    borderRadius: 14,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.titaniumBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  backupSecondaryText: {
    color: PRISM_COLORS.titanium,
    fontSize: 13,
    fontWeight: '700',
  },
});
