import dynamic from 'next/dynamic';

const DeferredWidget = dynamic(() => import('./components/LazyWidget'));

export default function Page() {
  return (
    <main>
      <h1>Home</h1>
      {process.env.SHOW_WIDGET === 'yes' && <DeferredWidget />}
    </main>
  );
}
