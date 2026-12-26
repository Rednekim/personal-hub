import type { Metadata, Viewport } from "next";
import { DM_Sans, Space_Grotesk } from "next/font/google";
import type { WebApplication, WithContext } from "schema-dts";

import { ServiceWorkerRegister } from "@/components/pwa/service-worker-register";
import { THEME_INIT_SCRIPT } from "@/components/theme/theme-constants";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { Toaster } from "@/components/ui/toaster";
import { CookieConsentManager } from "@/features/privacy/components/cookie-consent-manager";
import { env } from "@/lib/env";
import { getDictionary } from "@/lib/i18n";
import { LocaleProvider } from "@/lib/i18n/context";
import { JsonLd } from "@/lib/seo/json-ld";
import { getServerLocale } from "@/server/i18n";

import "./globals.css";

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const appUrl = env.NEXT_PUBLIC_APP_URL;

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2ebdd" },
    { media: "(prefers-color-scheme: dark)", color: "#121110" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const t = getDictionary(locale);

  return {
    metadataBase: new URL(appUrl),
    title: {
      default: t.meta.titleDefault,
      template: "%s | PersonalHub",
    },
    description: t.meta.description,
    alternates: {
      canonical: "/",
    },
    appleWebApp: {
      capable: true,
      title: "PersonalHub",
      statusBarStyle: "black-translucent",
    },
    openGraph: {
      type: "website",
      url: appUrl,
      title: t.meta.titleDefault,
      description: t.meta.description,
    },
    twitter: {
      card: "summary_large_image",
      title: t.meta.titleDefault,
      description: t.meta.description,
    },
  };
}

const webAppJsonLd: WithContext<WebApplication> = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "PersonalHub",
  url: appUrl,
  applicationCategory: "FinanceApplication",
  operatingSystem: "Any",
  description: "Personal expenses tracker and deadline reminders hub.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getServerLocale();
  const dictionary = getDictionary(locale);

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${dmSans.variable} ${spaceGrotesk.variable}`}
    >
      <head>
        <script
          // oxlint-disable-next-line react/no-danger -- Static theme initialization script with no user input.
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
        />
      </head>
      <body className="min-h-screen bg-background text-foreground antialiased">
        <JsonLd data={webAppJsonLd} />
        <ThemeProvider>
          <LocaleProvider locale={locale} dictionary={dictionary}>
            <CookieConsentManager locale={locale} />
            <ServiceWorkerRegister />
            {children}
            <Toaster />
          </LocaleProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
