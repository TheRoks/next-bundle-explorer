import dynamic from 'next/dynamic';

const LazyWidget = dynamic(() => import('./components/SitecoreWidget'));

export default function Page() {
  return (
    <main>
      <h1>Home</h1>
      {process.env.SHOW_WIDGET === 'yes' && <LazyWidget />}
    </main>
  );
}
