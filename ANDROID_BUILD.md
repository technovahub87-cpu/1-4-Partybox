# Party Box 1-4 — Android APK & Play Store AAB Build Guide

## Prerequisites
- Node.js 22+ (`npm install`)
- Android Studio (with Android SDK 36 & JDK 21 installed)

## 1. Build Web Bundle & Sync to Android
```bash
npm install
npm run icons:generate
npm run android:sync
```

## 2. Build a Debug APK (Install & Test Directly on Phone)
```bash
cd android
./gradlew assembleDebug
```
On Windows PowerShell:
```powershell
cd android
.\gradlew.bat assembleDebug
```
Output APK path:
- `android/app/build/outputs/apk/debug/app-debug.apk`

Install directly onto a USB-connected phone with ADB:
```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

## 3. Build a Signed Release APK / Play Store AAB
1. Generate a release keystore (once, keep it safe outside Git):
```bash
keytool -genkey -v -keystore partybox-release.jks -alias partybox -keyalg RSA -keysize 2048 -validity 10000
```
2. Open Android Studio (`npm run android:open`), then choose **Build → Generate Signed App Bundle / APK...** (choose **Android App Bundle** for Google Play Store or **APK** for direct install), OR run via Gradle after adding signing config in `android/app/build.gradle`:
```bash
cd android
./gradlew bundleRelease
```
Output Play Store AAB path:
- `android/app/build/outputs/bundle/release/app-release.aab`
