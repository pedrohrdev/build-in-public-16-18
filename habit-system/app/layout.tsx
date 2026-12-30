import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Evoluo · Hábitos e Metas",
  description: "Painel pessoal para acompanhar hábitos, metas e evolução diária",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className="antialiased">
      <body className="min-h-screen overflow-x-hidden font-sans">{children}</body>
    </html>
  );
}
