import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { ThemeProvider } from '../components/theme-provider';
import { GraphicsProvider } from '../components/spatial/GraphicsProvider';
import { MotionProvider } from '../components/motion/MotionProvider';
import { ToastProvider } from '../hooks/use-toast';
import { ShellProvider } from '../components/shell/ShellProvider';
import { ToastContainer } from '../components/ui/Toast';
import { Navbar } from '../components/ui/Navbar';
import { CommandPalette } from '../components/ui/CommandPalette';
import { GlobalServicesShell } from '../components/activity/GlobalServicesShell';
import {
  MainShell,
  ShellBottomChrome,
  ShellNavigationChrome,
  SiteFooter,
} from '../components/ui/SiteShell';

const plusJakartaSans = localFont({
  src: '../fonts/plus-jakarta-sans-latin-wght-normal.woff2',
  variable: '--font-sans',
  display: 'swap',
  weight: '200 800',
});

const spaceGrotesk = localFont({
  src: '../fonts/space-grotesk-latin-wght-normal.woff2',
  variable: '--font-display',
  display: 'swap',
  weight: '300 700',
});

const jetbrainsMono = localFont({
  src: '../fonts/jetbrains-mono-latin-wght-normal.woff2',
  variable: '--font-mono',
  display: 'swap',
  weight: '100 800',
});

export const metadata: Metadata = {
  title: 'N1 — Privacy-First Temporary Sharing & Browser Utilities',
  description:
    'N1 is an anonymous, zero-cost digital platform for secure, self-destructing file and text sharing, real-time whiteboards, and client-side developer utilities. No account needed.',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icons/n1-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/n1-16.png', sizes: '16x16', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  manifest: '/manifest.webmanifest',
  robots: 'index, follow',
};

export const viewport: Viewport = {
  themeColor: '#101112',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${plusJakartaSans.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Anti-flash theme script: applies stored theme and native color-scheme before first paint */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var stored = localStorage.getItem('n1-theme');
                  var theme = stored === 'light' || stored === 'dark'
                    ? stored
                    : (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
                  document.documentElement.setAttribute('data-theme', theme);
                  document.documentElement.style.colorScheme = theme;
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="antialiased min-h-[100dvh] flex flex-col justify-between bg-n1-bg text-n1-text-primary font-sans">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>

        <ThemeProvider>
          <GraphicsProvider>
            <MotionProvider>
              <ToastProvider>
                <ShellProvider>
                  {/* Adaptive Desktop Sidebar (lg+ workspaces) */}
                  <ShellNavigationChrome />

                  {/* Navigation Header */}
                  <Navbar />

                  {/* Main Content Area */}
                  <MainShell>{children}</MainShell>

                  {/* Global Toast Container */}
                  <ToastContainer />

                  {/* Global Command Palette (Ctrl+K / Cmd+K) */}
                  <CommandPalette />

                  {/* Global N1 Clipboard, Activity Drawers & Task Notifications */}
                  <GlobalServicesShell />

                  {/* Global Footer */}
                  <SiteFooter />

                  {/* Adaptive Mobile Bottom Dock (< md) */}
                  <ShellBottomChrome />
                </ShellProvider>
              </ToastProvider>
            </MotionProvider>
          </GraphicsProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
