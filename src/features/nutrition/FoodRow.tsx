import { Pressable, StyleSheet, View } from 'react-native';

import type { Food } from '@/nutrition/types';
import { color, space } from '@/theme/tokens';
import { Text } from '@/ui/primitives';

/** A food in search results: name, brand · portion, kcal per portion (or per 100 g). */
export function FoodRow({ food, onPress, last }: { food: Food; onPress: () => void; last?: boolean }) {
  const per = food.serving ? Math.round((food.per100.kcal * food.serving.grams) / 100) : Math.round(food.per100.kcal);
  const unit = food.serving ? food.serving.label : '100 g';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${food.name}${food.brand ? `, ${food.brand}` : ''}: ${per} kilocalorías por ${unit}`}
      onPress={onPress}
      style={({ pressed }) => [
        s.row,
        { opacity: pressed ? 0.6 : 1 },
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border.subtle },
      ]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body" numberOfLines={2}>
          {food.name}
        </Text>
        <Text variant="caption" tone="tertiary" numberOfLines={1}>
          {[food.brand, unit, food.source === 'custom' ? 'propio' : null].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Text variant="label" style={{ fontVariant: ['tabular-nums'] }}>
        {per} kcal
      </Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    minHeight: 56,
  },
});
