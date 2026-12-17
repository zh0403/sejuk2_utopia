import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { RoleProvider } from "@/components/RoleProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sejuk Sejuk Service — Operations System",
  description:
    "Internal field service operations platform for Sejuk Sejuk Service Sdn Bhd",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <RoleProvider>
          <AppShell>{children}</AppShell>
        </RoleProvider>
      </body>
    </html>
  );
}
