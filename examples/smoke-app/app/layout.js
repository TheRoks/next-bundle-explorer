import './styles.css';

export const metadata = {
  title: 'Bundle Explorer Example Lab',
  description: 'A local Next.js application for investigating bundle loading phases.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
