import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";

// Read configuration from environment variables (.env)
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyAIIlhE3rlHSt5cV3bJslldDTDLlzVYNYE",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "niraj-portfolio-a7011.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "niraj-portfolio-a7011",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "niraj-portfolio-a7011.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "875063736113",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:875063736113:web:f22ad6e3afc3e7004e6210",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-ZL39BT9PS1"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
let analytics = null;

if (typeof window !== "undefined") {
  try {
    analytics = getAnalytics(app);
  } catch (e) {
    console.warn("Firebase Analytics initialization skipped:", e.message);
  }
}

export { app, analytics };
