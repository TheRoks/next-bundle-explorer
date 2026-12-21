import dynamic from 'next/dynamic';

const ProductWidget = dynamic(() => import('../../components/LazyWidget'));

export default async function Product({ params }) {
  const { id } = await params;
  return (
    <main>
      <h1>Product {id}</h1>
      {id === 'featured' && <ProductWidget />}
    </main>
  );
}
