import * as THREE from 'three';
import { DECOR_DEFINITIONS } from '../game/config';
import type { TankDefinition } from '../game/config';
import type { DecorPlacementState } from '../game/types';

export interface SchoolingAgent {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
}

const NEIGHBOR_RADIUS = 1.65;
const NEIGHBOR_RADIUS_SQUARED = NEIGHBOR_RADIUS * NEIGHBOR_RADIUS;
const SEPARATION_RADIUS = 0.62;
const SEPARATION_RADIUS_SQUARED = SEPARATION_RADIUS * SEPARATION_RADIUS;
const WALL_MARGIN = 0.9;

export function calculateSchoolingSteering(
  position: THREE.Vector3,
  neighbors: readonly SchoolingAgent[],
  excluded: SchoolingAgent | undefined,
  decor: readonly DecorPlacementState[],
  tank: TankDefinition,
  out: THREE.Vector3,
): THREE.Vector3 {
  out.set(0, 0, 0);

  let neighborCount = 0;
  let centerX = 0;
  let centerY = 0;
  let centerZ = 0;
  let alignmentX = 0;
  let alignmentY = 0;
  let alignmentZ = 0;

  for (let index = 0; index < neighbors.length; index += 1) {
    const neighbor = neighbors[index];
    if (neighbor === excluded) continue;
    const dx = neighbor.position.x - position.x;
    const dy = neighbor.position.y - position.y;
    const dz = neighbor.position.z - position.z;
    const distanceSquared = dx * dx + dy * dy + dz * dz;
    if (distanceSquared > NEIGHBOR_RADIUS_SQUARED) continue;

    neighborCount += 1;
    centerX += neighbor.position.x;
    centerY += neighbor.position.y;
    centerZ += neighbor.position.z;
    alignmentX += neighbor.velocity.x;
    alignmentY += neighbor.velocity.y;
    alignmentZ += neighbor.velocity.z;

    if (distanceSquared < SEPARATION_RADIUS_SQUARED) {
      if (distanceSquared < 0.0001) {
        const angle = index * 2.399963229728653;
        out.x += Math.cos(angle);
        out.z += Math.sin(angle);
      } else {
        const distance = Math.sqrt(distanceSquared);
        const strength = 1 - distance / SEPARATION_RADIUS;
        out.x -= dx / distance * strength * 1.8;
        out.y -= dy / distance * strength * 1.8;
        out.z -= dz / distance * strength * 1.8;
      }
    }
  }

  if (neighborCount > 0) {
    const cohesionX = centerX / neighborCount - position.x;
    const cohesionY = centerY / neighborCount - position.y;
    const cohesionZ = centerZ / neighborCount - position.z;
    const cohesionLength = Math.hypot(cohesionX, cohesionY, cohesionZ);
    if (cohesionLength > 0.001) {
      const strength = Math.min(1, cohesionLength / 1.2) * 0.72;
      out.x += cohesionX / cohesionLength * strength;
      out.y += cohesionY / cohesionLength * strength;
      out.z += cohesionZ / cohesionLength * strength;
    }

    const alignmentLength = Math.hypot(alignmentX, alignmentY, alignmentZ);
    if (alignmentLength > 0.001) {
      out.x += alignmentX / alignmentLength * 0.9;
      out.y += alignmentY / alignmentLength * 0.9;
      out.z += alignmentZ / alignmentLength * 0.9;
    }
  }

  const minX = -tank.width / 2 + 0.45;
  const maxX = tank.width / 2 - 0.45;
  const minY = 0.45;
  const maxY = tank.height - 0.35;
  const minZ = -tank.depth / 2 + 0.3;
  const maxZ = tank.depth / 2 - 0.3;

  if (position.x < minX + WALL_MARGIN) out.x += (minX + WALL_MARGIN - position.x) / WALL_MARGIN * 2.4;
  if (position.x > maxX - WALL_MARGIN) out.x -= (position.x - maxX + WALL_MARGIN) / WALL_MARGIN * 2.4;
  if (position.y < minY + WALL_MARGIN) out.y += (minY + WALL_MARGIN - position.y) / WALL_MARGIN * 2.4;
  if (position.y > maxY - WALL_MARGIN) out.y -= (position.y - maxY + WALL_MARGIN) / WALL_MARGIN * 2.4;
  if (position.z < minZ + WALL_MARGIN) out.z += (minZ + WALL_MARGIN - position.z) / WALL_MARGIN * 2.4;
  if (position.z > maxZ - WALL_MARGIN) out.z -= (position.z - maxZ + WALL_MARGIN) / WALL_MARGIN * 2.4;

  for (const item of decor) {
    if (item.kind === 'plant' || item.kind === 'anubias') continue;
    const definition = DECOR_DEFINITIONS[item.kind];
    if (position.y > definition.height + 0.35) continue;

    const dx = position.x - item.x;
    const dz = position.z - item.z;
    const cosine = Math.cos(item.rotation);
    const sine = Math.sin(item.rotation);
    const localX = cosine * dx - sine * dz;
    const localZ = sine * dx + cosine * dz;
    const radiusX = definition.width / 2 + 0.22;
    const radiusZ = definition.depth / 2 + 0.22;
    const normalizedDistance = Math.hypot(localX / radiusX, localZ / radiusZ);
    if (normalizedDistance >= 1.65) continue;

    const gradientX = localX / (radiusX * radiusX);
    const gradientZ = localZ / (radiusZ * radiusZ);
    const gradientLength = Math.hypot(gradientX, gradientZ);
    const strength = (1.65 - normalizedDistance) / 1.65 * 2.2;
    if (gradientLength > 0.001) {
      out.x += (cosine * gradientX + sine * gradientZ) / gradientLength * strength;
      out.z += (-sine * gradientX + cosine * gradientZ) / gradientLength * strength;
    } else {
      out.x += cosine * strength;
      out.z -= sine * strength;
    }
    out.y += strength * 0.35;
  }

  return out.clampLength(0, 4);
}
