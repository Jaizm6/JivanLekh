/// <reference types="vite/client" />

const webClientId =
  (typeof process !== 'undefined' && process.env?.VITE_GOOGLE_WEB_CLIENT_ID) ||
  '460918403651-5vb06lsvmhlktvi6aei48rk76olam547.apps.googleusercontent.com';

const androidClientId =
  (typeof process !== 'undefined' && process.env?.VITE_GOOGLE_ANDROID_CLIENT_ID) ||
  '460918403651-agjv6f8r3eguk4v751uhj4nii0f95otm.apps.googleusercontent.com';

const config = {
  appId: 'com.jaiz.jivanlekh',
  appName: 'JivanLekh',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    GoogleAuth: {
      scopes: [
        'profile',
        'email',
        'https://www.googleapis.com/auth/drive.appdata',
        'https://www.googleapis.com/auth/drive.file',
      ],
      serverClientId: webClientId,
      androidClientId,
      forceCodeForRefreshToken: true,
    },
  },
};

export default config;
