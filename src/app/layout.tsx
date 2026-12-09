import type { Metadata } from "next";
import "./app-styles";

export const metadata: Metadata = {
  title: "Craft Console",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
