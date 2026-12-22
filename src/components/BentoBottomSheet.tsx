import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.kicker}>BENTO KATEGORİ IZGARASI</Text>
              <Text style={styles.title}>{title}</Text>
            </View>
            <PrismPressable style={styles.closeBtn} onPress={onClose} accessibilityLabel="Kapat">
              <Ionicons name="close" size={18} color={PRISM_COLORS.textPrimary} />
            </PrismPressable>
          </View>

          <View style={styles.quickRow}>
            <PrismPressable
              style={[styles.quickPill, !selectedId && !favoritesOnly && styles.quickPillActive]}
              onPress={() => {
                onSelectAll();
                onClose();
              }}
            >
              <Ionicons
                name="grid-outline"
                size={15}
                color={!selectedId && !favoritesOnly ? '#000000' : PRISM_COLORS.textPrimary}
              />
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
                <Ionicons
                  name="star"
                  size={15}
                  color={favoritesOnly ? '#000000' : PRISM_COLORS.titanium}
                />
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
            contentContainerStyle={styles.grid}
            showsVerticalScrollIndicator={false}
          >
            {categories.map((cat) => {
              const active = selectedId === cat.id && !favoritesOnly;
              const locked = cat.isLocked && !unlockedIds[cat.id];
              return (
                <PrismPressable
                  key={cat.id}
                  style={[styles.bentoTile, active && styles.bentoTileActive]}
                  onPress={() => {
                    onSelectCategory(cat);
                    onClose();
                  }}
                >
                  <View style={styles.tileTop}>
                    <View style={[styles.tileBadge, active && styles.tileBadgeActive]}>
                      <Ionicons
                        name={locked ? 'lock-closed' : 'folder-open-outline'}
                        size={14}
                        color={active ? '#000000' : PRISM_COLORS.titanium}
                      />
                    </View>
                    {typeof cat.itemCount === 'number' ? (
                      <Text style={styles.tileCount}>{cat.itemCount}</Text>
                    ) : null}
                  </View>
                  <Text style={[styles.tileName, active && styles.tileNameActive]} numberOfLines={2}>
                    {cat.name}
                  </Text>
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
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: PRISM_COLORS.bentoBase,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: PRISM_COLORS.titaniumBorder,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 32,
    maxHeight: '76%',
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  kicker: {
    color: PRISM_COLORS.titanium,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  title: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  quickPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 42,
    borderRadius: 14,
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
  },
  quickPillActive: {
    backgroundColor: PRISM_COLORS.titanium,
    borderColor: PRISM_COLORS.titanium,
  },
  quickPillText: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  quickPillTextActive: {
    color: '#000000',
  },
  scroll: {
    flexGrow: 0,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingBottom: 10,
  },
  bentoTile: {
    width: '48.4%',
    backgroundColor: PRISM_COLORS.bentoElevated,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: PRISM_COLORS.bentoBorder,
    padding: 12,
    minHeight: 82,
    justifyContent: 'space-between',
  },
  bentoTileActive: {
    backgroundColor: PRISM_COLORS.titaniumMuted,
    borderColor: PRISM_COLORS.titanium,
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  tileBadge: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: 'rgba(212, 175, 122, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileBadgeActive: {
    backgroundColor: PRISM_COLORS.titanium,
  },
  tileCount: {
    color: PRISM_COLORS.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  tileName: {
    color: PRISM_COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 17,
  },
  tileNameActive: {
    color: PRISM_COLORS.titaniumBright,
    fontWeight: '700',
  },
});
