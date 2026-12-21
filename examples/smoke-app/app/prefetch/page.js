import LazyWidget from '../components/LazyWidget';

export default function PrefetchTarget() {
  return (
    <main>
      <p className="eyebrow">Bundle Explorer · Example lab</p>
      <h1>Prefetch target</h1>
      <p>This route imports a widget directly. Its link can be prefetched in production.</p>
      <LazyWidget />
    </main>
  );
}
