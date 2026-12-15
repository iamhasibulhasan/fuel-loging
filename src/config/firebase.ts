/**
 * Firebase settings for login (email/password + Google).
 *
 * 1. Firebase console → Project settings → Your apps → Add app → Web.
 *    Copy the `firebaseConfig` values below.
 * 2. Authentication → Sign-in method → enable "Email/Password" and "Google".
 * 3. For Google: Authentication → Sign-in method → Google → "Web SDK configuration"
 *    → copy the **Web client ID** into GOOGLE_WEB_CLIENT_ID.
 * 4. Project settings → Your apps → Add app → Android, package `com.renosiatech.fuelburn`,
 *    and add the SHA-1 fingerprint printed by the GitHub "Build Android APK" workflow.
 * 5. For Google Drive backup: enable the "Google Drive API" for the same project at
 *    https://console.cloud.google.com/apis/library/drive.googleapis.com
 *
 * These values are not secret (they identify the project, they don't grant access),
 * so it's fine to commit them. Until they are filled in, the app runs in guest-only mode.
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyArHX6FqNoxXzsfeORvuJ7a3QfvkhlOxkM',
  authDomain: 'fuel-burn-hasibul.firebaseapp.com',
  projectId: 'fuel-burn-hasibul',
  storageBucket: 'fuel-burn-hasibul.firebasestorage.app',
  messagingSenderId: '934552647050',
  appId: '1:934552647050:web:38b23bce3be1d4567a8473',
};

export const GOOGLE_WEB_CLIENT_ID = '934552647050-svpgs8behbikbupsr0p5mkchni3j65i3.apps.googleusercontent.com';

export const isFirebaseConfigured = !firebaseConfig.apiKey.startsWith('YOUR_');
export const isGoogleConfigured = isFirebaseConfigured && !GOOGLE_WEB_CLIENT_ID.startsWith('YOUR_');
