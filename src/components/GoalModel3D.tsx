import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { GoalVisualStyle, GoalVisualType } from '../types';
import type { CurrencyBreakdownItem } from '../utils/currencyDetails';
import { getGoalStyleMeta, getGoalVisualMeta, sanitizeGoalVisualStyle } from '../utils/goalVisual';
import { buildGoalScene, createContactShadowTexture } from './goalModels/buildGoalScene';
import { GoalVisualIcon } from './GoalVisualPicker';

interface GoalModel3DProps {
  visualType: Exclude<GoalVisualType, 'jar'>;
  visualStyle?: GoalVisualStyle;
  fillRatio: number;
  region: 'PH' | 'TW';
  isDark: boolean;
  depositPulse: {
    key: number;
    amount: number;
    targetAmount: number;
    breakdown?: CurrencyBreakdownItem[];
  } | null;
  replayKey?: number;
  label: string;
  size?: 'compact' | 'hero';
  className?: string;
}

interface BurstCoin {
  mesh: THREE.Mesh;
  active: boolean;
  age: number;
  delay: number;
  x: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinZ: number;
}

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(renderer);
  } catch {
    return false;
  }
}

export const GoalModel3D: React.FC<GoalModel3DProps> = ({
  visualType,
  visualStyle,
  fillRatio,
  region,
  isDark,
  depositPulse,
  replayKey = 0,
  label,
  size = 'hero',
  className = '',
}) => {
  const safeStyle = sanitizeGoalVisualStyle(visualStyle);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const clampedFill = Math.max(0, Math.min(1, fillRatio));
  const targetFillRef = useRef(clampedFill);
  const displayFillRef = useRef(clampedFill);
  const pulseQueueRef = useRef<{ key: number; fromZero: boolean } | null>(null);
  const lastPulseKeyRef = useRef<number>(0);
  const lastReplayRef = useRef<number>(replayKey);

  useEffect(() => {
    targetFillRef.current = clampedFill;
  }, [clampedFill]);

  useEffect(() => {
    if (!depositPulse || depositPulse.key === lastPulseKeyRef.current) return;
    lastPulseKeyRef.current = depositPulse.key;
    pulseQueueRef.current = { key: depositPulse.key, fromZero: false };
  }, [depositPulse]);

  useEffect(() => {
    if (replayKey === lastReplayRef.current) return;
    lastReplayRef.current = replayKey;
    displayFillRef.current = 0;
    pulseQueueRef.current = { key: Date.now(), fromZero: true };
  }, [replayKey]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    let isSoftwareGl = false;
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) {
        setWebglFailed(true);
        return;
      }
      isSoftwareGl = detectSoftwareGl(gl);
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = isDark ? 1.15 : 1.05;
    } catch {
      setWebglFailed(true);
      return;
    }

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    const width = Math.max(120, container.clientWidth || 280);
    const height = Math.max(150, container.clientHeight || 300);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(0, 2.25, size === 'compact' ? 7.0 : 6.45);
    camera.lookAt(0, 1.02, 0);

    // Warm/cool studio 3-point lighting rig
    scene.add(new THREE.HemisphereLight(0xfef3c7, 0x0f172a, isDark ? 0.88 : 1.18));
    const keyLight = new THREE.DirectionalLight(0xfff5db, isDark ? 2.25 : 1.95);
    keyLight.position.set(4.6, 6.2, 5.2);
    scene.add(keyLight);

    const modelGroup = new THREE.Group();
    const handles = buildGoalScene({
      visualType,
      visualStyle: safeStyle,
      region,
      isDark,
      modelGroup,
      maxAnisotropy,
      track,
    });

    const rimLight = new THREE.DirectionalLight(handles.haloColor, isDark ? 1.4 : 0.9);
    rimLight.position.set(-4.4, 3.8, -3.5);
    scene.add(rimLight);

    const accentLight = new THREE.PointLight(handles.haloColor, 1.1, 5.5, 1.8);
    accentLight.position.set(0, 1.35, 1.8);
    scene.add(accentLight);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Soft grounded contact shadow beneath plinth
    const shadowTex = track(createContactShadowTexture(isDark));
    const shadowPlane = new THREE.Mesh(
      track(new THREE.PlaneGeometry(4.2, 4.2)),
      track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          opacity: isDark ? 0.8 : 0.45,
          depthWrite: false,
        })
      )
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.245;
    rootGroup.add(shadowPlane);

    // Shared turntable plinth styled to match selected visualStyle
    const plinthBaseMat = track(
      new THREE.MeshStandardMaterial({
        color: handles.plinthColor,
        metalness: safeStyle === 'luxe' || safeStyle === 'modern' ? 0.48 : 0.25,
        roughness: safeStyle === 'pastel' ? 0.56 : 0.36,
      })
    );
    const plinthMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(1.56, 1.72, 0.24, 48)),
      plinthBaseMat
    );
    plinthMesh.position.y = -0.12;
    rootGroup.add(plinthMesh);

    const rimMat = track(
      new THREE.MeshStandardMaterial({
        color: handles.plinthRimColor,
        metalness: 0.86,
        roughness: 0.22,
      })
    );
    const plinthRim = new THREE.Mesh(
      track(new THREE.TorusGeometry(1.56, 0.032, 12, 64)),
      rimMat
    );
    plinthRim.rotation.x = Math.PI / 2;
    plinthRim.position.y = 0.005;
    rootGroup.add(plinthRim);

    // Progress halo ring around plinth
    const haloMat = track(
      new THREE.MeshBasicMaterial({
        color: handles.haloColor,
        transparent: true,
        opacity: 0.72,
      })
    );
    const haloMesh = new THREE.Mesh(track(new THREE.TorusGeometry(1.66, 0.045, 10, 64)), haloMat);
    haloMesh.rotation.x = Math.PI / 2;
    haloMesh.rotation.z = Math.PI / 2;
    haloMesh.position.y = 0.012;
    rootGroup.add(haloMesh);

    rootGroup.add(modelGroup);

    if (handles.drawLaptopScreen) {
      handles.drawLaptopScreen(displayFillRef.current);
    }

    // Golden Deposit Burst Coins
    const coinGeo = track(new THREE.CylinderGeometry(0.11, 0.11, 0.032, 18));
    const coinMat = track(
      new THREE.MeshStandardMaterial({
        color: safeStyle === 'pastel' ? 0xe6a8a0 : 0xf4c95d,
        metalness: 0.88,
        roughness: 0.22,
      })
    );
    const coins: BurstCoin[] = Array.from({ length: 14 }, () => {
      const mesh = new THREE.Mesh(coinGeo, coinMat);
      mesh.visible = false;
      rootGroup.add(mesh);
      return {
        mesh,
        active: false,
        age: 0,
        delay: 0,
        x: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        spinX: 0,
        spinZ: 0,
      };
    });

    const spawnBurst = () => {
      for (let i = 0; i < coins.length; i += 1) {
        const c = coins[i];
        const angle = (i / coins.length) * Math.PI * 2 + Math.random() * 0.4;
        const speed = 0.55 + Math.random() * 0.9;
        c.active = true;
        c.age = 0;
        c.delay = i * 0.03;
        c.x = Math.cos(angle) * 0.18;
        c.z = Math.sin(angle) * 0.18;
        c.vx = Math.cos(angle) * speed;
        c.vy = 2.6 + Math.random() * 1.4;
        c.vz = Math.sin(angle) * speed;
        c.spinX = 4 + Math.random() * 6;
        c.spinZ = 3 + Math.random() * 5;
        c.mesh.position.set(c.x, 2.3, c.z);
        c.mesh.visible = false;
      }
    };

    // Drag-to-rotate controls
    let isDragging = false;
    let lastX = 0;
    let spinOffsetY = 0;
    let spinVelocity = 0;
    let bounce = 0;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      lastX = e.clientX;
      spinVelocity = 0;
      renderer.domElement.setPointerCapture?.(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      spinOffsetY += dx * 0.011;
      spinVelocity = dx * 0.008;
    };
    const onPointerUp = () => {
      isDragging = false;
    };

    renderer.domElement.style.touchAction = 'pan-y';
    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(120, container.clientWidth);
      const h = Math.max(150, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let lastScreenPct = -1;
    const _rgbColor = new THREE.Color();

    const afterDraw = (cb: () => void) => {
      if (disposed) return;
      if (!isSoftwareGl) {
        rafId = requestAnimationFrame(cb);
        return;
      }
      const gl2 = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl2.fenceSync === 'function') {
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl2.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl2.deleteSync(sync);
            return;
          }
          if (!sync) {
            timerId = window.setTimeout(cb, 80);
            return;
          }
          const st = gl2.getSyncParameter(sync, gl2.SYNC_STATUS);
          if (st === gl2.SIGNALED || st === gl2.WAIT_FAILED) {
            gl2.deleteSync(sync);
            timerId = window.setTimeout(cb, 80);
          } else {
            timerId = window.setTimeout(poll, 16);
          }
        };
        timerId = window.setTimeout(poll, 16);
      } else {
        timerId = window.setTimeout(cb, 90);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      if (pulseQueueRef.current) {
        if (pulseQueueRef.current.fromZero) displayFillRef.current = 0;
        pulseQueueRef.current = null;
        bounce = 1;
        spawnBurst();
      }

      displayFillRef.current += (targetFillRef.current - displayFillRef.current) * Math.min(1, dt * 3.8);
      const fill = displayFillRef.current;

      // Progressive glow & build animation
      for (const gm of handles.glowMaterials) {
        gm.emissiveIntensity = 0.14 + fill * 1.15;
      }
      for (const part of handles.buildParts) {
        const t = Math.max(0, Math.min(1, (fill - part.startFill) / Math.max(0.05, part.endFill - part.startFill)));
        const eased = 1 - Math.pow(1 - t, 3);
        const s = 0.94 + eased * 0.06;
        part.obj.scale.set(s, s, s);
        part.obj.position.y = part.baseY + (1 - eased) * 0.02;
      }

      // Dynamic RGB neon strip wave for Cyber RGB gaming laptop
      if (handles.rgbMaterials.length > 0) {
        _rgbColor.setHSL((elapsed * 0.18) % 1, 0.88, 0.58);
        for (const m of handles.rgbMaterials) {
          m.color.copy(_rgbColor);
          m.emissive.copy(_rgbColor);
        }
      }

      // Cozy drifting chimney smoke puffs on cottage & A-frame cabin
      for (const puff of handles.smokePuffs) {
        const p = (elapsed * 0.32 + puff.phase) % 1;
        puff.mesh.position.set(
          puff.baseX + Math.sin(elapsed * 1.4 + puff.phase * 6) * 0.06,
          puff.baseY + p * 0.72,
          puff.baseZ
        );
        const sc = 0.55 + p * 0.95;
        puff.mesh.scale.setScalar(sc);
      }

      // Halo progress ring
      haloMat.opacity = 0.25 + fill * 0.7;
      const hs = 0.96 + Math.sin(elapsed * 2.2) * 0.015 * Math.max(0.3, fill);
      haloMesh.scale.set(hs, hs, 1);

      if (handles.orbitPlane) handles.orbitPlane.rotation.z += dt * (0.65 + fill * 0.95);
      if (handles.cloudRing) handles.cloudRing.rotation.y += dt * 0.28;
      if (handles.balloonGroup) {
        handles.balloonGroup.position.y = 1.72 + Math.sin(elapsed * 1.6) * 0.09;
      }
      if (handles.vaultDial) handles.vaultDial.rotation.z = elapsed * 0.22 + bounce * 2.6;
      if (handles.diamondMesh) handles.diamondMesh.rotation.y = elapsed * 0.8;
      if (handles.twinRingsGroup) handles.twinRingsGroup.rotation.y = Math.sin(elapsed * 0.9) * 0.3;

      if (handles.drawLaptopScreen) {
        const pct = Math.round(fill * 100);
        if (pct !== lastScreenPct) {
          lastScreenPct = pct;
          handles.drawLaptopScreen(fill);
        }
      }

      // Update burst coins
      for (const c of coins) {
        if (!c.active) continue;
        c.age += dt;
        if (c.age < c.delay) continue;
        const t = c.age - c.delay;
        c.mesh.visible = true;
        c.vy -= 7.8 * dt;
        c.mesh.position.x += c.vx * dt;
        c.mesh.position.y += c.vy * dt;
        c.mesh.position.z += c.vz * dt;
        c.mesh.rotation.x += c.spinX * dt;
        c.mesh.rotation.z += c.spinZ * dt;
        if (c.mesh.position.y < 0.06 || t > 1.7) {
          c.active = false;
          c.mesh.visible = false;
        }
      }

      // Turntable spin & elastic deposit bounce
      if (!isDragging) {
        spinOffsetY += spinVelocity;
        spinVelocity *= 0.92;
      }
      bounce = Math.max(0, bounce - dt * 2.4);
      const bump = Math.sin(bounce * Math.PI * 2.2) * bounce * 0.08;
      rootGroup.rotation.y = spinOffsetY + Math.sin(elapsed * 0.55) * 0.22;
      rootGroup.position.y = Math.sin(elapsed * 1.4) * 0.03 + Math.abs(bump) * 0.3;
      modelGroup.scale.set(1 + bump, 1 - bump * 0.7, 1 + bump);

      renderer.render(scene, camera);
      afterDraw(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      envTarget.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, [visualType, safeStyle, region, isDark, size]);

  const pct = Math.round(clampedFill * 100);
  const meta = getGoalVisualMeta(visualType);
  const styleMeta = getGoalStyleMeta(visualType, safeStyle);

  if (webglFailed) {
    return (
      <div
        data-swipe-ignore="true"
        role="img"
        aria-label={`${label} ${styleMeta.label} ${meta.label} ${pct}% full`}
        className={`flex flex-col items-center justify-center gap-2 ${className}`}
      >
        <div
          className="w-24 h-24 rounded-2xl flex items-center justify-center border"
          style={{
            backgroundColor: `${styleMeta.swatchPrimary}28`,
            borderColor: `${styleMeta.swatchAccent}88`,
            color: styleMeta.swatchAccent,
          }}
        >
          <GoalVisualIcon type={visualType} className="w-12 h-12" />
        </div>
        <span className="text-sm font-mono-num font-bold text-slate-700 dark:text-slate-200">
          {pct}%
        </span>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      data-swipe-ignore="true"
      role="img"
      aria-label={`${label} 3D ${styleMeta.label} ${meta.label}, ${pct}% full`}
      className={`select-none cursor-grab active:cursor-grabbing ${className}`}
      style={{ touchAction: 'pan-y' }}
    />
  );
};
