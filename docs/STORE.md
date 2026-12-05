# M7 · Publicación en App Store y Google Play

Guía para publicar NŌVA en TestFlight y en la pista de pruebas internas de Google Play. Incluye los textos y las respuestas a los formularios de privacidad de cada tienda.

- **Bundle / package:** `com.novahealth.app`
- **Política de privacidad:** https://github.com/mariobernard29/nova-app/blob/main/docs/PRIVACY.md
- **Borrar cuenta (URL para Play):** https://github.com/mariobernard29/nova-app/blob/main/docs/PRIVACY.md#borrar-tu-cuenta

> Antes de enviar: reemplaza `[CORREO DE CONTACTO]` en `docs/PRIVACY.md` por un correo de soporte real.

---

## 1. Lo que ya está listo en el proyecto

| Requisito | Dónde |
|---|---|
| Ícono (iOS), ícono adaptativo y monocromo (Android), favicon | `assets/images/*`, generados por `tools/brand/build_assets.py` |
| Splash claro (fondo blanco) y oscuro (fondo negro) | plugin `expo-splash-screen` en `app.json` |
| Texto del permiso de Bluetooth | plugin `react-native-ble-manager` (`NSBluetoothAlwaysUsageDescription`) |
| Bluetooth sin ubicación (Android 12+) y ubicación sólo ≤ Android 11 | `neverForLocation` + `maxSdkVersion 30` |
| Permisos innecesarios bloqueados (alerta flotante, almacenamiento, micrófono) | `android.blockedPermissions` |
| Segundo plano: `bluetooth-central` (iOS), servicio `connectedDevice` (Android) | `app.json` y `modules/nova-background` |
| Borrar cuenta dentro de la app (Apple 5.1.1(v), Google Play) | Ajustes → Cuenta y privacidad |
| Exportar datos, modo sin cuenta, aviso médico | Ajustes y pie de cada pantalla de score |
| Enlace a la política de privacidad | Ajustes → Acerca de, y al crear cuenta |
| Botones de desarrollo ocultos en producción | `__DEV__` |
| Versión remota y autoincremento de build | `eas.json` (`appVersionSource: remote`, `autoIncrement`) |

---

## 2. Pasos que requieren tus cuentas

1. **Proyecto de EAS:** `npx eas-cli@latest init`. Esto agrega `extra.eas.projectId` y `owner` a `app.json`.
2. **Variables de Supabase en EAS:** las `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` de `.env.local` no viajan a la nube de EAS. Créalas en el entorno `production` (y `preview`):
   ```
   npx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_SUPABASE_URL --value <url> --visibility plaintext
   npx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value <clave publicable> --visibility plaintext
   ```
   **Nunca** subas `SUPABASE_SECRET_KEY` a EAS ni a la app.
3. **Supabase → Authentication → URL Configuration:** cambia la *Site URL* (ahora `http://localhost:3000`) por la página a la que debe llevar el enlace de confirmación del correo, por ejemplo la página de privacidad o una página de "Cuenta confirmada, vuelve a la app".
4. **Apple:**
   - Cuenta de Apple Developer (99 USD al año).
   - En App Store Connect, crea la app con el bundle `com.novahealth.app` y anota su *Apple ID* numérico. Ese valor va en `submit.production.ios.ascAppId` de `eas.json`.
   - Credenciales: `eas build` las crea y guarda por ti; inicias sesión con tu Apple ID cuando te lo pida.
5. **Google Play:**
   - Cuenta de Google Play Console (25 USD, pago único).
   - Crea la app y completa los formularios de la sección 4.
   - Crea una cuenta de servicio con acceso a la API de Play y guarda su JSON en `secrets/play-service-account.json`. La carpeta `secrets/` está en `.gitignore`.
   - La **primera** subida a Play debe ser manual: descarga el `.aab` de EAS y súbelo en la pista *Prueba interna*. Las siguientes ya pueden ir con `eas submit`.
6. **Builds y envío:**
   ```
   npx eas-cli@latest build --platform all --profile production
   npx eas-cli@latest submit --platform ios --latest
   npx eas-cli@latest submit --platform android --latest
   ```
   Para probar sin las tiendas, `--profile preview` genera un APK instalable en Android.

---

## 3. Ficha de la tienda (es-MX)

**Nombre:** NŌVA — Recovery y Sueño
**Subtítulo (iOS, ≤ 30):** Tu cuerpo, en un número
**Descripción breve (Play, ≤ 80):** Readiness, Recovery, Sueño y Strain con tu pulsera Y25. Privado por diseño.

**Descripción:**

> NŌVA convierte los datos de tu pulsera Yawell Y25 en respuestas claras para tu día.
>
> **Readiness:** cada mañana, un número que te dice cuánto puedes exigirte, calculado con tu variabilidad cardiaca, tu frecuencia cardiaca en reposo, tu temperatura y tu sueño, comparados con tu propia línea base.
>
> **Recovery, Sueño y Strain:** entiende cómo te recuperas, cuánto y qué tan bien duermes (ligero, profundo y REM) y cuánto esfuerzo acumulas en el día, con tiempo en zonas de frecuencia cardiaca.
>
> **Corazón y estrés:** FC en reposo, última lectura, monitor de estrés y sesiones de FC en vivo para tus entrenamientos.
>
> **Diario:** registra tu ánimo y tus hábitos (alcohol, cafeína, cenas tardías, meditación…) y descubre cuáles mejoran o empeoran tu Recovery.
>
> **Tendencias:** 7, 30 y 90 días de cada métrica.
>
> **Privado por diseño:** NŌVA funciona sin cuenta y guarda todo cifrado en tu teléfono. Si quieres respaldo, sólo se suben resúmenes diarios. Sin publicidad, sin vender tus datos.
>
> Tema claro y oscuro, anillos configurables y sincronización en segundo plano.
>
> _NŌVA ofrece estimaciones de bienestar. No es un dispositivo médico ni sustituye el diagnóstico de un profesional de la salud._

**Palabras clave (iOS, ≤ 100):** `recovery,sueño,hrv,frecuencia cardiaca,pulsera,readiness,strain,estrés,bienestar,salud`
**Categoría:** Salud y forma física
**Clasificación de edad:** 4+ (iOS) / Para todos (Play). Sin contenido sensible.
**Capturas:** iPhone 6.9" (1320 × 2868) y Android teléfono. Pantallas sugeridas: Inicio con orbe, Sueño, Strain con zonas, Corazón/estrés, Diario con impacto y Tendencias.

---

## 4. Formularios de privacidad

### 4.1 Apple: App Privacy (etiquetas de privacidad)

- **¿Recopilas datos?** Sí, sólo si el usuario crea una cuenta.
- **Tipos de datos.** Todos están **vinculados al usuario**, ninguno se usa para **rastreo**, y todos tienen como propósito **Funcionalidad de la app**:

| Tipo | Detalle |
|---|---|
| Salud y forma física → Salud | Resúmenes diarios de FC, HRV, SpO₂, temperatura y sueño |
| Salud y forma física → Forma física | Pasos, calorías y Strain |
| Información de contacto → Correo | Correo de la cuenta |
| Contenido del usuario → Otro contenido | Notas y hábitos del diario |
| Identificadores → ID de usuario | ID de la cuenta |
| Otros datos | Año de nacimiento, sexo, estatura y peso |

- **Privacy manifest:** React Native y los módulos de Expo incluyen los suyos (UserDefaults, marcas de tiempo de archivos). No usamos APIs de seguimiento ni dominios de tracking.

### 4.2 Apple: cumplimiento de exportación (cifrado)

NŌVA usa HTTPS (sistema) y **SQLCipher (AES-256)** para cifrar la base local. SQLCipher es un algoritmo estándar que no viene del sistema operativo. App Store Connect te preguntará por el cifrado en cada build y tú debes responder según tu caso. Para apps de consumo con algoritmos estándar suele aplicar la exención de mercado masivo (EAR 740.17(b)(1)), pero confírmalo en la guía de Apple *"Complying with encryption export regulations"*. Cuando tengas la respuesta, puedes fijarla en `app.json` con `ios.config.usesNonExemptEncryption` para que no se pregunte en cada build.

### 4.3 Apple: notas para revisión (App Review)

> NŌVA es la app compañera de la pulsera Yawell Y25 y requiere la pulsera para mostrar datos reales. Usamos `bluetooth-central` en segundo plano para sincronizar el historial de la pulsera (que guarda sólo 7 días) mientras la app no está abierta. No hay cuenta obligatoria: la app funciona por completo sin iniciar sesión. Para probar la cuenta opcional se puede crear una con cualquier correo desde Ajustes → Cuenta y privacidad. El borrado de cuenta está en esa misma pantalla.
>
> Video de demostración con la pulsera: [ENLACE AL VIDEO]

Apple suele pedir un video del uso con el hardware cuando la app depende de un accesorio. Graba 1–2 minutos: vincular, sincronizar, ver los scores y FC en vivo.

### 4.4 Google Play: Seguridad de los datos (Data safety)

- **¿Recopila o comparte datos?** Recopila: sí. Comparte: **no**.
- **¿Cifrado en tránsito?** Sí.
- **¿El usuario puede pedir que se borren?** Sí, desde la app y por URL.

| Categoría | Tipo | ¿Opcional? | Propósito |
|---|---|---|---|
| Salud y actividad física | Información de salud | Sí (sólo con cuenta) | Funcionalidad de la app |
| Salud y actividad física | Información de actividad física | Sí | Funcionalidad de la app |
| Información personal | Dirección de correo | Sí | Administración de la cuenta |
| Información personal | Otra (año de nacimiento, sexo, estatura, peso) | Sí | Funcionalidad de la app |
| Mensajes o contenido | Otro contenido generado por el usuario (diario) | Sí | Funcionalidad de la app |
| Identificadores de la app | ID de usuario | Sí | Administración de la cuenta |

Los datos que sólo se procesan en el teléfono no cuentan como "recopilados".

### 4.5 Google Play: Declaración de apps de salud

- **Categoría:** Bienestar / seguimiento de actividad y sueño, con un dispositivo conectado.
- **No es** un dispositivo médico ni ofrece diagnósticos o tratamientos.
- **No usa** Health Connect en esta versión.
- **Política de privacidad:** la URL de arriba.

### 4.6 Google Play: Servicio en primer plano (`connectedDevice`)

> **Uso:** NŌVA mantiene la conexión Bluetooth con la pulsera Yawell Y25 para descargar su historial (frecuencia cardiaca, sueño, actividad) periódicamente, porque la pulsera sólo guarda 7 días. El servicio muestra una notificación persistente ("Sincronizando con tu NŌVA"), se detiene al terminar cada sincronización y el usuario puede desactivarlo en Ajustes → Tu pulsera → Sincronizar en segundo plano.
>
> **Impacto si se interrumpe:** se pierden datos de la pulsera que no se alcanzaron a sincronizar.
>
> **Video:** [ENLACE AL VIDEO] mostrando la notificación durante una sincronización.

### 4.6b Google Play: alarmas exactas y pantalla completa

- **`SCHEDULE_EXACT_ALARM`:** el planificador de sueño programa la alarma de despertar a una hora exacta. El usuario la concede en "Alarmas y recordatorios"; la app lo pide desde el planificador. No usamos `USE_EXACT_ALARM`, que Play reserva a apps de reloj despertador.
- **`USE_FULL_SCREEN_INTENT`:** la alarma de despertar se muestra sobre la pantalla de bloqueo. En Android 14+ Play pide declarar este uso en *Contenido de la app → Intents de pantalla completa*: **"Alarma configurada por el usuario"**.
- **Notificaciones:** batería baja de la pulsera, recordatorio de hora de dormir y la alarma de despertar. Todas son locales; no hay notificaciones push.

### 4.7 Google Play: otros formularios

- **Acceso a la app:** no requiere credenciales; todo funciona sin cuenta.
- **Anuncios:** no.
- **Público objetivo:** 18+ (o 16+).
- **Clasificación de contenido:** cuestionario IARC, sin contenido sensible.
- **Apps gubernamentales / financieras:** no.

---

## 5. Antes de cada versión

- [ ] `npx tsc --noEmit`, `npx expo lint`, `npx vitest run` y `npx expo-doctor` sin errores
- [ ] Probar el build `preview` en un Android real: vincular, sincronizar, segundo plano durante una noche
- [ ] Revisar el splash y el tema claro/oscuro en el build de release (en desarrollo no se ven igual)
- [ ] Actualizar `version` en `app.json` si cambian funciones visibles. El número de build se incrementa solo.
