import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useUpdates } from '@/stores/updateStore';
import { color, space } from '@/theme/tokens';
import { glass } from '@/ui/glass';
import { Icon } from '@/ui/icons';
import { haptic, Text } from '@/ui/primitives';

/** Floating pill shown when a downloaded update is ready (restart) or a new APK exists (download). */
export function UpdateBanner() {
  const { pending, apk, restart, openApk } = useUpdates();
  const insets = useSafeAreaInsets();
  if (!pending && !apk) return null;
  const title = pending ? 'Actualización lista' : `Nueva versión ${apk?.version ?? ''}`.trim();
  const action = pending ? 'Reiniciar' : 'Descargar';
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { top: insets.top + space[2], bottom: undefined }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${action}`}
        onPress={() => {
          haptic.light();
          void (pending ? restart() : openApk());
        }}
        style={[s.pill, { backgroundColor: color.bg.elevated, borderColor: glass.rim }]}>
        <Icon name="sync" size={18} tint={color.icon} />
        <Text variant="label" style={{ flex: 1 }}>
          {title}
        </Text>
        <Text variant="label" style={{ color: color.icon, fontWeight: '700' }}>
          {action}
        </Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  pill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingHorizontal: space[4],
    minHeight: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    minWidth: 260,
  },
});
