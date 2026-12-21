import * as THREE from 'three';
import type { LandscapeBlock } from '../src/domain/bundle-landscape.js';
import { treemapColor } from '../src/domain/treemap.js';

export interface LandscapeScene {
  rotate(direction?: number): void;
  reset(): void;
  dispose(): void;
}

/** Render on demand, with pointer controls and an equivalent list in the host UI. */
export function createLandscape(
  host: HTMLElement,
  blocks: readonly LandscapeBlock[],
  select: (key: string) => void,
): LandscapeScene {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
  const colors = [0x6751cf, 0x397d9e, 0x328469, 0x93599e, 0xa76332, 0x59689e];
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const edges = new THREE.EdgesGeometry(geometry);
  const materials = colors.map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.7 }),
  );
  const edgeMaterial = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.27,
  });
  const selectedMaterial = new THREE.LineBasicMaterial({ color: 0xffc475 });
  const max = Math.max(1, ...blocks.map((block) => block.bytes));
  const meshes = blocks.map((block) => {
    const mesh = new THREE.Mesh(geometry, materials[treemapColor(block.key)]);
    const height = Math.max(0.035, (3.5 * block.bytes) / max);
    mesh.scale.set(0.82, height, 0.82);
    mesh.position.set(block.x, height / 2, block.z);
    mesh.userData.key = block.key;
    mesh.add(new THREE.LineSegments(edges, edgeMaterial));
    scene.add(mesh);
    return mesh;
  });
  const highlight = new THREE.LineSegments(edges, selectedMaterial);
  highlight.visible = false;
  scene.add(highlight);
  const columns = Math.max(1, Math.ceil(Math.sqrt(blocks.length)));
  const grid = new THREE.GridHelper(columns + 1, columns + 1, 0x8c86ab, 0x8c86ab);
  const gridMaterial = grid.material as THREE.Material;
  gridMaterial.transparent = true;
  gridMaterial.opacity = 0.32;
  grid.position.y = -0.015;
  scene.add(grid);
  scene.add(new THREE.AmbientLight(0xffffff, 1.8));
  const light = new THREE.DirectionalLight(0xffffff, 2.2);
  light.position.set(4, 9, 6);
  scene.add(light);
  let angle = Math.PI / 4;
  let hovered: THREE.Mesh | undefined;
  const draw = () => {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    const aspect = width / height;
    camera.position.set(Math.sin(angle) * 25, 22, Math.cos(angle) * 25);
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld();
    const bounds = new THREE.Box2();
    const corner = new THREE.Vector3();
    const projected = new THREE.Vector2();
    for (const mesh of meshes) {
      for (const x of [-0.5, 0.5])
        for (const y of [-0.5, 0.5])
          for (const z of [-0.5, 0.5]) {
            corner
              .set(
                mesh.position.x + x * mesh.scale.x,
                mesh.position.y + y * mesh.scale.y,
                mesh.position.z + z * mesh.scale.z,
              )
              .applyMatrix4(camera.matrixWorldInverse);
            bounds.expandByPoint(projected.set(corner.x, corner.y));
          }
    }
    const center = bounds.getCenter(new THREE.Vector2());
    const size = bounds.getSize(new THREE.Vector2());
    const halfHeight = Math.max(size.y, size.x / aspect, 0.1) * 0.65;
    camera.left = center.x - halfHeight * aspect;
    camera.right = center.x + halfHeight * aspect;
    camera.top = center.y + halfHeight;
    camera.bottom = center.y - halfHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    renderer.render(scene, camera);
  };
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const hit = (event: PointerEvent): THREE.Mesh | undefined => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return undefined;
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      (-(event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects(meshes, false)[0]?.object as THREE.Mesh | undefined;
  };
  const show = (mesh: THREE.Mesh | undefined) => {
    if (hovered === mesh) return;
    hovered = mesh;
    highlight.visible = Boolean(mesh);
    if (mesh) {
      highlight.position.copy(mesh.position);
      highlight.scale.copy(mesh.scale).multiplyScalar(1.035);
      host.dispatchEvent(new CustomEvent('landscape-preview', { detail: mesh.userData.key }));
    } else host.dispatchEvent(new CustomEvent('landscape-preview', { detail: null }));
    renderer.domElement.style.cursor = mesh ? 'pointer' : 'grab';
    draw();
  };
  let start: { x: number; angle: number; id: number } | undefined;
  let dragged = false;
  const down = (event: PointerEvent) => {
    if (event.button !== 0) return;
    start = { x: event.clientX, angle, id: event.pointerId };
    dragged = false;
    renderer.domElement.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    if (start && start.id === event.pointerId) {
      const distance = event.clientX - start.x;
      if (Math.abs(distance) > 4) dragged = true;
      if (dragged) {
        angle = start.angle + distance * 0.012;
        show(undefined);
        draw();
      }
    } else show(hit(event));
  };
  const up = (event: PointerEvent) => {
    if (!start || start.id !== event.pointerId) return;
    if (!dragged) {
      const key: unknown = hit(event)?.userData.key;
      if (typeof key === 'string') select(key);
    }
    start = undefined;
    if (renderer.domElement.hasPointerCapture(event.pointerId))
      renderer.domElement.releasePointerCapture(event.pointerId);
  };
  const cancel = () => {
    start = undefined;
    show(undefined);
  };
  const leave = () => {
    if (!start) show(undefined);
  };
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('pointerleave', leave);
  const observer = new ResizeObserver(draw);
  observer.observe(host);
  draw();
  return {
    rotate(direction = 1) {
      angle += (direction * Math.PI) / 4;
      draw();
    },
    reset() {
      angle = Math.PI / 4;
      show(undefined);
      draw();
    },
    dispose() {
      observer.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', cancel);
      canvas.removeEventListener('pointerleave', leave);
      geometry.dispose();
      edges.dispose();
      grid.geometry.dispose();
      gridMaterial.dispose();
      edgeMaterial.dispose();
      selectedMaterial.dispose();
      for (const material of materials) material.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
