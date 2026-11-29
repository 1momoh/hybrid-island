import type { FirebaseOptions } from 'firebase/app';

export const firebaseConfig = {
  apiKey: 'AIzaSyAE-YgZ7YyKOg2gjOjYqvW9Xkq3gf9fLbM',
  authDomain: 'hybrid-island-2026.firebaseapp.com',
  projectId: 'hybrid-island-2026',
  storageBucket: 'hybrid-island-2026.firebasestorage.app',
  messagingSenderId: '820679542985',
  appId: '1:820679542985:web:cb23a618b8e15d300b6518',
} satisfies FirebaseOptions;

export const recaptchaSiteKeyPlaceholder = 'RECAPTCHA_SITE_KEY_REPLACE';
export const recaptchaSiteKey: string = '6Ldt-DguAAAAACy1zikYYrjkU78Yrm7uHriEO3SN';

export function isFirebaseConfigured(config: FirebaseOptions = firebaseConfig): boolean {
  return [config.apiKey, config.projectId, config.appId].every(value => !!value && value !== 'REPLACE_ME');
}
