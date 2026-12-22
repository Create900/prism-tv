import React, { useState } from 'react';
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
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { PrismPressable } from '@/components/PrismPressable';
import { SpatialBackdrop } from '@/components/SpatialBackdrop';
import { usePrismStore } from '@/store/usePrismStore';
import { Category, Profile, ProviderType, XtreamAccountInfo } from '@/types/iptv';
import { syncUnifiedProvider } from '@/providers/unifiedSync';
import { parseM3uFile } from '@/providers/m3uAdapter';
import { validateMacAddress } from '@/providers/stalkerAdapter';
import {
  bulkSetCategoriesHidden,
  saveCatalogBatch,
  setPref,
  updateCategoryFlags,
  upsertProfile,
} from '@/db/database';
import { BENTO_CARD_STYLE, PRISM_COLORS } from '@/theme/prismTheme';

const TR_SMART_RX =
  /\b(TR|TURK|TÜRK|ULUSAL|SPOR|BEIN|S SPORT|TIVIBU|TABII|EXXEN|VIP|4K|UHD|BELGESEL|HABER|SINEMA|SİNEMA|COCUK|ÇOCUK)\b/i;

export default function OnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { liveFormat, userAgent, refreshProfiles, bumpCatalogVersion } = usePrismStore();

  const [step, setStep] = useState<'connect' | 'filter'>('connect');
  const [ptype, setPtype] = useState<ProviderType>('xtream');
  const [name, setName] = useState('');
  const [serverUrl, setServerUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [macAddress, setMacAddress] = useState('00:1A:79:00:00:01');

  const [busy, setBusy] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [accountInfo, setAccountInfo] = useState<XtreamAccountInfo | null>(null);
  const [syncedCats, setSyncedCats] = useState<Category[]>([]);

  const finishOnboarding = async () => {
    await refreshProfiles();
    bumpCatalogVersion();
    if (router.canDismiss()) router.dismissAll();
    else router.replace('/(tabs)');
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
      const profileId = `p-${Date.now()}`;
      const playlistDir = `${FileSystem.documentDirectory}playlists`;
      await FileSystem.makeDirectoryAsync(playlistDir, { intermediates: true });
      const persistentUri = `${playlistDir}/${profileId}.m3u`;
      await FileSystem.copyAsync({ from: asset.uri, to: persistentUri });

      const parsed = await parseM3uFile(profileId, persistentUri);
      await saveCatalogBatch(profileId, parsed.categories, parsed.streams);
      const profile: Profile = {
        id: profileId,
        name: name.trim() || asset.name || 'Yerel M3U',
        type: 'm3u',
        serverUrl: persistentUri,
        userAgent,
        active: true,
        lastSyncedAt: new Date().toISOString(),
        statsLabel: `${parsed.streams.length.toLocaleString('tr-TR')} içerik`,
      };
      await upsertProfile(profile);
      await setPref('activeProfileId', profile.id);
      setSyncedCats(parsed.categories);
      setStep('filter');
    } catch (e: any) {
      Alert.alert('M3U Hatası', e?.message || 'Dosya okunamadı.');
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = async () => {
    if (!serverUrl.trim()) {
      Alert.alert('Eksik Bilgi', 'Sunucu URL adresini girin.');
      return;
    }
    if (ptype === 'stalker' && !validateMacAddress(macAddress)) {
      Alert.alert('Geçersiz MAC', 'MAC adresi 00:1A:79:XX:XX:XX formatında olmalıdır.');
      return;
    }
    setBusy(true);
    try {
      const profile: Profile = {
        id: `p-${Date.now()}`,
        name: name.trim() || (ptype === 'xtream' ? 'Xtream Hesabım' : ptype === 'm3u' ? 'M3U Listem' : 'Stalker Portal'),
        type: ptype,
        serverUrl: serverUrl.trim(),
        userAgent,
        active: true,
        username: username.trim(),
        password: password.trim(),
        macAddress: macAddress.trim(),
      };
      const summary = await syncUnifiedProvider(profile, liveFormat, (lbl) => setProgressLabel(lbl));
      setAccountInfo(summary.accountInfo);
      setSyncedCats(summary.categories);
      setStep('filter');
    } catch (e: any) {
      Alert.alert('Bağlantı Hatası', e?.message || 'Sunucuya bağlanılamadı.');
    } finally {
      setBusy(false);
    }
  };

  const applySmartTrFilter = async () => {
    if (syncedCats.length === 0) return;
    await bulkSetCategoriesHidden(
      syncedCats.map((c) => c.id),
      true
    );
    const updated = await Promise.all(
      syncedCats.map(async (c) => {
        const keep = TR_SMART_RX.test(c.name);
        if (keep) await updateCategoryFlags(c.id, { isHidden: false });
        return { ...c, isHidden: !keep };
      })
    );
    setSyncedCats(updated);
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
            { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 36 },
          ]}
        >
          <View style={styles.heroCard}>
            <View style={styles.logoCircle}>
              <Ionicons name="prism" size={26} color="#000000" />
            </View>
            <Text style={styles.kicker}>OBSIDIAN BENTO & TITANIUM</Text>
            <Text style={styles.title}>PrismTV’ye Hoş Geldin</Text>
            <Text style={styles.sub}>
              Xtream Codes, M3U8 veya Stalker Portal kaynağını bağlayarak sinema deneyimini başlat.
            </Text>
          </View>

          {step === 'connect' ? (
            <View style={styles.formCard}>
              <View style={styles.typeRow}>
                {(['xtream', 'm3u', 'stalker'] as const).map((t) => {
                  const active = ptype === t;
                  return (
                    <PrismPressable
                      key={t}
                      style={[styles.typeBtn, active && styles.typeBtnActive]}
                      onPress={() => setPtype(t)}
                    >
                      <Text style={[styles.typeText, active && styles.typeTextActive]}>
                        {t === 'xtream' ? 'Xtream' : t === 'm3u' ? 'M3U8' : 'Stalker'}
                      </Text>
                    </PrismPressable>
                  );
                })}
              </View>

              <TextInput
                style={styles.input}
                placeholder="Profil Adı (ör. Ev IPTV)"
                placeholderTextColor={PRISM_COLORS.textMuted}
                value={name}
                onChangeText={setName}
              />
              <TextInput
                style={styles.input}
                placeholder="Sunucu / Playlist URL (http://...)"
                placeholderTextColor={PRISM_COLORS.textMuted}
                value={serverUrl}
                onChangeText={setServerUrl}
                autoCapitalize="none"
              />

              {ptype === 'xtream' ? (
                <>
                  <TextInput
                    style={styles.input}
                    placeholder="Kullanıcı Adı"
                    placeholderTextColor={PRISM_COLORS.textMuted}
                    value={username}
                    onChangeText={setUsername}
                    autoCapitalize="none"
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="Şifre"
                    placeholderTextColor={PRISM_COLORS.textMuted}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                  />
                </>
              ) : null}

              {ptype === 'stalker' ? (
                <TextInput
                  style={styles.input}
                  placeholder="MAC Adresi (00:1A:79:XX:XX:XX)"
                  placeholderTextColor={PRISM_COLORS.textMuted}
                  value={macAddress}
                  onChangeText={setMacAddress}
                  autoCapitalize="characters"
                />
              ) : null}

              <PrismPressable style={styles.primaryBtn} onPress={handleConnect} disabled={busy}>
                {busy ? (
                  <ActivityIndicator color="#000000" />
                ) : (
                  <Ionicons name="flash" size={17} color="#000000" />
                )}
                <Text style={styles.primaryBtnText}>
                  {busy ? progressLabel || 'Bağlanıyor...' : 'Bağlan ve İndeksle'}
                </Text>
              </PrismPressable>

              {ptype === 'm3u' ? (
                <PrismPressable style={styles.secondaryBtn} onPress={handleImportM3uFile} disabled={busy}>
                  <Ionicons name="document-outline" size={16} color={PRISM_COLORS.titanium} />
                  <Text style={styles.secondaryBtnText}>Dosyadan .m3u Seç</Text>
                </PrismPressable>
              ) : null}
            </View>
          ) : (
            <View style={styles.formCard}>
              <Text style={styles.filterTitle}>
                Katalog Hazır ({syncedCats.length} Kategori)
              </Text>
              {accountInfo ? (
                <Text style={styles.sub}>
                  Durum: {accountInfo.status} · Bitiş: {accountInfo.expDateLabel}
                </Text>
              ) : null}

              <PrismPressable style={styles.secondaryBtn} onPress={applySmartTrFilter}>
                <Ionicons name="sparkles" size={16} color={PRISM_COLORS.titanium} />
                <Text style={styles.secondaryBtnText}>Akıllı TR Filtresi Uygula</Text>
              </PrismPressable>

              {syncedCats.slice(0, 8).map((c) => (
                <View key={c.id} style={styles.catRow}>
                  <Text style={styles.catName} numberOfLines={1}>
                    {c.name}
                  </Text>
                  <Switch
                    value={!c.isHidden}
                    onValueChange={async (val) => {
                      await updateCategoryFlags(c.id, { isHidden: !val });
                      setSyncedCats((prev) =>
                        prev.map((x) => (x.id === c.id ? { ...x, isHidden: !val } : x))
                      );
                    }}
                    trackColor={{ false: '#262933', true: PRISM_COLORS.titanium }}
                  />
                </View>
              ))}

              <PrismPressable style={styles.primaryBtn} onPress={finishOnboarding}>
                <Text style={styles.primaryBtnText}>Uygulamaya Geç</Text>
              </PrismPressable>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PRISM_COLORS.oledBlack },
  content: { paddingHorizontal: 16, gap: 16 },
  heroCard: {
    ...BENTO_CARD_STYLE,
    borderColor: PRISM_COLORS.titaniumBorder,
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  logoCircle: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: PRISM_COLORS.titanium,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  kicker: { color: PRISM_COLORS.titanium, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: PRISM_COLORS.textPrimary, fontSize: 24, fontWeight: '800' },
  sub: { color: PRISM_COLORS.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 18 },
  formCard: { ...BENTO_CARD_STYLE, padding: 16, gap: 12 },
  typeRow: {
    flexDirection: 'row',
    backgroundColor: PRISM_COLORS.oledBlack,
    padding: 4,
    borderRadius: 14,
    gap: 6,
  },
  typeBtn: { flex: 1, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  typeBtnActive: { backgroundColor: PRISM_COLORS.titanium },
  typeText: { color: PRISM_COLORS.textSecondary, fontSize: 13, fontWeight: '700' },
  typeTextActive: { color: '#000000', fontWeight: '800' },
  input: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 46,
    color: PRISM_COLORS.textPrimary,
    fontSize: 14,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 14,
    backgroundColor: PRISM_COLORS.titanium,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  primaryBtnText: { color: '#000000', fontSize: 14, fontWeight: '800' },
  secondaryBtn: {
    height: 44,
    borderRadius: 14,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.titaniumBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryBtnText: { color: PRISM_COLORS.titanium, fontSize: 13, fontWeight: '700' },
  filterTitle: { color: PRISM_COLORS.textPrimary, fontSize: 17, fontWeight: '800' },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: PRISM_COLORS.bentoElevated,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  catName: { color: PRISM_COLORS.textPrimary, fontSize: 13, flex: 1, marginRight: 8 },
});
