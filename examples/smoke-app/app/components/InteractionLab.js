'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';

const Gallery = dynamic(() => import('./Gallery'), {
  loading: () => <p role="status">Loading gallery…</p>,
  ssr: false,
});

export default function InteractionLab() {
  const [open, setOpen] = useState(false);
  return (
    <section aria-labelledby="interaction-title">
      <h2 id="interaction-title">Interaction-only component</h2>
      <p>Open the gallery to request its JavaScript after the initial navigation.</p>
      <button
        type="button"
        data-testid="open-gallery"
        aria-expanded={open}
        aria-controls="gallery-panel"
        onClick={() => setOpen(!open)}
      >
        {open ? 'Close gallery' : 'Open gallery'}
      </button>
      <div id="gallery-panel">{open && <Gallery />}</div>
    </section>
  );
}
