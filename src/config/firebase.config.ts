import type { FirebaseOptions } from 'firebase/app';

export const firebaseConfig = {
  apiKey: 'REPLACE_ME',
  authDomain: 'REPLACE_ME',
  projectId: 'REPLACE_ME',
  storageBucket: 'REPLACE_ME',
  messagingSenderId: 'REPLACE_ME',
  appId: 'REPLACE_ME',
} satisfies FirebaseOptions;

export const recaptchaSiteKeyPlaceholder = 'RECAPTCHA_SITE_KEY_REPLACE';
export const recaptchaSiteKey: string = recaptchaSiteKeyPlaceholder;

export function isFirebaseConfigured(config: FirebaseOptions = firebaseConfig): boolean {
  return [config.apiKey, config.projectId, config.appId].every(value => !!value && value !== 'REPLACE_ME');
}
