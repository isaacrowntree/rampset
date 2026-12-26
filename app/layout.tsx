import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { ServiceWorkerRegistrar } from "@/components/ServiceWorkerRegistrar";
import { ENTRY_SCRIPT } from "@/lib/entry";
import { TEXT_SCALE_SCRIPT } from "@/lib/textScale";

export const metadata: Metadata = {
  metadataBase: new URL("https://rampset.app"),
  title: "Rampset: free 5×5 and barbell workout log",
  description:
    "A free 5x5 workout app for StrongLifts, Madcow or your own routine. Tap each set and it works out your next weight and the plates to load. Works offline.",
  openGraph: {
    type: "website",
    siteName: "Rampset",
    url: "/",
    title: "Rampset: free 5×5 and barbell workout log",
    description: "Tap each set, and it works out your next weight and the plates to load. Works offline.",
    images: [{ url: "/landing/og.png", width: 1200, height: 630, alt: "Rampset: the next workout, and a 5×5 workout in progress" }],
  },
  twitter: { card: "summary_large_image" },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Rampset",
    // Black splash instead of iOS's default white flash on cold launch.
    startupImage: [
      {
        url: "/splash-1179x2556.png",
        media: "(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3)",
      },
      {
        url: "/splash-1290x2796.png",
        media: "(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3)",
      },
      {
        url: "/splash-1170x2532.png",
        media: "(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3)",
      },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "dark",
  // Android: layout shrinks above the keyboard so fixed chrome stays visible.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    // The inline script below sets data-theme before hydration, on purpose.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Not in the viewport export: Next writes that back on every
            navigation, turning the light skin's browser chrome black again.
            UserContext sets it to the skin's page color. */}
        <meta name="theme-color" content="#000000" />
        {/* Apply the saved skin before first paint — no dark→light flash for
            the light-theme user. Defaults to dark until a user is resolved. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{document.documentElement.dataset.theme=localStorage.getItem('liftlog.theme')||'dark'}catch(e){}",
          }}
        />
        {/* Same reason: the phone's text size, in the first frame. */}
        <script dangerouslySetInnerHTML={{ __html: TEXT_SCALE_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: ENTRY_SCRIPT }} />
      </head>
      <body
        className="antialiased"
      >
        {/* use-credentials: the manifest is public, but a self-host behind
            an auth proxy (Cloudflare Access) needs its cookie on this fetch
            to stay installable. React hoists this into <head>. */}
        <link
          rel="manifest"
          href="/manifest.webmanifest"
          crossOrigin="use-credentials"
        />
        <AppShell>{children}</AppShell>
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
