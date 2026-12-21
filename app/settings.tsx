import React, { useState } from 'react';
import {
  Alert,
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
import { usePrismStore } from '@/store/usePrismStore';
import { ProviderType, SmoothMotionMode } from '@/types/iptv';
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

export default function SettingsScreen() {
  const router = useRouter();
  const {
    profiles,
    categories,
    favorites,
    watchProgress,
    yadif2xEnabled,
    smoothMotionMode,
    userAgent,
    openSubtitlesApiKey,
    toggleYadif2x,
    setSmoothMotionMode,
    setUserAgent,
    setOpenSubtitlesApiKey,
    toggleCategoryHidden,
    toggleCategoryLocked,
    addProfile,
    setCatalog,
  } = usePrismStore();

  const [showAdd, setShowAdd] = useState(false);
  const [ptype, setPtype] = useState<ProviderType>('xtream');
  const [name, setName] = useState('');
  const [serverUrl, setServerUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [macAddress, setMacAddress] = useState('00:1A:79:00:00:01');
  const [syncing, setSyncing] = useState(false);

  const handleAddAndSync = async () => {
    if (!serverUrl.trim()) {
      Alert.alert('Eksik Bilgi', 'Sunucu veya M3U adresi girin.');
      return;
    }
    const profile = {
      id: `p-${Date.now()}`,
      name: name.trim() || `${ptype.toUpperCase()} Kaynak`,
      type: ptype,
      serverUrl: serverUrl.trim(),
      userAgent,
      active: true,
      username: username.trim() || undefined,
      password: password.trim() || undefined,
      macAddress: macAddress.trim() || undefined,
    };
    addProfile(profile);
    setSyncing(true);
    try {
      const synced = await syncUnifiedProvider(profile);
      setCatalog(synced.categories, synced.streams);
      setShowAdd(false);
      Alert.alert('Bağlandı', `${synced.streams.length} içerik SQLite FTS5 veritabanına aktarıldı.`);
    } catch (e: any) {
      Alert.alert('Senkronizasyon Uyarısı', e?.message || 'Sunucuya erişilemedi; profil kaydedildi.');
    } finally {
      setSyncing(false);
    }
  };

  const handleExport = async () => {
    try {
      await exportPrismBackup({
        profiles,
        hiddenCategoryIds: categories.filter((c) => c.isHidden).map((c) => c.id),
        lockedCategoryIds: categories.filter((c) => c.isLocked).map((c) => c.id),
        favorites,
        watchProgress: Object.values(watchProgress),
        preferences: { userAgent, yadif2xEnabled, smoothMotionMode, openSubtitlesApiKey },
      });
    } catch (e: any) {
      Alert.alert('Yedekleme Hatası', e?.message || 'Dosya oluşturulamadı.');
    }
  };

  const handleImport = async () => {
    try {
      const restored = await importPrismBackup();
      if (restored) {
        setUserAgent(restored.preferences.userAgent);
        setSmoothMotionMode(restored.preferences.smoothMotionMode);
        setOpenSubtitlesApiKey(restored.preferences.openSubtitlesApiKey);
        Alert.alert('Geri Yüklendi', `${restored.profiles.length} profil başarıyla yüklendi.`);
      }
    } catch (e: any) {
      Alert.alert('Geri Yükleme Hatası', e?.message || 'Geçersiz yedek dosyası.');
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>Ayarlar</Text>
        <Pressable onPress={() => router.back()} style={styles.closeBtn}>
          <Ionicons name="close" size={20} color="#FFFFFF" />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 48 }}>
        {/* 60 FPS & Smooth Motion */}
        <Text style={styles.groupLabel}>60 FPS & HAREKET İŞLEME (iPHONE 16 PRO)</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Yadif 2x (Spor 50/60 FPS)</Text>
              <Text style={styles.rowSub}>Taramalı (25i/30i) canlı yayınları donanımsal 50/60 FPS yapar</Text>
            </View>
            <Switch value={yadif2xEnabled} onValueChange={toggleYadif2x} trackColor={{ true: '#30D158' }} />
          </View>
          <View style={[styles.row, { flexDirection: 'column', alignItems: 'stretch', gap: 10 }]}>
            <View>
              <Text style={styles.rowTitle}>Dizi & Film Akıcı Hareket</Text>
              <Text style={styles.rowSub}>24/25 FPS VOD içeriklerde ProMotion 120Hz & Akıcı 60 FPS</Text>
            </View>
            <View style={styles.segRow}>
              {MOTION_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.key}
                  style={[styles.segBtn, smoothMotionMode === opt.key && styles.segBtnActive]}
                  onPress={() => setSmoothMotionMode(opt.key)}
                >
                  <Text style={[styles.segText, smoothMotionMode === opt.key && styles.segTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        {/* Universal IPTV Providers */}
        <Text style={styles.groupLabel}>EVRENSEL KAYNAKLAR (XTREAM · M3U · STALKER)</Text>
        <View style={styles.card}>
          {profiles.map((p) => (
            <View key={p.id} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{p.name}</Text>
                <Text style={styles.rowSub}>
                  {p.type.toUpperCase()} · {p.statsLabel || p.serverUrl}
                </Text>
              </View>
              <Text style={{ color: '#30D158', fontSize: 12, fontWeight: '700' }}>Aktif</Text>
            </View>
          ))}
          <Pressable style={styles.row} onPress={() => setShowAdd(!showAdd)}>
            <Text style={{ color: '#0A84FF', fontSize: 15, fontWeight: '700' }}>
              + Yeni IPTV Kaynağı Ekle
            </Text>
          </Pressable>
        </View>

        {showAdd ? (
          <View style={[styles.card, { padding: 14, marginTop: 10, gap: 10 }]}>
            <View style={styles.segRow}>
              {(['xtream', 'm3u', 'stalker'] as ProviderType[]).map((t) => (
                <Pressable
                  key={t}
                  style={[styles.segBtn, ptype === t && styles.segBtnActive]}
                  onPress={() => setPtype(t)}
                >
                  <Text style={[styles.segText, ptype === t && styles.segTextActive]}>
                    {t.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextInput style={styles.input} placeholder="Profil Adı" placeholderTextColor="#777" value={name} onChangeText={setName} />
            <TextInput style={styles.input} placeholder={ptype === 'm3u' ? 'https://liste.m3u8' : 'http://sunucu:8080'} placeholderTextColor="#777" value={serverUrl} onChangeText={setServerUrl} autoCapitalize="none" />
            {ptype === 'xtream' ? (
              <>
                <TextInput style={styles.input} placeholder="Kullanıcı Adı" placeholderTextColor="#777" value={username} onChangeText={setUsername} autoCapitalize="none" />
                <TextInput style={styles.input} placeholder="Şifre" placeholderTextColor="#777" value={password} onChangeText={setPassword} secureTextEntry />
              </>
            ) : ptype === 'stalker' ? (
              <TextInput style={styles.input} placeholder="MAC (00:1A:79:...)" placeholderTextColor="#777" value={macAddress} onChangeText={setMacAddress} autoCapitalize="characters" />
            ) : null}
            <Pressable style={styles.saveBtn} onPress={handleAddAndSync} disabled={syncing}>
              <Text style={styles.saveBtnText}>
                {syncing ? 'Senkronize Ediliyor...' : 'Kaynağı Doğrula ve Ekle'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Category Cleaner & Face ID */}
        <Text style={styles.groupLabel}>KATEGORİ TEMİZLEYİCİ & FACE ID KİLİDİ</Text>
        <View style={styles.card}>
          {categories
            .filter((c) => c.id !== 'all')
            .map((cat) => (
              <View key={cat.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{cat.name}</Text>
                  <Text style={styles.rowSub}>
                    {cat.isHidden ? 'Gizlendi' : 'Görünür'}
                    {cat.isLocked ? ' · Face ID Kilitli' : ''}
                  </Text>
                </View>
                <Pressable
                  style={styles.lockIconBtn}
                  onPress={() => toggleCategoryLocked(cat.id)}
                >
                  <Ionicons
                    name={cat.isLocked ? 'lock-closed' : 'lock-open-outline'}
                    size={16}
                    color={cat.isLocked ? '#FFD60A' : 'rgba(255,255,255,0.5)'}
                  />
                </Pressable>
                <Switch
                  value={!cat.isHidden}
                  onValueChange={() => toggleCategoryHidden(cat.id)}
                  trackColor={{ true: '#30D158' }}
                />
              </View>
            ))}
        </View>

        {/* User-Agent & OpenSubtitles */}
        <Text style={styles.groupLabel}>AĞ ENGEL AŞMA & ALTYAZI API</Text>
        <View style={styles.card}>
          <Pressable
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
          </Pressable>
          <View style={[styles.row, { flexDirection: 'column', alignItems: 'stretch', gap: 6 }]}>
            <Text style={styles.rowTitle}>OpenSubtitles API Anahtarı (Opsiyonel)</Text>
            <TextInput
              style={styles.input}
              placeholder="Türkçe altyazı araması için API anahtarı"
              placeholderTextColor="#666"
              value={openSubtitlesApiKey}
              onChangeText={setOpenSubtitlesApiKey}
              autoCapitalize="none"
            />
          </View>
        </View>

        {/* Sideloadly Backup */}
        <Text style={styles.groupLabel}>SIDELOADLY VERİ GÜVENCESİ (iCLOUD DRIVE)</Text>
        <View style={styles.card}>
          <Pressable style={styles.row} onPress={handleExport}>
            <Ionicons name="cloud-upload-outline" size={18} color="#FFFFFF" />
            <Text style={[styles.rowTitle, { flex: 1, marginLeft: 10 }]}>
              iCloud Drive / Dosyalara Yedekle
            </Text>
            <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.45)" />
          </Pressable>
          <Pressable style={styles.row} onPress={handleImport}>
            <Ionicons name="cloud-download-outline" size={18} color="#FFFFFF" />
            <Text style={[styles.rowTitle, { flex: 1, marginLeft: 10 }]}>
              Yedekten Geri Yükle (.prismbackup)
            </Text>
            <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.45)" />
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#08090F', paddingTop: 18 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, marginBottom: 10 },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '800' },
  closeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  groupLabel: { color: 'rgba(255,255,255,0.48)', fontSize: 11.5, fontWeight: '700', marginTop: 18, marginBottom: 7, marginLeft: 4 },
  card: {
    borderRadius: 16,
    backgroundColor: 'rgba(20,22,30,0.88)',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.08)',
    gap: 10,
  },
  rowTitle: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '600' },
  rowSub: { color: 'rgba(255,255,255,0.56)', fontSize: 11.5, marginTop: 2 },
  lockIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segRow: { flexDirection: 'row', gap: 6 },
  segBtn: {
    flex: 1,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: { backgroundColor: '#FFFFFF' },
  segText: { color: 'rgba(255,255,255,0.75)', fontSize: 12, fontWeight: '700' },
  segTextActive: { color: '#000000' },
  input: {
    height: 42,
    borderRadius: 11,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    color: '#FFFFFF',
    fontSize: 14,
  },
  saveBtn: {
    height: 44,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: { color: '#000000', fontSize: 14.5, fontWeight: '800' },
});
