"use client";

import { useEffect } from "react";

// Registers the offline service worker (production only: caching during dev
// makes hot reload confusing).
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}
