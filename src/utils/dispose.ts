import * as THREE from 'three';

export function disposeObject3D(root: THREE.Object3D, disposeMaterials = true): void {
  const geometries = new Set<THREE.BufferGeometry>();
  root.traverse((object: THREE.Object3D) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (object instanceof THREE.InstancedMesh) object.dispose();

    if (!disposeMaterials) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of materials) material.dispose();
  });
  for (const geometry of geometries) geometry.dispose();
}
