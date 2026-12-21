import Link from 'next/link';
import dynamic from 'next/dynamic';
import InteractionLab from './components/InteractionLab';

const DeferredWidget = dynamic(() => import('./components/LazyWidget'));

export default function Page() {
  return (
    <main>
      <p className="eyebrow">Bundle Explorer · Example lab</p>
      <h1>Explore loading phases</h1>
      <p>Compare a direct visit, a route prefetch and a component loaded on demand.</p>
      <section aria-labelledby="conditional-title">
        <h2 id="conditional-title">Conditional server import</h2>
        <p>The server widget is rendered only when SHOW_WIDGET is set to yes at build time.</p>
        {process.env.SHOW_WIDGET === 'yes' && <DeferredWidget />}
      </section>
      <InteractionLab />
      <section aria-labelledby="routes-title">
        <h2 id="routes-title">Explore routes</h2>
        <nav aria-label="Example routes">
          <Link href="/insurance" prefetch={false}>
            Insurance · direct import
          </Link>
          <Link href="/products/featured" prefetch={false}>
            Featured product · dynamic route
          </Link>
          <Link href="/legacy" prefetch={false}>
            Legacy · Pages Router
          </Link>
          <Link href="/prefetch" prefetch={true}>
            Prefetch target
          </Link>
        </nav>
      </section>
    </main>
  );
}
