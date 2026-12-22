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
import { PRISM_COLORS } from '@/theme/prismTheme';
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
      Alert.alert('Senkronizasyon hatası', e?.message || 'Sunucuya bağlanılamadı.');
    } finally {
      setSyncing(false);
      setSyncMsg('');
    }
  };

  const handleDeleteProfile = (id: string, name: string) => {
    Alert.alert('Hesabı sil', `${name} ve yerel listesi silinsin mi?`, [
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
      Alert.alert('Yedek oluşturuldu', `${file} dışa aktarıldı.`);
    } catch (e: any) {
      Alert.alert('Yedekleme hatası', e?.message || 'Yedek alınamadı.');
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
        'Yedek yüklendi',
        `${payload.profiles.length} profil, ${flags.hiddenCategoryIds.length} gizli kategori, ${prog.length} izleme kaydı aktarıldı.`
      );
    } catch (e: any) {
      Alert.alert('İçe aktarma hatası', e?.message || 'Dosya okunamadı.');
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
            { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 40 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* iOS Navigation Header */}
          <View style={styles.navBar}>
            <PrismPressable style={styles.backBtn} onPress={() => router.back()}>
              <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
              <Text style={styles.backLabel}>Geri</Text>
            </PrismPressable>
            <PrismPressable style={styles.addBtn} onPress={() => router.push('/onboarding')}>
              <Ionicons name="add" size={18} color="#FFFFFF" />
              <Text style={styles.addBtnText}>Kaynak Ekle</Text>
            </PrismPressable>
          </View>

          <Text style={styles.largeTitle}>Ayarlar</Text>

          {/* 1. Apple ID Style Profile Card */}
          <View style={styles.insetGroup}>
            <View style={styles.profileHeaderRow}>
              <View style={styles.avatarCircle}>
                <Ionicons name="tv" size={22} color="#000000" />
              </View>
              <View style={styles.profileInfoCol}>
                <View style={styles.profileNameRow}>
                  <Text style={styles.profileName} numberOfLines={1}>
                    {activeProfile?.name || 'Aktif Profil Yok'}
                  </Text>
                  <View style={styles.typeBadge}>
                    <Text style={styles.typeBadgeText}>
                      {(activeProfile?.type || 'XTREAM').toUpperCase()}
                    </Text>
                  </View>
                </View>
                <Text style={styles.profileSub} numberOfLines={1}>
                  {activeProfile?.statsLabel || activeProfile?.serverUrl || 'Yeni IPTV kaynağı bağlayın'}
                </Text>
              </View>
            </View>

            {profiles.length > 0 ? (
              <View style={[styles.insetRow, styles.rowBorder]}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.profileSwitchRow}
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
                        <Text
                          style={[styles.profileChipText, active && styles.profileChipTextActive]}
                        >
                          {p.name}
                        </Text>
                      </PrismPressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            <PrismPressable
              style={[styles.actionRow, activeProfile ? styles.rowBorder : undefined]}
              onPress={handleResync}
              disabled={syncing || !activeProfile}
            >
              <View style={styles.rowLeft}>
                <View style={[styles.iconBadge, { backgroundColor: '#FFFFFF' }]}>
                  {syncing ? (
                    <ActivityIndicator size="small" color="#000000" />
                  ) : (
                    <Ionicons name="refresh" size={15} color="#000000" />
                  )}
                </View>
                <Text style={styles.rowTitle}>
                  {syncing ? syncMsg || 'Senkronize ediliyor...' : 'Kataloğu Güncelle'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={PRISM_COLORS.textMuted} />
            </PrismPressable>

            {activeProfile ? (
              <PrismPressable
                style={styles.actionRow}
                onPress={() => handleDeleteProfile(activeProfile.id, activeProfile.name)}
              >
                <View style={styles.rowLeft}>
                  <View style={[styles.iconBadge, { backgroundColor: 'rgba(255, 69, 58, 0.16)' }]}>
                    <Ionicons name="trash-outline" size={15} color="#FF453A" />
                  </View>
                  <Text style={[styles.rowTitle, { color: '#FF453A' }]}>Aktif Kaynağı Sil</Text>
                </View>
              </PrismPressable>
            ) : null}
          </View>

          {/* 2. Oynatma & 60 FPS Group */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeader}>OYNATMA & 60 FPS</Text>
            <View style={styles.insetGroup}>
              <View style={[styles.insetStackRow, styles.rowBorder]}>
                <Text style={styles.rowTitle}>Kare Hızı Hedefi</Text>
                <View style={styles.segmentedControl}>
                  {MOTION_OPTIONS.map((opt) => {
                    const active = smoothMotionMode === opt.key;
                    return (
                      <PrismPressable
                        key={opt.key}
                        style={[styles.segOption, active && styles.segOptionActive]}
                        onPress={() => setSmoothMotionMode(opt.key)}
                      >
                        <Text style={[styles.segOptionText, active && styles.segOptionTextActive]}>
                          {opt.label}
                        </Text>
                      </PrismPressable>
                    );
                  })}
                </View>
              </View>

              <View style={[styles.switchRow, styles.rowBorder]}>
                <View style={styles.switchMeta}>
                  <Text style={styles.rowTitle}>Yadif 2x Deinterlace</Text>
                  <Text style={styles.rowSub}>50i/60i yayınları akıcı 50/60 FPS işler</Text>
                </View>
                <Switch
                  value={yadif2xEnabled}
                  onValueChange={toggleYadif2x}
                  trackColor={{ false: '#3A3A3C', true: PRISM_COLORS.emeraldOk }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <View style={[styles.insetStackRow, styles.rowBorder]}>
                <Text style={styles.rowTitle}>Canlı Yayın Formatı</Text>
                <View style={styles.segmentedControl}>
                  {(['ts', 'm3u8'] as const).map((fmt) => {
                    const active = liveFormat === fmt;
                    return (
                      <PrismPressable
                        key={fmt}
                        style={[styles.segOption, active && styles.segOptionActive]}
                        onPress={() => setLiveFormat(fmt)}
                      >
                        <Text style={[styles.segOptionText, active && styles.segOptionTextActive]}>
                          {fmt === 'ts' ? 'MPEG-TS (.ts)' : 'HLS (.m3u8)'}
                        </Text>
                      </PrismPressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.insetStackRow}>
                <Text style={styles.rowTitle}>User-Agent Kimliği</Text>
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
            </View>
          </View>

          {/* 3. Görünüm & Animasyon Group */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeader}>GÖRÜNÜM & ANİMASYON</Text>
            <View style={styles.insetGroup}>
              <View style={styles.insetStackRow}>
                <Text style={styles.rowTitle}>Arayüz Geçiş Yoğunluğu</Text>
                <View style={styles.segmentedControl}>
                  {UI_ANIMATION_OPTIONS.map((opt) => {
                    const active = uiAnimationMode === opt.key;
                    return (
                      <PrismPressable
                        key={opt.key}
                        style={[styles.segOption, active && styles.segOptionActive]}
                        onPress={() => setUiAnimationMode(opt.key)}
                      >
                        <Text style={[styles.segOptionText, active && styles.segOptionTextActive]}>
                          {opt.label}
                        </Text>
                      </PrismPressable>
                    );
                  })}
                </View>
              </View>
            </View>
          </View>

          {/* 4. Gizlilik & Yedekleme Group */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeader}>GİZLİLİK & YEDEKLEME</Text>
            <View style={styles.insetGroup}>
              {cats.slice(0, 5).map((cat) => (
                <View key={cat.id} style={[styles.catRow, styles.rowBorder]}>
                  <Text style={styles.catName} numberOfLines={1}>
                    {cat.name}
                  </Text>
                  <View style={styles.catControls}>
                    <PrismPressable
                      style={[styles.catIconBtn, cat.isLocked && styles.catIconBtnActive]}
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
                      style={[styles.catIconBtn, cat.isHidden && styles.catIconBtnActive]}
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

              <View style={[styles.insetStackRow, styles.rowBorder]}>
                <Text style={styles.rowTitle}>OpenSubtitles API Anahtarı</Text>
                <TextInput
                  value={openSubtitlesApiKey}
                  onChangeText={setOpenSubtitlesApiKey}
                  placeholder="İsteğe bağlı API anahtarı girin"
                  placeholderTextColor={PRISM_COLORS.textMuted}
                  style={styles.input}
                />
              </View>

              <PrismPressable style={[styles.actionRow, styles.rowBorder]} onPress={handleExportBackup}>
                <View style={styles.rowLeft}>
                  <View style={[styles.iconBadge, { backgroundColor: '#FFFFFF' }]}>
                    <Ionicons name="share-outline" size={15} color="#000000" />
                  </View>
                  <View>
                    <Text style={styles.rowTitle}>Yedeği Dışa Aktar</Text>
                    <Text style={styles.rowSub}>{favorites.length} favori ve izleme geçmişi</Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={16} color={PRISM_COLORS.textMuted} />
              </PrismPressable>

              <PrismPressable style={styles.actionRow} onPress={handleImportBackup}>
                <View style={styles.rowLeft}>
                  <View style={[styles.iconBadge, { backgroundColor: 'rgba(255, 255, 255, 0.14)' }]}>
                    <Ionicons name="download-outline" size={15} color="#FFFFFF" />
                  </View>
                  <Text style={styles.rowTitle}>Yedekten Geri Yükle (.prismbackup)</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={PRISM_COLORS.textMuted} />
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
  content: { paddingHorizontal: 16, gap: 22 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 4,
  },
  backLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '500',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 16,
    backgroundColor: PRISM_COLORS.bentoElevated,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  largeTitle: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.7,
    marginTop: -6,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionHeader: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.6,
    paddingHorizontal: 12,
  },
  insetGroup: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 12,
    overflow: 'hidden',
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  profileHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileInfoCol: {
    flex: 1,
    gap: 3,
  },
  profileNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  profileName: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
    flexShrink: 1,
  },
  typeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  typeBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  profileSub: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
  },
  insetRow: {
    paddingVertical: 10,
  },
  profileSwitchRow: {
    paddingHorizontal: 14,
    gap: 8,
  },
  profileChip: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileChipActive: {
    backgroundColor: '#FFFFFF',
  },
  profileChipText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  profileChipTextActive: {
    color: '#000000',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  iconBadge: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insetStackRow: {
    padding: 14,
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  switchMeta: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '500',
  },
  rowSub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
  },
  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    borderRadius: 9,
    padding: 2,
    gap: 2,
  },
  segOption: {
    flex: 1,
    height: 30,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segOptionActive: {
    backgroundColor: '#3A3A3C',
  },
  segOptionText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  segOptionTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  uaScroll: {
    gap: 8,
  },
  uaChip: {
    height: 30,
    paddingHorizontal: 11,
    borderRadius: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uaChipActive: {
    backgroundColor: '#FFFFFF',
  },
  uaText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  uaTextActive: {
    color: '#000000',
    fontWeight: '600',
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  catName: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '500',
  },
  catControls: {
    flexDirection: 'row',
    gap: 8,
  },
  catIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  catIconBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  input: {
    height: 40,
    borderRadius: 9,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    paddingHorizontal: 12,
    color: '#FFFFFF',
    fontSize: 14,
  },
});
