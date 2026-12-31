import * as THREE from 'three';
import type { GoalVisualStyle, GoalVisualType } from '../../types';

export interface BuildPartRef {
  obj: THREE.Object3D;
  startFill: number;
  endFill: number;
  baseY: number;
}

export interface SmokePuffRef {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
}

export interface GoalSceneHandles {
  glowMaterials: THREE.MeshStandardMaterial[];
  rgbMaterials: THREE.MeshStandardMaterial[];
  buildParts: BuildPartRef[];
  smokePuffs: SmokePuffRef[];
  orbitPlane: THREE.Group | null;
  balloonGroup: THREE.Group | null;
  cloudRing: THREE.Group | null;
  vaultDial: THREE.Group | null;
  diamondMesh: THREE.Mesh | null;
  twinRingsGroup: THREE.Group | null;
  haloColor: number;
  plinthColor: number;
  plinthRimColor: number;
  drawLaptopScreen?: (ratio: number) => void;
}

export interface GoalSceneBuildParams {
  visualType: Exclude<GoalVisualType, 'jar'>;
  visualStyle: GoalVisualStyle;
  region: 'PH' | 'TW';
  isDark: boolean;
  modelGroup: THREE.Group;
  maxAnisotropy: number;
  track: <T extends { dispose: () => void }>(item: T) => T;
}

export function createContactShadowTexture(isDark: boolean): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 16, size / 2, size / 2, size / 2);
    g.addColorStop(0, isDark ? 'rgba(0,0,0,0.68)' : 'rgba(15,23,42,0.34)');
    g.addColorStop(0.56, isDark ? 'rgba(0,0,0,0.30)' : 'rgba(15,23,42,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getPlinthPalette(
  visualStyle: GoalVisualStyle,
  region: 'PH' | 'TW',
  isDark: boolean
): { plinthColor: number; plinthRimColor: number; haloColor: number } {
  if (visualStyle === 'modern') {
    return {
      plinthColor: isDark ? 0x0f172a : 0x334155,
      plinthRimColor: 0x94a3b8,
      haloColor: 0x38bdf8,
    };
  }
  if (visualStyle === 'luxe') {
    return {
      plinthColor: 0x1c1917,
      plinthRimColor: 0xf59e0b,
      haloColor: 0xfbbf24,
    };
  }
  if (visualStyle === 'pastel') {
    return {
      plinthColor: isDark ? 0x3b3536 : 0xf5ebe0,
      plinthRimColor: 0xe6a8a0,
      haloColor: 0xf4a29e,
    };
  }
  return {
    plinthColor: isDark ? 0x1e293b : 0xe2e8f0,
    plinthRimColor: 0xf4c95d,
    haloColor: region === 'PH' ? 0x34d399 : 0x38bdf8,
  };
}

function createLaptopScreenDrawer(
  ctx: CanvasRenderingContext2D | null,
  texture: THREE.CanvasTexture | null,
  style: GoalVisualStyle,
  region: 'PH' | 'TW',
  titleText = 'GOAL PROGRESS'
) {
  return (ratio: number) => {
    if (!ctx || !texture) return;
    const pct = Math.round(ratio * 100);
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    const grad = ctx.createLinearGradient(0, 0, w, h);
    if (style === 'modern') {
      grad.addColorStop(0, '#09090b');
      grad.addColorStop(0.55, '#1e1b4b');
      grad.addColorStop(1, '#4a044e');
    } else if (style === 'luxe') {
      grad.addColorStop(0, '#1c1917');
      grad.addColorStop(1, '#451a03');
    } else if (style === 'pastel') {
      grad.addColorStop(0, '#f5f3ff');
      grad.addColorStop(1, '#fce7f3');
    } else {
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(1, region === 'PH' ? '#064e3b' : '#0c4a6e');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    if (style === 'luxe') {
      // Subtle creator bar chart silhouette behind percentage
      ctx.fillStyle = 'rgba(251,191,36,0.18)';
      const bars = [0.35, 0.55, 0.42, 0.72, 0.62, 0.88, 0.76];
      bars.forEach((b, i) => {
        const bh = Math.round(b * 68);
        ctx.fillRect(22 + i * 32, h - 22 - bh, 18, bh);
      });
    } else if (style === 'modern') {
      ctx.strokeStyle = 'rgba(34,211,238,0.16)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 24) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
    }

    const trackBg = style === 'pastel' ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.14)';
    ctx.fillStyle = trackBg;
    ctx.fillRect(28, 92, 200, 22);

    const barGrad = ctx.createLinearGradient(28, 0, 228, 0);
    if (style === 'modern') {
      barGrad.addColorStop(0, '#22d3ee');
      barGrad.addColorStop(1, '#e879f9');
    } else if (style === 'luxe') {
      barGrad.addColorStop(0, '#d97706');
      barGrad.addColorStop(1, '#fde68a');
    } else if (style === 'pastel') {
      barGrad.addColorStop(0, '#a78bfa');
      barGrad.addColorStop(1, '#f472b6');
    } else {
      barGrad.addColorStop(0, region === 'PH' ? '#10b981' : '#0284c7');
      barGrad.addColorStop(1, region === 'PH' ? '#6ee7b7' : '#7dd3fc');
    }
    ctx.fillStyle = barGrad;
    ctx.fillRect(28, 92, Math.max(4, Math.round(200 * ratio)), 22);

    ctx.fillStyle = style === 'pastel' ? '#1e293b' : '#f8fafc';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${pct}%`, 128, 72);

    ctx.fillStyle = style === 'pastel' ? 'rgba(30,41,59,0.68)' : 'rgba(248,250,252,0.74)';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(titleText, 128, 136);
    texture.needsUpdate = true;
  };
}

function addChimneySmoke(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  smokePuffs: SmokePuffRef[],
  track: GoalSceneBuildParams['track']
) {
  const mat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.95,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    })
  );
  const geo = track(new THREE.SphereGeometry(0.085, 10, 10));
  for (let i = 0; i < 3; i += 1) {
    const puff = new THREE.Mesh(geo, mat);
    puff.position.set(x, y + i * 0.22, z);
    parent.add(puff);
    smokePuffs.push({ mesh: puff, baseX: x, baseY: y, baseZ: z, phase: i / 3 });
  }
}

export function buildGoalScene(params: GoalSceneBuildParams): GoalSceneHandles {
  const { visualType, visualStyle, region, isDark, modelGroup, maxAnisotropy, track } = params;
  const plinth = getPlinthPalette(visualStyle, region, isDark);

  const handles: GoalSceneHandles = {
    glowMaterials: [],
    rgbMaterials: [],
    buildParts: [],
    smokePuffs: [],
    orbitPlane: null,
    balloonGroup: null,
    cloudRing: null,
    vaultDial: null,
    diamondMesh: null,
    twinRingsGroup: null,
    ...plinth,
  };

  const accentHex = region === 'PH' ? 0x10b981 : 0x0ea5e9;
  const brassMat = track(
    new THREE.MeshStandardMaterial({
      color: visualStyle === 'pastel' ? 0xe6a8a0 : visualStyle === 'modern' ? 0xcbd5e1 : 0xf4c95d,
      metalness: 0.88,
      roughness: 0.22,
    })
  );
  const makeGlowMat = (color: number, emissive: number, intensity = 0.2) => {
    const m = track(
      new THREE.MeshStandardMaterial({
        color,
        emissive: new THREE.Color(emissive),
        emissiveIntensity: intensity,
        roughness: 0.2,
        metalness: 0.12,
      })
    );
    handles.glowMaterials.push(m);
    return m;
  };

  // ==================== HOUSE (4 ARCHITECTURES) ====================
  if (visualType === 'house') {
    const lawnColor =
      visualStyle === 'luxe'
        ? 0x2f5e44
        : visualStyle === 'modern'
          ? 0x334155
          : visualStyle === 'pastel'
            ? 0x5c9b78
            : 0x3b8f5e;
    const lawnMat = track(new THREE.MeshStandardMaterial({ color: lawnColor, roughness: 0.86 }));
    const lawn = new THREE.Mesh(track(new THREE.CylinderGeometry(1.38, 1.42, 0.1, 36)), lawnMat);
    lawn.position.y = 0.05;
    modelGroup.add(lawn);

    if (visualStyle === 'modern') {
      // Architectural Modern House — Cantilevered White Parapet & Charcoal Cube, Real Cedar Louvers,
      // Mullioned Glass with Warm Interior Depth, Garage Wing, Rooftop Pergola & Glowing Infinity Pool
      const createConcreteTex = () => {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 256;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.fillStyle = isDark ? '#e6ebf0' : '#f4f6f8';
          ctx.fillRect(0, 0, 256, 256);
          ctx.strokeStyle = isDark ? 'rgba(100,116,139,0.16)' : 'rgba(100,116,139,0.14)';
          ctx.lineWidth = 2;
          for (let y = 0; y < 256; y += 64) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(256, y);
            ctx.stroke();
          }
          for (let x = 0; x < 256; x += 128) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, 256);
            ctx.stroke();
          }
          for (let i = 0; i < 600; i += 1) {
            const alpha = (i % 7) * 0.008;
            ctx.fillStyle = i % 2 === 0 ? `rgba(15,23,42,${alpha})` : `rgba(255,255,255,${alpha})`;
            ctx.fillRect((i * 53) % 256, (i * 97) % 256, 2, 2);
          }
        }
        const tex = track(new THREE.CanvasTexture(c));
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = Math.min(8, maxAnisotropy || 1);
        return tex;
      };

      const createCedarTex = () => {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 256;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#a96234';
          ctx.fillRect(0, 0, 256, 256);
          const plankCount = 12;
          const pw = 256 / plankCount;
          for (let i = 0; i < plankCount; i += 1) {
            const shade = i % 3 === 0 ? '#b97040' : i % 3 === 1 ? '#99572d' : '#a86437';
            ctx.fillStyle = shade;
            ctx.fillRect(i * pw, 0, pw - 2, 256);
            ctx.fillStyle = 'rgba(42,20,8,0.45)';
            ctx.fillRect((i + 1) * pw - 2, 0, 2, 256);
          }
        }
        const tex = track(new THREE.CanvasTexture(c));
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = Math.min(8, maxAnisotropy || 1);
        return tex;
      };

      const createPoolTex = () => {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 128;
        const ctx = c.getContext('2d');
        if (ctx) {
          const g = ctx.createLinearGradient(0, 0, 256, 128);
          g.addColorStop(0, '#0ea5e9');
          g.addColorStop(0.5, '#38bdf8');
          g.addColorStop(1, '#22d3ee');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 256, 128);
          ctx.strokeStyle = 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 1.5;
          for (let x = 0; x < 256; x += 24) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, 128);
            ctx.stroke();
          }
          for (let y = 0; y < 128; y += 24) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(256, y);
            ctx.stroke();
          }
          // Bright water caustic ribbons
          ctx.strokeStyle = 'rgba(224,242,254,0.45)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(8, 34);
          ctx.bezierCurveTo(64, 18, 128, 52, 248, 28);
          ctx.moveTo(12, 86);
          ctx.bezierCurveTo(96, 108, 172, 64, 244, 92);
          ctx.stroke();
        }
        const tex = track(new THREE.CanvasTexture(c));
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(8, maxAnisotropy || 1);
        return tex;
      };

      const concreteTex = createConcreteTex();
      const cedarTex = createCedarTex();
      const poolTex = createPoolTex();

      const stuccoMat = track(
        new THREE.MeshStandardMaterial({
          map: concreteTex,
          color: 0xffffff,
          roughness: 0.72,
          metalness: 0.04,
        })
      );
      const charcoalMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          roughness: 0.48,
          metalness: 0.34,
        })
      );
      const frameMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          roughness: 0.34,
          metalness: 0.68,
        })
      );
      const cedarMat = track(
        new THREE.MeshStandardMaterial({
          map: cedarTex,
          color: 0xffffff,
          roughness: 0.76,
          metalness: 0.04,
        })
      );
      const deckStoneMat = track(
        new THREE.MeshStandardMaterial({
          color: isDark ? 0xd6d3d1 : 0xe5e0d8,
          roughness: 0.84,
          metalness: 0.02,
        })
      );
      const warmInteriorMat = makeGlowMat(0xfef3c7, 0xf59e0b, 0.34);
      const softLightMat = makeGlowMat(0xfffbeb, 0xfbbf24, 0.55);
      const glassPaneMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0xbae6fd,
          metalness: 0.12,
          roughness: 0.06,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
        })
      );
      const poolWaterMat = track(
        new THREE.MeshPhysicalMaterial({
          map: poolTex,
          color: 0xffffff,
          emissive: new THREE.Color(0x0284c7),
          emissiveIntensity: 0.28,
          roughness: 0.1,
          metalness: 0.1,
          clearcoat: 1.0,
        })
      );
      handles.glowMaterials.push(poolWaterMat);

      // Helper for crisp mullioned floor-to-ceiling windows with glowing interior backing
      const addModernWindow = (
        parent: THREE.Object3D,
        w: number,
        h: number,
        x: number,
        y: number,
        z: number,
        rotY = 0,
        mullionCols = 2
      ) => {
        const wg = new THREE.Group();
        wg.position.set(x, y, z);
        wg.rotation.y = rotY;
        const backing = new THREE.Mesh(track(new THREE.BoxGeometry(w - 0.04, h - 0.04, 0.02)), warmInteriorMat);
        backing.position.z = -0.022;
        wg.add(backing);

        const glass = new THREE.Mesh(track(new THREE.PlaneGeometry(w - 0.03, h - 0.03)), glassPaneMat);
        glass.position.z = 0.008;
        glass.renderOrder = 2;
        wg.add(glass);

        // Perimeter frame bars
        const topBar = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.02, 0.032, 0.045)), frameMat);
        topBar.position.y = h / 2;
        const botBar = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.02, 0.032, 0.045)), frameMat);
        botBar.position.y = -h / 2;
        wg.add(topBar, botBar);

        for (let i = 0; i <= mullionCols; i += 1) {
          const mx = -w / 2 + (w * i) / mullionCols;
          const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, h + 0.02, 0.042)), frameMat);
          bar.position.x = mx;
          wg.add(bar);
        }
        parent.add(wg);
      };

      // Lush manicured modern courtyard lawn + crisp concrete curb border
      lawnMat.color.setHex(0x4a7856);
      const curb = new THREE.Mesh(
        track(new THREE.TorusGeometry(1.4, 0.032, 10, 48)),
        deckStoneMat
      );
      curb.rotation.x = Math.PI / 2;
      curb.position.y = 0.095;
      modelGroup.add(curb);

      // Architectural travertine terrace deck beneath the villa & pool (fits cleanly inside r=1.38 curb)
      const patio = new THREE.Mesh(track(new THREE.BoxGeometry(1.94, 0.045, 1.56)), deckStoneMat);
      patio.position.set(0.02, 0.115, 0.08);
      modelGroup.add(patio);

      // Floating concrete stepping stones leading cleanly to front pivot door
      for (let i = 0; i < 3; i += 1) {
        const stone = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.028, 0.13)), stuccoMat);
        stone.position.set(0.24, 0.122, 0.78 + i * 0.18);
        modelGroup.add(stone);
      }

      // Recessed glowing infinity pool on the front-left courtyard
      const poolCoping = new THREE.Mesh(track(new THREE.BoxGeometry(0.94, 0.055, 0.42)), stuccoMat);
      poolCoping.position.set(-0.34, 0.135, 0.7);
      modelGroup.add(poolCoping);
      const poolWater = new THREE.Mesh(track(new THREE.BoxGeometry(0.82, 0.035, 0.31)), poolWaterMat);
      poolWater.position.set(-0.34, 0.15, 0.7);
      modelGroup.add(poolWater);
      // Tiny teak sun lounger beside pool
      const lounger = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 0.045, 0.11)), cedarMat);
      lounger.position.set(-0.78, 0.175, 0.44);
      modelGroup.add(lounger);
      const cushion = new THREE.Mesh(track(new THREE.BoxGeometry(0.23, 0.022, 0.095)), stuccoMat);
      cushion.position.set(-0.78, 0.205, 0.44);
      modelGroup.add(cushion);

      // ---- Ground Floor Assembly (living pavilion + cedar entry + garage wing) ----
      const groundGroup = new THREE.Group();
      groundGroup.position.set(0, 0.135, 0);

      // Main white stucco living block
      const livingBox = new THREE.Mesh(track(new THREE.BoxGeometry(1.24, 0.68, 0.98)), stuccoMat);
      livingBox.position.set(-0.32, 0.34, -0.14);
      groundGroup.add(livingBox);

      // Front floor-to-ceiling living room glazing with slim black mullions
      addModernWindow(groundGroup, 0.96, 0.54, -0.44, 0.32, 0.355, 0, 3);
      // Left side corner glass
      addModernWindow(groundGroup, 0.64, 0.54, -0.945, 0.32, -0.02, -Math.PI / 2, 2);
      // Rear sliding patio glass wall
      addModernWindow(groundGroup, 0.9, 0.52, -0.34, 0.31, -0.635, Math.PI, 3);

      // Warm vertical cedar entry alcove + oversized pivot front door
      const entryWall = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.68, 0.86)), cedarMat);
      entryWall.position.set(0.26, 0.34, -0.14);
      groundGroup.add(entryWall);
      const pivotDoor = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.54, 0.04)), frameMat);
      pivotDoor.position.set(0.26, 0.27, 0.295);
      groundGroup.add(pivotDoor);
      const doorHandle = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.22, 0.024)), brassMat);
      doorHandle.position.set(0.33, 0.29, 0.32);
      groundGroup.add(doorHandle);
      // Recessed warm porch canopy strip light
      const entryLight = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.016, 0.05)), softLightMat);
      entryLight.position.set(0.26, 0.625, 0.33);
      groundGroup.add(entryLight);

      // Right-side contemporary garage wing with horizontal slatted door
      const garageBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.6, 0.92)), charcoalMat);
      garageBox.position.set(0.76, 0.3, -0.04);
      groundGroup.add(garageBox);
      const garageDoor = new THREE.Mesh(track(new THREE.BoxGeometry(0.52, 0.44, 0.04)), cedarMat);
      garageDoor.position.set(0.76, 0.22, 0.425);
      groundGroup.add(garageDoor);
      const garageHeaderTrim = new THREE.Mesh(track(new THREE.BoxGeometry(0.72, 0.06, 1.0)), stuccoMat);
      garageHeaderTrim.position.set(0.76, 0.615, -0.01);
      groundGroup.add(garageHeaderTrim);
      // Rear garage wall accent light sconce
      const rearSconce = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.05, 0.04)), softLightMat);
      rearSconce.position.set(0.76, 0.42, -0.51);
      groundGroup.add(rearSconce);

      // Subtle garden bollard lamps flanking walkway & pool
      for (const [bx, bz] of [[0.48, 0.78], [0.0, 0.86], [0.92, 0.62]]) {
        const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.16, 0.04)), frameMat);
        post.position.set(bx, 0.08, bz);
        const cap = new THREE.Mesh(track(new THREE.BoxGeometry(0.048, 0.04, 0.048)), softLightMat);
        cap.position.set(bx, 0.16, bz);
        groundGroup.add(post, cap);
      }

      modelGroup.add(groundGroup);
      handles.buildParts.push({ obj: groundGroup, startFill: 0, endFill: 0.34, baseY: 0.135 });

      // ---- Upper Cantilevered Floor Assembly ----
      const upperGroup = new THREE.Group();
      upperGroup.position.set(0, 0.82, 0);

      // Structural terrace floor slab resting flush on top of ground living room
      const terraceDeck = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.045, 0.98)), deckStoneMat);
      terraceDeck.position.set(-0.73, 0.018, -0.14);
      upperGroup.add(terraceDeck);

      // Underside warm cedar soffit beneath the cantilevered overhang + 2 recessed downlights
      const soffit = new THREE.Mesh(track(new THREE.BoxGeometry(1.58, 0.04, 1.08)), cedarMat);
      soffit.position.set(0.2, 0.01, -0.04);
      upperGroup.add(soffit);
      for (const lx of [-0.34, 0.72]) {
        const downlight = new THREE.Mesh(track(new THREE.CylinderGeometry(0.042, 0.042, 0.018, 12)), softLightMat);
        downlight.position.set(lx, -0.01, 0.36);
        upperGroup.add(downlight);
      }

      // Main dark charcoal upper volume
      const upperVolume = new THREE.Mesh(track(new THREE.BoxGeometry(1.48, 0.58, 0.98)), charcoalMat);
      upperVolume.position.set(0.2, 0.32, -0.04);
      upperGroup.add(upperVolume);

      // Signature modern white architectural wrap-around C-frame parapet
      const roofSlab = new THREE.Mesh(track(new THREE.BoxGeometry(1.76, 0.085, 1.18)), stuccoMat);
      roofSlab.position.set(0.2, 0.645, -0.02);
      upperGroup.add(roofSlab);
      // Rear-right vertical accent fin (leaves the corner window unobstructed!)
      const rightWingFin = new THREE.Mesh(track(new THREE.BoxGeometry(0.085, 0.66, 0.44)), stuccoMat);
      rightWingFin.position.set(1.0, 0.33, -0.39);
      upperGroup.add(rightWingFin);
      const leftCantileverBeam = new THREE.Mesh(track(new THREE.BoxGeometry(0.075, 0.64, 1.12)), stuccoMat);
      leftCantileverBeam.position.set(-0.56, 0.33, -0.02);
      upperGroup.add(leftCantileverBeam);
      const lowerEdgeSlab = new THREE.Mesh(track(new THREE.BoxGeometry(1.72, 0.055, 1.12)), stuccoMat);
      lowerEdgeSlab.position.set(0.2, 0.03, -0.02);
      upperGroup.add(lowerEdgeSlab);

      // Panoramic corner master-suite window (front + right side unobstructed!)
      addModernWindow(upperGroup, 0.94, 0.42, 0.42, 0.32, 0.455, 0, 3);
      addModernWindow(upperGroup, 0.62, 0.42, 0.945, 0.32, 0.14, Math.PI / 2, 2);
      // Rear panoramic ribbon window so rotating 360° looks finished
      addModernWindow(upperGroup, 1.18, 0.36, 0.2, 0.33, -0.535, Math.PI, 4);

      // Real 3D vertical cedar louver fins on upper front-left facade
      for (let i = 0; i < 6; i += 1) {
        const fin = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.56, 0.085)), cedarMat);
        fin.position.set(-0.46 + i * 0.068, 0.32, 0.47);
        upperGroup.add(fin);
      }

      // Rooftop glass balcony rail seated squarely on terraceDeck above the living room
      const terraceRail = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.17, 0.024)), glassPaneMat);
      terraceRail.position.set(-0.74, 0.125, 0.32);
      terraceRail.renderOrder = 3;
      const terraceRailSide = new THREE.Mesh(track(new THREE.BoxGeometry(0.024, 0.17, 0.86)), glassPaneMat);
      terraceRailSide.position.set(-0.92, 0.125, -0.1);
      terraceRailSide.renderOrder = 3;
      const railCapF = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.022, 0.034)), frameMat);
      railCapF.position.set(-0.74, 0.215, 0.32);
      const railCapS = new THREE.Mesh(track(new THREE.BoxGeometry(0.034, 0.022, 0.88)), frameMat);
      railCapS.position.set(-0.92, 0.215, -0.1);
      upperGroup.add(terraceRail, terraceRailSide, railCapF, railCapS);

      // Rooftop cedar pergola grounded on terraceDeck and anchored into the C-frame beam
      const pergolaPost1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.56, 0.05)), frameMat);
      pergolaPost1.position.set(-0.9, 0.31, 0.24);
      const pergolaPost2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.56, 0.05)), frameMat);
      pergolaPost2.position.set(-0.9, 0.31, -0.44);
      const pergolaBeam = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.06, 0.78)), frameMat);
      pergolaBeam.position.set(-0.9, 0.61, -0.1);
      upperGroup.add(pergolaPost1, pergolaPost2, pergolaBeam);
      for (let i = 0; i < 5; i += 1) {
        const rafter = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.04, 0.038)), cedarMat);
        rafter.position.set(-0.74, 0.642, -0.38 + i * 0.14);
        upperGroup.add(rafter);
      }

      // Low-profile glowing rooftop skylight
      const skylightFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 0.045, 0.42)), frameMat);
      skylightFrame.position.set(0.28, 0.7, -0.08);
      const skylightGlow = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.048, 0.34)), makeGlowMat(0xbae6fd, 0x38bdf8, 0.25));
      skylightGlow.position.set(0.28, 0.706, -0.08);
      upperGroup.add(skylightFrame, skylightGlow);

      // Rooftop minimalist planter greenery
      const shrubMat = track(new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.86 }));
      const roofPlanter = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.08, 0.22)), frameMat);
      roofPlanter.position.set(0.76, 0.72, 0.32);
      const roofHedge = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.09, 0.16)), shrubMat);
      roofHedge.position.set(0.76, 0.79, 0.32);
      upperGroup.add(roofPlanter, roofHedge);

      modelGroup.add(upperGroup);
      handles.buildParts.push({ obj: upperGroup, startFill: 0.32, endFill: 0.88, baseY: 0.82 });

      // Sculpted architectural olive/ornamental trees framing the modern courtyard
      const treeTrunkMat = track(new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.88 }));
      const foliageMat = track(new THREE.MeshStandardMaterial({ color: 0x3a7d5c, roughness: 0.82 }));
      const foliageLightMat = track(new THREE.MeshStandardMaterial({ color: 0x529b72, roughness: 0.84 }));
      const addModernTree = (tx: number, tz: number, sc: number) => {
        const tg = new THREE.Group();
        tg.position.set(tx, 0.1, tz);
        tg.scale.setScalar(sc);
        const trunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.048, 0.42, 8)), treeTrunkMat);
        trunk.position.y = 0.21;
        tg.add(trunk);
        const c1 = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.18, 1)), foliageMat);
        c1.position.set(0, 0.48, 0);
        const c2 = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.13, 1)), foliageLightMat);
        c2.position.set(0.11, 0.42, 0.06);
        const c3 = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.11, 1)), foliageMat);
        c3.position.set(-0.09, 0.44, -0.05);
        tg.add(c1, c2, c3);
        modelGroup.add(tg);
      };
      addModernTree(-1.08, 0.62, 1.0);
      addModernTree(1.06, -0.58, 0.88);
    } else if (visualStyle === 'luxe') {
      // Grand Limestone Manor with Columns, Portico, Brass Lanterns & Cypress Trees
      const stoneMat = track(new THREE.MeshStandardMaterial({ color: 0xe7dfd0, roughness: 0.72 }));
      const slateMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.48, metalness: 0.25 }));
      const doorMat = track(new THREE.MeshStandardMaterial({ color: 0x2c1a12, roughness: 0.42 }));

      const steps = new THREE.Mesh(track(new THREE.BoxGeometry(1.92, 0.14, 1.38)), stoneMat);
      steps.position.y = 0.17;
      modelGroup.add(steps);

      const mainBody = new THREE.Mesh(track(new THREE.BoxGeometry(1.66, 0.94, 1.04)), stoneMat);
      mainBody.position.y = 0.71;
      modelGroup.add(mainBody);
      handles.buildParts.push({ obj: mainBody, startFill: 0, endFill: 0.42, baseY: 0.71 });

      // Double doors + portico pediment + 4 classical columns
      const door = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.58, 0.05)), doorMat);
      door.position.set(0, 0.53, 0.53);
      modelGroup.add(door);
      for (const cx of [-0.46, -0.22, 0.22, 0.46]) {
        const col = new THREE.Mesh(track(new THREE.CylinderGeometry(0.052, 0.06, 0.72, 16)), stoneMat);
        col.position.set(cx, 0.6, 0.7);
        modelGroup.add(col);
      }
      const pediment = new THREE.Mesh(track(new THREE.BoxGeometry(1.12, 0.1, 0.4)), stoneMat);
      pediment.position.set(0, 1.0, 0.64);
      modelGroup.add(pediment);

      // Brass lanterns beside double door
      const lanternGlow = makeGlowMat(0xfef08a, 0xf59e0b, 0.5);
      for (const lx of [-0.32, 0.32]) {
        const lantern = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 12, 12)), lanternGlow);
        lantern.position.set(lx, 0.72, 0.58);
        modelGroup.add(lantern);
      }

      // Symmetrical windows
      for (const [wx, wy, wz] of [[-0.58, 0.82, 0.53], [0.58, 0.82, 0.53], [-0.58, 0.46, 0.53], [0.58, 0.46, 0.53]]) {
        const win = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.26, 0.03)), makeGlowMat(0xfde68a, 0xd97706, 0.25));
        win.position.set(wx, wy, wz);
        modelGroup.add(win);
      }

      // Mansard luxury slate roof with brass crest rail
      const roofGroup = new THREE.Group();
      const mansard = new THREE.Mesh(track(new THREE.CylinderGeometry(0.68, 1.18, 0.56, 4)), slateMat);
      mansard.rotation.y = Math.PI / 4;
      mansard.scale.set(1.18, 1, 0.8);
      roofGroup.add(mansard);
      const crest = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 0.06, 0.06)), brassMat);
      crest.position.y = 0.3;
      roofGroup.add(crest);
      roofGroup.position.y = 1.46;
      modelGroup.add(roofGroup);
      handles.buildParts.push({ obj: roofGroup, startFill: 0.35, endFill: 0.9, baseY: 1.46 });

      // Twin manicured cypress trees
      const cypressMat = track(new THREE.MeshStandardMaterial({ color: 0x1e4d3b, roughness: 0.85 }));
      for (const tx of [-1.02, 1.02]) {
        const tree = new THREE.Mesh(track(new THREE.ConeGeometry(0.18, 0.86, 12)), cypressMat);
        tree.position.set(tx, 0.54, 0.52);
        modelGroup.add(tree);
      }
    } else if (visualStyle === 'pastel') {
      // Cozy Nordic A-Frame Dream Cabin with Front Deck, Pine Trees & Glowing Loft
      const timberMat = track(new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.78 }));
      const deckMat = track(new THREE.MeshStandardMaterial({ color: 0xd6b48e, roughness: 0.84 }));
      const roofMat = track(new THREE.MeshStandardMaterial({ color: 0x3f4e63, roughness: 0.58 }));
      const wallCreamMat = track(new THREE.MeshStandardMaterial({ color: 0xfff7ed, roughness: 0.82 }));

      // Front wooden porch deck
      const deck = new THREE.Mesh(track(new THREE.BoxGeometry(1.48, 0.12, 1.62)), deckMat);
      deck.position.set(0, 0.16, 0.1);
      modelGroup.add(deck);

      // A-frame triangular prism roof/body
      const prismShape = new THREE.Shape();
      prismShape.moveTo(-0.86, 0);
      prismShape.lineTo(0.86, 0);
      prismShape.lineTo(0, 1.48);
      prismShape.closePath();

      const innerGeo = track(new THREE.ExtrudeGeometry(prismShape, { depth: 1.06, bevelEnabled: false }));
      innerGeo.center();
      const cabinBody = new THREE.Mesh(innerGeo, wallCreamMat);
      cabinBody.position.set(0, 0.94, -0.04);
      modelGroup.add(cabinBody);
      handles.buildParts.push({ obj: cabinBody, startFill: 0.05, endFill: 0.55, baseY: 0.94 });

      // Thick pitched A-frame overhang panels
      const roofGroup = new THREE.Group();
      const panelGeo = track(new THREE.BoxGeometry(1.88, 0.1, 1.38));
      const leftPanel = new THREE.Mesh(panelGeo, roofMat);
      leftPanel.rotation.z = 1.045;
      leftPanel.position.set(-0.46, 0.78, -0.02);
      const rightPanel = new THREE.Mesh(panelGeo, roofMat);
      rightPanel.rotation.z = -1.045;
      rightPanel.position.set(0.46, 0.78, -0.02);
      const ridge = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 1.42, 12)), timberMat);
      ridge.rotation.x = Math.PI / 2;
      ridge.position.set(0, 1.56, -0.02);
      roofGroup.add(leftPanel, rightPanel, ridge);
      roofGroup.position.y = 0.18;
      modelGroup.add(roofGroup);
      handles.buildParts.push({ obj: roofGroup, startFill: 0.35, endFill: 0.9, baseY: 0.18 });

      // Warm cozy glass gable window + timber door
      const loftGlow = makeGlowMat(0xfde68a, 0xf472b6, 0.32);
      const loftWin = new THREE.Mesh(track(new THREE.ConeGeometry(0.32, 0.48, 3)), loftGlow);
      loftWin.scale.set(1, 1, 0.16);
      loftWin.position.set(0, 1.15, 0.51);
      modelGroup.add(loftWin);

      const door = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.5, 0.05)), timberMat);
      door.position.set(0, 0.47, 0.51);
      modelGroup.add(door);

      // Tiny cherry-blossom & pine accents
      const pinkTreeMat = track(new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.85 }));
      const pineMat = track(new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.85 }));
      const trunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.05, 0.3, 8)), timberMat);
      trunk.position.set(-0.96, 0.25, 0.58);
      const blossom = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.24, 1)), pinkTreeMat);
      blossom.position.set(-0.96, 0.48, 0.58);
      modelGroup.add(trunk, blossom);
      const pine = new THREE.Mesh(track(new THREE.ConeGeometry(0.22, 0.64, 8)), pineMat);
      pine.position.set(0.96, 0.42, 0.42);
      modelGroup.add(pine);

      // Chimney & soft rising smoke puffs
      const chimney = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.4, 0.18)), track(new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.85 })));
      chimney.position.set(0.42, 1.38, -0.35);
      modelGroup.add(chimney);
      addChimneySmoke(modelGroup, 0.42, 1.66, -0.35, handles.smokePuffs, track);
    } else {
      // Classic Cottage
      const pathMat = track(new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.88 }));
      const path = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.04, 0.56)), pathMat);
      path.position.set(0, 0.11, 0.96);
      modelGroup.add(path);

      const baseMat = track(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.72 }));
      const foundation = new THREE.Mesh(track(new THREE.BoxGeometry(1.56, 0.16, 1.32)), baseMat);
      foundation.position.y = 0.18;
      modelGroup.add(foundation);
      handles.buildParts.push({ obj: foundation, startFill: 0, endFill: 0.12, baseY: 0.18 });

      const wallMat = track(new THREE.MeshStandardMaterial({ color: isDark ? 0xf5efe2 : 0xfffaf0, roughness: 0.78 }));
      const walls = new THREE.Mesh(track(new THREE.BoxGeometry(1.38, 0.96, 1.12)), wallMat);
      walls.position.y = 0.74;
      modelGroup.add(walls);
      handles.buildParts.push({ obj: walls, startFill: 0.05, endFill: 0.45, baseY: 0.74 });

      const doorMat = track(new THREE.MeshStandardMaterial({ color: 0x8b4a2b, roughness: 0.6 }));
      const door = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.54, 0.05)), doorMat);
      door.position.set(0, 0.53, 0.57);
      modelGroup.add(door);
      const knob = new THREE.Mesh(track(new THREE.SphereGeometry(0.032, 12, 12)), brassMat);
      knob.position.set(0.1, 0.52, 0.61);
      modelGroup.add(knob);

      const winPositions: Array<[number, number, number, number, number, number]> = [
        [-0.42, 0.78, 0.568, 0.28, 0.28, 0.03],
        [0.42, 0.78, 0.568, 0.28, 0.28, 0.03],
        [-0.698, 0.78, 0, 0.03, 0.28, 0.34],
        [0.698, 0.78, 0, 0.03, 0.28, 0.34],
        [0, 0.78, -0.568, 0.52, 0.28, 0.03],
      ];
      for (const [x, y, z, w, h, d] of winPositions) {
        const win = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), makeGlowMat(0xfde68a, 0xf59e0b, 0.16));
        win.position.set(x, y, z);
        modelGroup.add(win);
      }

      const roofGroup = new THREE.Group();
      const roofMat = track(new THREE.MeshStandardMaterial({ color: region === 'PH' ? 0xb84733 : 0x365574, roughness: 0.58 }));
      const roofMesh = new THREE.Mesh(track(new THREE.ConeGeometry(1.18, 0.78, 4)), roofMat);
      roofMesh.rotation.y = Math.PI / 4;
      roofMesh.scale.set(1.06, 1, 0.9);
      roofGroup.add(roofMesh);
      const chimney = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.44, 0.2)), track(new THREE.MeshStandardMaterial({ color: 0x7c3f2c, roughness: 0.8 })));
      chimney.position.set(0.36, 0.14, -0.22);
      roofGroup.add(chimney);
      roofGroup.position.y = 1.61;
      modelGroup.add(roofGroup);
      handles.buildParts.push({ obj: roofGroup, startFill: 0.38, endFill: 0.9, baseY: 1.61 });
      addChimneySmoke(modelGroup, 0.36, 2.02, -0.22, handles.smokePuffs, track);

      const bushMat = track(new THREE.MeshStandardMaterial({ color: 0x1e6e48, roughness: 0.85 }));
      const bushL = new THREE.Mesh(track(new THREE.SphereGeometry(0.2, 16, 12)), bushMat);
      bushL.position.set(-0.92, 0.24, 0.44);
      bushL.scale.y = 0.8;
      modelGroup.add(bushL);
      const bushR = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 16, 12)), bushMat);
      bushR.position.set(0.9, 0.22, 0.42);
      bushR.scale.y = 0.75;
      modelGroup.add(bushR);
    }
  }
  // ==================== CAR (4 SILHOUETTES: TOYOTA SUV, COUPE, JEEP 4x4, RETRO) ====================
  else if (visualType === 'car') {
    // Show vehicles at a crisp front 3/4 showroom angle so grille & headlights shine immediately
    modelGroup.rotation.y = -0.52;

    // Circular asphalt showroom turntable pad
    const roadMat = track(
      new THREE.MeshStandardMaterial({
        color: isDark ? 0x1e293b : 0x334155,
        roughness: 0.88,
        metalness: 0.08,
      })
    );
    const roadPad = new THREE.Mesh(track(new THREE.CylinderGeometry(1.36, 1.4, 0.06, 48)), roadMat);
    roadPad.position.y = 0.025;
    modelGroup.add(roadPad);
    const padTrim = new THREE.Mesh(
      track(new THREE.TorusGeometry(1.36, 0.022, 10, 48)),
      track(new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.3 }))
    );
    padTrim.rotation.x = Math.PI / 2;
    padTrim.position.y = 0.052;
    modelGroup.add(padTrim);

    // Subtle showroom center dashed lane strip
    const stripeMat = track(
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72, transparent: true, opacity: 0.45 })
    );
    for (const sx of [-0.92, 0.0, 0.92]) {
      const dash = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.008, 0.06)), stripeMat);
      dash.position.set(sx, 0.058, 0);
      modelGroup.add(dash);
    }

    const tireMat = track(new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.9, metalness: 0.05 }));
    const blackTrimMat = track(new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.62, metalness: 0.18 }));
    const chromeMat = track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.14 }));
    const glassMat = track(
      new THREE.MeshPhysicalMaterial({
        color: visualStyle === 'modern' ? 0x0f172a : 0x1e293b,
        metalness: 0.78,
        roughness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
      })
    );
    const redTowMat = track(new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.4, roughness: 0.36 }));

    const addWheel = (
      wx: number,
      wz: number,
      r: number,
      opts?: { whitewall?: boolean; knobby?: boolean; hubMat?: THREE.Material; width?: number; spokes?: number }
    ) => {
      const w = opts?.width ?? 0.2;
      const wg = new THREE.Group();
      wg.position.set(wx, r + 0.048, wz);

      const tire = new THREE.Mesh(track(new THREE.CylinderGeometry(r, r, w, 24)), tireMat);
      tire.rotation.x = Math.PI / 2;
      wg.add(tire);

      // Rounded tire shoulder torus so wheels read chunky and realistic
      const shoulderGeo = track(new THREE.TorusGeometry(r * 0.85, r * 0.14, 10, 24));
      for (const side of [-1, 1]) {
        const sh = new THREE.Mesh(shoulderGeo, tireMat);
        sh.position.z = side * (w * 0.34);
        wg.add(sh);
      }

      if (opts?.knobby) {
        const lugGeo = track(new THREE.BoxGeometry(r * 0.2, 0.04, w * 0.86));
        for (let i = 0; i < 12; i += 1) {
          const a = (i * Math.PI * 2) / 12;
          const lug = new THREE.Mesh(lugGeo, tireMat);
          lug.position.set(Math.cos(a) * (r + 0.005), Math.sin(a) * (r + 0.005), 0);
          lug.rotation.z = a + Math.PI / 2;
          wg.add(lug);
        }
      }

      if (opts?.whitewall) {
        const ww = new THREE.Mesh(
          track(new THREE.CylinderGeometry(r * 0.78, r * 0.78, w + 0.012, 24)),
          track(new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.65 }))
        );
        ww.rotation.x = Math.PI / 2;
        wg.add(ww);
      }

      const hubMat = opts?.hubMat ?? brassMat;
      const rim = new THREE.Mesh(track(new THREE.CylinderGeometry(r * 0.56, r * 0.56, w + 0.02, 20)), blackTrimMat);
      rim.rotation.x = Math.PI / 2;
      wg.add(rim);

      const spokeCount = opts?.spokes ?? 5;
      const spokeGeo = track(new THREE.BoxGeometry(r * 0.96, r * 0.14, w + 0.032));
      for (let i = 0; i < spokeCount; i += 1) {
        const sp = new THREE.Mesh(spokeGeo, hubMat);
        sp.rotation.z = (i * Math.PI) / spokeCount;
        wg.add(sp);
      }

      const outerRing = new THREE.Mesh(track(new THREE.TorusGeometry(r * 0.54, r * 0.055, 8, 24)), hubMat);
      outerRing.position.z = wz >= 0 ? w * 0.52 : -w * 0.52;
      wg.add(outerRing);

      const cap = new THREE.Mesh(track(new THREE.CylinderGeometry(r * 0.16, r * 0.16, w + 0.044, 12)), hubMat);
      cap.rotation.x = Math.PI / 2;
      wg.add(cap);

      modelGroup.add(wg);
      return wg;
    };

    if (visualStyle === 'modern') {
      // Low-slung Widebody Sports Coupe with Extruded Aerodynamic Profile, Rear Wing & LED Bars
      const bodyMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0xe11d48,
          metalness: 0.68,
          roughness: 0.16,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
        })
      );
      const profile = new THREE.Shape();
      profile.moveTo(-1.14, 0.0);
      profile.lineTo(1.16, 0.0);
      profile.lineTo(1.18, 0.18);
      profile.lineTo(0.86, 0.34);
      profile.lineTo(0.32, 0.38);
      profile.lineTo(-0.18, 0.64);
      profile.lineTo(-0.76, 0.62);
      profile.lineTo(-1.12, 0.36);
      profile.closePath();

      const bodyGeo = track(
        new THREE.ExtrudeGeometry(profile, {
          depth: 0.96,
          bevelEnabled: true,
          bevelThickness: 0.06,
          bevelSize: 0.045,
          bevelSegments: 3,
        })
      );
      bodyGeo.translate(0, 0, -0.48);
      const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
      bodyMesh.position.y = 0.24;
      modelGroup.add(bodyMesh);

      const stripe = new THREE.Mesh(
        track(new THREE.BoxGeometry(2.14, 0.02, 0.16)),
        track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.25 }))
      );
      stripe.position.set(-0.02, 0.61, 0);
      modelGroup.add(stripe);

      // Sloped tinted cabin windows
      const canopyGeo = track(new THREE.BoxGeometry(1.12, 0.24, 1.09));
      const canopy = new THREE.Mesh(canopyGeo, glassMat);
      canopy.position.set(-0.32, 0.72, 0);
      modelGroup.add(canopy);

      // Rear carbon GT wing spoiler
      const wing = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 0.04, 1.12)), blackTrimMat);
      wing.position.set(-1.06, 0.88, 0);
      modelGroup.add(wing);
      for (const sz of [-0.34, 0.34]) {
        const strut = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.28, 0.04)), blackTrimMat);
        strut.position.set(-1.02, 0.74, sz);
        modelGroup.add(strut);
      }

      // Full-width LED light bars
      const frontLed = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.07, 0.94)), makeGlowMat(0xbae6fd, 0x38bdf8, 0.5));
      frontLed.position.set(1.2, 0.44, 0);
      const rearLed = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.07, 0.96)), makeGlowMat(0xfda4af, 0xf43f5e, 0.5));
      rearLed.position.set(-1.18, 0.48, 0);
      modelGroup.add(frontLed, rearLed);

      for (const [wx, wz] of [[-0.72, 0.52], [0.74, 0.52], [-0.72, -0.52], [0.74, -0.52]]) {
        addWheel(wx, wz, 0.25, { hubMat: chromeMat, width: 0.22, spokes: 6 });
      }
    } else if (visualStyle === 'luxe') {
      // Iconic Jeep 4x4 (Wrangler Rubicon inspired) — Forest Olive Body, Black Hardtop,
      // 7-Slot Vertical Grille, Round Halo LED Headlights, Red Tow Hooks, Knobby Tires & Spare Wheel
      const jeepPaintMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0x3f5e42,
          metalness: 0.36,
          roughness: 0.28,
          clearcoat: 0.85,
          clearcoatRoughness: 0.14,
        })
      );
      const hardtopMat = track(new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.78, metalness: 0.08 }));
      const bronzeMat = track(new THREE.MeshStandardMaterial({ color: 0xd4a14c, metalness: 0.86, roughness: 0.24 }));

      // Main sturdy boxy Jeep tub & engine bay
      const chassis = new THREE.Mesh(track(new THREE.BoxGeometry(1.94, 0.16, 0.96)), blackTrimMat);
      chassis.position.set(0.0, 0.36, 0);
      modelGroup.add(chassis);

      const lowerBody = new THREE.Mesh(track(new THREE.BoxGeometry(1.98, 0.44, 0.96)), jeepPaintMat);
      lowerBody.position.set(-0.02, 0.64, 0);
      modelGroup.add(lowerBody);

      // Raised sculpted hood with black power-vent trim & latches
      const hood = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.09, 0.92)), jeepPaintMat);
      hood.position.set(0.56, 0.89, 0);
      modelGroup.add(hood);
      for (const vz of [-0.24, 0.24]) {
        const vent = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.03, 0.12)), blackTrimMat);
        vent.position.set(0.56, 0.94, vz);
        modelGroup.add(vent);
        const latch = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.09, 0.04)), blackTrimMat);
        latch.position.set(0.86, 0.82, vz * 2.02);
        modelGroup.add(latch);
      }

      // Iconic removable matte-black boxy hardtop cabin
      const hardtop = new THREE.Mesh(track(new THREE.BoxGeometry(1.24, 0.56, 0.96)), hardtopMat);
      hardtop.position.set(-0.36, 1.14, 0);
      modelGroup.add(hardtop);
      // Slight roof lip
      const roofCap = new THREE.Mesh(track(new THREE.BoxGeometry(1.28, 0.055, 1.0)), hardtopMat);
      roofCap.position.set(-0.36, 1.43, 0);
      modelGroup.add(roofCap);

      // Classic nearly-vertical Jeep front windshield frame (body-colored!)
      const wsFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.5, 0.96)), jeepPaintMat);
      wsFrame.position.set(0.24, 1.12, 0);
      wsFrame.rotation.z = 0.14;
      modelGroup.add(wsFrame);
      const wsGlass = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.36, 0.84)), glassMat);
      wsGlass.position.set(0.28, 1.13, 0);
      wsGlass.rotation.z = 0.14;
      modelGroup.add(wsGlass);

      // Side boxy windows (front door + rear cargo window)
      for (const side of [-1, 1]) {
        const z = side * 0.486;
        const winF = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.32, 0.025)), glassMat);
        winF.position.set(-0.04, 1.14, z);
        const winR = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.32, 0.025)), glassMat);
        winR.position.set(-0.62, 1.14, z);
        modelGroup.add(winF, winR);

        // Exposed Jeep door hinge pins (signature detail!)
        for (const hx of [0.16, -0.3]) {
          for (const hy of [0.58, 0.78]) {
            const hinge = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.035, 0.03)), blackTrimMat);
            hinge.position.set(hx, hy, side * 0.49);
            modelGroup.add(hinge);
          }
        }
        // Rectangular side mirror
        const mirror = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.13, 0.11)), blackTrimMat);
        mirror.position.set(0.18, 0.96, side * 0.56);
        modelGroup.add(mirror);
        // Tubular rock-slider side step bar
        const step = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 0.06, 0.14)), blackTrimMat);
        step.position.set(-0.02, 0.32, side * 0.53);
        modelGroup.add(step);
      }

      // Signature Jeep 7-SLOT vertical front grille!
      const grillePlate = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.38, 0.92)), jeepPaintMat);
      grillePlate.position.set(0.97, 0.68, 0);
      modelGroup.add(grillePlate);
      const slotMat = track(new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.92 }));
      for (let i = -3; i <= 3; i += 1) {
        const slot = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 0.25, 0.044)), slotMat);
        slot.position.set(0.98, 0.68, i * 0.072);
        modelGroup.add(slot);
      }

      // Iconic round LED halo headlights flanking the 7-slot grille
      const haloLedMat = makeGlowMat(0xe0f2fe, 0xbae6fd, 0.65);
      for (const hz of [-0.35, 0.35]) {
        const bezel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 20)), blackTrimMat);
        bezel.rotation.z = Math.PI / 2;
        bezel.position.set(0.98, 0.69, hz);
        const bulb = new THREE.Mesh(track(new THREE.CylinderGeometry(0.088, 0.088, 0.068, 20)), haloLedMat);
        bulb.rotation.z = Math.PI / 2;
        bulb.position.set(0.985, 0.69, hz);
        modelGroup.add(bezel, bulb);
      }

      // Heavy-duty stubby steel front bumper + winch + 2 signature RED recovery tow hooks!
      const fBumper = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.16, 1.08)), blackTrimMat);
      fBumper.position.set(1.06, 0.42, 0);
      modelGroup.add(fBumper);
      const winch = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.055, 0.24, 12)), chromeMat);
      winch.rotation.x = Math.PI / 2;
      winch.position.set(1.06, 0.53, 0);
      modelGroup.add(winch);
      for (const tz of [-0.28, 0.28]) {
        const hook = new THREE.Mesh(track(new THREE.TorusGeometry(0.048, 0.018, 8, 16)), redTowMat);
        hook.position.set(1.16, 0.42, tz);
        hook.rotation.y = Math.PI / 2;
        modelGroup.add(hook);
      }
      // Front fog lights
      for (const fz of [-0.42, 0.42]) {
        const fog = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 12)), makeGlowMat(0xfef08a, 0xf59e0b, 0.45));
        fog.rotation.z = Math.PI / 2;
        fog.position.set(1.15, 0.42, fz);
        modelGroup.add(fog);
      }

      // Bold trapezoidal flared matte-black off-road fenders + amber turn markers
      const amberMat = makeGlowMat(0xfde68a, 0xf59e0b, 0.45);
      for (const [fx, fz] of [[0.68, 0.54], [-0.7, 0.54], [0.68, -0.54], [-0.7, -0.54]]) {
        const flare = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.09, 0.22)), blackTrimMat);
        flare.position.set(fx, 0.68, fz);
        modelGroup.add(flare);
        if (fx > 0) {
          const turn = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.04, 0.14)), amberMat);
          turn.position.set(fx + 0.34, 0.68, fz);
          modelGroup.add(turn);
        }
      }

      // Rear steel bumper, iconic boxy red taillights & red tow hook
      const rBumper = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.14, 1.06)), blackTrimMat);
      rBumper.position.set(-1.04, 0.42, 0);
      modelGroup.add(rBumper);
      const rHook = new THREE.Mesh(track(new THREE.TorusGeometry(0.042, 0.016, 8, 14)), redTowMat);
      rHook.position.set(-1.12, 0.42, -0.34);
      rHook.rotation.y = Math.PI / 2;
      modelGroup.add(rHook);
      for (const tz of [-0.38, 0.38]) {
        const tl = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 0.18, 0.11)), makeGlowMat(0xfda4af, 0xe11d48, 0.45));
        tl.position.set(-1.02, 0.69, tz);
        modelGroup.add(tl);
      }

      // Full-size spare off-road tire mounted squarely on the rear tailgate (beadlock facing outward)!
      const spare = addWheel(-1.09, 0, 0.3, { knobby: true, hubMat: bronzeMat, width: 0.19, spokes: 5 });
      spare.rotation.y = -Math.PI / 2;
      spare.position.set(-1.1, 0.78, 0);

      // Rooftop expedition cargo rack + front LED off-road light bar
      for (const rz of [-0.36, 0.36]) {
        const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.96, 0.04, 0.045)), blackTrimMat);
        rail.position.set(-0.36, 1.5, rz);
        modelGroup.add(rail);
      }
      for (const rx of [-0.8, -0.36, 0.08]) {
        const crossbar = new THREE.Mesh(track(new THREE.BoxGeometry(0.045, 0.038, 0.76)), blackTrimMat);
        crossbar.position.set(rx, 1.5, 0);
        modelGroup.add(crossbar);
      }
      const lightBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.065, 0.78)), haloLedMat);
      lightBar.position.set(0.24, 1.44, 0);
      modelGroup.add(lightBar);

      // Four lifted knobby all-terrain wheels with bronze beadlock rims
      for (const [wx, wz] of [[-0.7, 0.56], [0.68, 0.56], [-0.7, -0.56], [0.68, -0.56]]) {
        addWheel(wx, wz, 0.32, { knobby: true, hubMat: bronzeMat, width: 0.22, spokes: 5 });
      }
    } else if (visualStyle === 'pastel') {
      // Charming Mint Retro Cruiser with Dome Roof, Chrome Bumpers, Whitewalls & Luggage Rack
      const mintMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0x5eead4,
          metalness: 0.28,
          roughness: 0.22,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
        })
      );
      const creamMat = track(new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 }));

      const body = new THREE.Mesh(track(new THREE.BoxGeometry(1.98, 0.44, 0.98)), mintMat);
      body.position.y = 0.49;
      modelGroup.add(body);

      const dome = new THREE.Mesh(track(new THREE.SphereGeometry(0.62, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2)), creamMat);
      dome.scale.set(1.22, 0.9, 0.78);
      dome.position.set(-0.08, 0.69, 0);
      modelGroup.add(dome);

      // Chrome vintage bumpers
      for (const bx of [-1.02, 1.02]) {
        const b = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.08, 1.04)), chromeMat);
        b.position.set(bx, 0.32, 0);
        modelGroup.add(b);
      }

      // Cute vintage roof suitcase
      const rack = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.03, 0.52)), brassMat);
      rack.position.set(-0.12, 1.25, 0);
      const suitcase = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.16, 0.36)), track(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.7 })));
      suitcase.position.set(-0.12, 1.34, 0);
      modelGroup.add(rack, suitcase);

      // Round retro headlights
      for (const hz of [-0.34, 0.34]) {
        const hl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 16)), makeGlowMat(0xfef9c3, 0xfde047, 0.4));
        hl.rotation.z = Math.PI / 2;
        hl.position.set(1.0, 0.53, hz);
        modelGroup.add(hl);
      }

      for (const [wx, wz] of [[-0.6, 0.52], [0.6, 0.52], [-0.6, -0.52], [0.6, -0.52]]) {
        addWheel(wx, wz, 0.25, { whitewall: true, hubMat: chromeMat, width: 0.19, spokes: 4 });
      }
    } else {
      // Classic Toyota SUV (Land Cruiser / Fortuner inspired) — Pearl White Metallic,
      // Sculpted Extruded Body, Bold Chrome Horizontal Grille, LED DRLs, Cladding & Roof Rails
      const pearlWhiteMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0xf4f6f8,
          metalness: 0.38,
          roughness: 0.18,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
        })
      );
      const alloyMat = track(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.18 }));

      // Extruded SUV side profile with sculpted hood, sloped windshield & rear spoiler lip
      const suvProfile = new THREE.Shape();
      suvProfile.moveTo(-1.08, 0.0);
      suvProfile.lineTo(1.08, 0.0);
      suvProfile.lineTo(1.12, 0.28);
      suvProfile.lineTo(1.02, 0.46);
      suvProfile.lineTo(0.42, 0.52);
      suvProfile.lineTo(0.12, 0.94);
      suvProfile.lineTo(-0.98, 0.94);
      suvProfile.lineTo(-1.12, 0.86);
      suvProfile.lineTo(-1.08, 0.42);
      suvProfile.closePath();

      const suvGeo = track(
        new THREE.ExtrudeGeometry(suvProfile, {
          depth: 0.94,
          bevelEnabled: true,
          bevelThickness: 0.055,
          bevelSize: 0.035,
          bevelSegments: 3,
        })
      );
      suvGeo.translate(0, 0, -0.47);
      const suvBody = new THREE.Mesh(suvGeo, pearlWhiteMat);
      suvBody.position.y = 0.36;
      modelGroup.add(suvBody);

      // Matte black lower body cladding & running-board side steps
      const lowerCladding = new THREE.Mesh(track(new THREE.BoxGeometry(2.14, 0.13, 1.09)), blackTrimMat);
      lowerCladding.position.set(0.0, 0.39, 0);
      modelGroup.add(lowerCladding);
      for (const side of [-1, 1]) {
        const step = new THREE.Mesh(track(new THREE.BoxGeometry(1.04, 0.048, 0.12)), blackTrimMat);
        step.position.set(-0.02, 0.34, side * 0.56);
        const sideMirror = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.09, 0.12)), pearlWhiteMat);
        sideMirror.position.set(0.28, 0.92, side * 0.57);
        modelGroup.add(step, sideMirror);
      }

      // Wrap-around dark tinted SUV cabin glass & crisp black pillars
      const winSideBand = new THREE.Mesh(track(new THREE.BoxGeometry(1.22, 0.3, 1.08)), glassMat);
      winSideBand.position.set(-0.42, 1.08, 0);
      modelGroup.add(winSideBand);
      const frontWs = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.36, 0.94)), glassMat);
      frontWs.position.set(0.3, 1.1, 0);
      frontWs.rotation.z = 0.62;
      modelGroup.add(frontWs);
      const rearWs = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.3, 0.94)), glassMat);
      rearWs.position.set(-1.07, 1.08, 0);
      rearWs.rotation.z = -0.22;
      modelGroup.add(rearWs);
      // Blacked-out B & C pillars
      for (const px of [-0.14, -0.68]) {
        const pillar = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.31, 1.095)), blackTrimMat);
        pillar.position.set(px, 1.08, 0);
        modelGroup.add(pillar);
      }

      // Bold Toyota-inspired trapezoidal dark-chrome front grille with 3 horizontal bars + emblem
      const grilleHousing = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.34, 0.66)), blackTrimMat);
      grilleHousing.position.set(1.13, 0.62, 0);
      modelGroup.add(grilleHousing);
      for (const gy of [0.54, 0.63, 0.72]) {
        const slat = new THREE.Mesh(track(new THREE.BoxGeometry(0.092, 0.032, 0.6)), chromeMat);
        slat.position.set(1.14, gy, 0);
        modelGroup.add(slat);
      }
      // Center brushed-chrome oval emblem badge
      const badge = new THREE.Mesh(track(new THREE.CylinderGeometry(0.065, 0.065, 0.03, 18)), chromeMat);
      badge.rotation.z = Math.PI / 2;
      badge.scale.set(1, 1, 1.35);
      badge.position.set(1.185, 0.68, 0);
      modelGroup.add(badge);

      // Angular LED projector headlights + DRL strip + fog lamps + silver skid plate
      const ledMat = makeGlowMat(0xe0f2fe, 0x38bdf8, 0.55);
      for (const hz of [-0.41, 0.41]) {
        const hl = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.1, 0.22)), ledMat);
        hl.position.set(1.12, 0.73, hz);
        const fog = new THREE.Mesh(track(new THREE.CylinderGeometry(0.038, 0.038, 0.04, 12)), makeGlowMat(0xfef08a, 0xfbbf24, 0.4));
        fog.rotation.z = Math.PI / 2;
        fog.position.set(1.14, 0.45, hz);
        modelGroup.add(hl, fog);
      }
      const skidPlate = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.09, 0.68)), alloyMat);
      skidPlate.position.set(1.1, 0.36, 0);
      modelGroup.add(skidPlate);

      // Rear LED taillights + chrome tailgate bar + dual exhaust tips
      for (const tz of [-0.38, 0.38]) {
        const tl = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.12, 0.22)), makeGlowMat(0xfda4af, 0xe11d48, 0.48));
        tl.position.set(-1.12, 0.78, tz);
        const ex = new THREE.Mesh(track(new THREE.CylinderGeometry(0.035, 0.035, 0.08, 12)), chromeMat);
        ex.rotation.z = Math.PI / 2;
        ex.position.set(-1.1, 0.34, tz * 0.75);
        modelGroup.add(tl, ex);
      }
      const rearBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.04, 0.64)), chromeMat);
      rearBar.position.set(-1.12, 0.78, 0);
      modelGroup.add(rearBar);

      // Roof rack rails + shark-fin antenna
      for (const rz of [-0.36, 0.36]) {
        const rail = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 0.045, 0.048)), alloyMat);
        rail.position.set(-0.46, 1.36, rz);
        modelGroup.add(rail);
      }
      const antenna = new THREE.Mesh(track(new THREE.ConeGeometry(0.035, 0.1, 4)), pearlWhiteMat);
      antenna.position.set(-0.84, 1.37, 0);
      modelGroup.add(antenna);

      // Wheel-arch flares & 6-spoke gunmetal alloy rims
      for (const [wx, wz] of [[-0.68, 0.54], [0.68, 0.54], [-0.68, -0.54], [0.68, -0.54]]) {
        const flare = new THREE.Mesh(track(new THREE.BoxGeometry(0.64, 0.08, 0.14)), blackTrimMat);
        flare.position.set(wx, 0.66, wz);
        modelGroup.add(flare);
        addWheel(wx, wz, 0.29, { hubMat: alloyMat, width: 0.21, spokes: 6 });
      }
    }
  }
  // ==================== TRAVEL (4 GLOBE WORLDS) ====================
  else if (visualType === 'travel') {
    const oceanColor =
      visualStyle === 'modern'
        ? 0x1e1b4b
        : visualStyle === 'luxe'
          ? 0xe7dfd0
          : visualStyle === 'pastel'
            ? 0x14b8a6
            : 0x0284c7;
    const landColor =
      visualStyle === 'modern'
        ? 0x38bdf8
        : visualStyle === 'luxe'
          ? 0xd97706
          : visualStyle === 'pastel'
            ? 0xfef3c7
            : 0x10b981;

    const oceanMat = track(
      new THREE.MeshPhysicalMaterial({
        color: oceanColor,
        metalness: visualStyle === 'luxe' ? 0.35 : 0.22,
        roughness: visualStyle === 'luxe' ? 0.35 : 0.26,
        clearcoat: visualStyle === 'luxe' ? 0.65 : 0.85,
        emissive: new THREE.Color(visualStyle === 'modern' ? 0x312e81 : visualStyle === 'pastel' ? 0x0f766e : 0x0369a1),
        emissiveIntensity: visualStyle === 'luxe' ? 0.04 : 0.18,
      })
    );
    if (visualStyle !== 'luxe') handles.glowMaterials.push(oceanMat);

    const globe = new THREE.Mesh(track(new THREE.SphereGeometry(0.84, 36, 36)), oceanMat);
    globe.position.y = 1.12;
    modelGroup.add(globe);

    const landMat = track(
      new THREE.MeshStandardMaterial({
        color: landColor,
        metalness: visualStyle === 'luxe' ? 0.72 : 0.08,
        roughness: visualStyle === 'luxe' ? 0.3 : 0.62,
        emissive: visualStyle === 'modern' ? new THREE.Color(0x0ea5e9) : new THREE.Color(0x000000),
        emissiveIntensity: visualStyle === 'modern' ? 0.35 : 0,
      })
    );
    if (visualStyle === 'modern') handles.glowMaterials.push(landMat);

    const blobs: Array<[number, number, number, number]> = [
      [0.42, 0.22, 0.66, 0.26],
      [-0.35, 0.34, 0.62, 0.24],
      [0.12, -0.36, 0.7, 0.2],
      [-0.55, -0.1, -0.6, 0.24],
    ];
    for (const [bx, by, bz, r] of blobs) {
      const b = new THREE.Mesh(track(new THREE.SphereGeometry(r, 16, 16)), landMat);
      b.position.set(bx, by, bz);
      globe.add(b);
    }

    if (visualStyle === 'luxe') {
      // Brass meridian cradle stand
      const arc = new THREE.Mesh(track(new THREE.TorusGeometry(0.98, 0.04, 12, 48, Math.PI * 1.18)), brassMat);
      arc.position.y = 1.12;
      arc.rotation.z = -Math.PI * 0.58;
      modelGroup.add(arc);
      const stem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.14, 0.28, 16)), brassMat);
      stem.position.y = 0.14;
      modelGroup.add(stem);
    }

    if (visualStyle === 'modern') {
      // Glowing latitude flight-path grid ring
      const latRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.92, 0.015, 8, 64)), makeGlowMat(0xfde68a, 0xf59e0b, 0.5));
      latRing.position.y = 1.12;
      latRing.rotation.x = Math.PI / 2;
      modelGroup.add(latRing);
    }

    // Orbit ring
    const orbitRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(1.22, visualStyle === 'modern' ? 0.018 : 0.022, 10, 64)),
      visualStyle === 'modern' ? makeGlowMat(0x38bdf8, 0x0ea5e9, 0.55) : brassMat
    );
    orbitRing.position.y = 1.12;
    orbitRing.rotation.x = Math.PI / 2.6;
    modelGroup.add(orbitRing);

    // Orbiting plane
    handles.orbitPlane = new THREE.Group();
    handles.orbitPlane.position.y = 1.12;
    handles.orbitPlane.rotation.x = Math.PI / 2.6;

    const planeMat = track(
      new THREE.MeshStandardMaterial({
        color: visualStyle === 'luxe' ? 0xfbbf24 : visualStyle === 'modern' ? 0x0f172a : 0xf8fafc,
        metalness: visualStyle === 'luxe' ? 0.86 : 0.5,
        roughness: 0.22,
      })
    );
    const planeGroup = new THREE.Group();
    const fuselage = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.036, 0.48, 12)), planeMat);
    fuselage.rotation.x = Math.PI / 2;
    planeGroup.add(fuselage);
    const wings = new THREE.Mesh(track(new THREE.BoxGeometry(visualStyle === 'modern' ? 0.44 : 0.56, 0.02, 0.14)), planeMat);
    planeGroup.add(wings);
    const tail = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.02, 0.15, 0.1)),
      track(new THREE.MeshStandardMaterial({ color: visualStyle === 'modern' ? 0x38bdf8 : visualStyle === 'pastel' ? 0xfb7185 : accentHex }))
    );
    tail.position.set(0, 0.07, -0.18);
    planeGroup.add(tail);
    planeGroup.position.set(1.22, 0, 0);
    planeGroup.rotation.y = -Math.PI / 2;
    handles.orbitPlane.add(planeGroup);
    modelGroup.add(handles.orbitPlane);

    if (visualStyle === 'pastel') {
      // Fluffy orbiting clouds + cute hot-air balloon accent
      handles.cloudRing = new THREE.Group();
      handles.cloudRing.position.y = 1.12;
      const cloudMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }));
      for (let i = 0; i < 3; i += 1) {
        const a = (i * Math.PI * 2) / 3;
        const cg = new THREE.Group();
        const c1 = new THREE.Mesh(track(new THREE.SphereGeometry(0.14, 10, 10)), cloudMat);
        const c2 = new THREE.Mesh(track(new THREE.SphereGeometry(0.1, 10, 10)), cloudMat);
        c2.position.set(0.12, -0.02, 0);
        const c3 = new THREE.Mesh(track(new THREE.SphereGeometry(0.1, 10, 10)), cloudMat);
        c3.position.set(-0.12, -0.02, 0);
        cg.add(c1, c2, c3);
        cg.position.set(Math.cos(a) * 1.16, 0.18 * Math.sin(a * 2), Math.sin(a) * 1.16);
        handles.cloudRing.add(cg);
      }
      modelGroup.add(handles.cloudRing);

      handles.balloonGroup = new THREE.Group();
      const bEnv = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.24, 18, 16)),
        track(new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.55 }))
      );
      bEnv.scale.set(0.95, 1.12, 0.95);
      const bStripe = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.22, 0.028, 8, 24)),
        track(new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6 }))
      );
      bStripe.rotation.x = Math.PI / 2;
      const basket = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.12, 0.1, 0.12)),
        track(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 }))
      );
      basket.position.y = -0.34;
      handles.balloonGroup.add(bEnv, bStripe, basket);
      handles.balloonGroup.position.set(-0.98, 1.72, 0.52);
      modelGroup.add(handles.balloonGroup);
    }
  }
  // ==================== TECH / LAPTOP (4 DESK SETUPS) ====================
  else if (visualType === 'laptop') {
    const screenCanvas = document.createElement('canvas');
    screenCanvas.width = 256;
    screenCanvas.height = 160;
    const screenCtx = screenCanvas.getContext('2d');
    const screenTexture = track(new THREE.CanvasTexture(screenCanvas));
    screenTexture.colorSpace = THREE.SRGBColorSpace;
    screenTexture.anisotropy = Math.min(8, maxAnisotropy || 1);
    handles.drawLaptopScreen = createLaptopScreenDrawer(screenCtx, screenTexture, visualStyle, region);

    const chassisColor =
      visualStyle === 'modern'
        ? 0x111827
        : visualStyle === 'luxe'
          ? 0xc4a484
          : visualStyle === 'pastel'
            ? 0xf8fafc
            : isDark
              ? 0x94a3b8
              : 0xcbd5e1;
    const aluMat = track(
      new THREE.MeshPhysicalMaterial({
        color: chassisColor,
        metalness: visualStyle === 'pastel' ? 0.25 : 0.78,
        roughness: visualStyle === 'pastel' ? 0.32 : 0.24,
        clearcoat: visualStyle === 'pastel' ? 0.8 : 0.3,
      })
    );
    const kbMat = track(new THREE.MeshStandardMaterial({ color: visualStyle === 'pastel' ? 0xe2e8f0 : 0x1e293b, roughness: 0.6 }));

    const base = new THREE.Mesh(track(new THREE.BoxGeometry(1.96, 0.09, 1.32)), aluMat);
    base.position.set(0, 0.12, 0.18);
    modelGroup.add(base);

    const keyboard = new THREE.Mesh(track(new THREE.BoxGeometry(1.66, 0.02, 0.72)), kbMat);
    keyboard.position.set(0, 0.175, 0.06);
    modelGroup.add(keyboard);

    if (visualStyle === 'modern') {
      // Glowing RGB underglow & keyboard neon strip
      const rgbMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x22d3ee,
          emissive: new THREE.Color(0x22d3ee),
          emissiveIntensity: 1.0,
          roughness: 0.2,
        })
      );
      handles.rgbMaterials.push(rgbMat);
      const frontStrip = new THREE.Mesh(track(new THREE.BoxGeometry(1.88, 0.03, 0.03)), rgbMat);
      frontStrip.position.set(0, 0.11, 0.85);
      const kbGlow = new THREE.Mesh(track(new THREE.BoxGeometry(1.68, 0.022, 0.74)), rgbMat);
      kbGlow.position.set(0, 0.17, 0.06);
      modelGroup.add(frontStrip, kbGlow);
    }

    if (visualStyle === 'pastel') {
      // Companion docked smartphone displaying synced mini progress bar
      const phoneBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.78, 0.06)), aluMat);
      phoneBody.position.set(1.24, 0.44, 0.22);
      phoneBody.rotation.y = -0.35;
      phoneBody.rotation.x = -0.18;
      const phoneScreen = new THREE.Mesh(
        track(new THREE.PlaneGeometry(0.36, 0.68)),
        track(
          new THREE.MeshStandardMaterial({
            map: screenTexture,
            emissiveMap: screenTexture,
            emissive: new THREE.Color(0xffffff),
            emissiveIntensity: 0.55,
          })
        )
      );
      phoneScreen.position.set(0, 0, 0.035);
      phoneBody.add(phoneScreen);
      modelGroup.add(phoneBody);
    }

    const lidGroup = new THREE.Group();
    lidGroup.position.set(0, 0.16, -0.44);
    lidGroup.rotation.x = -0.26;
    const lidBack = new THREE.Mesh(track(new THREE.BoxGeometry(1.96, 1.24, 0.08)), aluMat);
    lidBack.position.set(0, 0.62, 0);
    lidGroup.add(lidBack);

    const bezel = new THREE.Mesh(track(new THREE.BoxGeometry(1.86, 1.14, 0.02)), kbMat);
    bezel.position.set(0, 0.62, 0.042);
    lidGroup.add(bezel);

    const screenMat = track(
      new THREE.MeshStandardMaterial({
        map: screenTexture,
        emissiveMap: screenTexture,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.6,
        roughness: 0.18,
      })
    );
    const screen = new THREE.Mesh(track(new THREE.PlaneGeometry(1.72, 1.02)), screenMat);
    screen.position.set(0, 0.62, 0.056);
    lidGroup.add(screen);
    modelGroup.add(lidGroup);
  }
  // ==================== WEDDING / RING (4 STYLES) ====================
  else if (visualType === 'ring') {
    const cushionColor =
      visualStyle === 'modern'
        ? 0x1e293b
        : visualStyle === 'luxe'
          ? 0x881337
          : visualStyle === 'pastel'
            ? 0xf5ebe0
            : region === 'PH'
              ? 0x064e3b
              : 0x1e3a5f;
    const cushionMat = track(new THREE.MeshStandardMaterial({ color: cushionColor, roughness: 0.9 }));

    if (visualStyle === 'luxe') {
      // Open Hinged Velvet Jewelry Box with Rose-Gold Ring
      const boxBase = new THREE.Mesh(track(new THREE.BoxGeometry(1.62, 0.56, 1.38)), cushionMat);
      boxBase.position.y = 0.28;
      modelGroup.add(boxBase);
      const boxTrim = new THREE.Mesh(track(new THREE.BoxGeometry(1.66, 0.04, 1.42)), brassMat);
      boxTrim.position.y = 0.56;
      modelGroup.add(boxTrim);
      const boxLid = new THREE.Mesh(track(new THREE.BoxGeometry(1.62, 0.42, 1.38)), cushionMat);
      boxLid.position.set(0, 1.18, -0.78);
      boxLid.rotation.x = -1.18;
      modelGroup.add(boxLid);

      const roseMat = track(new THREE.MeshStandardMaterial({ color: 0xe8a298, metalness: 0.9, roughness: 0.16 }));
      const band = new THREE.Mesh(track(new THREE.TorusGeometry(0.56, 0.095, 22, 60)), roseMat);
      band.position.set(0, 0.96, 0.04);
      modelGroup.add(band);
      const crown = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.11, 0.18, 6)), roseMat);
      crown.position.set(0, 1.56, 0.04);
      modelGroup.add(crown);
      handles.diamondMesh = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.28, 0)), makeGlowMat(0xfef3c7, 0xfbbf24, 0.35));
      handles.diamondMesh.position.set(0, 1.78, 0.04);
      handles.diamondMesh.scale.set(1, 0.88, 1);
      modelGroup.add(handles.diamondMesh);
    } else if (visualStyle === 'pastel') {
      // Interlocked Twin Promise/Wedding Bands on Pearl Cushion
      const cushion = new THREE.Mesh(track(new THREE.CylinderGeometry(1.0, 1.1, 0.32, 36)), cushionMat);
      cushion.position.y = 0.16;
      modelGroup.add(cushion);
      handles.twinRingsGroup = new THREE.Group();
      const goldBand = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.56, 0.095, 22, 56)),
        track(new THREE.MeshStandardMaterial({ color: 0xf4c95d, metalness: 0.92, roughness: 0.18 }))
      );
      goldBand.position.set(-0.24, 0.9, 0);
      goldBand.rotation.y = 0.42;
      const roseBand = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.54, 0.09, 22, 56)),
        track(new THREE.MeshStandardMaterial({ color: 0xe6a8a0, metalness: 0.92, roughness: 0.18 }))
      );
      roseBand.position.set(0.24, 0.9, 0.06);
      roseBand.rotation.y = -0.42;
      roseBand.rotation.x = 0.25;
      handles.twinRingsGroup.add(goldBand, roseBand);
      modelGroup.add(handles.twinRingsGroup);
    } else if (visualStyle === 'modern') {
      // Platinum Band with Emerald-Cut Sapphire & Halo Ring
      const cushion = new THREE.Mesh(track(new THREE.CylinderGeometry(0.95, 1.05, 0.36, 8)), cushionMat);
      cushion.position.y = 0.18;
      modelGroup.add(cushion);
      const platMat = track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.95, roughness: 0.1 }));
      const band = new THREE.Mesh(track(new THREE.TorusGeometry(0.66, 0.105, 24, 64)), platMat);
      band.position.set(0, 0.96, 0);
      modelGroup.add(band);
      const halo = new THREE.Mesh(track(new THREE.TorusGeometry(0.32, 0.045, 12, 32)), makeGlowMat(0xe0f2fe, 0x38bdf8, 0.35));
      halo.position.set(0, 1.72, 0);
      halo.rotation.x = Math.PI / 2;
      modelGroup.add(halo);
      handles.diamondMesh = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.38, 0.28, 0.28)),
        track(new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, metalness: 0.3, roughness: 0.06, clearcoat: 1.0, emissive: new THREE.Color(0x0284c7), emissiveIntensity: 0.35 }))
      );
      handles.diamondMesh.position.set(0, 1.84, 0);
      modelGroup.add(handles.diamondMesh);
    } else {
      // Classic Gold Solitaire
      const cushion = new THREE.Mesh(track(new THREE.CylinderGeometry(0.95, 1.05, 0.36, 36)), cushionMat);
      cushion.position.y = 0.18;
      modelGroup.add(cushion);
      const band = new THREE.Mesh(track(new THREE.TorusGeometry(0.68, 0.11, 24, 64)), brassMat);
      band.position.set(0, 0.95, 0);
      modelGroup.add(band);
      const crown = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.12, 0.2, 6)), brassMat);
      crown.position.set(0, 1.66, 0);
      modelGroup.add(crown);
      handles.diamondMesh = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.32, 0)), makeGlowMat(0xe0f2fe, 0xbae6fd, 0.28));
      handles.diamondMesh.position.set(0, 1.9, 0);
      handles.diamondMesh.scale.set(1, 0.85, 1);
      modelGroup.add(handles.diamondMesh);
    }
  }
  // ==================== SCHOOL / EDUCATION (4 STYLES) ====================
  else if (visualType === 'education') {
    const bookPalettes: Record<GoalVisualStyle, number[]> = {
      classic: [0x1e3a5f, 0x0f766e, 0x7c2d3f],
      modern: [0x0f172a, 0x0e7490, 0x334155],
      luxe: [0x581c2c, 0x064e3b, 0x451a03],
      pastel: [0xa7c4b5, 0xf4b6b2, 0xddd6fe],
    };
    const colors = bookPalettes[visualStyle];
    const pageMat = track(new THREE.MeshStandardMaterial({ color: visualStyle === 'luxe' ? 0xf59e0b : 0xfef3c7, roughness: visualStyle === 'luxe' ? 0.28 : 0.85, metalness: visualStyle === 'luxe' ? 0.78 : 0 }));
    [0.16, 0.44, 0.72].forEach((y, idx) => {
      const bg = new THREE.Group();
      const coverMat = track(new THREE.MeshStandardMaterial({ color: colors[idx], roughness: 0.56 }));
      const book = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 0.26, 1.12)), coverMat);
      const pages = new THREE.Mesh(track(new THREE.BoxGeometry(1.42, 0.2, 1.06)), pageMat);
      pages.position.x = 0.05;
      bg.add(book, pages);
      bg.position.y = y;
      bg.rotation.y = [0.06, -0.08, 0.04][idx];
      modelGroup.add(bg);
    });

    const capColor = visualStyle === 'pastel' ? 0xfff7ed : visualStyle === 'modern' ? 0x0f172a : 0x111827;
    const capMat = track(new THREE.MeshStandardMaterial({ color: capColor, roughness: 0.55 }));
    const capBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.56, 0.5, 0.34, 32)), capMat);
    capBase.position.y = 1.02;
    modelGroup.add(capBase);

    const capBoard = new THREE.Mesh(track(new THREE.BoxGeometry(1.48, 0.07, 1.48)), capMat);
    capBoard.position.y = 1.24;
    capBoard.rotation.y = Math.PI / 4;
    modelGroup.add(capBoard);

    const capBtn = new THREE.Mesh(track(new THREE.SphereGeometry(0.06, 12, 12)), brassMat);
    capBtn.position.y = 1.29;
    modelGroup.add(capBtn);

    const tasselCord = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.56, 0.04)), brassMat);
    tasselCord.position.set(0.68, 1.0, 0.68);
    modelGroup.add(tasselCord);
    const tassel = new THREE.Mesh(track(new THREE.ConeGeometry(0.08, 0.22, 12)), brassMat);
    tassel.position.set(0.68, 0.68, 0.68);
    modelGroup.add(tassel);

    if (visualStyle === 'modern') {
      // Rolled diploma scroll with cyan ribbon resting in front
      const scroll = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.11, 0.11, 1.12, 20)),
        track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 }))
      );
      scroll.rotation.z = Math.PI / 2;
      scroll.position.set(0, 0.18, 0.88);
      const ribbon = new THREE.Mesh(track(new THREE.TorusGeometry(0.115, 0.025, 8, 24)), makeGlowMat(0x38bdf8, 0x0ea5e9, 0.35));
      ribbon.rotation.y = Math.PI / 2;
      ribbon.position.set(0, 0.18, 0.88);
      modelGroup.add(scroll, ribbon);
    } else if (visualStyle === 'luxe') {
      // Golden honors trophy cup standing beside the book stack
      const cupBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.22, 0.14, 20)), brassMat);
      cupBase.position.set(0.96, 0.07, 0.56);
      const cupStem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.08, 0.26, 16)), brassMat);
      cupStem.position.set(0.96, 0.26, 0.56);
      const cupBowl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.09, 0.38, 24)), brassMat);
      cupBowl.position.set(0.96, 0.56, 0.56);
      modelGroup.add(cupBase, cupStem, cupBowl);
    }
  }
  // ==================== SAFETY / VAULT (4 ARMOR STYLES) ====================
  else if (visualType === 'vault') {
    if (visualStyle === 'modern') {
      // Carbon Smart Bio-Keypad Safe with Locking Bolts
      const carbonMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.58, roughness: 0.34 }));
      const doorMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.24 }));
      const body = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 1.44, 1.16)), carbonMat);
      body.position.y = 0.78;
      modelGroup.add(body);
      const door = new THREE.Mesh(track(new THREE.BoxGeometry(1.24, 1.2, 0.09)), doorMat);
      door.position.set(0, 0.78, 0.58);
      modelGroup.add(door);

      // Glowing biometric keypad & status strip
      const keypad = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.54, 0.04)), makeGlowMat(0x22d3ee, 0x06b6d4, 0.45));
      keypad.position.set(-0.22, 0.84, 0.64);
      const statusBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.84, 0.07, 0.04)), makeGlowMat(0x34d399, 0x10b981, 0.5));
      statusBar.position.set(0, 1.24, 0.64);
      modelGroup.add(keypad, statusBar);

      // Heavy chrome locking bolts
      for (const by of [0.46, 0.78, 1.1]) {
        const bolt = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 16)), brassMat);
        bolt.rotation.z = Math.PI / 2;
        bolt.position.set(0.64, by, 0.58);
        modelGroup.add(bolt);
      }

      handles.vaultDial = new THREE.Group();
      handles.vaultDial.position.set(0.28, 0.78, 0.68);
      const knob = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.18, 0.09, 20)), brassMat);
      knob.rotation.x = Math.PI / 2;
      const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.05, 0.06)), brassMat);
      handles.vaultDial.add(knob, bar);
      modelGroup.add(handles.vaultDial);
    } else if (visualStyle === 'luxe') {
      // Round Brass Bank Vault Door with 8-Spoke Wheel & Gold Bullion Bars
      const obsidianMat = track(new THREE.MeshStandardMaterial({ color: 0x1c1917, metalness: 0.65, roughness: 0.28 }));
      const housing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.92, 0.96, 1.04, 32)), obsidianMat);
      housing.rotation.x = Math.PI / 2;
      housing.position.set(0, 0.92, -0.04);
      modelGroup.add(housing);

      const roundDoor = new THREE.Mesh(track(new THREE.CylinderGeometry(0.76, 0.76, 0.16, 36)), brassMat);
      roundDoor.rotation.x = Math.PI / 2;
      roundDoor.position.set(0, 0.92, 0.5);
      modelGroup.add(roundDoor);

      handles.vaultDial = new THREE.Group();
      handles.vaultDial.position.set(0, 0.92, 0.64);
      const wheel = new THREE.Mesh(track(new THREE.TorusGeometry(0.42, 0.05, 14, 36)), obsidianMat);
      handles.vaultDial.add(wheel);
      for (let i = 0; i < 4; i += 1) {
        const spoke = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 0.84, 0.055)), brassMat);
        spoke.rotation.z = (i * Math.PI) / 4;
        handles.vaultDial.add(spoke);
      }
      const center = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 20)), obsidianMat);
      center.rotation.x = Math.PI / 2;
      handles.vaultDial.add(center);
      modelGroup.add(handles.vaultDial);

      // Stacked mini gold bullion bars in front on plinth
      const goldPositions: Array<[number, number, number]> = [
        [-0.36, 0.08, 0.82],
        [0, 0.08, 0.82],
        [0.36, 0.08, 0.82],
        [-0.18, 0.22, 0.82],
        [0.18, 0.22, 0.82],
      ];
      for (const [gx, gy, gz] of goldPositions) {
        const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 0.14, 0.2)), brassMat);
        bar.position.set(gx, gy, gz);
        modelGroup.add(bar);
      }
    } else if (visualStyle === 'pastel') {
      // Pearl Ceramic Shield Lockbox with Rose-Gold Dial & Glowing Shield Emblem
      const ceramicMat = track(
        new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.08, clearcoat: 1.0 })
      );
      const sageMat = track(new THREE.MeshStandardMaterial({ color: 0x94b9a8, roughness: 0.4 }));
      const body = new THREE.Mesh(track(new THREE.BoxGeometry(1.44, 1.38, 1.12)), ceramicMat);
      body.position.y = 0.76;
      modelGroup.add(body);
      const door = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 1.14, 0.09)), sageMat);
      door.position.set(0, 0.76, 0.56);
      modelGroup.add(door);

      handles.vaultDial = new THREE.Group();
      handles.vaultDial.position.set(0, 0.74, 0.65);
      const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.28, 0.045, 14, 36)), brassMat);
      handles.vaultDial.add(ring);
      const shield = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.16, 0)), makeGlowMat(0xfde68a, 0xf4a29e, 0.35));
      shield.scale.set(0.85, 1.1, 0.4);
      handles.vaultDial.add(shield);
      modelGroup.add(handles.vaultDial);
    } else {
      // Classic Steel Safe
      const steelMat = track(new THREE.MeshStandardMaterial({ color: isDark ? 0x475569 : 0x64748b, metalness: 0.72, roughness: 0.28 }));
      const darkSteelMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.35 }));
      const body = new THREE.Mesh(track(new THREE.BoxGeometry(1.46, 1.42, 1.18)), steelMat);
      body.position.y = 0.78;
      modelGroup.add(body);
      const doorFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.22, 1.18, 0.1)), darkSteelMat);
      doorFrame.position.set(0, 0.78, 0.58);
      modelGroup.add(doorFrame);

      handles.vaultDial = new THREE.Group();
      handles.vaultDial.position.set(0, 0.78, 0.67);
      const dialRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.32, 0.045, 14, 36)), brassMat);
      handles.vaultDial.add(dialRing);
      for (let i = 0; i < 3; i += 1) {
        const spoke = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.64, 0.04)), brassMat);
        spoke.rotation.z = (i * Math.PI) / 3;
        handles.vaultDial.add(spoke);
      }
      const centerCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 20)), brassMat);
      centerCap.rotation.x = Math.PI / 2;
      handles.vaultDial.add(centerCap);
      modelGroup.add(handles.vaultDial);

      const lamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.08, 16, 16)), makeGlowMat(handles.haloColor, accentHex, 0.35));
      lamp.position.set(0.42, 1.24, 0.63);
      modelGroup.add(lamp);
    }
  }

  return handles;
}
