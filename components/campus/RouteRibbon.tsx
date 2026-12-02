"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { prefersReducedMotion } from "./scene";

/** Drop points that barely change the line (Douglas-Peucker on x/z). */
function simplify(points: THREE.Vector3[], tolerance: number): THREE.Vector3[] {
  if (points.length < 3) return points;
  const a = points[0];
  const b = points[points.length - 1];
  const ab = new THREE.Vector2(b.x - a.x, b.z - a.z);
  const len = Math.max(ab.length(), 1e-6);
  let far = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const d = Math.abs((p.x - a.x) * ab.y - (p.z - a.z) * ab.x) / len;
    if (d > far) {
      far = d;
      index = i;
    }
  }
  if (far <= tolerance) return [a, b];
  return [
    ...simplify(points.slice(0, index + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(index), tolerance),
  ];
}

/** Round the corners (Chaikin), keeping both ends where they are. */
function smooth(points: THREE.Vector3[], rounds: number): THREE.Vector3[] {
  let p = points;
  for (let r = 0; r < rounds; r++) {
    if (p.length < 3) return p;
    const next = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      next.push(p[i].clone().lerp(p[i + 1], 0.25));
      next.push(p[i].clone().lerp(p[i + 1], 0.75));
    }
    next.push(p[p.length - 1]);
    p = next;
  }
  return p;
}

/** A flat band along the path, `width` metres wide, lying on the floor. */
function ribbon(points: THREE.Vector3[], width: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  const half = width / 2;
  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const t = new THREE.Vector2(next.x - prev.x, next.z - prev.z).normalize();
    const n = new THREE.Vector2(-t.y, t.x);
    const p = points[i];
    pos.push(p.x + n.x * half, p.y, p.z + n.y * half);
    pos.push(p.x - n.x * half, p.y, p.z - n.y * half);
    if (i > 0) {
      const k = i * 2;
      index.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}

const ARROW = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, 0.55);
  s.lineTo(0.55, -0.15);
  s.lineTo(0.3, -0.15);
  s.lineTo(0, 0.2);
  s.lineTo(-0.3, -0.15);
  s.lineTo(-0.55, -0.15);
  s.closePath();
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);
  return g;
})();

const SPACING = 3.2;

/**
 * The route as a wide band on the floor with white arrows flowing along it,
 * a dot where it starts and a ring where it ends.
 */
export function RouteRibbon({
  points: raw,
  color,
}: {
  points: THREE.Vector3[];
  color: string;
}) {
  const { curve, band, edge, length } = useMemo(() => {
    const clean = smooth(simplify(raw, 1.2), 3);
    const c = new THREE.CatmullRomCurve3(clean, false, "centripetal", 0.2);
    const samples = c.getSpacedPoints(
      Math.max(8, Math.ceil(c.getLength() / 0.6)),
    );
    return {
      curve: c,
      band: ribbon(samples, 1.5),
      edge: ribbon(
        samples.map((p) => p.clone().setY(p.y - 0.02)),
        2.3,
      ),
      length: c.getLength(),
    };
  }, [raw]);

  const count = Math.max(1, Math.floor(length / SPACING));
  const arrows = useRef<THREE.InstancedMesh>(null);
  const still = useMemo(() => prefersReducedMotion(), []);
  const m = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }) => {
    const mesh = arrows.current;
    if (!mesh) return;
    const shift = still ? 0 : (clock.elapsedTime * 2.4) % SPACING;
    for (let i = 0; i < count; i++) {
      const d = i * SPACING + shift + 1;
      if (d > length - 1) {
        m.scale.setScalar(0);
      } else {
        const u = d / length;
        const p = curve.getPointAt(u);
        const t = curve.getTangentAt(u);
        m.position.set(p.x, p.y + 0.05, p.z);
        m.rotation.set(0, Math.atan2(-t.z, t.x) - Math.PI / 2, 0);
        // Fade in at the start and out at the end.
        m.scale.setScalar(Math.min(1, d / 2, (length - d) / 2));
      }
      m.updateMatrix();
      mesh.setMatrixAt(i, m.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  const start = curve.getPointAt(0);
  const end = curve.getPointAt(1);

  return (
    <group>
      <mesh geometry={edge} renderOrder={50}>
        <meshBasicMaterial
          color="#ffffff"
          depthTest={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh geometry={band} renderOrder={51}>
        <meshBasicMaterial
          color={color}
          depthTest={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <instancedMesh
        key={count}
        ref={arrows}
        args={[ARROW, undefined, count]}
        renderOrder={52}
        frustumCulled={false}
      >
        <meshBasicMaterial
          color="#ffffff"
          depthTest={false}
          side={THREE.DoubleSide}
        />
      </instancedMesh>
      <mesh position={start} rotation={[-Math.PI / 2, 0, 0]} renderOrder={53}>
        <circleGeometry args={[1.5, 32]} />
        <meshBasicMaterial color="#ffffff" depthTest={false} />
      </mesh>
      <mesh
        position={[start.x, start.y + 0.02, start.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={54}
      >
        <circleGeometry args={[1, 32]} />
        <meshBasicMaterial color={color} depthTest={false} />
      </mesh>
      <mesh position={end} rotation={[-Math.PI / 2, 0, 0]} renderOrder={53}>
        <ringGeometry args={[1.1, 1.9, 32]} />
        <meshBasicMaterial color="#ffffff" depthTest={false} />
      </mesh>
      <mesh
        position={[end.x, end.y + 0.02, end.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={54}
      >
        <circleGeometry args={[1.1, 32]} />
        <meshBasicMaterial color="#0c2340" depthTest={false} />
      </mesh>
    </group>
  );
}
