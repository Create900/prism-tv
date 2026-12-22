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
            { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 40 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <PrismPressable style={styles.backOrb} onPress={() => router.back()}>
              <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
            </PrismPressable>
            <Text style={styles.title}>Ayarlar</Text>
            <PrismPressable
              style={styles.addSourcePill}
              onPress={() => router.push('/onboarding')}
            >
              <Ionicons name="add" size={16} color="#000000" />
              <Text style={styles.addSourceText}>Kaynak</Text>
            </PrismPressable>
          </View>

          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeader}>Hesap</Text>
            <View style={styles.groupBox}>
              <View style={styles.accountBody}>
                <View style={styles.accountTop}>
                  <View style={styles.statusRow}>
                    <View style={styles.onlineDot} />
                    <Text style={styles.statusText}>Çevrimiçi</Text>
                  </View>
                  <Text style={styles.typeTag}>
                    {(activeProfile?.type || 'Xtream').toUpperCase()}
                  </Text>
                </View>

                <Text style={styles.accountName}>{activeProfile?.name || 'Aktif profil yok'}</Text>
                <Text style={styles.accountStats} numberOfLines={1}>
                  {activeProfile?.statsLabel || activeProfile?.serverUrl || 'Yeni kaynak ekleyin'}
                </Text>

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
                          <Text
                            style={[styles.profileChipText, active && styles.profileChipTextActive]}
                          >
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
                      {syncing ? syncMsg || 'Senkronize ediliyor...' : 'Kataloğu güncelle'}
                    </Text>
                  </PrismPressable>

                  {activeProfile ? (
                    <PrismPressable
                      style={styles.deleteBtn}
                      onPress={() => handleDeleteProfile(activeProfile.id, activeProfile.name)}
                    >
                      <Ionicons name="trash-outline" size={17} color="#FF453A" />
                    </PrismPressable>
                  ) : null}
                </View>
              </View>
            </View>
          </View>

          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeader}>Görünüm ve hareket</Text>
            <View style={styles.groupBox}>
              <View style={styles.groupInner}>
                <Text style={styles.rowSub}>Arayüz geçiş yoğunluğu</Text>
                <View style={styles.segmentedRow}>
                  {UI_ANIMATION_OPTIONS.map((opt) => {
                    const active = uiAnimationMode === opt.key;
                    return (
                      <PrismPressable
                        key={opt.key}
                        style={[styles.segBtn, active && styles.segBtnActive]}
                        onPress={() => setUiAnimationMode(opt.key)}
                      >
                        <Text style={[styles.segText, active && styles.segTextActive]}>
                          {opt.label}
                        </Text>
                      </PrismPressable>
                    );
                  })}
                </View>
              </View>
            </View>
          </View>

          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeader}>Video oynatıcı</Text>
            <View style={styles.groupBox}>
              <View style={[styles.groupInner, styles.rowBorder]}>
                <Text style={styles.rowTitle}>Kare hızı</Text>
                <View style={styles.segmentedRow}>
                  {MOTION_OPTIONS.map((opt) => {
                    const active = smoothMotionMode === opt.key;
                    return (
                      <PrismPressable
                        key={opt.key}
                        style={[styles.segBtn, active && styles.segBtnActive]}
                        onPress={() => setSmoothMotionMode(opt.key)}
                      >
                        <Text style={[styles.segText, active && styles.segTextActive]}>
                          {opt.label}
                        </Text>
                      </PrismPressable>
                    );
                  })}
                </View>
              </View>

              <View style={[styles.switchRow, styles.rowBorder]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>Yadif 2x Deinterlace</Text>
                  <Text style={styles.rowSub}>50i/60i yayınları 50/60 FPS olarak işler</Text>
                </View>
                <Switch
                  value={yadif2xEnabled}
                  onValueChange={toggleYadif2x}
                  trackColor={{ false: '#3A3A3C', true: PRISM_COLORS.emeraldOk }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <View style={[styles.groupInner, styles.rowBorder]}>
                <Text style={styles.rowTitle}>Canlı yayın formatı</Text>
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
              </View>

              <View style={styles.groupInner}>
                <Text style={styles.rowTitle}>User-Agent</Text>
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

          {cats.length > 0 ? (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeader}>Gizlilik ve Face ID ({cats.length})</Text>
              <View style={styles.groupBox}>
                {cats.slice(0, 6).map((cat, idx, arr) => (
                  <View
                    key={cat.id}
                    style={[styles.catRow, idx < arr.length - 1 && styles.rowBorder]}
                  >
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
            </View>
          ) : null}

          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeader}>Yedekleme ve altyazı</Text>
            <View style={styles.groupBox}>
              <View style={styles.groupInner}>
                <Text style={styles.rowSub}>
                  {favorites.length} favori, profiller ve izleme geçmişi (.prismbackup)
                </Text>
                <TextInput
                  value={openSubtitlesApiKey}
                  onChangeText={setOpenSubtitlesApiKey}
                  placeholder="OpenSubtitles API anahtarı (isteğe bağlı)"
                  placeholderTextColor={PRISM_COLORS.textMuted}
                  style={styles.input}
                />
                <View style={styles.backupRow}>
                  <PrismPressable style={styles.backupPrimary} onPress={handleExportBackup}>
                    <Ionicons name="share-outline" size={16} color="#000000" />
                    <Text style={styles.backupPrimaryText}>Dışa aktar</Text>
                  </PrismPressable>
                  <PrismPressable style={styles.backupSecondary} onPress={handleImportBackup}>
                    <Ionicons name="download-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.backupSecondaryText}>İçe aktar</Text>
                  </PrismPressable>
                </View>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PRISM_COLORS.oledBlack },
  content: { paddingHorizontal: 16, gap: 24 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  backOrb: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    color: PRISM_COLORS.textPrimary,
    fontSize: 28,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  addSourcePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
  },
  addSourceText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '600',
  },
  sectionBlock: {
    gap: 8,
  },
  sectionHeader: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '500',
    paddingHorizontal: 4,
  },
  groupBox: {
    backgroundColor: PRISM_COLORS.bentoBase,
    borderRadius: 14,
    overflow: 'hidden',
  },
  groupInner: {
    padding: 14,
    gap: 10,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PRISM_COLORS.bentoBorder,
  },
  accountBody: {
    padding: 16,
    gap: 10,
  },
  accountTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  onlineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PRISM_COLORS.emeraldOk,
  },
  statusText: {
    color: PRISM_COLORS.emeraldOk,
    fontSize: 12,
    fontWeight: '500',
  },
  typeTag: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  accountName: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  accountStats: {
    color: PRISM_COLORS.textMuted,
    fontSize: 13,
  },
  profileSwitcher: {
    gap: 8,
    paddingVertical: 2,
  },
  profileChip: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  profileChipActive: {
    backgroundColor: '#FFFFFF',
  },
  profileChipText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  profileChipTextActive: {
    color: '#000000',
    fontWeight: '600',
  },
  accountActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  syncBtn: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  syncBtnText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: '600',
  },
  deleteBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 69, 58, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedRow: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: PRISM_COLORS.bentoElevated,
    padding: 3,
    borderRadius: 10,
  },
  segBtn: {
    flex: 1,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  segText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  segTextActive: {
    color: '#000000',
    fontWeight: '600',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  rowTitle: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '500',
  },
  rowSub: {
    color: PRISM_COLORS.textMuted,
    fontSize: 13,
  },
  uaScroll: { gap: 8 },
  uaChip: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  uaChipActive: {
    backgroundColor: '#FFFFFF',
  },
  uaText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '400',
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
    height: 48,
  },
  catName: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '400',
    flex: 1,
    marginRight: 10,
  },
  catControls: { flexDirection: 'row', gap: 8 },
  catBadgeBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: PRISM_COLORS.bentoElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catBadgeBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  input: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 42,
    color: PRISM_COLORS.textPrimary,
    fontSize: 14,
  },
  backupRow: {
    flexDirection: 'row',
    gap: 10,
  },
  backupPrimary: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  backupPrimaryText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: '600',
  },
  backupSecondary: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  backupSecondaryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '500',
  },
});
