import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

let _adminAuth: ReturnType<typeof getAuth> | null = null;

export function getAdminAuth() {
  if (!_adminAuth) {
    try {
      if (!getApps().length) {
        initializeApp({
          projectId: firebaseConfig.projectId,
        });
      }
      _adminAuth = getAuth();
    } catch (err) {
      console.warn('Firebase Admin initialization warning:', err);
      return null;
    }
  }
  return _adminAuth;
}

export const adminAuth = {
  verifyIdToken: async (token: string) => {
    const auth = getAdminAuth();
    if (!auth) {
      throw new Error('Firebase Admin Auth is not initialized.');
    }
    return auth.verifyIdToken(token);
  },
};

