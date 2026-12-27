import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Current / Charging operations",
  description: "EV charging pilot operations console",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
