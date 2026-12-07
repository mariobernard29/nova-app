# Actualizaciones automáticas de NŌVA

Cada `push` a `main` (desde GitHub Desktop o `git push`) publica la app en tu teléfono sin que tengas que instalar nada a mano:

| Qué cambiaste | Qué pasa | Cómo llega al teléfono |
|---|---|---|
| Solo código JS/TS (pantallas, cálculos, textos) | `eas update` en el canal `preview` | Se descarga sola al abrir la app y se aplica en el siguiente arranque. Si la app está abierta, aparece **"Actualización lista · Reiniciar"**. |
| Algo nativo (librería nueva con código nativo, `app.json`, plugins, íconos, `modules/`) | Build de APK en EAS + **GitHub Release** con `nova.apk` y `latest.json` | La app muestra **"Nueva versión · Descargar"**. Al tocarlo, el navegador descarga el APK y Android lo instala encima (los datos se conservan). |

La decisión es automática: `tools/ci/deploy.mjs` calcula el *fingerprint* nativo del commit (`runtimeVersion` con política `fingerprint`) y lo compara con el del último APK publicado.

Workflows: `.github/workflows/ci.yml` (tipos, lint, tests en cada PR/push) y `.github/workflows/deploy.yml` (publicación, solo si CI pasa). Los cambios que solo tocan `docs/` o `*.md` no publican nada.

## Configuración (una sola vez)

1. **Token de Expo:** en expo.dev → *Account settings* → *Access tokens* crea un token. En GitHub → repo `nova-app` → *Settings* → *Secrets and variables* → *Actions* → *New repository secret*, nómbralo `EXPO_TOKEN`.
2. **Variables de Supabase en EAS** (el código en CI no tiene tu `.env.local`). Corre esto una vez desde la PC con los valores de tu `.env.local`. La clave *publishable* es pública por diseño; nunca pongas aquí la secreta.
   ```powershell
   npx eas-cli@latest env:create --environment preview --name EXPO_PUBLIC_SUPABASE_URL --value "https://<ref>.supabase.co" --visibility plaintext
   ```
   ```powershell
   npx eas-cli@latest env:create --environment preview --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value "sb_publishable_..." --visibility plaintext
   ```
3. **Primer APK:** el primer push después de esto genera un APK con `expo-updates` (y la cámara) y lo publica en *Releases*. Instálalo desde la página de Releases del repo. **Es el último que instalas a mano**: desde ahí la app se actualiza sola.

## Uso diario

- Haz commit y push a `main`. En la pestaña *Actions* de GitHub ves el progreso (≈3 min para una actualización JS; ≈15–25 min si hay que compilar APK).
- En la app: *Perfil y ajustes → Actualizaciones* muestra qué versión corre, el canal y un botón **Buscar actualizaciones**.
- **Forzar un APK nuevo:** *Actions* → *Deploy* → *Run workflow* → marca `force_build`.
- **Revertir una actualización JS mala:** `npx eas-cli@latest update:republish --channel preview` y elige la anterior, o haz `git revert` y push.

## Notas

- Las actualizaciones OTA no funcionan en el *development build* (`expo start`); solo en el APK `preview`.
- Expo limita la frecuencia de consultas: la app revisa al abrir y al volver a primer plano, como mucho cada 30 min (o cuando tocas el botón).
- Cambiar `app.json` (incluida `expo.version`) normalmente cambia el fingerprint y genera un APK nuevo.
