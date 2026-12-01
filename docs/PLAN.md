# NŌVA — Health Technology · Plan técnico

> **Estado:** pendiente de aprobación. No se instala nada ni se escribe código de la app hasta que se apruebe. El único código previo permitido es `tools/ble-probe/` (Python + `bleak`) para verificar el protocolo con la Y25 real (M0).

## 0. Contexto

NŌVA es una app iOS/Android que reemplaza a QRing como app compañera de la pulsera **Yawell Y25** (`Y25_462E`, FW `1.00.29`) y ofrece una experiencia tipo WHOOP/Oura: Readiness, Recovery, Strain, Sleep, Health monitor, Trends y Journal, con la marca NŌVA (oscura, minimalista, premium). La Y25 usa el protocolo propietario Yawell/Colmi documentado por la comunidad (Gadgetbridge y `colmi_r02_client`). **Ninguno de los dos proyectos soporta la Y25 explícitamente**: Gadgetbridge sólo reconoce `^Y27_[0-9A-F]{4}$` (tratada como anillo) y `^H59(MAX)?_.*` (pulsera con botón/notificaciones). Por eso el plan arranca con un milestone de verificación (M0) contra la pulsera real.

---

## 1. Stack final y justificación

| Capa | Elección | Por qué |
|---|---|---|
| Framework | **Expo (React Native, New Architecture) + TypeScript**, *development builds* (`expo-dev-client`), Expo Router | Un solo lenguaje (TS) para la app, el parser del protocolo, los tests y Supabase (tipos generados). EAS Build/Submit/Update. Expo Go no sirve porque BLE es nativo. |
| BLE | **`react-native-ble-manager` 13.x** (New Architecture/codegen), detrás de nuestra interfaz `BleTransport`. **Cambio respecto a tu propuesta** (ver abajo) | Mantenido activamente, nativo de la New Architecture, plugin de Expo, state restoration en iOS. `react-native-ble-plx` queda como plan B detrás de la misma interfaz. |
| Segundo plano Android | Foreground service tipo `connectedDevice` (Android 14+) como **Expo Module propio y pequeño** (Kotlin) | Android mata procesos; un FGS con notificación persistente "Sincronizando con tu NŌVA" es lo único fiable. `@notifee/react-native` quedó **archivado (abr‑2026)**; no dependemos de él. |
| Segundo plano iOS | `UIBackgroundModes: bluetooth-central` + state restoration + `expo-background-task` para recomputar scores | iOS despierta la app en eventos BLE de un periférico ya conectado/pendiente. |
| Gráficos/animación | `@shopify/react-native-skia` + `react-native-reanimated` + `victory-native` (XL, sobre Skia) + `react-native-gesture-handler` | Anillos con gradiente sweep, áreas con gradiente y scrubbing a 60/120 fps en el hilo UI. |
| Háptica | `expo-haptics` | Micro-interacciones (cambio de tab, fin de animación de score, conexión). |
| Datos locales | `expo-sqlite` (con **SQLCipher**) + capa SQL propia tipada (`src/db`: migraciones con `PRAGMA user_version`, upserts idempotentes). **Cambio en M3:** Drizzle se descartó por ahora (integración Expo en RC, requiere babel/metro/drizzle-kit para migraciones); el SQL se prueba de verdad en Vitest con `node:sqlite` | Offline-first; cifrado en reposo; clave en `expo-secure-store` (Keychain/Keystore). |
| Estado | **Zustand** (BLE, sesión de sync, UI) + **TanStack Query** (servidor) | Simple, sin boilerplate; Query maneja caché/reintentos de Supabase. |
| Backend | **Supabase**: Auth (email/contraseña, Sign in with Apple, Google), Postgres + RLS, Storage (export), Edge Functions (borrar cuenta, export) | Postgres real, RLS por usuario, SDK TS. |
| Salud (previsto, no fase 1 obligatoria) | `@kingstinct/react-native-healthkit` (iOS) y `react-native-health-connect` (Android), detrás de `HealthPlatformSink` | Escritura de pasos, FC, sueño, SpO₂. |
| Calidad | ESLint + Prettier, **Vitest** para `protocol/` y `metrics/` (TS puro), Jest + RNTL para componentes, Sentry (`@sentry/react-native`), EAS Build/Submit | El parser y los scores son código puro → tests rápidos sin RN. |
| Investigación | `tools/ble-probe/` en Python 3.12 + `bleak` | Probar comandos con la Y25 desde la PC (Windows tiene BLE nativo en bleak). |

**¿Flutter?** `flutter_blue_plus` es excelente y Flutter da muy buen rendimiento gráfico, pero no hay una razón técnica fuerte para cambiar: con Skia + Reanimated, RN logra el mismo nivel visual, y TS nos da un solo lenguaje para la app, Supabase y los tests del protocolo. **Se valida tu propuesta, con tres ajustes:**

1. **BLE: `react-native-ble-manager` en lugar de `react-native-ble-plx`.** Al 26‑nov‑2026, ble‑plx está poco mantenido: la última versión es 3.5.1 (feb‑2026, sólo bugfixes), el último bump de RN fue a 0.77 y la reescritura para la New Architecture (PR #1331, "V4 turbomodule") sigue siendo un borrador sin mergear. Expo SDK 58 (RN 0.88) sólo corre la New Architecture, así que ble‑plx funcionaría únicamente a través de la capa de interop, y nadie ha validado ahí la state restoration de iOS. `react-native-ble-manager` 13.x usa codegen nativo (RN ≥ 0.76), está activo e incluye plugin de Expo y state restoration. **En M1 se hace un spike de 1 día**: conexión, notify, reconexión y restauración en iOS. Si ble‑manager falla, se cambia a ble‑plx (o a `react-native-ble-nitro`) sin tocar el resto, porque todo pasa por `BleTransport`.
2. **Foreground service propio:** notifee está archivado, así que el FGS se implementa como un Expo Module mínimo propio.
3. **Vitest** para el código puro (`protocol/`, `metrics/`) y Jest sólo para componentes.

**Versiones de referencia (nov‑2026):** Expo SDK 58 (RN 0.88), Reanimated 4.x, Skia 2.x, victory‑native 43 (XL), `@kingstinct/react-native-healthkit` 16 (`react-native-health` está abandonado), `react-native-health-connect` 4. En M1 se fijan con `npx expo install`. Ojo: victory‑native 43.1 pide Skia ≥ 2.15.5 y el `latest` de Skia en npm es 2.14, así que hay que alinear con lo que traiga SDK 58.
`expo-sqlite`: con `useSQLCipher: true` hay que ejecutar `PRAGMA key` al abrir la base. Si SQLCipher no quedó compilado en el build, `PRAGMA key` no hace nada **sin dar error**, así que hay que comprobar `PRAGMA cipher_version` en un test de arranque. Las live queries de Drizzle requieren `enableChangeListener: true`.

---

## 2. Especificación del protocolo BLE (Y25)

Fuentes leídas en código: Gadgetbridge master (`YawellRingConstants.java`, `YawellRingDeviceSupport.java`, `YawellRingPacketHandler.java`, `AbstractYawellRingCoordinator.kt`, coordinators Y27/H59/R0x; soporte agregado en PR #3896, mergeado 2024‑08‑23) y `colmi_r02_client` (`packet.py`, `client.py`, `battery.py`, `set_time.py`, `steps.py`, `hr.py`, `real_time.py`, `hr_settings.py`, `reboot.py`, `blink_twice.py`).

Leyenda: ✅ verificado en código fuente · ⚠️ difiere entre fuentes · ❓ pendiente de verificar con la Y25 · 📟 podría diferir por ser pulsera con pantalla.

### 2.1 GATT

| Rol | UUID | Estado |
|---|---|---|
| Servicio V1 (UART) | `6E40FFF0-B5A3-F393-E0A9-E50E24DCCA9E` | ✅ |
| Write V1 (comandos 16 B, write without response) | `6E400002-B5A3-F393-E0A9-E50E24DCCA9E` | ✅ |
| Notify V1 | `6E400003-B5A3-F393-E0A9-E50E24DCCA9E` | ✅ |
| Servicio V2 ("big data") | `DE5BF728-D711-4E47-AF26-65E3012A5DC7` | ✅ (GB) ❓ en Y25 |
| Write V2 | `DE5BF72A-D711-4E47-AF26-65E3012A5DC7` | ✅ (GB) |
| Notify V2 | `DE5BF729-D711-4E47-AF26-65E3012A5DC7` | ✅ (GB) |
| Device Info `0x180A`: FW `0x2A26`, HW `0x2A27` (UTF‑8) | | ✅ |

Secuencia de conexión (GB): leer Device Info → habilitar notify V1 y V2 → esperar ~2 s → `0x04` nombre de teléfono → `0x01` hora → `0x0A` preferencias → `0x03` batería → lecturas de configuración (`0x16`, `0x36`, `0x2C`, `0x38`, `0x3A 03`, `0x21`). **Sin bonding** (GB usa `BONDING_STYLE_NONE`). Una sola conexión central a la vez → QRing debe estar desvinculada/cerrada (y en iOS, "Olvidar dispositivo" si QRing lo emparejó).

### 2.2 Framing

- **V1:** siempre 16 bytes `[op][payload 14 B, padding 0x00][checksum]`, `checksum = sum(b[0..14]) & 0xFF` ✅. Respuesta con `op ≥ 0x80` = error (colmi) ✅.
- **V2 (big data):** `BC, type, len_lo, len_hi, crc_lo, crc_hi, payload[len]`, LE; **CRC‑16/MODBUS** (poly 0xA001 reflejado, init 0xFFFF, sin XOR final) sobre el payload ✅. Las respuestas llegan fragmentadas en varias notificaciones: concatenar hasta `len + 6` bytes ✅.
- MTU: pedir 247 en Android; iOS negocia sola. El reensamblador no debe asumir tamaño de fragmento.

### 2.3 Tabla de comandos que usaremos

| Op | Nombre | Request (bytes tras el op) | Respuesta / unidades | Estado |
|---|---|---|---|---|
| `0x01` | Fijar hora | `YY MM DD hh mm ss` en **BCD** (año − 2000) [+ byte idioma: 1 = EN, 0 = ZH] | Bitmap de capacidades: b1 temperatura; b4 bits SpO₂/BP/…; b9 `newSleepProtocol`; b14 bit4 estrés, bit5 HRV. **Lo usaremos para auto-detectar capacidades de la Y25.** | ✅ **Y25: hora local** (M0) |
| `0x02` | Botón (evento) | — (lo inicia el dispositivo, H59) | — | 📟 ❓ |
| `0x03` | Batería | — | `[1]` % , `[2]` cargando (1) | ✅ |
| `0x04` | Nombre de teléfono | `02 0A 'N' 'V'` | ack | ✅ |
| `0x05` | Preferencias de pantalla | `04, en(1/2), muñeca(1 izq/2 der), brillo 1‑5, 05, …horario` | ack (R11/R12 con pantalla) | 📟 ❓ |
| `0x08` | Apagar/reiniciar | `01` | — | ⚠️ GB "power off" vs colmi "reboot" — **no exponer en UI hasta verificar** |
| `0x0A` | Perfil usuario | `02, formato(0=24h), unidades(0=métrico), sexo(0 M/1 F/2 otro), edad, altura_cm, peso_kg, 0, 0, 0` | ack | ✅ |
| `0x15` | Historial FC (día) | uint32 LE = medianoche del día objetivo (ver nota de zona) | Pkt 0: `[2]` total pkts, `[3]` intervalo min (5). Pkt 1: `[2..5]` ts, 9 valores en `[6..14]`. Pkt n≥2: 13 valores `[2..14]`. 288 slots de 5 min, bpm, 0 = sin dato. Fin: `[1] == total−1`; sin datos: `[1] == 0xFF`. **Anular slots posteriores a "ahora"** (datos rancios). | ✅ Y25: medianoche local como epoch "de pared"; devuelve el mismo ts |
| `0x16` | Config. log FC | leer `01`; escribir `02, en(1/2), minutos` (múltiplo de 5, ≤60) | `[2]` en, `[3]` min | ✅ |
| `0x1E` | Stream FC en vivo | `01` start, `02` stop, `03` continue (reenviar cada ~30 pkts; timeout 60 s) | `[1]` bpm ~1 Hz | ❌ **Y25 responde `9E EE` (no soportado)** → usar `0x69` tipo 6 |
| `0x21` | Metas | leer `01` | pasos 3 B LE, kcal 3 B, distancia m 3 B, min deporte 2 B, min sueño 2 B | ✅ (escritura ❓) |
| `0x2C` | SpO₂ automático | leer `01`; escribir `02, 0/1` | `[2]` | ✅ |
| `0x2F` | Tamaño de paquete | (evento) | `[1]` bytes | ✅ |
| `0x36` | Estrés automático | leer `01`; escribir `02, 0/1` | `[2]` | ✅ |
| `0x37` | Historial estrés (sólo hoy) | — | Pkt 0 cabecera; pkt 1 valores desde `[3]` (12); pkt ≥2 desde `[2]` (13); slots de 30 min; rangos 1‑29 relajado, 30‑59 normal, 60‑79 medio, 80‑99 alto | ✅ |
| `0x38` | HRV automático | leer `01`; escribir `02, 0/1` | `[2]` | ✅ |
| `0x39` | Historial HRV | `daysAgo` uint32 LE | igual que estrés; slots de 30 min; **ms** (probablemente rMSSD, sin confirmar). "FW antiguos no responden" | ✅ ❓ |
| `0x3A` | Temperatura automática | `03, op(01 leer/02 escribir), 0/1` | `[1]==03`, en = `[3]` | ✅ ❓ |
| `0x43` | Historial actividad (día) | `dayOffset, 0F, 00, 5F, 01` | 1er pkt `43 F0 …`: si `[3]==1` → "nuevo protocolo de calorías" (×10). Datos: `[1..3]` YY MM DD BCD, `[4]` cuarto de hora 0‑95, `[5]` idx, `[6]` total, `[7‑8]` kcal u16 LE, `[9‑10]` pasos u16 LE, `[11‑12]` distancia m u16 LE. Fin `[5]==[6]−1`; vacío `[1]==0xFF` | ✅ Y25: flag = 1, **kcal = raw/100**; registros sólo cada hora (cuartos múltiplos de 4) |
| `0x50` | Buscar pulsera | `55 AA` | ack (vibra) | ✅ 📟 |
| `0x69` | Medición puntual | `tipo, acción(1 start/2 pausa/3 cont/4 stop)`; tipos: 1 HR, 2 BP, 3 SpO₂, 4 fatiga, **6 FC tiempo real**, 8 presión, 10 HRV | `[1]` tipo, `[2]` error (0 ok, 1 mal puesta, 2 sin dato), `[3]` valor | ✅ Y25: tipo 1 = puntual (~26 s de ceros, ~10 valores, se detiene sola); **tipo 6 = stream continuo 1 Hz** (~11 s de calentamiento, sin keep‑alive, se para con `6A 06`) |
| `0x6A` | Parar medición | `tipo, 00, 00` | — | ✅ |
| `0x72` | Notificación push | `tipo(00 llamada/01 SMS-app/04 fin llamada), totalChunks, idx(1‑based), ≤11 B UTF‑8` (máx 4 chunks) | — (H59 vibra 1 vez; GB repite 1‑5×) | 📟 ❓ fase 1.5 |
| `0x73` | Evento del dispositivo | `[1]`: `01` nueva FC, `03` nueva SpO₂, `04` nuevos pasos, `0C` batería (`[2]` %, `[3]` carga), `12` actividad en vivo (pasos `[2..4]`, kcal/10 `[5..7]`, distancia m `[8..10]`, **big‑endian**, acumulado del día) | ✅ — usar para sync incremental "push" |
| `0xFF` | Reset de fábrica | `66 66` | — | ✅ — **nunca expuesto en fase 1** |
| V2 `0x25` | Historial temperatura | `BC 25 01 00 3E 81 02` | por día: `daysAgo`, byte desconocido (0x1E), 24 × (`t_00`, `t_30`); °C = raw/10 + 20; 0 = sin dato | ✅ ❓ soporte Y25 |
| V2 `0x27` | Historial sueño | `BC 27 01 00 FF 00 FF` | `[6]` nº días; por día: `daysAgo`, `dayBytes`, inicio u16 LE (min tras medianoche; si inicio > fin → día anterior, −1440), fin u16 LE, luego pares (`etapa`, `minutos`) consecutivos. Etapas: `02` ligero, `03` profundo, `04` REM, `05` despierto | ✅ ❓ `newSleepProtocol` |
| V2 `0x2A` | Historial SpO₂ | `BC 2A 01 00 FF 00 FF` | por día: `daysAgo`, 24 × (`min`, `max`) horarios, % | ✅ |
| V2 `0x2C` | Alarmas | `op(01 leer/02 escribir), count, registros(len, flags bit7 en + bits0‑6 días, min u16 LE, nombre ≤28 B)` | lista completa | ✅ 📟 (H59: 10 slots) |

**No encontrado en ninguna fuente:** comando de totales del día (`0x48`), No Molestar, umbral/alarma de FC, frecuencia respiratoria, intervalos RR. → La **frecuencia respiratoria no es derivable** con FC cada 5 min; queda ❓ (ver §8).

**Orden de sync de GB** (lo replicamos): actividad días 0‑7 → FC días 0‑7 → estrés → SpO₂ (V2) → sueño (V2) → HRV días 0‑6 → temperatura (si hay soporte). Timeout de 30 s por request ("a veces no contesta").

### 2.4 Lo que hay que verificar con la Y25 (M0, `tools/ble-probe`)

1. Servicios presentes (¿existe V2 `DE5BF728…`?), MTU, si necesita bonding.
2. **Base de tiempo**: mandar `0x01` en local vs UTC y comparar con la hora en pantalla; lo mismo para el timestamp de `0x15`.
3. Bitmap de capacidades de la respuesta a `0x01` (temperatura, HRV, estrés, `newSleepProtocol`).
4. `0x1E` vs `0x69 01` para FC en vivo; flag ×10 de calorías en `0x43`.
5. Respuesta a `0x39` (HRV) con FW 1.00.29; `0x25` temperatura.
6. Eventos `0x73` y `0x02` (botón) con pantalla; `0x50` buscar; `0x72` notificaciones; `0x05` pantalla.
7. Opcodes desconocidos: registrar todo lo que llegue en notify para descubrir comandos propios de la pulsera con pantalla.
8. Guardar cada intercambio como **fixture** (`protocol/fixtures/y25/*.json`: hex, dirección, timestamp, contexto) → se convierten en tests.
9. (Opcional) captura del tráfico de QRing con el *Bluetooth HCI snoop log* de Android para comparar.

### 2.4.1 Resultados de M0 (27‑nov‑2026, Y25_462E)

Corrido con `tools/ble-probe` (`probe.py m0`) desde Windows; capturas en `tools/ble-probe/captures/` (no versionadas: contienen datos de salud reales).

- **Dispositivo:** FW `RS25_1.00.29_251106`, HW `RS25_V1.0`, MTU 247, servicio V2 presente. Sin bonding. Envía `0x2F F4` (tamaño de paquete 244) al conectar.
- **Conexión en Windows:** la primera suscripción a notificaciones puede fallar con `0x800704C7`; se resuelve reconectando sin caché de GATT (en la app: reintentos en `BleTransport`).
- **Capacidades (`0x01`):** temperatura ✅, SpO₂ ✅, `newSleepProtocol` ✅, estrés ✅, HRV ✅; BP ❌, `manual_hr` ❌ (aunque `0x69` sí funciona → el bitmap no es fiable para todo).
- **Ajustes:** FC cada 5 min, SpO₂/estrés/HRV/temperatura automáticos activados. Metas `0x21`: kcal en **calorías** (300000 = 300 kcal).
- **Base de tiempo: hora local.** Con la hora fijada en local, el día 0 de FC tenía 14 slots a las 01:10 (MST); el ts devuelto = medianoche local como epoch "de pared".
- **Historiales que funcionan:** actividad (horaria), FC 5 min, estrés (30 min), HRV (cada hora, 30‑48 ms), SpO₂ V2 (horario, min = max), sueño V2 (etapas ligero/profundo/REM; inicio y fin en min tras medianoche), temperatura V2 (cada 30 min, ~36.5 °C → parece temperatura corporal estimada, no de piel). Byte desconocido de temperatura = `0x1E` confirmado.
- **Historial disponible:** sólo 2 días (hoy y ayer) en esta pulsera; ❓ si es porque se usó poco o si la Y25 guarda menos de 7 días.
- **FC en vivo:** `0x1E` no soportado (`9E EE`). Usar `0x69 06 01` (stream 1 Hz) y `0x6A 06` para detener. `0x69 01 03` ("continue") reinicia la medición: no sirve de keep‑alive.
- **Eventos:** `0x73 01` (nueva FC) observado.
- **Pendiente (observación humana / más pruebas):** ¿vibró con `0x50`?; ¿la hora en pantalla es correcta?; ¿los pasos/kcal del día coinciden con la pantalla?; ¿el sueño de ayer (06:22‑09:20) coincide con lo que dormiste?; notificaciones `0x72`, alarmas, botón `0x02`, pantalla `0x05`; duración máxima del stream tipo 6 (>75 s confirmado).

### 2.5 Licencias

- Gadgetbridge: **AGPL‑3.0‑or‑later** → **no copiamos código**; implementamos desde esta especificación (clean-room). Los hechos del protocolo no son protegibles.
- `colmi_r02_client`: **MIT** → se puede consultar/adaptar con atribución en `THIRD_PARTY_NOTICES`.

---

## 3. Arquitectura y esquema de datos

### 3.1 Estructura de carpetas

```
app/                         # Expo Router (sólo rutas, delgadas)
  (auth)/ sign-in, sign-up, forgot
  (onboarding)/ welcome, profile, goals, permissions-bluetooth, permissions-notifications, pair
  (tabs)/ _layout (tab bar custom), index (Today), trends, activity, journal
  sleep, recovery, strain, health, live-hr, device/, settings/, legal/
src/
  ble/          # BleTransport (wrapper de react-native-ble-manager), permisos, scanner, conexión, reconexión, restauración iOS, FGS Android
  protocol/     # PURO TS, sin RN: framing V1/V2, checksum, crc16, encoders, decoders por comando, reensamblador, tipos
    fixtures/y25/  __tests__/
  devices/      # DeviceAdapter (interfaz), yawell/Y25Adapter, mock/MockAdapter (+ generador de datos), registry, capabilities
  sync/         # SyncEngine, jobs por tipo de dato, cursores, cola/reintentos con backoff, sync_log; cloud/ (outbox → Supabase)
  metrics/      # PURO TS: baselines, sleep, recovery, readiness, strain, health ranges; versionado de algoritmos
  db/           # Drizzle schema, migraciones, repositorios, cifrado (clave SecureStore)
  features/     # today, sleep, recovery, strain, health, trends, journal, activity, live-hr, device, onboarding, auth, settings
                # workouts/ (fase 2: sólo interfaces + esquema)
  ui/           # componentes del design system
  theme/        # tokens, tipografía, gradientes, motion
  stores/       # Zustand: deviceStore, syncStore, sessionStore
  lib/          # supabase client, queryClient, sentry, haptics, i18n (es/en), logger
tools/ble-probe/             # Python + bleak (M0)
supabase/ migrations/, functions/ (delete-account, export-data)
docs/ PLAN.md, PROTOCOL.md (spec viva), METRICS.md (fórmulas)
```

Regla de dependencias: `protocol` y `metrics` no importan nada de RN ni de `db`; `devices` depende de `ble` + `protocol`; `sync` depende de `devices` + `db`; `features` sólo leen de `db` (live queries) y stores.

### 3.2 `DeviceAdapter`

```ts
interface DeviceAdapter {
  readonly model: DeviceModel;              // 'yawell-y25' | 'mock' | 'colmi-r02' …
  matches(adv: Advertisement): boolean;     // Y25: /^Y25_[0-9A-F]{4}$/
  connect(id: string, signal: AbortSignal): Promise<DeviceSession>;
}
interface DeviceSession {
  info(): Promise<{ firmware: string; hardware: string; capabilities: Capabilities }>;
  battery(): Promise<{ level: number; charging: boolean }>;
  setTime(now: Date, tz: string): Promise<Capabilities>;
  setUserProfile(p: UserProfile): Promise<void>;
  configureAutoMonitoring(c: Partial<AutoMonitoring>): Promise<void>;   // HR intervalo, SpO2, HRV, estrés, temp
  fetchHistory<T extends DataType>(type: T, day: LocalDate): AsyncIterable<Sample<T>>;
  liveHeartRate(): Observable<number>;          // start/continue/stop encapsulados
  spotMeasure(kind: 'hr' | 'spo2' | 'hrv'): Promise<number>;
  findDevice(): Promise<void>;
  events(): Observable<DeviceEvent>;            // 0x73, 0x02, desconexión
  disconnect(): Promise<void>;
}
```

`Capabilities` se arma con el bitmap de `0x01` + overrides por modelo/firmware (tabla en `devices/yawell/capabilities.ts`). El **MockAdapter** implementa lo mismo con un generador determinista (semilla) de días realistas: circadiano de FC (reposo 50‑60 nocturno), HRV 40‑90 ms con ruido, sueño 6‑9 h con ciclos de ~90 min, SpO₂ 95‑99, temperatura ±0.3 °C, pasos por cuartos de hora y escenarios (`good-recovery`, `sick`, `travel`, `no-data`, `disconnects`). Se elige con `EXPO_PUBLIC_DEVICE=mock` o desde un menú de desarrollador.

### 3.3 Sincronización con la pulsera

- **Disparadores:** al conectar, al abrir la app, eventos `0x73` (nueva FC/SpO₂/pasos), tarea periódica (iOS background task / Android FGS cada ~15‑30 min) y manual (pull‑to‑refresh).
- **Incremental:** `sync_cursor(device_id, data_type)` guarda el último día completo; se re‑pide siempre "hoy" y "ayer" (datos todavía cambiando) y los días faltantes hasta 7 atrás (límite del dispositivo). Escrituras **idempotentes** (`INSERT … ON CONFLICT (device_id, ts) DO UPDATE`).
- **Cola serial** (un comando en vuelo por característica), timeout 30 s por request, 3 reintentos con backoff exponencial + jitter; reconexión automática con backoff (1 s → 60 s) y `autoConnect` en Android.
- **Hora:** fijar hora y zona en cada conexión y al detectar cambio de zona (`expo-localization`); almacenar todo en UTC + `tz_offset` del día para pintar en hora local.
- **Logs:** `sync_log` (inicio, fin, tipo, paquetes, error) visible en Ajustes → Diagnóstico, exportable; los paquetes crudos se guardan sólo en modo desarrollador.
- Tras cada sync: recomputar `daily_metrics` de los días tocados (`metrics/` es puro, se ejecuta en JS).

### 3.4 Esquema local (SQLite cifrada, Drizzle)

| Tabla | Columnas clave |
|---|---|
| `devices` | `id`, `peripheral_id`, `name`, `model`, `firmware`, `hardware`, `capabilities` (json), `paired_at`, `last_seen_at`, `last_battery` |
| `hr_samples` | `device_id`, `ts` (UTC s), `bpm`, `source` (`history`/`spot`/`live`/`workout`) — PK (`device_id`,`ts`,`source`) |
| `activity_quarter` | `device_id`, `ts`, `steps`, `kcal`, `distance_m` |
| `sleep_sessions` | `id`, `device_id`, `night_of` (fecha local), `start_ts`, `end_ts`, `source` |
| `sleep_segments` | `session_id`, `start_ts`, `minutes`, `stage` (`light`/`deep`/`rem`/`awake`) |
| `spo2_hourly` | `device_id`, `ts`, `min`, `max` |
| `hrv_samples` / `stress_samples` / `temp_samples` | `device_id`, `ts`, `value` |
| `daily_metrics` | `date` (PK local), `recovery`, `readiness`, `strain`, `sleep_score`, `sleep_need_min`, `sleep_min`, `efficiency`, `latency_min`, `consistency`, `rhr`, `hrv`, `spo2`, `temp_dev`, `steps`, `kcal`, `algo_version`, `computed_at`, `dirty` |
| `baselines` | `metric`, `date`, `mean`, `sd`, `n` (ventana 30 días, mín. 4 noches) |
| `journal_entries` | `date` (PK), `mood` (1‑4: tired/normal/good/great), `notes`, `habits` (json: alcohol, cafeína tarde, comida tardía, pantalla, meditación…), `updated_at` |
| `profile` | edad/fecha nac., sexo, altura, peso, metas (pasos, sueño), unidades |
| `sync_cursor`, `sync_log`, `outbox` (`table`, `row_key`, `op`, `payload`, `created_at`, `attempts`) | |
| *Fase 2:* `exercises`, `routines`, `routine_items`, `workouts`, `workout_sets` | ver §3.7 |

### 3.5 Supabase (sólo agregados)

Tablas: `profiles` (1:1 con `auth.users`), `devices` (sin MAC cruda: hash), `daily_metrics`, `sleep_summaries` (por noche: duración, etapas en minutos, eficiencia, latencia; sin segmentos), `journal_entries`, `consents` (tipo, versión, aceptado_at, revocado_at), `user_settings`; fase 2: `workouts`, `workout_sets`, `routines`.

Todas con `user_id uuid not null references auth.users on delete cascade`, índice `(user_id, date)` y RLS:

```sql
alter table daily_metrics enable row level security;
create policy "own rows" on daily_metrics for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
```

Edge Functions: `delete-account` (service role: borra filas, Storage y `auth.users`) y `export-data` (JSON/CSV a Storage con URL firmada de 24 h). Bucket `exports` privado con política por carpeta `user_id/`.

### 3.6 Estrategia de sincronización con la nube y conflictos

- Outbox local → upsert por lotes cuando hay sesión y red (TanStack Query `useMutation` + `NetInfo`); idempotente por clave natural (`user_id`, `date`).
- `daily_metrics` / `sleep_summaries`: **el teléfono es la fuente de verdad** (se derivan de datos crudos locales). Conflicto → gana `algo_version` mayor, luego `computed_at` mayor.
- `journal_entries` y `profile`: last‑writer‑wins por `updated_at` (por campo en el journal: `mood`, `notes`, `habits`).
- Reinstalación/teléfono nuevo: se descargan agregados (Trends y Journal funcionan); los datos crudos sólo existen hasta 7 días atrás en la pulsera → se avisa en la UI.

### 3.7 Fase 2 preparada: entrenamientos → Strain

- `features/workouts/` sólo con interfaces en fase 1. `WorkoutSession` registra `start_ts`/`end_ts`; durante el entreno se usa `liveHeartRate()` (1 Hz) → `hr_samples(source='workout')`.
- `metrics/strain.ts` ya acepta `HrSeries` de cualquier fuente con prioridad `workout > live > history` en solapamientos, y suma un término de **carga de fuerza** (volumen = Σ reps × peso × factor del grupo muscular) cuando no hay FC.
- Esquema: `exercises(id, source, source_id, name, muscles[], equipment[], category, media_url, license)`, `routines`, `routine_items(routine_id, exercise_id, order, target_sets, target_reps, target_weight, rest_s)`, `workouts(id, routine_id?, start_ts, end_ts, strain_contribution, notes)`, `workout_sets(workout_id, exercise_id, set_idx, reps, weight_kg, rpe, rest_s, completed_at)`.
- Integración "Open Gym": ver §3.8.

### 3.8 "Open Gym" (fase 2)

**Repositorio identificado (confianza alta):** [`DuarteSantos8/openGym`](https://github.com/DuarteSantos8/openGym), con unas 24 k estrellas y activo (último push 27‑nov‑2026). Es React 19 + Vite + Zustand, con una API `node:http` y su spec en `api/openapi.yaml`, datos en archivos JSON, apps Capacitor (iOS/Android, Apple Watch, Wear OS) e importación desde Strong/Hevy/FitNotes. Tiene más de 5 600 ejercicios con demos animadas. Existe otro repo con el mismo nombre, `norrdev/OpenGym` (Flutter, GPL‑3.0, 39 estrellas), poco relevante.

**Licencia: AGPL‑3.0.** Para una app comercial cerrada implica lo siguiente:
- Si **copiamos o enlazamos su código** en NŌVA, la app entera pasa a ser una obra derivada. Habría que publicar el código fuente completo de NŌVA bajo AGPL a todos los usuarios, y la AGPL extiende esa obligación también al uso por red.
- Si **corremos su servidor sin modificarlo** y lo consumimos por HTTP, NŌVA no se contamina. Pero si lo modificamos y lo ofrecemos como servicio, hay que publicar esas modificaciones.
- **Las animaciones y demos de los ejercicios no son AGPL.** Son de gymvisual.com, con licencia "sólo para uso en openGym". **No se pueden reutilizar** sin una licencia aparte de gymvisual.
- El texto del catálogo (`catalogue/`) sí es AGPL. Copiarlo a nuestra base de datos también obligaría a liberar el código.

**Propuesta de integración (recomendada):**
1. **Módulo de entrenamientos propio** en `features/workouts/`, con el esquema de §3.7 y escrito desde cero. Tomamos de openGym la inspiración funcional (rutinas, series/reps/peso, temporizador de descanso, historial, progreso), no su código.
2. **Catálogo de ejercicios con licencias permisivas:**
   - [`yuhonas/free-exercise-db`](https://github.com/yuhonas/free-exercise-db): Unlicense (dominio público), más de 800 ejercicios con imágenes. Se empaqueta como seed JSON. Hay que confirmar el origen de las imágenes, porque el README no lo dice.
   - Opcionalmente, [wger](https://wger.de/api/v2/) (979 ejercicios). Cada ejercicio e imagen trae su propia licencia (CC‑BY‑SA, CC0, CC‑BY, ODbL), así que guardamos `license` y `author` por fila y mostramos la atribución.
3. **Interoperabilidad opcional con openGym**, sin incorporar su código. Importar y exportar en su formato JSON/CSV, y un conector opcional a su API REST para usuarios que tengan su propia instancia autohospedada (cliente generado desde `openapi.yaml`, que es una interfaz, no código AGPL).
4. **Strain:** cada `workout` guarda su ventana de tiempo. La FC en vivo durante el entreno alimenta el TRIMP, y el volumen de fuerza entra como término de respaldo (§5).

Si prefieres usar openGym tal cual (fork con UI web embebida), la única vía legal es publicar NŌVA como AGPL. No lo recomiendo para una app comercial.

### 3.9 Privacidad y requisitos de tiendas

- **Cifrado en reposo:** SQLCipher (clave aleatoria de 256 bits en Keychain/Keystore vía `expo-secure-store`, `requireAuthentication` opcional); Supabase cifra en disco + TLS; sólo agregados suben.
- **Consentimiento** explícito y versionado en onboarding (procesamiento de datos de salud, nube opcional: la app funciona 100 % local sin cuenta → *modo invitado*), revocable en Ajustes.
- **Exportar** (JSON/CSV local + nube) y **borrar cuenta** dentro de la app (requisito de Apple 5.1.1(v) y de Google Play).
- Sentry con `beforeSend` que elimina valores de salud; sin analítica de terceros en fase 1; sin publicidad.
- **App Store:** Sign in with Apple obligatorio si hay Google (4.8); textos `NSBluetoothAlwaysUsageDescription`; datos de HealthKit no se usan para publicidad ni se venden (5.1.3); disclaimer médico; *privacy nutrition labels*; justificar `bluetooth-central` en la revisión.
- **Google Play:** formulario *Health apps declaration* y Data safety; permisos `BLUETOOTH_SCAN` con `neverForLocation`, `BLUETOOTH_CONNECT`, `POST_NOTIFICATIONS`, `FOREGROUND_SERVICE_CONNECTED_DEVICE`; si se usa Health Connect, declaración de permisos y política de privacidad pública.
- **Disclaimer** (onboarding + Ajustes + pie de cada pantalla de score): "NŌVA ofrece estimaciones de bienestar basadas en algoritmos propios. No es un dispositivo médico ni sustituye el diagnóstico de un profesional de la salud."

---

## 4. Design system y mapa de pantallas

Referencias revisadas: logotipo NŌVA (wordmark con macrón sobre la Ō, tracking amplio) e isotipo "N" en onda; brand board (paleta, Satoshi, íconos de app negro/marfil/verde); mockups (Today, Sleep, Strain, Recovery, Health, Trends, Journal).

### 4.1 Tokens

**Color (modo oscuro por defecto)**

| Token | Valor | Uso |
|---|---|---|
| `bg.base` | `#0B0B0B` | fondo |
| `bg.elevated` | `#121212` | tab bar, sheets |
| `surface.1` / `.2` / `.3` | `#161616` / `#1C1C1C` / `#242424` | tarjetas, filas, presionado |
| `border.subtle` / `.default` | `rgba(245,243,238,0.06)` / `0.10` | contornos de tarjetas |
| `text.primary` | `#F5F3EE` (marfil) | números, títulos |
| `text.secondary` | `#A1A1A1` | etiquetas |
| `text.tertiary` | `#6E6E6E` | ejes, placeholders |
| `brand.500` | `#2F6B4F` | marca, botones primarios, ícono |
| `brand.300` / `.700` | `#4E9A74` / `#1F4935` | hover/pressed |
| `accent.recovery` | `#5BE08F` (verde brillante) | Readiness/Recovery |
| `accent.sleep` | `#9B7BFF` (violeta) | Sleep/Strain |
| `state.success` / `warning` / `danger` / `info` | `#5BE08F` / `#E8C468` / `#E86A5A` / `#7FB2FF` | estados, deltas |
| Zonas recovery | alta `#5BE08F` · media `#E8C468` · baja `#E86A5A` | |
| Etapas de sueño | despierto `#F5F3EE`@60 % · REM `#C6B5FF` · ligero `#9B7BFF` · profundo `#5B3FD1` | hipnograma |

**Gradientes de anillo** (Skia `SweepGradient`): Readiness/Recovery `#1F4935 → #2F6B4F → #5BE08F`; Strain/Sleep `#3A2A80 → #6B4FD8 → #B39DFF`; track `rgba(245,243,238,0.08)`; glow sutil (blur 12, 25 % opacidad) en el extremo del arco.

**Tipografía** Satoshi (Fontshare; confirmar que la licencia permite incrustarla en apps): `display` 72/76 Bold (score), `h1` 34 Medium, `h2` 24 Medium, `title` 18 Medium, `body` 16 Regular, `label` 14 Regular, `caption` 12 Regular +0.4 tracking, `overline` 11 Medium MAYÚSCULAS +2 tracking. Números con `fontVariant: ['tabular-nums']`. El wordmark se usa como SVG (no se tipografía).

**Espaciado** escala 4 (4, 8, 12, 16, 20, 24, 32, 40, 56) · **radios** 10 (chips), 16 (filas), 20 (tarjetas), 28 (sheets), pill · **elevación**: sin sombras; profundidad con superficie + borde · **motion**: `spring(damping 18, stiffness 160)`, anillos 900 ms `easeOutCubic` con count‑up, respetar *Reduce Motion* · **háptica**: `selection` en tabs, `light` en tap de tarjeta, `success` al completar sync/conexión.

### 4.2 Componentes base (`src/ui/`)

- **ScoreRing**: arco de 270° (abertura inferior, como en los mockups), gradiente sweep, valor animado, etiqueta, estado coloreado ("Optimal", "High", "Moderate"); variantes `lg` (Today), `md` (detalle), `sm` (filas).
- **MetricRow**: ícono + título + valor + chevron (filas de Today); **MetricCard**: título, valor grande + unidad, delta (`DeltaBadge` "+8 %"), estado ("Stable", "Within range") y mini‑sparkline opcional (pantalla Health).
- **TrendChart**: línea/área con gradiente, puntos, eje 7/30/90 días, rango personal sombreado, scrubbing con háptica; **WeeklyBars** (Strain por día).
- **SegmentedTabs**: pill animada (Today/Trends; Readiness/Sleep/Strain).
- **SleepStagesBar** (barra horizontal de la noche, inicio/fin) e **Hypnogram** (escalera por etapa) + leyenda con %.
- **StatTile** (Efficiency 92 %, Latency 12 m…), **DaySelector** (semana del Journal), **MoodPicker** (Tired/Normal/Good/Great), **HabitChips**, **StatusDot**, **DeviceStatusPill** (conectado/batería), **Screen**, **Header**, **TabBar**, **Button**, **Sheet**, **Toast**, **EmptyState**, **Skeleton**, **Disclaimer**.

### 4.3 Mapa de pantallas

```
Onboarding: Bienvenida → Cuenta (o invitado) → Perfil (edad, sexo, altura, peso) → Metas
            → Bluetooth (explicación + permiso) → Notificaciones → Vincular (scan Y25_, "cierra QRing") → Calibrando (7 días)
Tabs:
  Today     header (perfil · NŌVA · campana) · ScoreRing Readiness + estado + frase
            · filas Sleep / Recovery / Strain / Health ("All metrics normal") · DeviceStatusPill
  Trends    SegmentedTabs Readiness | Sleep | Strain (+ Recovery, HRV, RHR) · 7/30/90 · promedio y delta vs periodo anterior
  Activity  pasos/kcal/distancia del día · FC en vivo · medición puntual · (fase 2: Entrenamientos)
  Journal   DaySelector · "¿Cómo te sientes hoy?" · hábitos · notas
Detalle:
  Sleep     Today/Trends · duración total · SleepStagesBar · Efficiency, Latency, REM, Deep · necesidad de sueño · consistencia · hipnograma
  Recovery  Today/Trends · ScoreRing % · estado · HRV, RHR, temp con deltas vs baseline
  Strain    Today/Trends · ScoreRing 0‑21 · nivel (Light/Moderate/High/All out) · barras semanales · tiempo por zona de FC
  Health    FC reposo, HRV, frec. respiratoria (si existe), SpO₂, temperatura cutánea (Δ °C) con rango personal
  Live HR   número grande + latido animado + gráfica en vivo
Ajustes: Dispositivo (estado, batería, FW, buscar pulsera, intervalos de monitoreo, desvincular) · Perfil · Recordatorios
         · Cuenta y nube · Privacidad (consentimientos, exportar, borrar) · Diagnóstico (sync_log) · Legal/disclaimer · Dev (mock)
```

---

## 5. Algoritmos de los scores (v1, `metrics/`, todos versionados)

> **Estimaciones propias de bienestar, no diagnósticos médicos.** Pesos y constantes en `metrics/config.ts`; se ajustan con datos reales. Cada `daily_metrics` guarda `algo_version`.

**Entradas por noche** (ventana = sesión de sueño principal): `HRV_n` = media de muestras HRV (30 min) dentro del sueño; `RHR_n` = mínimo de la media móvil de 30 min de FC (5 min) durante el sueño; `Temp_n` = media de temperatura nocturna; `SpO2_n` = media de (min+max)/2 nocturna.

**Línea base**: media y SD móviles de 30 días (excluye hoy), mínimo 4 noches; con <4 noches → estado **"Calibrando"** y se muestran valores sin score. `z(x) = clip((x − μ)/max(σ, σ_min), −3, 3)`, con `σ_min` por métrica (HRV 5 ms, RHR 2 bpm, temp 0.15 °C).

**Sleep**
- Duración = Σ segmentos no‑despierto; tiempo en cama = fin − inicio de sesión.
- Eficiencia = duración / tiempo en cama.
- Latencia = minutos del primer bloque `awake` al inicio (si no hay, 0; ❓ la pulsera puede no registrar el inicio en cama).
- Consistencia (0‑100) = `100 − min(100, SD(punto medio del sueño, 7 días, en min) × 1.1)`.
- Necesidad (min) = base (480; ajustable 420‑540 por perfil/meta) + 0.3 × deuda de los últimos 7 días (≤ 120) + 6 × max(0, Strain_ayer − 10).
- Rendimiento = min(1, duración / necesidad).
- **Sleep score** = 100 × (0.50·rendimiento + 0.20·eficiencia + 0.15·(consistencia/100) + 0.15·min(1, (deep+REM)/(0.4·duración))).

**Recovery (0‑100 %)** — fisiológico:
`C_r = 0.55·z(HRV) − 0.30·z(RHR) − 0.15·|z(Temp)|` → `Recovery = round(100 / (1 + e^(−1.6·C_r − 0.6)))` (≈65 % con todo en la media). Zonas: ≥67 alto (verde), 34‑66 medio (ámbar), <34 bajo (rojo).

**Readiness (0‑100)** — preparación para el día (lo que muestra Today):
`Readiness = 0.6·Recovery + 0.3·Sleep score + 0.1·(100 − carga)` con `carga = 100 × min(1, ATL/CTL − 0.5)` (ATL = media 7 días de Strain, CTL = 28 días), penalización −10 si SpO₂_n < 92 % o |Δtemp| > 0.6 °C. Etiquetas: ≥85 *Optimal*, 70‑84 *Good*, 50‑69 *Fair*, <50 *Pay attention*.

**Strain (0‑21)** — carga cardiovascular (TRIMP de Edwards):
- FC máx = 208 − 0.7·edad (Tanaka) o medida; FC reposo = baseline; %FCR = (FC − FCrep)/(FCmáx − FCrep).
- Zonas por %FCR: Z1 50‑60 (×1), Z2 60‑70 (×2), Z3 70‑80 (×3), Z4 80‑90 (×4), Z5 >90 (×5).
- `TRIMP = Σ minutos_en_zona × peso` (cada muestra de 5 min = 5 min; muestras en vivo = 1/60 min).
- Complemento por pasos cuando no hay FC densa: `TRIMP_pasos = Σ_quarter max(0, cadencia − 60)/40` (cadencia en pasos/min, capado a Z3).
- **Strain = 21 × (1 − e^(−TRIMP/τ))**, τ = 260 (≈ Strain 10 con TRIMP 170; 14 con 285; 18 con 505 — corregido en M4).
- Niveles: 0‑9 Light, 10‑13 Moderate, 14‑17 High, 18‑21 All out.
- Limitación documentada: con FC cada 5 min el Strain diario se subestima; los entrenamientos con FC en vivo (M2 / fase 2) lo corrigen.

**Health monitor**: rango personal = μ ± 1.5σ (30 días) por métrica; estado *Within range / Stable / Elevated / Low*; "All metrics normal" si todas en rango. Respiratoria: oculta hasta que exista una fuente (❓).

**Tests**: vectores dorados en `metrics/__tests__` (días mock conocidos → scores esperados), propiedades (monotonía: más HRV ⇒ más Recovery; más TRIMP ⇒ más Strain; límites 0‑100 / 0‑21).

---

## 6. Riesgos técnicos y mitigación

| Riesgo | Mitigación |
|---|---|
| La Y25 difiere del protocolo (pantalla, FW 1.00.29) | M0 con `bleak` antes de escribir la app; capacidades por bitmap de `0x01`; tolerar opcodes desconocidos; fixtures reales; flags por FW. |
| QRing u otro central ocupa la conexión | Detectar que no aparece/no conecta → pantalla guiada "Cierra/desvincula QRing"; en iOS, "Olvidar dispositivo". |
| iOS: background BLE limitado; la app suspendida/terminada | `bluetooth-central` + `restoreStateIdentifier`; mantener conexión pendiente (`connect` sin timeout) para que iOS relance la app; sync pesada al abrir; `expo-background-task` sólo para recomputar. Si el usuario fuerza el cierre, iOS no relanza → documentado en UI. |
| Android mata procesos / Doze / OEMs agresivos (Xiaomi, Samsung) | FGS `connectedDevice` con notificación; pedir exención de optimización de batería con explicación; reconexión con `autoConnect`; WorkManager como respaldo; guía por fabricante (dontkillmyapp). |
| Permisos Android 12+ y 14+ | `BLUETOOTH_SCAN` (`neverForLocation`), `BLUETOOTH_CONNECT`; en ≤11 `ACCESS_FINE_LOCATION`; `FOREGROUND_SERVICE_CONNECTED_DEVICE`; flujos de denegación. |
| Hora local vs UTC / cambios de zona y DST | Verificar en M0; guardar UTC + offset; re‑fijar hora en cada conexión y al cambiar zona. |
| La pulsera no responde / paquetes perdidos / fragmentación V2 | Timeouts 30 s, reintentos, reensamblador con validación CRC, re‑pedir hoy/ayer siempre. |
| Historial sólo 7 días en el dispositivo | Sync frecuente en segundo plano; aviso si pasan >5 días sin sync. |
| Scores poco fiables con datos dispersos (FC 5 min, HRV 30 min) | Calibración de 7‑14 días, intervalo de FC a 5 min automático al vincular, marcar confianza baja, versionar algoritmos. |
| Rechazo en tiendas (salud, BLE de fondo) | Checklist §3.9, disclaimer, borrar cuenta in‑app, justificación de background modes con video. |
| Librería BLE inmadura en la New Architecture | `BleTransport` propio, spike en M1 con ble-manager y ble-plx como plan B, tests e2e manuales de reconexión y restauración. |
| Cifrado SQLCipher "silenciosamente" desactivado | Test de arranque que verifica `PRAGMA cipher_version`; si falla, Sentry + bloqueo en dev. |
| Licencias (AGPL) | Clean‑room desde esta especificación; no copiar código de Gadgetbridge. |

---

## 7. Roadmap (milestones pequeños y verificables)

| M | Entrega | Criterio de "hecho" |
|---|---|---|
| **M0** Verificación del protocolo | `tools/ble-probe/` (bleak): scan `Y25_`, listar GATT, batería, hora, FC en vivo, volcado de historiales, logger de notify → fixtures | Tabla §2.3 con ✅/❌ para la Y25; fixtures en `protocol/fixtures/y25/`; respuesta sobre base de tiempo y capacidades. |
| **M1** Conexión + batería | Proyecto Expo (dev client, Router, TS, ESLint/Prettier, Vitest), theme básico, `protocol/` (framing, checksum, CRC, batería, hora, perfil) con tests, `BleTransport`, `Y25Adapter` + `MockAdapter`, flujo de permisos, scan/conectar/recordar/reconectar/desvincular, pantalla Dispositivo (estado, batería, FW) | Dev build en iPhone y Android real conecta, muestra batería y FW; reconecta tras apagar/encender BT; tests verdes con fixtures. |
| **M2** FC en vivo | `0x69 06` stream (el `0x1E` no existe en la Y25) + `0x69 01` puntual, pantalla Live HR, buscar pulsera | FC en vivo ~1 Hz durante 5 min sin cortes (keep‑alive); mock equivalente en simulador. ✅ 27‑nov‑2026 en Android (Infinix NOTE 50 Pro) con la Y25 real, incl. reanudar tras apagar/encender BT. |
| **M3** Sincronizar historial | Decoders actividad, FC, estrés, HRV, SpO₂, sueño, temperatura; SQLite cifrada + Drizzle; SyncEngine incremental, cursores, reintentos, `sync_log`; FGS Android y state restoration iOS | 7 días importados sin duplicados; re‑sync idempotente; sync en segundo plano observado ≥3 veces en una noche (ambas plataformas). ⏳ M3a (sync en primer plano + SQLCipher + pantalla Tus datos) ✅ 27‑nov‑2026 en Android con la Y25 real; falta M3b (segundo plano). |
| **M4** Scores | `metrics/` (baselines, sleep, recovery, readiness, strain, health), vectores dorados, recomputación tras sync | Tests de propiedades y vectores verdes; scores visibles en una pantalla de debug con datos reales y mock. ⏳ Implementado 1‑dic‑2026 (`src/metrics`, `daily_metrics`, recálculo tras cada sync, tarjeta en Tus datos); verificado con mock. Pendiente: validar con datos reales de la Y25 (≥4 noches) y calibrar Strain, que da ~0 en días sin ejercicio con FC cada 5 min. |
| **M5** UI completa | Design system completo, Today, Sleep, Recovery, Strain, Health, Trends 7/30/90, Journal, Activity, Ajustes, onboarding, disclaimer, háptica, Reduce Motion | Revisión visual contra los mockups en iOS y Android; 60 fps en anillos/gráficas (perf monitor); accesibilidad (VoiceOver/TalkBack, tamaños dinámicos). |
| **M6** Auth + nube | Supabase (migraciones, RLS, Edge Functions), email/Apple/Google, outbox, conflictos, exportar/borrar, consentimientos, Sentry | Tests de RLS (usuario A no lee B); borrar cuenta elimina todo; reinstalar recupera agregados y journal. |
| **M7** Publicación | Íconos/splash de marca, textos de permisos, privacy labels, Data safety, Health apps declaration, política de privacidad, EAS Submit, TestFlight + pista interna | Builds aprobadas en TestFlight y Play internal testing. |

Fase 1.5 (opcional): notificaciones de llamadas/apps a la pulsera (`0x72`), alarmas (V2 `0x2C`), recordatorios de movimiento, escritura a HealthKit/Health Connect.

---

## 8. Preguntas abiertas

1. ¿Tienes un teléfono Android para capturar el tráfico de QRing (HCI snoop log)? Ayuda mucho en M0.
2. ¿Qué teléfonos de prueba tienes (modelo iOS/Android y versión)? ¿Cuenta de Apple Developer y de Google Play ya creadas?
3. ¿Login obligatorio o permitimos *modo invitado* 100 % local (recomendado)?
4. Idioma(s) de la app en el lanzamiento: ¿español, inglés o ambos?
5. ¿Tienes licencia/archivos de Satoshi y el logo/isotipo en vector (SVG/AI)? Sólo hay PNG en `recursos/`.
6. ¿Quieres notificaciones del teléfono en la pulsera ya en fase 1 o en fase 1.5?
7. Frecuencia respiratoria: la Y25 no parece medirla; ¿aceptas ocultarla hasta tener una fuente?
8. ¿Mercado objetivo (México/LatAm, EE. UU., UE)? Define requisitos legales (LFPDPPP, HIPAA no aplica a apps de consumo, GDPR datos de salud art. 9).
9. Fase 2 "Open Gym": ¿es [`DuarteSantos8/openGym`](https://github.com/DuarteSantos8/openGym) (AGPL‑3.0)? ¿Aceptas la estrategia de §3.8: módulo propio, catálogo libre e interoperabilidad opcional?

---

## Verificación de este plan

- M0 es la verificación empírica: cada fila ❓ de §2.3 pasa a ✅/❌ con un fixture.
- `protocol/` y `metrics/` se validan con Vitest (`npx vitest run`) usando fixtures reales y vectores dorados.
- Cada milestone tiene un criterio de "hecho" observable en dispositivo real (tabla §7).
