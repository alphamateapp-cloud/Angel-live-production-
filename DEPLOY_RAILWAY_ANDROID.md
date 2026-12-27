# Angel Live — Railway Backend & Android (Capacitor APK + AAB) Release Guide

## 1. Deploy Backend + Web on Railway
1. Push this repository to GitHub and create a new **Railway** project from your GitHub repo.
2. Railway automatically reads `railway.json`:
   - **Build**: `npm ci && npm run build`
   - **Start**: `NODE_ENV=production node server.ts`
   - **Healthcheck**: `/api/health`
3. In Railway **Variables**, add:
   - `NODE_ENV=production`
   - `APP_URL=https://YOUR-RAILWAY-DOMAIN.up.railway.app`
   - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL` (Cloudflare R2)
   - `CF_SFU_APP_ID`, `CF_SFU_API_TOKEN` (Cloudflare Realtime SFU)
   - `CF_TURN_KEY_ID`, `CF_TURN_API_TOKEN` (optional TURN relay for strict networks)
   - `RESEND_API_KEY`, `EMAIL_FROM` (optional recovery email)
   - Optional: attach a Railway Volume mounted at `/data` and set `UPLOAD_STORAGE_DIR=/data/uploads`.
4. Add your Railway domain (`your-app.up.railway.app`) to **Firebase Console → Authentication → Settings → Authorized Domains**.

---

## 2. Build Signed Android Release APK & Google Play AAB

### Option A: Automatic Cloud Build (GitHub Actions — No Android Studio Needed)
1. Generate a signing keystore once on your PC:
   ```bash
   keytool -genkey -v -keystore angel-live-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias angel-live
   ```
2. Convert keystore to Base64 and add these **GitHub Repository Secrets**:
   - `ANDROID_KEYSTORE_BASE64` (`base64 -w 0 angel-live-release.jks`)
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS` (`angel-live`)
   - `ANDROID_KEY_PASSWORD`
   - `VITE_API_BASE_URL` (`https://YOUR-RAILWAY-DOMAIN.up.railway.app`)
3. Open **GitHub → Actions → Build Android Release APK & AAB → Run workflow**, enter your Railway URL, and download both:
   - `angel-live-release-apk` (`app-release.apk`)
   - `angel-live-release-aab` (`app-release.aab` for Google Play Console)

### Option B: Local Build (Android Studio / Terminal)
1. Copy `android/keystore.properties.example` to `android/keystore.properties` and fill in your keystore path & passwords.
2. Build & sync Web assets pointing to your Railway backend:
   ```bash
   VITE_API_BASE_URL="https://YOUR-RAILWAY-DOMAIN.up.railway.app" npm run android:release
   ```
3. Output files:
   - **Release APK**: `android/app/build/outputs/apk/release/app-release.apk`
   - **Play Store AAB**: `android/app/build/outputs/bundle/release/app-release.aab`
