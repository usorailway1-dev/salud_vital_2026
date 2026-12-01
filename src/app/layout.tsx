import type { Metadata, Viewport } from "next";
import { Montserrat, Quicksand } from "next/font/google";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";

const quicksand = Quicksand({
  variable: "--font-quicksand",
  subsets: ["latin"],
  weight: ["600", "700"],
  display: "swap",
});

const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Salud Vital · Unidad de atención médica",
  description:
    "Plataforma clínica de Salud Vital: citas, expediente por especialidad, farmacia y laboratorio.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Salud Vital",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/brand/isotipo.svg",
    apple: "/brand/isotipo.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#0E3B52",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="es-MX"
      className={`${quicksand.variable} ${montserrat.variable} h-full`}
    >
      <body className="min-h-full antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
