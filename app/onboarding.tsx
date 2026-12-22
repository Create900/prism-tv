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
import { PRISM_COLORS } from '@/theme/prismTheme';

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
      Alert.alert('M3U hatası', e?.message || 'Dosya okunamadı.');
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = async () => {
    if (!serverUrl.trim()) {
      Alert.alert('Eksik bilgi', 'Sunucu URL adresini girin.');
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
      Alert.alert('Bağlantı hatası', e?.message || 'Sunucuya bağlanılamadı.');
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
            { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 36 },
          ]}
        >
          <View style={styles.headerBlock}>
            <Text style={styles.title}>PrismTV</Text>
            <Text style={styles.sub}>
              Xtream Codes, M3U8 veya Stalker Portal kaynağınızı bağlayın.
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
                placeholder="Profil adı"
                placeholderTextColor={PRISM_COLORS.textMuted}
                value={name}
                onChangeText={setName}
              />
              <TextInput
                style={styles.input}
                placeholder="Sunucu URL (http://...)"
                placeholderTextColor={PRISM_COLORS.textMuted}
                value={serverUrl}
                onChangeText={setServerUrl}
                autoCapitalize="none"
              />

              {ptype === 'xtream' ? (
                <>
                  <TextInput
                    style={styles.input}
                    placeholder="Kullanıcı adı"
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
                  placeholder="MAC adresi (00:1A:79:XX:XX:XX)"
                  placeholderTextColor={PRISM_COLORS.textMuted}
                  value={macAddress}
                  onChangeText={setMacAddress}
                  autoCapitalize="characters"
                />
              ) : null}

              <PrismPressable style={styles.primaryBtn} onPress={handleConnect} disabled={busy}>
                {busy ? <ActivityIndicator color="#000000" /> : null}
                <Text style={styles.primaryBtnText}>
                  {busy ? progressLabel || 'Bağlanıyor...' : 'Bağlan'}
                </Text>
              </PrismPressable>

              {ptype === 'm3u' ? (
                <PrismPressable style={styles.secondaryBtn} onPress={handleImportM3uFile} disabled={busy}>
                  <Ionicons name="document-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.secondaryBtnText}>Dosyadan .m3u seç</Text>
                </PrismPressable>
              ) : null}
            </View>
          ) : (
            <View style={styles.formCard}>
              <Text style={styles.filterTitle}>
                Katalog hazır ({syncedCats.length} kategori)
              </Text>
              {accountInfo ? (
                <Text style={styles.subLeft}>
                  Durum: {accountInfo.status} · Bitiş: {accountInfo.expDateLabel}
                </Text>
              ) : null}

              <PrismPressable style={styles.secondaryBtn} onPress={applySmartTrFilter}>
                <Text style={styles.secondaryBtnText}>Türkçe kategorileri filtrele</Text>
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
                    trackColor={{ false: '#3A3A3C', true: PRISM_COLORS.emeraldOk }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              ))}

              <PrismPressable style={styles.primaryBtn} onPress={finishOnboarding}>
                <Text style={styles.primaryBtnText}>Başla</Text>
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
  content: { paddingHorizontal: 16, gap: 24 },
  headerBlock: {
    gap: 6,
  },
  title: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 32,
    fontWeight: '600',
    letterSpacing: -0.5,
  },
  sub: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 15,
    lineHeight: 21,
  },
  subLeft: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 13,
  },
  formCard: {
    backgroundColor: PRISM_COLORS.bentoBase,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  typeRow: {
    flexDirection: 'row',
    backgroundColor: PRISM_COLORS.bentoElevated,
    padding: 3,
    borderRadius: 10,
    gap: 4,
  },
  typeBtn: { flex: 1, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  typeBtnActive: { backgroundColor: '#FFFFFF' },
  typeText: { color: PRISM_COLORS.textSecondary, fontSize: 13, fontWeight: '500' },
  typeTextActive: { color: '#000000', fontWeight: '600' },
  input: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 10,
    paddingHorizontal: 14,
    height: 44,
    color: PRISM_COLORS.textPrimary,
    fontSize: 15,
  },
  primaryBtn: {
    height: 44,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  primaryBtnText: { color: '#000000', fontSize: 15, fontWeight: '600' },
  secondaryBtn: {
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '500' },
  filterTitle: { color: PRISM_COLORS.textPrimary, fontSize: 18, fontWeight: '600' },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: PRISM_COLORS.bentoElevated,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  catName: { color: PRISM_COLORS.textPrimary, fontSize: 14, flex: 1, marginRight: 8 },
});
