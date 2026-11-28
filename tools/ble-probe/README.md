# ble-probe — M0: verificar el protocolo de la Y25

Sonda en Python + [bleak](https://github.com/hbldh/bleak) para hablar con la Yawell Y25 desde la PC y confirmar la tabla de comandos de `docs/PLAN.md` §2.3 antes de escribir la app.

- `yawell.py`: encoders y decoders puros (framing V1/V2, checksum, CRC‑16/MODBUS, historiales). Se portará 1:1 a `src/protocol/` en TypeScript.
- `test_yawell.py`: tests unitarios (`python -m unittest -v`). Incluyen los bytes exactos que usa Gadgetbridge para pedir sueño, SpO₂ y temperatura.
- `probe.py`: CLI. Cada byte enviado o recibido queda en `captures/<sesión>.jsonl`, y esas capturas son las futuras fixtures.

## Antes de empezar

1. **Libera la pulsera.** Acepta una sola conexión a la vez, y mientras está conectada no se anuncia.
   - Cierra QRing a la fuerza, o mejor, **apaga el Bluetooth del teléfono** mientras pruebas.
   - Si no aparece, desvincúlala en QRing.
2. Ponte la pulsera; las mediciones necesitan contacto con la piel.

## Instalación (una vez)

```powershell
cd tools\ble-probe
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

## Uso

```powershell
.venv\Scripts\python probe.py scan            # debe aparecer Y25_462E
.venv\Scripts\python probe.py m0 --find       # checklist completo (~3-5 min) + reporte
```

`m0` hace, en orden: info del dispositivo y GATT → nombre de teléfono y batería → fijar la hora local y leer las capacidades → leer los ajustes de monitoreo → historial de actividad (días 0‑7) → FC con base de tiempo local vs UTC (días 0‑7) → estrés, HRV y SpO₂/sueño/temperatura (V2) → FC puntual y FC en vivo → escuchar eventos.
Al terminar deja `captures/<sesión>_report.md` (tabla ✅/❌) y `_summary.json`.

Opcional: `--profile 30 175 70 0` también envía edad/altura/peso/sexo (0x0A) a la pulsera.

Comandos sueltos para investigar:

```powershell
.venv\Scripts\python probe.py settime --mode utc       # luego mira la hora en la pantalla
.venv\Scripts\python probe.py settime --mode local     # restaurar
.venv\Scripts\python probe.py history --type hr --days 0 1 --tzmode utc
.venv\Scripts\python probe.py live-hr --seconds 60
.venv\Scripts\python probe.py spot --kind spo2
.venv\Scripts\python probe.py listen --seconds 120     # camina / toca la pantalla / botón
.venv\Scripts\python probe.py raw 4801                 # probar un opcode desconocido (V1)
.venv\Scripts\python probe.py raw --big 27ff           # V2: kind + payload
```

**Excluidos a propósito:** reset de fábrica (`0xFF`) y apagar/reiniciar (`0x08`).

## Qué observar a mano

- La hora en la pantalla tras `settime --mode local` y tras `--mode utc`.
- Si vibra con `find`.
- Si los pasos y la FC del reporte coinciden con lo que muestra la pantalla de la pulsera.

Comparte conmigo el `_report.md`, o la carpeta `captures/` entera, y actualizo `docs/PLAN.md` §2.3 y armo las fixtures.
