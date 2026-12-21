import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ClientRoot } from "./client-root";
import "@/index.css";

export const metadata: Metadata = {
  title: "CyberGuard",
  description: "Vulnerability scan, management and mitigation workspace",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ClientRoot>{children}</ClientRoot>
      </body>
    </html>
  );
}
