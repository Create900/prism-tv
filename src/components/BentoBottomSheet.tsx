import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Category } from '@/types/iptv';
import { PRISM_COLORS } from '@/theme/prismTheme';
import { PrismPressable } from './PrismPressable';

interface BentoBottomSheetProps {
  visible: boolean;
  title: string;
  categories: Category[];
  selectedId: string | null;
  favoritesOnly?: boolean;
  favoritesCount?: number;
  unlockedIds?: Record<string, boolean>;
  onSelectAll: () => void;
  onSelectFavorites?: () => void;
  onSelectCategory: (cat: Category) => void;
  onClose: () => void;
}

export function BentoBottomSheet({
  visible,
  title,
  categories,
  selectedId,
  favoritesOnly,
  favoritesCount = 0,
  unlockedIds = {},
  onSelectAll,
  onSelectFavorites,
  onSelectCategory,
  onClose,
}: BentoBottomSheetProps) {
  const insets = useSafeAreaInsets();
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!visible) {
      setSearchQuery('');
    }
  }, [visible]);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    if (!q) return categories;
    return categories.filter((c) => c.name.toLocaleLowerCase('tr-TR').includes(q));
  }, [categories, searchQuery]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom + 16, 32) }]}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <Text style={styles.title}>{title}</Text>
            <PrismPressable style={styles.closeBtn} onPress={onClose} accessibilityLabel="Kapat">
              <Ionicons name="close" size={18} color={PRISM_COLORS.textPrimary} />
            </PrismPressable>
          </View>

          {categories.length > 15 ? (
            <View style={styles.searchWrap}>
              <Ionicons name="search" size={15} color={PRISM_COLORS.textMuted} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Kategori ara..."
                placeholderTextColor={PRISM_COLORS.textMuted}
                style={styles.searchInput}
                autoCorrect={false}
                autoCapitalize="none"
                clearButtonMode="while-editing"
              />
            </View>
          ) : null}

          <View style={styles.quickRow}>
            <PrismPressable
              style={[styles.quickPill, !selectedId && !favoritesOnly && styles.quickPillActive]}
              onPress={() => {
                onSelectAll();
                onClose();
              }}
            >
              <Text
                style={[
                  styles.quickPillText,
                  !selectedId && !favoritesOnly && styles.quickPillTextActive,
                ]}
              >
                Tümü ({categories.length})
              </Text>
            </PrismPressable>

            {onSelectFavorites ? (
              <PrismPressable
                style={[styles.quickPill, favoritesOnly && styles.quickPillActive]}
                onPress={() => {
                  onSelectFavorites();
                  onClose();
                }}
              >
                <Text
                  style={[styles.quickPillText, favoritesOnly && styles.quickPillTextActive]}
                >
                  Favoriler ({favoritesCount})
                </Text>
              </PrismPressable>
            ) : null}
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.listGroup}
            showsVerticalScrollIndicator={false}
          >
            {filteredCategories.map((cat, idx) => {
              const active = selectedId === cat.id && !favoritesOnly;
              const locked = cat.isLocked && !unlockedIds[cat.id];
              const isLast = idx === filteredCategories.length - 1;
              return (
                <PrismPressable
                  key={cat.id}
                  style={[
                    styles.catRow,
                    !isLast && styles.catRowBorder,
                    active && styles.catRowActive,
                  ]}
                  onPress={() => {
                    onSelectCategory(cat);
                    onClose();
                  }}
                >
                  <View style={styles.catLeft}>
                    <Ionicons
                      name={locked ? 'lock-closed-outline' : 'folder-outline'}
                      size={16}
                      color={active ? '#FFFFFF' : PRISM_COLORS.textMuted}
                    />
                    <Text style={[styles.catName, active && styles.catNameActive]} numberOfLines={1}>
                      {cat.name}
                    </Text>
                  </View>
                  <View style={styles.catRight}>
                    {typeof cat.itemCount === 'number' ? (
                      <Text style={styles.catCount}>{cat.itemCount}</Text>
                    ) : null}
                    {active ? (
                      <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                    ) : null}
                  </View>
                </PrismPressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 32,
    maxHeight: '76%',
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 20,
    fontWeight: '600',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 36,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  searchInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  quickPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 40,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  quickPillActive: {
    backgroundColor: '#FFFFFF',
  },
  quickPillText: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  quickPillTextActive: {
    color: '#000000',
    fontWeight: '600',
  },
  scroll: {
    flexGrow: 0,
  },
  listGroup: {
    backgroundColor: PRISM_COLORS.bentoBase,
    borderRadius: 12,
    overflow: 'hidden',
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    height: 48,
  },
  catRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PRISM_COLORS.bentoBorder,
  },
  catRowActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  catLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginRight: 8,
  },
  catName: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '400',
    flex: 1,
  },
  catNameActive: {
    fontWeight: '600',
  },
  catRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  catCount: {
    color: PRISM_COLORS.textMuted,
    fontSize: 13,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
});
