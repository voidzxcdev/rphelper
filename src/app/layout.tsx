import type { Metadata } from "next";
import { Manrope, Source_Serif_4 } from "next/font/google";
import "./globals.css";

const sans = Manrope({
  variable: "--font-sans",
  subsets: ["latin", "cyrillic"],
});

const serif = Source_Serif_4({
  variable: "--font-heading",
  subsets: ["latin", "cyrillic"],
});

export const metadata: Metadata = {
  title: "Законодательство Rockford",
  description:
    "Полная законодательная база сервера Rockford: конституция, кодексы, законы и уставы.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ru"
      className={`${sans.variable} ${serif.variable} dark h-full antialiased`}
    >
      <body className="min-h-full bg-[#100e0b] font-sans text-stone-100">
        {children}
      </body>
    </html>
  );
}
