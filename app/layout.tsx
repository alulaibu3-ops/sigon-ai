import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SIGON AI — Your Intelligence. Your World.",
  description:
    "Meet SIGON AI: a thoughtful AI assistant for ideas, learning, writing, and everything in between.",
  applicationName: "SIGON AI",
  appleWebApp: {
    capable: true,
    title: "SIGON AI",
    statusBarStyle: "black-translucent",
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
  icons: {
    icon: [
      {
        url: "/icons/sigon-ai-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        url: "/icons/sigon-ai-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
    apple: [
      {
        url: "/icons/sigon-ai-180.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#080b12",
  width: "device-width",
  initialScale: 1,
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
