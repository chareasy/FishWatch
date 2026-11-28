import { expect, test } from '@playwright/test';
import * as THREE from 'three';
import { TANKS } from '../src/game/config';
import { calculateSchoolingSteering } from '../src/systems/Schooling';
import type { SchoolingAgent } from '../src/systems/Schooling';

function agent(x: number, y: number, z: number, vx = 0, vy = 0, vz = 0): SchoolingAgent {
  return {
    position: new THREE.Vector3(x, y, z),
    velocity: new THREE.Vector3(vx, vy, vz),
  };
}

test('schooling separation pushes crowded fish apart', () => {
  const self = agent(0, 1, 0);
  const neighbor = agent(0.2, 1, 0);
  const steering = new THREE.Vector3();

  calculateSchoolingSteering(self.position, [self, neighbor], self, [], TANKS['standard-30'], steering);

  expect(steering.x).toBeLessThan(-0.7);
  expect(steering.length()).toBeGreaterThan(1);
});

test('schooling cohesion and alignment pull fish toward the group heading', () => {
  const self = agent(-0.6, 1.8, 0, -1, 0, 0);
  const neighbor = agent(0.6, 1.8, 0, 1, 0, 0);
  const steering = new THREE.Vector3();

  calculateSchoolingSteering(self.position, [self, neighbor], self, [], TANKS['standard-30'], steering);

  expect(steering.x).toBeGreaterThan(0.8);
  expect(Math.abs(steering.y)).toBeLessThan(0.01);
  expect(Math.abs(steering.z)).toBeLessThan(0.01);
});

test('schooling avoidance steers away from walls and solid decor', () => {
  const wallFish = agent(2.2, 1.8, 0, 1, 0, 0);
  const wallSteering = new THREE.Vector3();
  calculateSchoolingSteering(wallFish.position, [wallFish], wallFish, [], TANKS['standard-30'], wallSteering);
  expect(wallSteering.x).toBeLessThan(-0.9);

  const decorFish = agent(0.6, 1, 0, -1, 0, 0);
  const decorSteering = new THREE.Vector3();
  calculateSchoolingSteering(
    decorFish.position,
    [decorFish],
    decorFish,
    [{ id: 'stone-cave-1', kind: 'stone-cave', x: 0, z: 0, rotation: 0 }],
    TANKS['standard-30'],
    decorSteering,
  );
  expect(decorSteering.x).toBeGreaterThan(0.5);
  expect(decorSteering.y).toBeGreaterThan(0);
});

test('overlapping school members receive deterministic separation', () => {
  const self = agent(0, 1, 0);
  const neighbor = agent(0, 1, 0);
  const first = new THREE.Vector3();
  const second = new THREE.Vector3();

  calculateSchoolingSteering(self.position, [self, neighbor], self, [], TANKS['standard-30'], first);
  calculateSchoolingSteering(self.position, [self, neighbor], self, [], TANKS['standard-30'], second);

  expect(first.length()).toBeGreaterThan(0);
  expect(first.equals(second)).toBe(true);
});

test('wall avoidance builds continuously instead of jumping at its activation boundary', () => {
  const boundary = agent(1.6501, 1.8, 0, 1, 0, 0);
  const closer = agent(1.8, 1.8, 0, 1, 0, 0);
  const boundarySteering = new THREE.Vector3();
  const closerSteering = new THREE.Vector3();

  calculateSchoolingSteering(boundary.position, [boundary], boundary, [], TANKS['standard-30'], boundarySteering);
  calculateSchoolingSteering(closer.position, [closer], closer, [], TANKS['standard-30'], closerSteering);

  expect(boundarySteering.x).toBeLessThan(0);
  expect(Math.abs(boundarySteering.x)).toBeLessThan(0.01);
  expect(closerSteering.x).toBeLessThan(boundarySteering.x);
});

test('decor avoidance builds continuously instead of jumping at its activation boundary', () => {
  const decor = [{ id: 'stone-cave-1', kind: 'stone-cave' as const, x: 0, z: 0, rotation: 0 }];
  const radiusX = 0.55 + 0.22;
  const boundary = agent(radiusX * 1.6499, 0.9, 0, -1, 0, 0);
  const closer = agent(1, 0.9, 0, -1, 0, 0);
  const boundarySteering = new THREE.Vector3();
  const closerSteering = new THREE.Vector3();

  calculateSchoolingSteering(boundary.position, [boundary], boundary, decor, TANKS['standard-30'], boundarySteering);
  calculateSchoolingSteering(closer.position, [closer], closer, decor, TANKS['standard-30'], closerSteering);

  expect(boundarySteering.x).toBeGreaterThan(0);
  expect(boundarySteering.x).toBeLessThan(0.01);
  expect(closerSteering.x).toBeGreaterThan(boundarySteering.x);
});
