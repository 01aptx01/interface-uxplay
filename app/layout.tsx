import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'UxPlay Control',
  description: 'A local control panel for UxPlay AirPlay mirroring.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
