# NŌVA — Health Technology

App móvil (iOS/Android) para la pulsera Yawell Y25. Plan completo: [docs/PLAN.md](docs/PLAN.md).

Stack: Expo SDK 58 (React Native 0.88, New Architecture), Expo Router, TypeScript, `react-native-ble-manager` 13, Zustand, Vitest.

## Estructura

```
src/app/        rutas (Expo Router)
src/protocol/   protocolo Yawell puro en TS (framing, comandos, decoders) + fixtures reales de la Y25
src/ble/        BleTransport (react-native-ble-manager en nativo, simulado en web) y permisos
src/devices/    DeviceAdapter: Y25Adapter, canal serial, pulsera simulada (FakeY25), backoff
src/stores/     estado del dispositivo (vincular, recordar, reconectar, batería)
src/theme/      tokens de marca
src/ui/         componentes base
tools/ble-probe sonda Python + bleak usada en M0
```

## Desarrollo

```powershell
npm install
npm test             # Vitest: protocolo + adaptador contra la pulsera simulada
npm run typecheck
npm run lint
npm run web          # UI con la pulsera simulada en el navegador (no hay BLE en web)
```

BLE necesita código nativo, así que **Expo Go no sirve**: hace falta un *development build*.

- **En la nube (recomendado; no necesita Android Studio ni Xcode):**
  ```powershell
  npx eas-cli@latest login
  npx eas-cli@latest build --profile development --platform android
  ```
  Instala el APK en el teléfono y luego corre `npx expo start` para cargar el JS. iOS necesita una cuenta de Apple Developer.
- **Local:** `npx expo run:android` (requiere Android Studio + JDK 17) o `npx expo run:ios` (requiere macOS + Xcode).
  En Windows el build nativo falla con `Filename longer than 260 characters` salvo que:
  1. `LongPathsEnabled = 1` en `HKLM\SYSTEM\CurrentControlSet\Control\FileSystem` (admin), y
  2. el `ninja.exe` de `<SDK>\cmake\3.22.1\bin` sea ≥ 1.12 (el SDK trae 1.10.2; usar el de github.com/ninja-build/ninja/releases).

  M1 verificado así en un Infinix NOTE 50 Pro (Android) con la Y25 real.

### Modo simulador

Para que el simulador de iOS o el emulador de Android usen la pulsera simulada (los simuladores no tienen BLE):

```powershell
$env:EXPO_PUBLIC_DEVICE = 'mock'; npx expo start
```

En modo simulador aparece el botón "Simular desconexión (dev)" para probar la reconexión automática.

## Notas

- La pulsera acepta **una sola conexión**: cierra QRing (o desvincula la pulsera ahí) antes de conectar.
- Las capturas crudas de `tools/ble-probe/captures/` contienen datos de salud reales y no se versionan.
