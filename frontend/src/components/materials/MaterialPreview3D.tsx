import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { compileToThreeMaterial } from '../../materials/materialCompiler';
import type { EvaluatedMaterialResult } from '../../materials/materialTypes';

interface MaterialPreview3DProps {
  evaluated: EvaluatedMaterialResult;
  shape: 'sphere' | 'cube' | 'cylinder';
  onChangeShape: (shape: 'sphere' | 'cube' | 'cylinder') => void;
}

export const MaterialPreview3D: React.FC<MaterialPreview3DProps> = ({
  evaluated,
  shape,
  onChangeShape,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const meshRef = useRef<THREE.Mesh | null>(null);
  const matRef = useRef<THREE.MeshStandardMaterial | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090b10');

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
    camera.position.set(0, 0.4, 2.7);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(el.clientWidth || 220, el.clientHeight || 180);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(3, 4, 3);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 1.0);
    fillLight.position.set(-3, 1, 2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xfde68a, 0.9);
    rimLight.position.set(0, 2, -4);
    scene.add(rimLight);

    scene.add(new THREE.AmbientLight(0xffffff, 0.45));

    const mat = new THREE.MeshStandardMaterial();
    matRef.current = mat;

    const geo =
      shape === 'cube'
        ? new THREE.BoxGeometry(1.3, 1.3, 1.3, 8, 8, 8)
        : shape === 'cylinder'
          ? new THREE.CylinderGeometry(0.7, 0.7, 1.35, 36, 4)
          : new THREE.SphereGeometry(0.85, 48, 32);

    const mesh = new THREE.Mesh(geo, mat);
    meshRef.current = mesh;
    scene.add(mesh);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      mesh.rotation.y += 0.008;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      geo.dispose();
      mat.dispose();
      renderer.dispose();
    };
  }, [shape]);

  useEffect(() => {
    if (!matRef.current) return;
    compileToThreeMaterial(evaluated, matRef.current);
  }, [evaluated]);

  return (
    <div className="rounded-xl border border-slate-800 bg-[#090b10] overflow-hidden">
      <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-800/80 bg-slate-950/60">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Shader Preview
        </span>
        <div className="flex items-center gap-1">
          {(['sphere', 'cube', 'cylinder'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onChangeShape(s)}
              className={`px-1.5 py-0.5 rounded text-[10px] capitalize cursor-pointer transition-colors ${
                shape === s
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      <div ref={containerRef} className="w-full h-44" />
    </div>
  );
};
