import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BADGES } from '../badges';

const LEANING_COLOR: Record<string, string> = {
  left: '#3a5cf4',
  right: '#ef2b3c',
  center: '#8b2fd1',
  other: '#1a9c7d',
};

const TEX_W = 560;
const TEX_H = 200;
const ASPECT = TEX_W / TEX_H;

function makeBadgeTexture(name: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_W;
  canvas.height = TEX_H;
  const ctx = canvas.getContext('2d')!;

  const shadow = 14;
  const cardW = TEX_W - shadow;
  const cardH = TEX_H - shadow;

  // hard drop-shadow, same trick the rest of the UI uses
  ctx.fillStyle = '#111111';
  ctx.fillRect(shadow, shadow, cardW, cardH);

  ctx.fillStyle = '#fdf6e9';
  ctx.fillRect(0, 0, cardW, cardH);
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#111111';
  ctx.strokeRect(5, 5, cardW - 10, cardH - 10);

  ctx.fillStyle = color;
  ctx.fillRect(0, 0, cardW, 46);
  ctx.fillStyle = '#fdf6e9';
  ctx.font = '700 24px "Space Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('★ SOURCE ★', cardW / 2, 32);

  ctx.fillStyle = '#111111';
  ctx.font = '700 58px "Archivo Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, cardW / 2, 46 + (cardH - 46) / 2 + 4, cardW - 50);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

interface SpriteRig {
  ring: THREE.Vector3;
  scatterDir: THREE.Vector3;
  scatterDist: number;
  spin: number;
  bob: number;
}

function Badges({ progressRef }: { progressRef: React.RefObject<number> }) {
  const group = useRef<THREE.Group>(null);
  const sprites = useRef<THREE.Sprite[]>([]);

  const textures = useMemo(
    () => BADGES.map((b) => makeBadgeTexture(b.name, LEANING_COLOR[b.leaning])),
    [],
  );

  const rigs = useMemo<SpriteRig[]>(() => {
    const rx = 5.4;
    const rz = 2.6;
    return BADGES.map((_, i) => {
      const angle = (i / BADGES.length) * Math.PI * 2;
      const ring = new THREE.Vector3(
        Math.cos(angle) * rx,
        Math.sin(angle * 1.3) * 1.6,
        Math.sin(angle) * rz - 1,
      );
      const dir = new THREE.Vector3(Math.cos(angle), (Math.random() - 0.5) * 0.8, Math.sin(angle) * 0.4).normalize();
      return {
        ring,
        scatterDir: dir,
        scatterDist: 3.2 + Math.random() * 2.2,
        spin: (Math.random() - 0.5) * 3.5,
        bob: Math.random() * Math.PI * 2,
      };
    });
  }, []);

  const logged = useRef(false);
  useFrame((state, delta) => {
    const p = progressRef.current ?? 0;
    const eased = p * p * (3 - 2 * p);
    if (!logged.current) {
      logged.current = true;
      console.log(
        'DEBUG ' +
          JSON.stringify({
            rings: rigs.map((r) => r.ring.toArray()),
            cam: state.camera.position.toArray(),
            fov: (state.camera as THREE.PerspectiveCamera).fov,
            size: state.size,
          }),
      );
    }
    if (group.current) {
      group.current.rotation.y += delta * 0.15 * (1 - eased);
    }
    const t = state.clock.elapsedTime;
    sprites.current.forEach((sprite, i) => {
      if (!sprite) return;
      const rig = rigs[i];
      const idlePos = rig.ring.clone();
      idlePos.y += Math.sin(t * 0.6 + rig.bob) * 0.15;
      const scattered = rig.ring.clone().addScaledVector(rig.scatterDir, rig.scatterDist);
      sprite.position.lerpVectors(idlePos, scattered, eased);
      const mat = sprite.material as THREE.SpriteMaterial;
      mat.rotation = eased * rig.spin;
      const scale = 1.05 + eased * 0.25;
      sprite.scale.set(scale * ASPECT, scale, 1);
      mat.opacity = 1 - eased * 0.55;
    });
  });

  return (
    <group ref={group}>
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[2, 2, 2]} />
        <meshBasicMaterial color="magenta" />
      </mesh>
      {BADGES.map((_, i) => (
        <sprite
          key={i}
          ref={(el) => {
            if (el) sprites.current[i] = el;
          }}
          position={rigs[i].ring}
          scale={[ASPECT, 1, 1]}
        >
          <spriteMaterial attach="material" map={textures[i]} transparent depthWrite={false} />
        </sprite>
      ))}
    </group>
  );
}

export default function LogoScatter({ progressRef }: { progressRef: React.RefObject<number> }) {
  return (
    <Canvas
      gl={{ alpha: true, antialias: true }}
      dpr={[1, 2]}
      camera={{ position: [0, 0, 11], fov: 42 }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <Badges progressRef={progressRef} />
    </Canvas>
  );
}
