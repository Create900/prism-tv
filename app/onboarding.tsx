import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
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
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { Category, Profile, ProviderType, XtreamAccountInfo } from '@/types/iptv';
import { syncUnifiedProvider } from '@/providers/unifiedSync';
import { parseM3uFile } from '@/providers/m3uAdapter';
import { validateMacAddress } from '@/providers/stalkerAdapter';
import { bulkSetCategoriesHidden, saveCatalogBatch, setPref, updateCategoryFlags, upsertProfile } from '@/db/database';

const USER_AGENTS = [
  'VLC/3.0.20 LibVLC',
  'IPTVSmartersPlayer/4.0',
  'MAG254/Stalker',
  'AppleCoreMedia/1.0 (iPhone16Pro)',
];

const TR_SMART_RX = /\b(TR|TURK|TÜRK|ULUSAL|SPOR|BEIN|S SPORT|TIVIBU|TABII|EXXEN|VIP|4K|UHD|BELGESEL|HABER|SINEMA|SİNEMA|COCUK|ÇOCUK)\b/i;

export default function OnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { liveFormat, userAgent, setUserAgent, refreshProfiles, bumpCatalogVersion } = usePrismStore();

  const [step, setStep] = useState<'connect' | 'filter'>('connect');
  const [ptype, setPtype] = useState<ProviderType>('xtream');
  const [name, setName] = useState('');
  const [serverUrl, setServerUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [macAddress, setMacAddress] = useState('00:1A:79:00:00:01');

  const [busy, setBusy] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [accountInfo, setAccountInfo] = useState<XtreamAccountInfo | null>(null);
  const [syncedCats, setSyncedCats] = useState<Category[]>([]);
  const [counts, setCounts] = useState({ live: 0, movie: 0, series: 0 });

  const finishOnboarding = async () => {
    await refreshProfiles();
    bumpCatalogVersion();
    if (router.canDismiss()) {
      router.dismissAll();
    } else {
      router.replace('/(tabs)');
    }
  };

  const handleImportM3uFile = async () => {
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        type: ['*/*'],
      });
      if (picked.canceled || !picked.assets?.length) return;
      const asset = picked.assets[0];
      setBusy(true);
      setProgressLabel('M3U dosyası okunuyor...');
      setProgressPct(0.3);
      const profileId = `p-${Date.now()}`;
      const playlistDir = `${FileSystem.documentDirectory}playlists`;
      await FileSystem.makeDirectoryAsync(playlistDir, { intermediates: true });
      const persistentUri = `${playlistDir}/${profileId}.m3u`;
      await FileSystem.copyAsync({ from: asset.uri, to: persistentUri });

      const parsed = await parseM3uFile(profileId, persistentUri);
      const live = parsed.streams.filter((s) => s.kind === 'live').length;
      const movie = parsed.streams.filter((s) => s.kind === 'movie').length;
      const series = parsed.streams.filter((s) => s.kind === 'series').length;

      setProgressLabel(`${parsed.streams.length.toLocaleString('tr-TR')} içerik kaydediliyor...`);
      setProgressPct(0.75);
      await saveCatalogBatch(profileId, parsed.categories, parsed.streams);
      await upsertProfile({
        id: profileId,
        name: name.trim() || asset.name.replace(/\.m3u8?$/i, ''),
        type: 'm3u',
        serverUrl: persistentUri,
        userAgent,
        active: true,
        lastSyncedAt: new Date().toISOString(),
        statsLabel: `${live.toLocaleString('tr-TR')} Kanal · ${(movie + series).toLocaleString('tr-TR')} VOD`,
      });
      await setPref('activeProfileId', profileId);

      setCounts({ live, movie, series });
      setSyncedCats(parsed.categories);
      setStep('filter');
    } catch (e: any) {
      Alert.alert('M3U Dosya Hatası', e?.message || 'Dosya okunamadı.');
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = async () => {
    if (!serverUrl.trim()) {
      Alert.alert('Eksik Bilgi', 'Sunucu veya M3U adresini girin.');
      return;
    }
    if (ptype === 'xtream' && (!username.trim() || !password.trim())) {
      Alert.alert('Eksik Bilgi', 'Xtream kullanıcı adı ve şifresini girin.');
      return;
    }
    let normalizedMac: string | undefined;
    if (ptype === 'stalker') {
      try {
        normalizedMac = validateMacAddress(macAddress);
      } catch (err: unknown) {
        Alert.alert('Geçersiz MAC Adresi', err instanceof Error ? err.message : 'MAC adresi hatalı.');
        return;
      }
    }

    const profile: Profile = {
      id: `p-${Date.now()}`,
      name: name.trim() || (ptype === 'xtream' ? 'Ana IPTV Hesabım' : ptype.toUpperCase()),
      type: ptype,
      serverUrl: serverUrl.trim(),
      userAgent,
      active: true,
      username: username.trim() || undefined,
      password: password.trim() || undefined,
      macAddress: normalizedMac,
    };

    setBusy(true);
    setProgressLabel('Sunucuya bağlanılıyor...');
    setProgressPct(0.08);
    try {
      const summary = await syncUnifiedProvider(profile, liveFormat, (lbl, pct) => {
        setProgressLabel(lbl);
        setProgressPct(pct);
      });
      setAccountInfo(summary.accountInfo);
      setCounts({ live: summary.liveCount, movie: summary.movieCount, series: summary.seriesCount });
      setSyncedCats(summary.categories);
      setStep('filter');
    } catch (e: any) {
      Alert.alert(
        'Bağlantı Kurulamadı',
        `${e?.message || 'Sunucu yanıt vermedi.'}\n\nİpucu: Aşağıdan User-Agent seçeneğini değiştirip tekrar deneyin.`
      );
    } finally {
      setBusy(false);
    }
  };

  const applySmartTrFilter = async () => {
    const keepIds: string[] = [];
    const hideIds: string[] = [];
    const next = syncedCats.map((c) => {
      const keep = TR_SMART_RX.test(c.name);
      if (keep) keepIds.push(c.id);
      else hideIds.push(c.id);
      return { ...c, isHidden: !keep };
    });
    if (keepIds.length === 0) {
      Alert.alert('Bilgi', 'TR etiketi eşleşmedi, tüm kategoriler açık bırakıldı.');
      return;
    }
    await bulkSetCategoriesHidden(keepIds, false);
    await bulkSetCategoriesHidden(hideIds, true);
    setSyncedCats(next);
  };

  const showAllCategories = async () => {
    const allIds = syncedCats.map((c) => c.id);
    await bulkSetCategoriesHidden(allIds, false);
    setSyncedCats(syncedCats.map((c) => ({ ...c, isHidden: false })));
  };

  const toggleSingleCat = async (cat: Category) => {
    const nextHidden = !cat.isHidden;
    await updateCategoryFlags(cat.id, { isHidden: nextHidden });
    setSyncedCats((prev) => prev.map((c) => (c.id === cat.id ? { ...c, isHidden: nextHidden } : c)));
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <SpatialBackdrop />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 28, paddingBottom: Math.max(insets.bottom, 24) + 28 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {step === 'connect' ? (
          <>
            <View style={styles.brandBlock}>
              <View style={styles.logoBadge}>
                <Ionicons name="prism" size={28} color="#FFFFFF" />
              </View>
              <Text style={styles.title}>PrismTV</Text>
              <Text style={styles.subtitle}>
                Kendi IPTV aboneliğini bağla — reklam veya sahte liste yok.
              </Text>
            </View>

            <View style={styles.segmented}>
              {(
                [
                  { id: 'xtream', label: 'Xtream Codes' },
                  { id: 'm3u', label: 'M3U Link' },
                  { id: 'stalker', label: 'Stalker MAC' },
                ] as const
              ).map((item) => (
                <Pressable
                  key={item.id}
                  style={[styles.segBtn, ptype === item.id && styles.segBtnActive]}
                  onPress={() => setPtype(item.id)}
                >
                  <Text style={[styles.segText, ptype === item.id && styles.segTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.formCard}>
              <TextInput
                style={styles.input}
                placeholder="Liste Adı (ör. Salon IPTV)"
                placeholderTextColor="rgba(255,255,255,0.4)"
                value={name}
                onChangeText={setName}
              />
              <TextInput
                style={styles.input}
                placeholder={
                  ptype === 'm3u'
                    ? 'https://sunucu.com/playlist.m3u8'
                    : 'http://sunucu-adresi.com:8080'
                }
                placeholderTextColor="rgba(255,255,255,0.4)"
                value={serverUrl}
                onChangeText={setServerUrl}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
              {ptype === 'xtream' ? (
                <>
                  <TextInput
                    style={styles.input}
                    placeholder="Kullanıcı Adı"
                    placeholderTextColor="rgba(255,255,255,0.4)"
                    value={username}
                    onChangeText={setUsername}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <TextInput
                    style={[styles.input, { borderBottomWidth: 0 }]}
                    placeholder="Şifre"
                    placeholderTextColor="rgba(255,255,255,0.4)"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    autoCapitalize="none"
                  />
                </>
              ) : ptype === 'stalker' ? (
                <TextInput
                  style={[styles.input, { borderBottomWidth: 0 }]}
                  placeholder="MAC Adresi (00:1A:79:...)"
                  placeholderTextColor="rgba(255,255,255,0.4)"
                  value={macAddress}
                  onChangeText={setMacAddress}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
              ) : (
                <Pressable style={styles.fileBtn} onPress={handleImportM3uFile}>
                  <Ionicons name="document-outline" size={18} color="#0A84FF" />
                  <Text style={styles.fileBtnText}>iPhone Dosyalar’dan .m3u Seç</Text>
                </Pressable>
              )}
            </View>

            <Pressable
              style={styles.uaRow}
              onPress={() => {
                const next = USER_AGENTS[(USER_AGENTS.indexOf(userAgent) + 1) % USER_AGENTS.length];
                setUserAgent(next);
              }}
            >
              <Text style={styles.uaLabel}>User-Agent</Text>
              <View style={styles.uaRight}>
                <Text style={styles.uaValue}>{userAgent}</Text>
                <Ionicons name="chevron-forward" size={15} color="rgba(255,255,255,0.45)" />
              </View>
            </Pressable>

            {busy ? (
              <View style={styles.progressCard}>
                <ActivityIndicator color="#FFFFFF" />
                <Text style={styles.progressText}>{progressLabel}</Text>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.round(progressPct * 100)}%` }]} />
                </View>
              </View>
            ) : (
              <Pressable style={styles.primaryBtn} onPress={handleConnect}>
                <Text style={styles.primaryBtnText}>Bağlan ve Listeyi İndir</Text>
              </Pressable>
            )}

            {router.canGoBack() ? (
              <Pressable style={styles.backLink} onPress={() => router.back()}>
                <Text style={styles.backLinkText}>Vazgeç</Text>
              </Pressable>
            ) : null}
          </>
        ) : (
          <>
            <Text style={styles.filterTitle}>Liste İndirildi</Text>
            <Text style={styles.subtitle}>
              {counts.live.toLocaleString('tr-TR')} Kanal · {counts.movie.toLocaleString('tr-TR')} Film · {counts.series.toLocaleString('tr-TR')} Dizi
            </Text>

            {accountInfo ? (
              <View style={styles.accountCard}>
                <View style={styles.accRow}>
                  <Text style={styles.accKey}>Durum</Text>
                  <Text style={[styles.accVal, { color: '#30D158' }]}>{accountInfo.status}</Text>
                </View>
                <View style={styles.accRow}>
                  <Text style={styles.accKey}>Bitiş Tarihi</Text>
                  <Text style={styles.accVal}>{accountInfo.expDateLabel}</Text>
                </View>
                <View style={[styles.accRow, { borderBottomWidth: 0 }]}>
                  <Text style={styles.accKey}>Bağlantı Limiti</Text>
                  <Text style={styles.accVal}>
                    {accountInfo.activeCons} / {accountInfo.maxConnections}
                  </Text>
                </View>
              </View>
            ) : null}

            <View style={styles.quickRow}>
              <Pressable style={styles.quickBtn} onPress={applySmartTrFilter}>
                <Text style={styles.quickBtnText}>Sadece TR & Spor</Text>
              </Pressable>
              <Pressable style={[styles.quickBtn, styles.quickBtnGhost]} onPress={showAllCategories}>
                <Text style={[styles.quickBtnText, { color: '#FFFFFF' }]}>Tümünü Göster</Text>
              </Pressable>
            </View>

            <View style={styles.formCard}>
              {syncedCats.map((cat) => (
                <View key={cat.id} style={styles.catRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.catName} numberOfLines={1}>{cat.name}</Text>
                    <Text style={styles.catKind}>
                      {cat.kind === 'live' ? 'Canlı TV' : cat.kind === 'movie' ? 'Film' : 'Dizi'}
                    </Text>
                  </View>
                  <Switch
                    value={!cat.isHidden}
                    onValueChange={() => toggleSingleCat(cat)}
                    trackColor={{ true: '#30D158' }}
                  />
                </View>
              ))}
            </View>

            <Pressable style={styles.primaryBtn} onPress={finishOnboarding}>
              <Text style={styles.primaryBtnText}>PrismTV’yi Başlat</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#05060B' },
  content: { paddingHorizontal: 20, gap: 16 },
  brandBlock: { alignItems: 'center', marginBottom: 8, gap: 8 },
  logoBadge: {
    width: 62,
    height: 62,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  title: { color: '#FFFFFF', fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  filterTitle: { color: '#FFFFFF', fontSize: 28, fontWeight: '800', letterSpacing: -0.4 },
  subtitle: { color: 'rgba(235,235,245,0.68)', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  segmented: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    padding: 3,
    gap: 3,
  },
  segBtn: { flex: 1, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segBtnActive: { backgroundColor: '#FFFFFF' },
  segText: { color: 'rgba(255,255,255,0.72)', fontSize: 12.5, fontWeight: '700' },
  segTextActive: { color: '#000000' },
  formCard: {
    backgroundColor: 'rgba(20,22,30,0.88)',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  input: {
    height: 50,
    paddingHorizontal: 16,
    color: '#FFFFFF',
    fontSize: 15,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  fileBtn: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  fileBtnText: { color: '#0A84FF', fontSize: 15, fontWeight: '600' },
  uaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(20,22,30,0.82)',
    borderRadius: 14,
    paddingHorizontal: 16,
    height: 46,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  uaLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  uaRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  uaValue: { color: 'rgba(235,235,245,0.6)', fontSize: 12.5 },
  progressCard: {
    backgroundColor: 'rgba(20,22,30,0.9)',
    borderRadius: 16,
    padding: 18,
    alignItems: 'center',
    gap: 10,
  },
  progressText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: '#FFFFFF', borderRadius: 3 },
  primaryBtn: {
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: '#000000', fontSize: 16, fontWeight: '800' },
  backLink: { alignItems: 'center', paddingVertical: 8 },
  backLinkText: { color: 'rgba(255,255,255,0.6)', fontSize: 14, fontWeight: '600' },
  accountCard: {
    backgroundColor: 'rgba(20,22,30,0.88)',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  accRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  accKey: { color: 'rgba(235,235,245,0.65)', fontSize: 14 },
  accVal: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  quickRow: { flexDirection: 'row', gap: 10 },
  quickBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickBtnGhost: { backgroundColor: 'rgba(255,255,255,0.12)' },
  quickBtnText: { color: '#000000', fontSize: 13.5, fontWeight: '700' },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.08)',
    gap: 10,
  },
  catName: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  catKind: { color: 'rgba(235,235,245,0.48)', fontSize: 11.5, marginTop: 1 },
});
