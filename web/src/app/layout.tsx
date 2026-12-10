import type { Metadata } from "next";
import { Big_Shoulders, Inter, Inter_Tight, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { Providers } from "./providers";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const interTight = Inter_Tight({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-inter-tight", display: "swap" });
const condensed = Big_Shoulders({ subsets: ["latin"], weight: ["700", "800", "900"], variable: "--font-condensed", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://ringfence-ecru.vercel.app"),
  title: { default: "Ringfence: construction payments the contractor can't sit on", template: "%s · Ringfence" },
  description:
    "Every party on a building project paid in the same transaction as the client, with retention ring-fenced. Live on QDay Aevum testnet.",
  openGraph: {
    type: "website",
    siteName: "Ringfence",
    title: "Ringfence: we pay every tier at once",
    description: "Client, main contractor and every subcontractor paid in one transaction. Retention ring-fenced. Live on QDay Aevum.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Ringfence: we pay every tier at once",
    description: "Client, main contractor and every subcontractor paid in one transaction. Retention ring-fenced. Live on QDay Aevum.",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${interTight.variable} ${jetbrains.variable} ${condensed.variable}`}>
      <body>
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
