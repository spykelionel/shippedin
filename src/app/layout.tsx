import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ShippedIn",
  description: "Which firmware versions you have already shipped contain a component now under attack.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}
