import type { Metadata } from "next";
import "./globals.css";
import { AuthGate } from "@/components/auth";

export const metadata: Metadata = {
  title: "Code Opt",
  description: "Explore repository evidence and review the impact of Python changes.",
  icons: { icon: "/mark.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><AuthGate>{children}</AuthGate></body></html>;
}
