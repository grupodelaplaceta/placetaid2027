#!/bin/bash
# Arranca un móvil virtual, abre cada pantalla de la versión de pruebas y la fotografía.
set -euo pipefail
export ANDROID_AVD_HOME="$HOME/.android/avd"
SDK="$ANDROID_HOME"
IMG="system-images;android-34;google_apis;x86_64"
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm.rules >/dev/null
sudo udevadm control --reload-rules && sudo udevadm trigger --name-match=kvm
yes | "$SDK/cmdline-tools/latest/bin/sdkmanager" "emulator" "platform-tools" "$IMG" >/dev/null || true
mkdir -p "$ANDROID_AVD_HOME"
echo no | "$SDK/cmdline-tools/latest/bin/avdmanager" create avd -f -n movil -k "$IMG" -d pixel_6
"$SDK/emulator/emulator" -accel-check || true
"$SDK/emulator/emulator" -avd movil -no-window -gpu swiftshader_indirect -no-audio -no-boot-anim -no-snapshot >/tmp/emulador.log 2>&1 &
ADB="$SDK/platform-tools/adb"
PID=$!
listo=
for _ in $(seq 1 120); do
  [ "$("$ADB" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && { listo=1; break; }
  kill -0 $PID 2>/dev/null || break
  sleep 5
done
[ -n "$listo" ] || { echo "El móvil virtual no ha arrancado:"; tail -60 /tmp/emulador.log; exit 1; }
sleep 25
"$ADB" install -r app/build/outputs/apk/debug/app-debug.apk
mkdir -p capturas
for m in vincular paso-dip paso-clave paso-condiciones accesos codigos firmas votaciones familia panel ventana cuenta legal bloqueada actualizar; do
  "$ADB" shell am force-stop org.laplaceta.id
  "$ADB" shell am start -W -n org.laplaceta.id/org.laplaceta.placetaid.MainActivity --es muestra "$m" >/dev/null
  sleep 9
  "$ADB" exec-out screencap -p > "capturas/$m.png"
done
"$ADB" logcat -d -s AndroidRuntime:E | tail -40 || true
python3 -m pip install -q --break-system-packages pillow
python3 - <<'PY'
from PIL import Image, ImageDraw
nombres = "vincular paso-dip paso-clave paso-condiciones accesos codigos firmas votaciones familia panel ventana cuenta legal bloqueada actualizar".split()
w, h, m = 360, 800, 14
hoja = Image.new("RGB", (4 * (w + m) + m, ((len(nombres) + 3) // 4) * (h + 30 + m) + m), "#d9d6e8")
d = ImageDraw.Draw(hoja)
for i, n in enumerate(nombres):
    x, y = m + i % 4 * (w + m), m + i // 4 * (h + 30 + m)
    hoja.paste(Image.open(f"capturas/{n}.png").convert("RGB").resize((w, h), Image.LANCZOS), (x, y))
    d.text((x + 4, y + h + 8), n, fill="#1d1744")
hoja.save("capturas/hoja.jpg", quality=80)
PY
# La hoja también va al registro, para poder revisarla sin descargar nada
echo "===HOJA==="; base64 -w 4000 capturas/hoja.jpg; echo "===FIN==="

# Capturas a resolución completa para la ficha de Google Play (móvil y tabletas), con la barra de estado limpia
"$ADB" shell settings put global sysui_demo_allowed 1
demo() { "$ADB" shell am broadcast -a com.android.systemui.demo -e command "$@" >/dev/null; }
demo enter; demo clock -e hhmm 1000; demo battery -e level 100 -e plugged false; demo notifications -e visible false
demo network -e wifi show -e level 4 -e mobile hide
mkdir -p tienda
for d in movil:1440x3000:560 tab7:1200x1920:360 tab10:1600x2560:400; do
  IFS=: read -r tipo tam dens <<<"$d"
  "$ADB" shell wm size "$tam"; "$ADB" shell wm density "$dens"; sleep 8
  for m in vincular accesos codigos firmas votaciones familia panel; do
    "$ADB" shell am force-stop org.laplaceta.id
    "$ADB" shell am start -W -n org.laplaceta.id/org.laplaceta.placetaid.MainActivity --es muestra "$m" >/dev/null
    sleep 9
    "$ADB" exec-out screencap -p > "tienda/$tipo-$m.png"
  done
done
"$ADB" shell wm size reset; "$ADB" shell wm density reset
for f in tienda/*.png; do
  n=$(basename "$f" .png)
  python3 -c 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2],quality=93,subsampling=0)' "$f" "tienda/$n.jpg"
  echo "===IMG $n==="; base64 -w 4000 "tienda/$n.jpg"; echo "===FIN $n==="
done
