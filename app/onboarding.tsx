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
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { LiquidGlassSurface } from '@/components/LiquidGlassSurface';
import { PrismIcon } from '@/components/PrismIcon';
import { PrismPressable } from '@/components/PrismPressable';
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
import { useTabletLayout } from '@/utils/responsive';

const TR_SMART_RX =
  /\b(TR|TURK|TÜRK|ULUSAL|SPOR|BEIN|S SPORT|TIVIBU|TABII|EXXEN|VIP|4K|UHD|BELGESEL|HABER|SINEMA|SİNEMA|COCUK|ÇOCUK)\b/i;

const AUTH_TABS: Array<{ key: ProviderType; label: string }> = [
  { key: 'xtream', label: 'Xtream Codes' },
  { key: 'm3u', label: 'M3U Link' },
  { key: 'stalker', label: 'Stalker MAC' },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isTablet } = useTabletLayout();
  const { liveFormat, userAgent, refreshProfiles, setActiveProfileId, bumpCatalogVersion } =
    usePrismStore();

  const [step, setStep] = useState<'connect' | 'filter'>('connect');
  const [ptype, setPtype] = useState<ProviderType>('xtream');
  const [name, setName] = useState('');
  const [serverUrl, setServerUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [macAddress, setMacAddress] = useState('00:1A:79:00:00:01');

  const [busy, setBusy] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [accountInfo, setAccountInfo] = useState<XtreamAccountInfo | null>(null);
  const [syncedCats, setSyncedCats] = useState<Category[]>([]);
  const [syncedProfileId, setSyncedProfileId] = useState<string | null>(null);
  const [catFilterQuery, setCatFilterQuery] = useState('');
  const [showAllFilterCats, setShowAllFilterCats] = useState(false);

  const finishOnboarding = async () => {
    await refreshProfiles();
    if (syncedProfileId) {
      await setActiveProfileId(syncedProfileId);
    }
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
      setSyncedProfileId(profile.id);
      setSyncedCats(parsed.categories);
      setStep('filter');
    } catch (e: any) {
      Alert.alert('M3U hatası', e?.message || 'Dosya okunamadı.');
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = async () => {
    setErrorMsg('');
    if (!serverUrl.trim()) {
      setErrorMsg('Sunucu URL adresini girin.');
      Alert.alert('Eksik bilgi', 'Sunucu URL adresini girin.');
      return;
    }
    if (ptype === 'stalker' && !validateMacAddress(macAddress)) {
      setErrorMsg('MAC adresi 00:1A:79:XX:XX:XX formatında olmalıdır.');
      Alert.alert('Geçersiz MAC', 'MAC adresi 00:1A:79:XX:XX:XX formatında olmalıdır.');
      return;
    }
    setBusy(true);
    try {
      const profile: Profile = {
        id: `p-${Date.now()}`,
        name:
          name.trim() ||
          (ptype === 'xtream'
            ? 'Xtream Hesabım'
            : ptype === 'm3u'
              ? 'M3U Listem'
              : 'Stalker Portal'),
        type: ptype,
        serverUrl: serverUrl.trim(),
        userAgent,
        active: true,
        username: username.trim(),
        password: password.trim(),
        macAddress: ptype === 'stalker' ? macAddress.trim().toUpperCase() : undefined,
      };
      const res = await syncUnifiedProvider(profile, liveFormat, (lbl) => setProgressLabel(lbl));
      setAccountInfo(res.accountInfo ?? null);
      setSyncedProfileId(profile.id);
      setSyncedCats(res.categories);
      setStep('filter');
    } catch (e: any) {
      const msg = e?.message || 'Sunucuya bağlanılamadı.';
      setErrorMsg(msg);
      Alert.alert('Bağlantı hatası', msg);
    } finally {
      setBusy(false);
      setProgressLabel('');
    }
  };

  const applySmartTurkishFilter = async () => {
    const hiddenIds = syncedCats.filter((c) => !TR_SMART_RX.test(c.name)).map((c) => c.id);
    const shownIds = syncedCats.filter((c) => TR_SMART_RX.test(c.name)).map((c) => c.id);
    await bulkSetCategoriesHidden(hiddenIds, true);
    await bulkSetCategoriesHidden(shownIds, false);
    setSyncedCats((prev) => prev.map((c) => ({ ...c, isHidden: !TR_SMART_RX.test(c.name) })));
  };

  const toggleCatHidden = async (cat: Category) => {
    const next = !cat.isHidden;
    await updateCategoryFlags(cat.id, { isHidden: next });
    setSyncedCats((prev) => prev.map((c) => (c.id === cat.id ? { ...c, isHidden: next } : c)));
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(insets.top + 24, 56),
            paddingBottom: Math.max(insets.bottom + 24, 36),
          },
          isTablet && {
            maxWidth: 680,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {step === 'connect' ? (
          <>
            {router.canGoBack() ? (
              <PrismPressable
                onPress={() => router.back()}
                style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}
                accessibilityLabel="Geri"
              >
                <PrismIcon name="chevron.left" size={16} color={PRISM_COLORS.textSecondary} />
                <Text style={{ color: PRISM_COLORS.textSecondary, fontSize: 14, fontWeight: '600' }}>
                  Geri
                </Text>
              </PrismPressable>
            ) : null}
            {/* Real PrismTV App Icon (72x72, borderRadius 18) + Title */}
            <View style={styles.heroHeader}>
              <Image
                source={require('../assets/icon.png')}
                style={styles.appIcon}
                contentFit="cover"
              />
              <View style={styles.heroTitles}>
                <Text style={styles.largeTitle}>PrismTV</Text>
                <Text style={styles.subtitle}>
                  Canlı TV, film ve dizi arşivinizi tek bir yerden izlemek için sağlayıcınızı
                  bağlayın.
                </Text>
              </View>
            </View>

            {/* iOS 26 Liquid Glass Segmented Picker */}
            <View style={styles.formSection}>
              <LiquidGlassSurface style={styles.segmentedWrap} tintColor="rgba(22, 22, 24, 0.72)">
                <View style={styles.segmentedRow}>
                  {AUTH_TABS.map((tab) => {
                    const selected = ptype === tab.key;
                    return (
                      <PrismPressable
                        key={tab.key}
                        style={[styles.segmentBtn, selected && styles.segmentBtnActive]}
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          setPtype(tab.key);
                        }}
                      >
                        <Text
                          style={[styles.segmentLabel, selected && styles.segmentLabelActive]}
                          numberOfLines={1}
                        >
                          {tab.label}
                        </Text>
                      </PrismPressable>
                    );
                  })}
                </View>
              </LiquidGlassSurface>

              {/* #1C1C1E Inset Rounded Inputs */}
              <View style={styles.inputsStack}>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Hesap Adı (isteğe bağlı)</Text>
                  <TextInput
                    value={name}
                    onChangeText={setName}
                    placeholder="Örn: Ev IPTV"
                    placeholderTextColor={PRISM_COLORS.textSecondary}
                    autoCapitalize="words"
                    autoCorrect={false}
                    style={styles.inputBox}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Sunucu URL</Text>
                  <TextInput
                    value={serverUrl}
                    onChangeText={setServerUrl}
                    placeholder={
                      ptype === 'm3u'
                        ? 'https://saglayici.tv/playlist.m3u8'
                        : ptype === 'stalker'
                          ? 'http://portal.saglayici.tv/c/'
                          : 'http://portal.saglayici.tv:8080'
                    }
                    placeholderTextColor={PRISM_COLORS.textSecondary}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    style={styles.inputBox}
                  />
                </View>

                {ptype === 'xtream' ? (
                  <>
                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>Kullanıcı Adı</Text>
                      <TextInput
                        value={username}
                        onChangeText={setUsername}
                        placeholder="kullanici_adi"
                        placeholderTextColor={PRISM_COLORS.textSecondary}
                        autoCapitalize="none"
                        autoCorrect={false}
                        style={styles.inputBox}
                      />
                    </View>

                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>Şifre</Text>
                      <TextInput
                        value={password}
                        onChangeText={setPassword}
                        placeholder="••••••••"
                        placeholderTextColor={PRISM_COLORS.textSecondary}
                        secureTextEntry
                        autoCapitalize="none"
                        autoCorrect={false}
                        style={styles.inputBox}
                      />
                    </View>
                  </>
                ) : null}

                {ptype === 'stalker' ? (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>MAC Adresi</Text>
                    <TextInput
                      value={macAddress}
                      onChangeText={setMacAddress}
                      placeholder="00:1A:79:00:00:01"
                      placeholderTextColor={PRISM_COLORS.textSecondary}
                      autoCapitalize="characters"
                      autoCorrect={false}
                      style={styles.inputBox}
                    />
                  </View>
                ) : null}

                {ptype === 'm3u' ? (
                  <PrismPressable style={styles.filePickerBtn} onPress={handleImportM3uFile}>
                    <PrismIcon name="doc.text" size={16} color="#FFFFFF" />
                    <Text style={styles.filePickerText}>Cihazdan .m3u / .m3u8 Dosyası Seç</Text>
                  </PrismPressable>
                ) : null}

                {errorMsg ? (
                  <Text style={{ color: '#FF453A', fontSize: 13, fontWeight: '500' }}>
                    {errorMsg}
                  </Text>
                ) : null}

                <PrismPressable
                  style={styles.primaryPill}
                  onPress={handleConnect}
                  disabled={busy}
                >
                  {busy ? (
                    <ActivityIndicator color="#000000" size="small" />
                  ) : (
                    <Text style={styles.primaryPillText}>Hesabı Bağla</Text>
                  )}
                </PrismPressable>

                {busy && progressLabel ? (
                  <Text style={styles.progressText}>{progressLabel}</Text>
                ) : null}
              </View>
            </View>

            <Text style={styles.footnote}>
              Bağlantı bilgileriniz yalnızca cihazınızda şifrelenerek saklanır ve iCloud Anahtar
              Zinciri ile senkronize edilir.
            </Text>
          </>
        ) : (
          <View style={styles.filterStep}>
            <Text style={styles.largeTitle}>Kategoriler</Text>
            {accountInfo ? (
              <Text style={styles.subtitle}>
                {accountInfo.username} · {accountInfo.expDateLabel}
              </Text>
            ) : null}

            <PrismPressable style={styles.smartFilterBtn} onPress={applySmartTurkishFilter}>
              <PrismIcon name="sparkles" size={16} color="#000000" />
              <Text style={styles.smartFilterText}>Sadece Türkçe & Popüler Kategorileri Göster</Text>
            </PrismPressable>

            <TextInput
              value={catFilterQuery}
              onChangeText={(txt) => {
                setCatFilterQuery(txt);
                setShowAllFilterCats(false);
              }}
              placeholder="Kategori ara..."
              placeholderTextColor={PRISM_COLORS.textSecondary}
              style={styles.inputBox}
              autoCapitalize="none"
              autoCorrect={false}
            />

            {(() => {
              const q = catFilterQuery.trim().toLowerCase();
              const filtered = q
                ? syncedCats.filter((c) => c.name.toLowerCase().includes(q))
                : syncedCats;
              const visible = showAllFilterCats ? filtered : filtered.slice(0, 40);
              return (
                <>
                  <View style={styles.catGroup}>
                    {visible.map((cat, i) => (
                      <View key={cat.id} style={[styles.catRow, i > 0 && styles.catDivider]}>
                        <Text style={styles.catName} numberOfLines={1}>
                          {cat.name}
                        </Text>
                        <Switch
                          value={!cat.isHidden}
                          onValueChange={() => toggleCatHidden(cat)}
                          trackColor={{ false: PRISM_COLORS.bentoPressed, true: PRISM_COLORS.iosGreen }}
                          thumbColor="#FFFFFF"
                        />
                      </View>
                    ))}
                  </View>
                  {!showAllFilterCats && filtered.length > 40 ? (
                    <PrismPressable
                      style={styles.filePickerBtn}
                      onPress={() => setShowAllFilterCats(true)}
                    >
                      <Text style={styles.filePickerText}>
                        Tümünü Göster ({filtered.length})
                      </Text>
                    </PrismPressable>
                  ) : null}
                </>
              );
            })()}

            <PrismPressable style={styles.primaryPill} onPress={finishOnboarding}>
              <Text style={styles.primaryPillText}>İzlemeye Başla</Text>
            </PrismPressable>
          </View>
        )}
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
    flexGrow: 1,
    justifyContent: 'space-between',
    gap: 28,
  },
  heroHeader: {
    alignItems: 'center',
    gap: 16,
    paddingTop: 12,
  },
  appIcon: {
    width: 72,
    height: 72,
    borderRadius: 18,
    backgroundColor: PRISM_COLORS.surfaceCard,
  },
  heroTitles: {
    alignItems: 'center',
    gap: 6,
  },
  largeTitle: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#FFFFFF',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    color: PRISM_COLORS.textSecondary,
    textAlign: 'center',
    maxWidth: 300,
  },
  formSection: {
    gap: 20,
  },
  segmentedWrap: {
    borderRadius: 9999,
    padding: 4,
  },
  segmentedRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 9999,
    alignItems: 'center',
    borderWidth: 0.5,
    borderColor: 'transparent',
  },
  segmentBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  segmentLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: PRISM_COLORS.textSecondary,
  },
  segmentLabelActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  inputsStack: {
    gap: 12,
  },
  fieldGroup: {
    gap: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: PRISM_COLORS.textSecondary,
    paddingHorizontal: 4,
  },
  inputBox: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: '#FFFFFF',
    fontSize: 15,
  },
  filePickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: PRISM_COLORS.surfaceCard,
    borderRadius: 12,
    paddingVertical: 13,
  },
  filePickerText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '500',
  },
  primaryPill: {
    marginTop: 8,
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 9999,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryPillText: {
    color: '#000000',
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  progressText: {
    color: PRISM_COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
  },
  footnote: {
    fontSize: 12,
    lineHeight: 16,
    color: PRISM_COLORS.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 12,
  },
  filterStep: {
    gap: 16,
  },
  smartFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 9999,
    paddingVertical: 12,
  },
  smartFilterText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: '600',
  },
  catGroup: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 12,
    overflow: 'hidden',
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  catDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PRISM_COLORS.bentoPressed,
  },
  catName: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
    paddingRight: 12,
  },
});
