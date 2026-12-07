// Tiny stand-in for the Firebase web SDK. Tests set globalThis.__fb = { auth, callables, getDoc, getDocs, ... }.
const h = () => globalThis.__fb;
export const initializeApp = (cfg) => ({ cfg });
export const getAuth = () => h().auth;
export const getFirestore = () => ({});
export const getStorage = () => ({});
export const getFunctions = () => ({});
export const httpsCallable = (_f, name) => async (data) => ({ data: await h().callables[name](data) });
export const isSignInWithEmailLink = () => !!h().emailLink;
export const signInWithEmailLink = async () => h().emailLink;
export const sendSignInLinkToEmail = async (...a) => h().sent?.push(a);
export const signOut = async () => { h().auth.currentUser = null; };
export class GoogleAuthProvider {}
export const signInWithPopup = async () => h().popup;
export class RecaptchaVerifier { clear() {} }
export const signInWithPhoneNumber = async () => h().phoneConfirmation;
export const collection = (_d, name) => ({ col: name });
export const doc = (_d, ...p) => ({ path: p.join('/') });
export const getDoc = (r) => h().getDoc(r);
export const setDoc = async () => {};
export const getDocs = (q) => h().getDocs(q);
export const updateDoc = async () => {};
export const query = (c) => c;
export const where = () => ({}); export const orderBy = () => ({}); export const limit = () => ({});
export const ref = (_s, path) => ({ path });
export const uploadBytes = async () => {};
export const signInWithCustomToken = async (_a, token) => { h().customTokens?.push(token); if (h().customUser) h().auth.currentUser = h().customUser; };
