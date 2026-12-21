import * as THREE from 'three';
import type { LandscapeBlock } from '../src/domain/bundle-landscape.js';
import { treemapColor } from '../src/domain/treemap.js';

export interface LandscapeScene {
  rotate(): void;
  dispose(): void;
}

/** Render only on changes. The caller owns the lifetime of the scene. */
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
  const materials = colors.map((color) => new THREE.MeshLambertMaterial({ color }));
  const max = Math.max(1, ...blocks.map((block) => block.bytes));
  const meshes = blocks.map((block) => {
    const mesh = new THREE.Mesh(geometry, materials[treemapColor(block.key)]);
    const height = (3.5 * block.bytes) / max;
    mesh.scale.set(0.82, height, 0.82);
    mesh.position.set(block.x, height / 2, block.z);
    mesh.userData.key = block.key;
    scene.add(mesh);
    return mesh;
  });
  scene.add(new THREE.AmbientLight(0xffffff, 1.8));
  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(4, 9, 6);
  scene.add(light);
  let angle = Math.PI / 4;
  const draw = () => {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    const aspect = width / height;
    camera.position.set(Math.sin(angle) * 25, 22, Math.cos(angle) * 25);
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld();

    // Fit the projected bounds after rotation, preserving the canvas aspect ratio.
    const bounds = new THREE.Box2();
    const corner = new THREE.Vector3();
    const projected = new THREE.Vector2();
    for (const mesh of meshes) {
      for (const x of [-0.5, 0.5]) {
        for (const y of [-0.5, 0.5]) {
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
      }
    }
    const center = bounds.getCenter(new THREE.Vector2());
    const size = bounds.getSize(new THREE.Vector2());
    const halfHeight = Math.max(size.y, size.x / aspect, 0.1) * 0.62;
    camera.left = center.x - halfHeight * aspect;
    camera.right = center.x + halfHeight * aspect;
    camera.top = center.y + halfHeight;
    camera.bottom = center.y - halfHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    renderer.render(scene, camera);
  };
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const click = (event: PointerEvent) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      (-(event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(meshes)[0];
    if (typeof hit?.object.userData.key === 'string') select(hit.object.userData.key);
  };
  renderer.domElement.addEventListener('pointerup', click);
  const observer = new ResizeObserver(draw);
  observer.observe(host);
  draw();
  return {
    rotate() {
      angle += Math.PI / 4;
      draw();
    },
    dispose() {
      observer.disconnect();
      renderer.domElement.removeEventListener('pointerup', click);
      geometry.dispose();
      for (const material of materials) material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
