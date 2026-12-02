import type { Metadata } from "next";
import ApplicationShell from "./components/application-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Secure Knowledge Assistant",
  description: "Find answers in your role's approved company knowledge.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <ApplicationShell />
        {children}
      </body>
    </html>
  );
}
