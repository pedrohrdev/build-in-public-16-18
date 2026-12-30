import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "16 → 18 · Hábitos",
  description: "Painel de hábitos a partir dos registros diários do build in public",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className="antialiased">
      <body className="min-h-screen overflow-x-hidden font-sans">{children}</body>
    </html>
  );
}
