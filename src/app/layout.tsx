import type { Metadata, Viewport } from "next";
import { Fredoka } from "next/font/google";
import "./globals.css";

const fredoka = Fredoka({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-fredoka",
});

export const metadata: Metadata = {
  title: "Naija Whot",
  description: "Play Naija Whot against the computer or with friends online.",
  applicationName: "Naija Whot",
  appleWebApp: {
    capable: true,
    title: "Naija Whot",
    statusBarStyle: "black",
  },
};

export const viewport: Viewport = {
  themeColor: "#8a1c1f",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${fredoka.variable}`}>
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
