"use client";

import dynamic from "next/dynamic";

const App = dynamic(() => import("@/App").then((mod) => mod.App), {
  ssr: false,
  loading: () => <p className="p-6">Loading CyberGuard…</p>,
});

export function ClientApp() {
  return <App />;
}
