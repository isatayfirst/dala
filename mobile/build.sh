#!/bin/sh
# Сборка APK без Android Studio. Нужны: java, python3, ffmpeg и (Ubuntu) apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java
# Запуск: sh mobile/build.sh [куда положить dala.apk]
# Ключ подписи mobile/dala.keystore в git не лежит. Обновление ставится поверх старой версии только с тем же ключом.
set -e
cd "$(dirname "$0")"; B=${BUILD:-/tmp/dala-apk}; OUT=$(realpath -m "${1:-dala.apk}"); SDK=/usr/lib/android-sdk/platforms/android-23/android.jar; export JAVA_TOOL_OPTIONS=
rm -rf "$B/classes"; mkdir -p "$B/assets/www" "$B/classes"
python3 www.py "$B/assets/www"
mkdir -p "$B/stubs"; javac -nowarn -encoding UTF-8 -source 8 -target 8 -bootclasspath $SDK -d "$B/stubs" stubs/android/webkit/*.java
javac -nowarn -encoding UTF-8 -source 8 -target 8 -bootclasspath $SDK:"$B/stubs" -d "$B/classes" java/kz/dala/game/*.java
(cd "$B/classes" && dalvik-exchange --dex --min-sdk-version=26 --output=../classes.dex .)
rm -f "$B/raw.apk"; aapt package -f -M AndroidManifest.xml -S res -A "$B/assets" -I $SDK -0 ogg -0 woff2 -F "$B/raw.apk"
(cd "$B" && aapt add raw.apk classes.dex >/dev/null)
zipalign -f 4 "$B/raw.apk" "$B/al.apk"
K=${KEYSTORE:-dala.keystore}; [ -f "$K" ] || keytool -genkeypair -keystore "$K" -storepass daladala -alias dala -keyalg RSA -keysize 2048 -validity 20000 -dname "CN=Dala"
apksigner sign --ks "$K" --ks-pass pass:daladala --min-sdk-version 26 --out "$OUT" "$B/al.apk"
apksigner verify --min-sdk-version 26 -v "$OUT" | head -5; ls -la "$OUT"
