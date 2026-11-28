import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SIGON AI — Your Intelligence. Your World.",
  description:
    "Meet SIGON AI: a thoughtful AI assistant for ideas, learning, writing, and everything in between.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
