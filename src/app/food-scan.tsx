import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NutritionRepo } from '@/db/nutritionRepo';
import { openCustom, openFood } from '@/features/nutrition/nav';
import { defaultMeal } from '@/features/nutrition/useEnergyDay';
import { localDateOf } from '@/lib/dates';
import { lookupBarcode, normalizeBarcode } from '@/nutrition/openFoodFacts';
import type { Meal } from '@/nutrition/types';
import { useSync } from '@/stores/syncStore';
import { color, space } from '@/theme/tokens';
import { ScreenHeader } from '@/ui/blocks';
import { Icon } from '@/ui/icons';
import { Button, haptic, Screen, Text } from '@/ui/primitives';

const TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const;

/** Barcode scanner: cached product → portion; Open Food Facts → portion; unknown → create from the label. */
export default function FoodScanScreen() {
  const p = useLocalSearchParams<{ date?: string; meal?: Meal }>();
  const date = p.date ?? localDateOf(new Date());
  const meal = p.meal ?? defaultMeal();
  const [permission, requestPermission] = useCameraPermissions();
  const repoOf = useSync((s) => s.repo);
  const insets = useSafeAreaInsets();
  const [focused, setFocused] = useState(true);
  const [torch, setTorch] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const locked = useRef(false);

  // Only one camera preview may run: unmount it whenever this screen loses focus.
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      locked.current = false;
      return () => setFocused(false);
    }, []),
  );

  const handle = async (raw: string) => {
    const code = normalizeBarcode(raw);
    setBusy(code);
    setError(null);
    const r = await repoOf();
    const repo = new NutritionRepo(r.db);
    const cached = repo.foodByBarcode(code);
    if (cached) return openFood(cached.id, date, meal, true);
    const res = await lookupBarcode(code);
    if (res.status === 'found') {
      repo.upsertFood(res.food);
      return openFood(res.food.id, date, meal, true);
    }
    if (res.status === 'not_found') return openCustom(date, meal, code, true);
    setBusy(null);
    setError({ code, message: 'Sin conexión: no pudimos consultar el producto.' });
  };

  const onScanned = (e: BarcodeScanningResult) => {
    if (locked.current) return;
    locked.current = true;
    haptic.success();
    void handle(e.data);
  };

  if (!permission) return <Screen>{null}</Screen>;

  if (!permission.granted)
    return (
      <Screen>
        <ScreenHeader title="Escanear" />
        <View style={{ gap: space[4], alignItems: 'center', paddingTop: space[10] }}>
          <Icon name="scan" size={56} tint={color.icon} />
          <Text variant="title" style={{ textAlign: 'center' }}>
            Escanea el código de barras de tus alimentos
          </Text>
          <Text tone="secondary" style={{ textAlign: 'center' }}>
            NŌVA usa la cámara sólo para leer el código. No se guardan fotos.
          </Text>
          {permission.canAskAgain ? (
            <Button title="Permitir cámara" onPress={() => void requestPermission()} />
          ) : (
            <Button title="Abrir ajustes" kind="secondary" onPress={() => void Linking.openSettings()} />
          )}
        </View>
      </Screen>
    );

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {focused && (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: [...TYPES] }}
          onBarcodeScanned={busy || error ? undefined : onScanned}
        />
      )}
      <View style={[s.top, { paddingTop: insets.top + space[2] }]}>
        <ScreenHeader
          title=""
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={torch ? 'Apagar linterna' : 'Encender linterna'}
              hitSlop={10}
              onPress={() => setTorch((t) => !t)}
              style={[s.circle, { backgroundColor: torch ? '#FFFFFF' : 'rgba(0,0,0,0.45)' }]}>
              <Icon name="bolt" size={20} tint={torch ? '#000' : '#FFF'} />
            </Pressable>
          }
        />
      </View>
      <View style={s.frameWrap} pointerEvents="none">
        <View style={s.frame} />
      </View>
      <View style={[s.bottom, { paddingBottom: insets.bottom + space[6] }]}>
        {busy ? (
          <View style={{ alignItems: 'center', gap: space[2] }}>
            <ActivityIndicator color="#FFF" />
            <Text style={{ color: '#FFF' }}>Buscando {busy}…</Text>
          </View>
        ) : error ? (
          <View style={{ gap: space[3] }}>
            <Text style={{ color: '#FFF', textAlign: 'center' }}>{error.message}</Text>
            <Button title="Reintentar" onPress={() => void handle(error.code)} />
            <Button
              title="Capturar la etiqueta a mano"
              kind="secondary"
              onPress={() => openCustom(date, meal, error.code, true)}
            />
          </View>
        ) : (
          <Text style={{ color: '#FFF', textAlign: 'center' }}>Apunta al código de barras del empaque</Text>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: space[5], right: space[5] },
  circle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  frameWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  frame: { width: 280, height: 170, borderRadius: 20, borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)' },
  bottom: { position: 'absolute', left: space[5], right: space[5], bottom: 0, gap: space[3] },
});
