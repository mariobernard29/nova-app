# Política de privacidad de NŌVA

_Última actualización: 3 de diciembre de 2026 · Versión 2026-12_

NŌVA es una app de bienestar que se conecta con la pulsera Yawell Y25 para mostrarte tu Readiness, Recovery, Sueño, Strain y otros indicadores. Esta política explica qué datos usamos, dónde se guardan y cómo puedes borrarlos.

> **Resumen:** NŌVA funciona sin cuenta y guarda todo en tu teléfono, cifrado. Si decides crear una cuenta, sólo subimos resúmenes diarios para respaldarlos. Nunca vendemos tus datos, no mostramos publicidad y no usamos analítica de terceros.

**Contacto:** [CORREO DE CONTACTO]

## 1. Qué datos usamos

| Dato | De dónde viene | Para qué |
|---|---|---|
| Frecuencia cardiaca, variabilidad cardiaca (HRV), SpO₂, temperatura de la piel, estrés, sueño por etapas, pasos, calorías y distancia | Tu pulsera, por Bluetooth | Calcular tus scores y mostrarte tus tendencias |
| Año de nacimiento, sexo, estatura, peso, metas de sueño y pasos | Tú, en la configuración inicial | Ajustar zonas de frecuencia cardiaca, necesidad de sueño y calorías |
| Nombre (opcional) | Tú | Saludarte en la pantalla de inicio. **Nunca sale del teléfono.** |
| Diario: estado de ánimo, hábitos y notas | Tú | Mostrarte cómo influyen tus hábitos en tu Recovery |
| Correo y contraseña | Tú, sólo si creas una cuenta | Iniciar sesión y respaldar tus datos |

NŌVA **no** usa tu ubicación, contactos, fotos, micrófono ni cámara. El permiso de Bluetooth se usa únicamente para comunicarse con tu pulsera; en Android se declara explícitamente que no se usa para ubicarte.

## 2. Dónde se guardan

**En tu teléfono (siempre).** Las lecturas de la pulsera, tus scores, tu perfil y tu diario se guardan en una base de datos cifrada (SQLCipher, AES-256). La clave se guarda en el almacén seguro del sistema (Keychain en iOS, Keystore en Android).

**En la nube (sólo si creas una cuenta).** Subimos únicamente:

- Resúmenes diarios: scores, minutos de sueño, eficiencia, FC en reposo, HRV, SpO₂, temperatura, pasos y calorías del día.
- Resúmenes de sueño por noche: inicio, fin y minutos por etapa.
- Tu diario (ánimo, hábitos y notas).
- Tu perfil (año de nacimiento, sexo, estatura, peso y metas).
- Un identificador anónimo (hash) de tu pulsera y la versión de su firmware.
- Qué consentimientos aceptaste y cuándo.

Las lecturas crudas minuto a minuto **nunca** salen del teléfono. Los datos viajan cifrados (TLS) y se guardan en Supabase (Supabase Inc.), en servidores de Amazon Web Services en Oregón, Estados Unidos (`us-west-2`), cifrados en disco. Cada fila está protegida para que sólo tu cuenta pueda leerla o modificarla.

## 3. Con quién compartimos tus datos

Con nadie. No vendemos, alquilamos ni compartimos tus datos con anunciantes, aseguradoras, empleadores ni corredores de datos. El único proveedor que los procesa es Supabase, para alojar tu respaldo en nuestro nombre. Si en el futuro conectamos NŌVA con Apple Salud o Health Connect, sólo escribiremos ahí lo que tú autorices, y esos datos no se usarán para publicidad.

## 4. Cuánto tiempo los guardamos

- **En el teléfono:** hasta que los borres (Ajustes → Cuenta y privacidad → Borrar los datos de este teléfono) o desinstales la app.
- **En la nube:** mientras tengas una cuenta. Al borrar tu cuenta, todos tus datos en la nube se eliminan de inmediato y de forma permanente.

## 5. Tus derechos

Puedes, en cualquier momento y desde la app:

- **Ver y exportar** tus datos en un archivo JSON (Ajustes → Cuenta y privacidad → Exportar mis datos).
- **Corregir** tu perfil y tu diario.
- **Borrar** los datos del teléfono, tu cuenta y tu respaldo en la nube.
- **Usar NŌVA sin cuenta**, con todo guardado sólo en tu teléfono.

Para cualquier otra solicitud (acceso, rectificación, cancelación u oposición), escríbenos a [CORREO DE CONTACTO]. Respondemos en un máximo de 20 días hábiles.

## Borrar tu cuenta

**Desde la app:** Ajustes → Cuenta y privacidad → **Borrar mi cuenta y mi nube**. Se cierra tu sesión en todos los dispositivos y se eliminan de forma permanente tu cuenta y todos los datos asociados en la nube: perfil, resúmenes diarios, sueño, diario, pulseras y consentimientos. No conservamos copias.

**Sin la app:** escribe a [CORREO DE CONTACTO] desde el correo de tu cuenta con el asunto "Borrar mi cuenta". La borramos en un máximo de 7 días y te confirmamos por correo.

Los datos guardados en tu teléfono se borran desinstalando la app o con "Borrar los datos de este teléfono".

## 6. Menores de edad

NŌVA no está dirigida a menores de 16 años y no recopilamos sus datos a sabiendas.

## 7. Aviso médico

NŌVA ofrece estimaciones de bienestar basadas en algoritmos propios. No es un dispositivo médico ni sustituye el diagnóstico de un profesional de la salud.

## 8. Cambios a esta política

Si cambiamos esta política de forma importante, te lo avisaremos en la app antes de que aplique. La versión vigente siempre estará en esta página.
