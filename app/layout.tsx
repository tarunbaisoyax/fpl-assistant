import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FPL Assistant",
  description: "Squad building and strategy for Fantasy Premier League",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
