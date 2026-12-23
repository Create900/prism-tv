import React, { useEffect, useRef, useState } from 'react';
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
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as LocalAuthentication from 'expo-local-authentication';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismIcon, PrismSymbolName } from '@/components/PrismIcon';
import { PrismPressable } from '@/components/PrismPressable';
import { usePrismStore } from '@/store/usePrismStore';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { Category, SmoothMotionMode, UiAnimationMode } from '@/types/iptv';
import {
  countDeadStreams,
  deleteProfileAndData,
  getAllCategoriesForProfile,
  getLiveStreamsForHealthCheck,
  getWatchProgressForStream,
  listCategoryFlagsForBackup,
  listWatchProgress,
  markStreamsDead,
  unhideAllDeadStreams,
  updateCategoryFlags,
} from '@/db/database';
import { syncUnifiedProvider } from '@/providers/unifiedSync';
import {
  deleteAutoLocalBackup,
  exportPrismBackup,
  getAutoLocalBackupInfo,
  importPrismBackup,
  restoreAutoLocalBackup,
} from '@/services/backupService';
import { cleanupAllWatchedOfflineDownloads } from '@/services/downloadManager';
import {
  pingIptvServer,
  scanStreamsHealth,
  ServerPingResult,
  StreamHealthScanProgress,
} from '@/services/streamHealthChecker';
import { useTabletLayout } from '@/utils/responsive';

const MOTION_OPTIONS: Array<{ key: SmoothMotionMode; label: string }> = [
  { key: 'off', label: 'Doğal' },
  { key: 'smooth60', label: '60 FPS' },
  { key: 'cinema120', label: '120Hz' },
];

const BUFFER_OPTIONS: Array<{ ms: number; shortLabel: string; label: string }> = [
  { ms: 1500, shortLabel: '1.5 sn', label: 'Hızlı (1.5 sn)' },
  { ms: 4000, shortLabel: '4 sn', label: 'Dengeli (4 sn)' },
  { ms: 7000, shortLabel: '7 sn', label: 'Maksimum Kararlılık (7 sn)' },
];

const USER_AGENTS = [
  'VLC/3.0.20 LibVLC',
  'IPTVSmartersPlayer/4.0',
  'MAG254/Stalker',
  'AppleCoreMedia/1.0 (iPhone16Pro)',
];

function SettingsBadge({
  icon,
  bg,
  iconColor = '#FFFFFF',
}: {
  icon: PrismSymbolName;
  bg: string;
  iconColor?: string;
}) {
  return (
    <View style={[styles.iconBadge, { backgroundColor: bg }]}>
      <PrismIcon name={icon} size={15} color={iconColor} weight="semibold" />
    </View>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isTablet } = useTabletLayout();
  const {
    profiles,
    activeProfileId,
    catalogVersion,
    favorites,
    downloads,
    yadif2xEnabled,
    smoothMotionMode,
    aspectRatioMode,
    networkCachingMs,
    uiAnimationMode,
    liveFormat,
    userAgent,
    openSubtitlesApiKey,
    tmdbApiKey,
    autoDeleteWatchedDownloads,
    autoLocalBackupEnabled,
    toggleYadif2x,
    setSmoothMotionMode,
    setNetworkCachingMs,
    setUiAnimationMode,
    setLiveFormat,
    setUserAgent,
    setOpenSubtitlesApiKey,
    setTmdbApiKey,
    toggleAutoDeleteWatchedDownloads,
    toggleAutoLocalBackupEnabled,
    removeDownloadState,
    refreshProfiles,
    hydrate,
    setActiveProfileId,
    bumpCatalogVersion,
  } = usePrismStore();

  const [cats, setCats] = useState<Category[]>([]);
  const [catSearch, setCatSearch] = useState('');
  const [showAllCats, setShowAllCats] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [autoBackupInfo, setAutoBackupInfo] = useState<{ exists: boolean; modifiedAt?: string }>({
    exists: false,
  });
  const [expandedPanel, setExpandedPanel] = useState<
    null | 'account' | 'engine' | 'format' | 'buffer' | 'backup' | 'categories' | 'health'
  >(null);
  const [pingResult, setPingResult] = useState<ServerPingResult | null>(null);
  const [pinging, setPinging] = useState(false);
  const [healthCatId, setHealthCatId] = useState<string>('all');
  const [scanningHealth, setScanningHealth] = useState(false);
  const [scanProgress, setScanProgress] = useState<StreamHealthScanProgress | null>(null);
  const [hiddenDeadCount, setHiddenDeadCount] = useState(0);
  const scanAbortRef = useRef<AbortController | null>(null);

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null;

  const runServerPing = async () => {
    if (!activeProfile?.serverUrl) {
      setPingResult(null);
      return;
    }
    setPinging(true);
    try {
      const res = await pingIptvServer(activeProfile.serverUrl, userAgent);
      setPingResult(res);
    } finally {
      setPinging(false);
    }
  };

  useEffect(() => {
    runServerPing().catch(() => {});
  }, [activeProfile?.id, activeProfile?.serverUrl]);

  useEffect(() => {
    if (!activeProfileId) {
      setHiddenDeadCount(0);
      return;
    }
    countDeadStreams(activeProfileId).then(setHiddenDeadCount).catch(() => {});
  }, [activeProfileId, expandedPanel]);

  useEffect(() => {
    getAutoLocalBackupInfo().then(setAutoBackupInfo).catch(() => {});
  }, [expandedPanel]);

  useEffect(() => {
    if (!activeProfileId) {
      setCats([]);
      return;
    }
    getAllCategoriesForProfile(activeProfileId).then(setCats).catch(() => {});
  }, [activeProfileId, catalogVersion]);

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

  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
    };
  }, []);

  const handleExportBackup = async () => {
    try {
      const [flags, watchProgress] = await Promise.all([
        listCategoryFlagsForBackup(),
        listWatchProgress(),
      ]);
      await exportPrismBackup({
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
          tmdbApiKey,
          autoDeleteWatchedDownloads,
          networkCachingMs,
          aspectRatioMode,
        },
      });
      Alert.alert('Yedek oluşturuldu', 'PrismTV yedeği paylaşıma hazırlandı.');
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
      bumpCatalogVersion();
      const freshProfileId = usePrismStore.getState().activeProfileId;
      if (freshProfileId) {
        getAllCategoriesForProfile(freshProfileId).then(setCats).catch(() => {});
      }
      Alert.alert(
        'Yedek yüklendi',
        `${payload.profiles.length} profil, ${flags.hiddenCategoryIds.length} gizli kategori, ${prog.length} izleme kaydı aktarıldı.`
      );
    } catch (e: any) {
      Alert.alert('İçe aktarma hatası', e?.message || 'Dosya okunamadı.');
    }
  };

  const handleRestoreAutoBackup = async () => {
    try {
      const payload = await restoreAutoLocalBackup();
      await hydrate();
      bumpCatalogVersion();
      const freshProfileId = usePrismStore.getState().activeProfileId;
      if (freshProfileId) {
        getAllCategoriesForProfile(freshProfileId).then(setCats).catch(() => {});
      }
      Alert.alert(
        'Otomatik Yedek Yüklendi',
        `${payload.profiles.length} profil ve ${payload.watchProgress?.length ?? 0} izleme kaydı geri yüklendi.`
      );
    } catch (e: any) {
      Alert.alert('Geri yükleme hatası', e?.message || 'Otomatik yedek okunamadı.');
    }
  };

  const togglePanel = (key: NonNullable<typeof expandedPanel>) => {
    Haptics.selectionAsync().catch(() => {});
    setExpandedPanel((prev) => (prev === key ? null : key));
  };

  const handleStartHealthScan = async () => {
    if (!activeProfileId) return;
    if (scanningHealth) {
      scanAbortRef.current?.abort();
      setScanningHealth(false);
      return;
    }
    const controller = new AbortController();
    scanAbortRef.current = controller;
    setScanningHealth(true);
    setScanProgress(null);
    try {
      const targets = await getLiveStreamsForHealthCheck(activeProfileId, healthCatId, 80);
      if (targets.length === 0) {
        Alert.alert('Bilgi', 'Taranacak canlı kanal bulunamadı.');
        return;
      }
      const result = await scanStreamsHealth({
        streams: targets,
        userAgent,
        concurrency: 6,
        signal: controller.signal,
        onProgress: (p) => setScanProgress(p),
      });
      setScanProgress(result);
    } finally {
      setScanningHealth(false);
    }
  };

  const handleHideDeadStreams = async () => {
    if (!activeProfileId || !scanProgress?.deadIds.length) return;
    await markStreamsDead(scanProgress.deadIds, true);
    const count = scanProgress.deadIds.length;
    setScanProgress(null);
    setHiddenDeadCount(await countDeadStreams(activeProfileId));
    bumpCatalogVersion();
    Alert.alert('Temizlendi', `${count} ölü kanal listeden gizlendi.`);
  };

  const handleUnhideDeadStreams = async () => {
    if (!activeProfileId) return;
    await unhideAllDeadStreams(activeProfileId);
    setHiddenDeadCount(0);
    bumpCatalogVersion();
    Alert.alert('Geri Açıldı', 'Gizlenen tüm ölü kanallar tekrar listeye eklendi.');
  };

  const motionLabel =
    MOTION_OPTIONS.find((m) => m.key === smoothMotionMode)?.label ?? '60 FPS';
  const bufferLabel =
    BUFFER_OPTIONS.find((b) => b.ms === networkCachingMs)?.shortLabel ?? '4 sn';
  const animEnabled = uiAnimationMode !== 'off';

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
    <ScrollView
      style={styles.screen}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(insets.top + 8, 24),
          paddingBottom: Math.max(insets.bottom + 32, 48),
        },
        isTablet && {
          maxWidth: 680,
          width: '100%',
          alignSelf: 'center',
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={styles.largeTitle}>Ayarlar</Text>
        {router.canGoBack() ? (
          <PrismPressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              router.back();
            }}
            accessibilityLabel="Kapat"
          >
            <LiquidGlassSurface
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                alignItems: 'center',
                justifyContent: 'center',
              }}
              interactive
            >
              <PrismIcon name="xmark" size={15} color="#FFFFFF" weight="semibold" />
            </LiquidGlassSurface>
          </PrismPressable>
        ) : null}
      </View>

      {/* Group 1: IPTV Hesabı */}
      <View style={styles.group}>
        <PrismPressable style={styles.row} onPress={() => togglePanel('account')}>
          <View style={styles.rowLeft}>
            <SettingsBadge icon="person.crop.circle" bg={PRISM_COLORS.iosBlue} />
            <Text style={styles.rowLabel}>IPTV Hesabı</Text>
          </View>
          <View style={styles.rowRight}>
            <Text style={styles.rowValue} numberOfLines={1}>
              {activeProfile ? `${activeProfile.type.toUpperCase()} Aktif` : 'Bağlı Değil'}
            </Text>
            <PrismIcon name="chevron.right" size={14} color={PRISM_COLORS.textSecondary} />
          </View>
        </PrismPressable>

        {expandedPanel === 'account' ? (
          <View style={styles.expandedArea}>
            {profiles.map((p) => {
              const isAct = p.id === activeProfileId;
              return (
                <PrismPressable
                  key={p.id}
                  style={styles.subRow}
                  onPress={() => setActiveProfileId(p.id)}
                  onLongPress={() => handleDeleteProfile(p.id, p.name)}
                >
                  <Text style={[styles.subText, isAct && { color: '#FFFFFF', fontWeight: '600' }]}>
                    {p.name} ({p.type.toUpperCase()})
                  </Text>
                  {isAct ? (
                    <PrismIcon name="checkmark" size={14} color={PRISM_COLORS.iosBlue} />
                  ) : null}
                </PrismPressable>
              );
            })}
            {activeProfile ? (
              <View style={styles.pingBanner}>
                <View style={styles.pingLeft}>
                  <View
                    style={[
                      styles.pingDot,
                      {
                        backgroundColor: pinging
                          ? PRISM_COLORS.textSecondary
                          : pingResult?.tier === 'excellent'
                            ? PRISM_COLORS.iosGreen
                            : pingResult?.tier === 'medium'
                              ? '#FFD60A'
                              : PRISM_COLORS.liveRed,
                      },
                    ]}
                  />
                  <Text style={styles.pingText} numberOfLines={1}>
                    {pinging
                      ? 'Sunucu gecikmesi ölçülüyor...'
                      : pingResult
                        ? `Ping Testi: ${pingResult.label}`
                        : 'Ping Testi'}
                  </Text>
                </View>
                <PrismPressable
                  style={styles.pingRefreshBtn}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    void runServerPing();
                  }}
                  disabled={pinging}
                >
                  <Text style={styles.pingRefreshText}>{pinging ? '...' : 'Ölç'}</Text>
                </PrismPressable>
              </View>
            ) : null}
            <View style={styles.inlineActions}>
              <PrismPressable
                style={styles.inlinePill}
                onPress={handleResync}
                disabled={syncing || !activeProfile}
              >
                {syncing ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <PrismIcon name="arrow.triangle.2.circlepath" size={14} color="#FFFFFF" />
                )}
                <Text style={styles.inlinePillText}>
                  {syncing ? syncMsg || 'Senkronize ediliyor...' : 'Listeyi Yenile'}
                </Text>
              </PrismPressable>
              <PrismPressable
                style={styles.inlinePill}
                onPress={() => router.push('/onboarding')}
              >
                <PrismIcon name="plus" size={14} color="#FFFFFF" />
                <Text style={styles.inlinePillText}>Hesap Ekle</Text>
              </PrismPressable>
            </View>
          </View>
        ) : null}
      </View>

      {/* Group 2: Playback & Engine */}
      <View style={styles.group}>
        <PrismPressable style={styles.row} onPress={() => togglePanel('engine')}>
          <View style={styles.rowLeft}>
            <SettingsBadge icon="play.fill" bg={PRISM_COLORS.iosIndigo} />
            <Text style={styles.rowLabel}>Video Motoru & 60 FPS</Text>
          </View>
          <View style={styles.rowRight}>
            <Text style={styles.rowValue}>{motionLabel}</Text>
            <PrismIcon name="chevron.right" size={14} color={PRISM_COLORS.textSecondary} />
          </View>
        </PrismPressable>

        {expandedPanel === 'engine' ? (
          <View style={styles.expandedArea}>
            <View style={styles.chipRow}>
              {MOTION_OPTIONS.map((opt) => {
                const active = smoothMotionMode === opt.key;
                return (
                  <PrismPressable
                    key={opt.key}
                    style={[styles.miniChip, active && styles.miniChipActive]}
                    onPress={() => setSmoothMotionMode(opt.key)}
                  >
                    <Text style={[styles.miniChipText, active && { color: '#000000' }]}>
                      {opt.label}
                    </Text>
                  </PrismPressable>
                );
              })}
            </View>
            <View style={styles.subRow}>
              <Text style={styles.subText}>YADIF 2x Deinterlace (50i → 50p)</Text>
              <Switch
                value={yadif2xEnabled}
                onValueChange={toggleYadif2x}
                trackColor={{ false: PRISM_COLORS.bentoPressed, true: PRISM_COLORS.iosGreen }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>
        ) : null}

        <PrismPressable style={[styles.row, styles.rowBorder]} onPress={() => togglePanel('format')}>
          <View style={styles.rowLeft}>
            <SettingsBadge icon="antenna.radiowaves.left.and.right" bg={PRISM_COLORS.bentoPressed} />
            <Text style={styles.rowLabel}>Akış Formatı</Text>
          </View>
          <View style={styles.rowRight}>
            <Text style={styles.rowValue}>{liveFormat === 'ts' ? 'MPEG-TS' : 'HLS'}</Text>
            <PrismIcon name="chevron.right" size={14} color={PRISM_COLORS.textSecondary} />
          </View>
        </PrismPressable>

        {expandedPanel === 'format' ? (
          <View style={styles.expandedArea}>
            <View style={styles.chipRow}>
              {(['ts', 'm3u8'] as const).map((fmt) => {
                const active = liveFormat === fmt;
                return (
                  <PrismPressable
                    key={fmt}
                    style={[styles.miniChip, active && styles.miniChipActive]}
                    onPress={() => setLiveFormat(fmt)}
                  >
                    <Text style={[styles.miniChipText, active && { color: '#000000' }]}>
                      {fmt === 'ts' ? 'MPEG-TS (.ts)' : 'HLS (.m3u8)'}
                    </Text>
                  </PrismPressable>
                );
              })}
            </View>
            <Text style={styles.subHint}>User-Agent:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.chipRow}>
                {USER_AGENTS.map((ua) => {
                  const active = userAgent === ua;
                  return (
                    <PrismPressable
                      key={ua}
                      style={[styles.miniChip, active && styles.miniChipActive]}
                      onPress={() => setUserAgent(ua)}
                    >
                      <Text style={[styles.miniChipText, active && { color: '#000000' }]}>
                        {ua.split('/')[0]}
                      </Text>
                    </PrismPressable>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        ) : null}

        <PrismPressable style={[styles.row, styles.rowBorder]} onPress={() => togglePanel('buffer')}>
          <View style={styles.rowLeft}>
            <SettingsBadge icon="externaldrive.fill" bg={PRISM_COLORS.iosBlue} />
            <Text style={styles.rowLabel}>Akış Tamponu (Donma Önleyici)</Text>
          </View>
          <View style={styles.rowRight}>
            <Text style={styles.rowValue}>{bufferLabel}</Text>
            <PrismIcon name="chevron.right" size={14} color={PRISM_COLORS.textSecondary} />
          </View>
        </PrismPressable>

        {expandedPanel === 'buffer' ? (
          <View style={styles.expandedArea}>
            <View style={styles.chipRow}>
              {BUFFER_OPTIONS.map((opt) => {
                const active = networkCachingMs === opt.ms;
                return (
                  <PrismPressable
                    key={opt.ms}
                    style={[styles.miniChip, active && styles.miniChipActive]}
                    onPress={() => setNetworkCachingMs(opt.ms)}
                  >
                    <Text style={[styles.miniChipText, active && { color: '#000000' }]}>
                      {opt.label}
                    </Text>
                  </PrismPressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={[styles.row, styles.rowBorder]}>
          <View style={styles.rowLeft}>
            <SettingsBadge icon="sparkles" bg={PRISM_COLORS.iosBlue} />
            <Text style={styles.rowLabel}>Animasyonlar</Text>
          </View>
          <Switch
            value={animEnabled}
            onValueChange={(val) => {
              const mode: UiAnimationMode = val ? 'subtle' : 'off';
              setUiAnimationMode(mode);
            }}
            trackColor={{ false: PRISM_COLORS.bentoPressed, true: PRISM_COLORS.iosGreen }}
            thumbColor="#FFFFFF"
          />
        </View>

        <View style={[styles.row, styles.rowBorder]}>
          <View style={styles.rowLeft}>
            <SettingsBadge icon="trash" bg={PRISM_COLORS.bentoPressed} />
            <Text style={styles.rowLabel}>İzlenen İndirmeleri Otomatik Sil</Text>
          </View>
          <Switch
            value={autoDeleteWatchedDownloads}
            onValueChange={() => {
              const willEnable = !autoDeleteWatchedDownloads;
              toggleAutoDeleteWatchedDownloads();
              if (willEnable) {
                cleanupAllWatchedOfflineDownloads(
                  downloads,
                  getWatchProgressForStream,
                  removeDownloadState
                ).catch(() => {});
              }
            }}
            trackColor={{ false: PRISM_COLORS.bentoPressed, true: PRISM_COLORS.iosGreen }}
            thumbColor="#FFFFFF"
          />
        </View>
      </View>

      {/* Group 3: Security, Categories & Backup */}
      <View style={styles.group}>
        <PrismPressable style={styles.row} onPress={() => togglePanel('categories')}>
          <View style={styles.rowLeft}>
            <SettingsBadge icon="lock.fill" bg={PRISM_COLORS.iosGreen} iconColor="#000000" />
            <Text style={styles.rowLabel}>
              {Platform.OS === 'android' ? 'Kategoriler & Parmak İzi / Kilit' : 'Kategoriler & Face ID'}
            </Text>
          </View>
          <View style={styles.rowRight}>
            <Text style={styles.rowValue}>{cats.length} Kategori</Text>
            <PrismIcon name="chevron.right" size={14} color={PRISM_COLORS.textSecondary} />
          </View>
        </PrismPressable>

        {expandedPanel === 'categories' ? (
          <View style={styles.expandedArea}>
            <TextInput
              value={openSubtitlesApiKey}
              onChangeText={setOpenSubtitlesApiKey}
              placeholder="OpenSubtitles API Key (isteğe bağlı)"
              placeholderTextColor={PRISM_COLORS.textSecondary}
              style={styles.apiInput}
            />
            <TextInput
              value={tmdbApiKey}
              onChangeText={setTmdbApiKey}
              placeholder="TMDB API Key — 4K Afiş/Özet/Fragman (isteğe bağlı)"
              placeholderTextColor={PRISM_COLORS.textSecondary}
              style={styles.apiInput}
            />
            <TextInput
              value={catSearch}
              onChangeText={(txt) => {
                setCatSearch(txt);
                setShowAllCats(false);
              }}
              placeholder="Kategori ara..."
              placeholderTextColor={PRISM_COLORS.textSecondary}
              style={styles.apiInput}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {(() => {
              const q = catSearch.trim().toLowerCase();
              const filteredCats = q ? cats.filter((c) => c.name.toLowerCase().includes(q)) : cats;
              const visibleCats = showAllCats ? filteredCats : filteredCats.slice(0, 40);
              return (
                <>
                  {visibleCats.map((c) => (
                    <View key={c.id} style={styles.subRow}>
                      <Text style={styles.subText} numberOfLines={1}>
                        {c.name}
                      </Text>
                      <View style={styles.inlineActions}>
                        <PrismPressable
                          onPress={async () => {
                            await updateCategoryFlags(c.id, { isHidden: !c.isHidden });
                            setCats(await getAllCategoriesForProfile(activeProfileId!));
                            bumpCatalogVersion();
                          }}
                        >
                          <Text style={styles.flagLink}>{c.isHidden ? 'Gizli' : 'Görünür'}</Text>
                        </PrismPressable>
                        <PrismPressable
                          onPress={async () => {
                            if (c.isLocked && Platform.OS !== 'web') {
                              const hasHw = await LocalAuthentication.hasHardwareAsync().catch(() => false);
                              if (hasHw) {
                                const auth = await LocalAuthentication.authenticateAsync({
                                  promptMessage: 'Kategori kilidini kaldırmak için doğrulayın',
                                  cancelLabel: 'İptal',
                                }).catch(() => ({ success: false }));
                                if (!auth.success) return;
                              }
                            }
                            await updateCategoryFlags(c.id, { isLocked: !c.isLocked });
                            setCats(await getAllCategoriesForProfile(activeProfileId!));
                            bumpCatalogVersion();
                          }}
                        >
                          <Text style={styles.flagLink}>{c.isLocked ? 'Kilitli' : 'Açık'}</Text>
                        </PrismPressable>
                      </View>
                    </View>
                  ))}
                  {!showAllCats && filteredCats.length > 40 ? (
                    <PrismPressable
                      style={styles.inlinePill}
                      onPress={() => setShowAllCats(true)}
                    >
                      <Text style={styles.inlinePillText}>
                        Tümünü Göster ({filteredCats.length})
                      </Text>
                    </PrismPressable>
                  ) : null}
                </>
              );
            })()}
          </View>
        ) : null}

        <PrismPressable style={[styles.row, styles.rowBorder]} onPress={() => togglePanel('health')}>
          <View style={styles.rowLeft}>
            <SettingsBadge icon="antenna.radiowaves.left.and.right" bg={PRISM_COLORS.liveRed} />
            <Text style={styles.rowLabel}>Ölü Kanal Tarayıcı</Text>
          </View>
          <View style={styles.rowRight}>
            <Text style={styles.rowValue}>
              {hiddenDeadCount > 0 ? `${hiddenDeadCount} Gizli` : 'Tara'}
            </Text>
            <PrismIcon name="chevron.right" size={14} color={PRISM_COLORS.textSecondary} />
          </View>
        </PrismPressable>

        {expandedPanel === 'health' ? (
          <View style={styles.expandedArea}>
            <Text style={styles.subHint}>
              Seçili kategorideki canlı yayınlara paralel bağlantı testi atarak çalışmayan kanalları gizler.
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.chipRow}>
                <PrismPressable
                  style={[styles.miniChip, healthCatId === 'all' && styles.miniChipActive]}
                  onPress={() => setHealthCatId('all')}
                >
                  <Text style={[styles.miniChipText, healthCatId === 'all' && { color: '#000000' }]}>
                    Tümü (İlk 80)
                  </Text>
                </PrismPressable>
                {cats
                  .filter((c) => c.kind === 'live')
                  .map((c) => {
                    const active = healthCatId === c.id;
                    return (
                      <PrismPressable
                        key={c.id}
                        style={[styles.miniChip, active && styles.miniChipActive]}
                        onPress={() => setHealthCatId(c.id)}
                      >
                        <Text
                          style={[styles.miniChipText, active && { color: '#000000' }]}
                          numberOfLines={1}
                        >
                          {c.name}
                        </Text>
                      </PrismPressable>
                    );
                  })}
              </View>
            </ScrollView>

            {scanProgress ? (
              <Text style={styles.subText}>
                {scanProgress.checked} / {scanProgress.total} tarandı • {scanProgress.aliveCount} canlı •{' '}
                {scanProgress.deadIds.length} ölü
              </Text>
            ) : null}

            <View style={styles.inlineActions}>
              <PrismPressable
                style={styles.inlinePill}
                onPress={handleStartHealthScan}
                disabled={!activeProfileId}
              >
                {scanningHealth ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <PrismIcon name="speedometer" size={14} color="#FFFFFF" />
                )}
                <Text style={styles.inlinePillText}>
                  {scanningHealth ? 'Taramayı Durdur' : 'Ölü Kanalları Tara'}
                </Text>
              </PrismPressable>

              {scanProgress && scanProgress.deadIds.length > 0 && !scanningHealth ? (
                <PrismPressable
                  style={[styles.inlinePill, { backgroundColor: PRISM_COLORS.liveRed }]}
                  onPress={handleHideDeadStreams}
                >
                  <PrismIcon name="trash" size={14} color="#FFFFFF" />
                  <Text style={styles.inlinePillText}>
                    Ölü Kanalları Gizle ({scanProgress.deadIds.length})
                  </Text>
                </PrismPressable>
              ) : null}

              {hiddenDeadCount > 0 ? (
                <PrismPressable style={styles.inlinePill} onPress={handleUnhideDeadStreams}>
                  <PrismIcon name="arrow.triangle.2.circlepath" size={14} color="#FFFFFF" />
                  <Text style={styles.inlinePillText}>
                    Gizlileri Geri Aç ({hiddenDeadCount})
                  </Text>
                </PrismPressable>
              ) : null}
            </View>
          </View>
        ) : null}

        <PrismPressable style={[styles.row, styles.rowBorder]} onPress={() => togglePanel('backup')}>
          <View style={styles.rowLeft}>
            <SettingsBadge icon="externaldrive.fill" bg={PRISM_COLORS.iosBlue} />
            <Text style={styles.rowLabel}>Yedekleme</Text>
          </View>
          <View style={styles.rowRight}>
            <Text style={styles.rowValue}>Yerel / iCloud</Text>
            <PrismIcon name="chevron.right" size={14} color={PRISM_COLORS.textSecondary} />
          </View>
        </PrismPressable>

        {expandedPanel === 'backup' ? (
          <View style={styles.expandedArea}>
            <View style={styles.subRow}>
              <Text style={styles.subText}>
                Otomatik Yerel Yedek (Dosyalar &gt; PrismTV)
              </Text>
              <Switch
                value={autoLocalBackupEnabled}
                onValueChange={toggleAutoLocalBackupEnabled}
                trackColor={{ false: '#39393D', true: PRISM_COLORS.iosGreen }}
                thumbColor="#FFFFFF"
              />
            </View>
            <Text style={styles.subHint}>
              Hesap bilgileri cihazdaki Dosyalar &gt; PrismTV klasörüne JSON olarak kaydedilir.
            </Text>
            <Text style={styles.subHint}>
              {autoBackupInfo.exists
                ? `Son Otomatik Yerel Yedek: ${autoBackupInfo.modifiedAt || 'Mevcut'}`
                : 'Henüz oluşturulmuş otomatik yerel yedek yok.'}
            </Text>
            <View style={styles.inlineActions}>
              <PrismPressable style={styles.inlinePill} onPress={handleExportBackup}>
                <PrismIcon name="square.and.arrow.up" size={14} color="#FFFFFF" />
                <Text style={styles.inlinePillText}>Yedek Al</Text>
              </PrismPressable>
              <PrismPressable style={styles.inlinePill} onPress={handleImportBackup}>
                <PrismIcon name="doc.text" size={14} color="#FFFFFF" />
                <Text style={styles.inlinePillText}>Yedek Yükle</Text>
              </PrismPressable>
              <PrismPressable style={styles.inlinePill} onPress={handleRestoreAutoBackup}>
                <PrismIcon name="arrow.triangle.2.circlepath" size={14} color="#FFFFFF" />
                <Text style={styles.inlinePillText}>Son Otomatik Yedekten Geri Yükle</Text>
              </PrismPressable>
              {autoBackupInfo.exists ? (
                <PrismPressable
                  style={styles.inlinePill}
                  onPress={async () => {
                    await deleteAutoLocalBackup();
                    setAutoBackupInfo({ exists: false });
                    Alert.alert('Silindi', 'Otomatik yerel yedek dosyası cihazdan silindi.');
                  }}
                >
                  <PrismIcon name="trash" size={14} color="#FF453A" />
                  <Text style={[styles.inlinePillText, { color: '#FF453A' }]}>
                    Otomatik Yedeği Sil
                  </Text>
                </PrismPressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>

      {activeProfile ? (
        <View style={styles.group}>
          <PrismPressable
            style={styles.row}
            onPress={() => handleDeleteProfile(activeProfile.id, activeProfile.name)}
          >
            <Text style={styles.destructiveText}>Aktif Hesabı Kaldır</Text>
          </PrismPressable>
        </View>
      ) : null}
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: PRISM_COLORS.oledBlack,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 124,
    gap: 22,
  },
  largeTitle: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#FFFFFF',
  },
  group: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 12,
    overflow: 'hidden',
  },
  row: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PRISM_COLORS.bentoPressed,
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
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: '400',
    color: '#FFFFFF',
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '45%',
  },
  rowValue: {
    fontSize: 15,
    color: PRISM_COLORS.textSecondary,
  },
  expandedArea: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PRISM_COLORS.bentoPressed,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 4,
  },
  subText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
    flex: 1,
  },
  subHint: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
  },
  inlineActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  inlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PRISM_COLORS.bentoPressed,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9999,
  },
  inlinePillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '500',
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  miniChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
    backgroundColor: PRISM_COLORS.bentoPressed,
  },
  miniChipActive: {
    backgroundColor: '#FFFFFF',
  },
  miniChipText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  apiInput: {
    backgroundColor: PRISM_COLORS.surfaceCard,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: '#FFFFFF',
    fontSize: 13,
  },
  flagLink: {
    color: PRISM_COLORS.iosBlue,
    fontSize: 12,
    fontWeight: '500',
  },
  destructiveText: {
    color: PRISM_COLORS.liveRed,
    fontSize: 15,
    fontWeight: '500',
  },
  pingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: PRISM_COLORS.surfaceCard,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 10,
  },
  pingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  pingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  pingText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flex: 1,
  },
  pingRefreshBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
    backgroundColor: PRISM_COLORS.bentoPressed,
  },
  pingRefreshText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
});
