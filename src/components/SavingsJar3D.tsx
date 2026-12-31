import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  buildBillSlots,
  buildCoinSlots,
  computeBillCount,
  computeCoinCount,
  computeDepositBillBurst,
  computeDepositCoinBurst,
  JAR_MAX_BILLS,
  JAR_MAX_COINS,
} from '../utils/savingsJar';
import {
  type CurrencyBreakdownItem,
  type CurrencyDenominationMeta,
  getDenominationMeta,
  pickJarBillPaletteValues,
} from '../utils/currencyDetails';
import { getBanknoteImageUrl } from '../lib/banknoteAssets';
import type { Currency, GoalVisualStyle } from '../types';
import { sanitizeGoalVisualStyle } from '../utils/goalVisual';

interface SavingsJar3DProps {
  /** Normalized progress from 0 to 1 */
  fillRatio: number;
  /** Region determines currency banknotes, charm tag, and lighting accent */
  region: 'PH' | 'TW';
  /** Curated 3D style preset for the savings jar */
  visualStyle?: GoalVisualStyle;
  /** Dark or light surface polarity for etching, stand, & lighting balance */
  isDark: boolean;
  /** Optional saved balance used to reflect real banknote colors inside the jar */
  balanceAmount?: number;
  /** Incremented each time a deposit occurs to launch coin+bill rain & fill surge */
  depositPulse: {
    key: number;
    amount: number;
    targetAmount: number;
    breakdown?: CurrencyBreakdownItem[];
  } | null;
  /** Increment to replay the money filling dramatically from empty up to current balance */
  replayKey?: number;
  /** Goal name used for accessible label */
  label: string;
  /** Visual size preset */
  size?: 'compact' | 'hero';
  /** Optional class name for outer wrapper */
  className?: string;
}

interface FallingMoney {
  mesh: THREE.Mesh;
  kind: 'coin' | 'bill';
  active: boolean;
  delay: number;
  age: number;
  x: number;
  z: number;
  startY: number;
  vx: number;
  vz: number;
  vy: number;
  swayFreq: number;
  swayAmp: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  landed: boolean;
}

interface SparkleParticle {
  mesh: THREE.Mesh;
  active: boolean;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
}

interface ImpactRipple {
  mesh: THREE.Mesh;
  active: boolean;
  age: number;
  life: number;
  y: number;
}

const CAVITY_MIN_Y = 0.25;
const CAVITY_MAX_Y = 1.94;
const CAVITY_HEIGHT = CAVITY_MAX_Y - CAVITY_MIN_Y;
const INNER_GLOW_RADIUS = 0.96;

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

function createContactShadowTexture(isDark: boolean): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 18, size / 2, size / 2, size / 2);
    g.addColorStop(0, isDark ? 'rgba(0,0,0,0.68)' : 'rgba(15,23,42,0.34)');
    g.addColorStop(0.58, isDark ? 'rgba(0,0,0,0.30)' : 'rgba(15,23,42,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Procedural brushed walnut / slate / obsidian / rose-ceramic stand texture */
function createWoodGrainTexture(
  isDark: boolean,
  visualStyle: GoalVisualStyle = 'classic'
): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (visualStyle === 'modern') {
      ctx.fillStyle = isDark ? '#334155' : '#64748b';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 4) {
        ctx.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.12)';
        ctx.fillRect(x, 0, 2, h);
      }
    } else if (visualStyle === 'luxe') {
      ctx.fillStyle = '#181411';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 3) {
        ctx.fillStyle = y % 9 === 0 ? 'rgba(245,158,11,0.16)' : 'rgba(255,255,255,0.03)';
        ctx.fillRect(0, y, w, 1.5);
      }
    } else if (visualStyle === 'pastel') {
      ctx.fillStyle = isDark ? '#e6d5ce' : '#f3e5df';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 6) {
        ctx.fillStyle = 'rgba(232,162,152,0.18)';
        ctx.fillRect(0, y, w, 1.5);
      }
    } else {
      ctx.fillStyle = isDark ? '#2a1f18' : '#6c4932';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 2) {
        const wave = Math.sin(y * 0.24) * 14;
        ctx.fillStyle =
          y % 4 === 0
            ? isDark
              ? 'rgba(16,10,7,0.45)'
              : 'rgba(58,34,19,0.28)'
            : isDark
              ? 'rgba(120,82,52,0.22)'
              : 'rgba(168,120,78,0.25)';
        ctx.fillRect(0, y + (wave % 2), w, 1.5);
      }
      // Fine vertical sheen streaks
      for (let x = 0; x < w; x += 28) {
        const g = ctx.createLinearGradient(x, 0, x + 22, 0);
        g.addColorStop(0, 'rgba(255,225,185,0)');
        g.addColorStop(0.5, isDark ? 'rgba(255,215,170,0.06)' : 'rgba(255,235,205,0.12)');
        g.addColorStop(1, 'rgba(255,225,185,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, 22, h);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Embossed coin face texture (supports currency symbol or real denomination coin like NT$50 / ₱10) */
function createCoinFaceTexture(
  symbol: string,
  opts?: { bgStart?: string; bgMid?: string; bgEnd?: string; ink?: string }
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const grad = ctx.createRadialGradient(cx - 28, cy - 32, 14, cx, cy, 128);
    grad.addColorStop(0, opts?.bgStart ? '#fef08a' : '#fde68a');
    grad.addColorStop(0.38, opts?.bgMid ?? '#f59e0b');
    grad.addColorStop(0.80, opts?.bgEnd ?? '#b45309');
    grad.addColorStop(1, opts?.bgStart ?? '#78350f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Outer minted rim
    ctx.strokeStyle = opts?.bgStart ?? '#78350f';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(cx, cy, 114, 0, Math.PI * 2);
    ctx.stroke();

    // Inner bright bevel ring
    ctx.strokeStyle = '#fcd34d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 98, 0, Math.PI * 2);
    ctx.stroke();

    // Dotted milled border
    ctx.fillStyle = '#fde047';
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 86, cy + Math.sin(a) * 86, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center currency emblem / numeral
    const isShortNum = symbol.length >= 2;
    ctx.fillStyle = '#451a03';
    ctx.font = isShortNum
      ? '800 74px ui-monospace, SFMono-Regular, Menlo, monospace'
      : '800 94px ui-serif, Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, cx + 2, cy + 7);

    ctx.fillStyle = opts?.ink ?? '#fef08a';
    ctx.fillText(symbol, cx - 2, cy + 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Crisp procedural banknote texture honoring authentic Taiwan NTD & Philippine PHP denominations */
function createDenomBanknoteTexture(
  meta: CurrencyDenominationMeta,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 240;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, meta.bgStart);
    bg.addColorStop(0.45, meta.bgMid);
    bg.addColorStop(1, meta.bgEnd);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle paper grain / security guilloche lines
    ctx.strokeStyle = 'rgba(255,255,255,0.20)';
    ctx.lineWidth = 2;
    for (let i = -40; i < w + 40; i += 24) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.quadraticCurveTo(i + 25, h * 0.5, i - 10, h);
      ctx.stroke();
    }

    // Cream inner border frame
    ctx.strokeStyle = 'rgba(255,251,235,0.88)';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.strokeStyle = 'rgba(0,0,0,0.32)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, w - 48, h - 48);

    // Holographic security band
    const band = ctx.createLinearGradient(w * 0.72, 0, w * 0.78, 0);
    band.addColorStop(0, 'rgba(255,255,255,0)');
    band.addColorStop(0.5, 'rgba(254,240,138,0.88)');
    band.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = band;
    ctx.fillRect(w * 0.71, 14, 34, h - 28);

    // Center cream oval medallion
    ctx.fillStyle = 'rgba(255,251,235,0.94)';
    ctx.beginPath();
    ctx.ellipse(w * 0.48, h * 0.51, 102, 68, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = meta.accentHex;
    ctx.lineWidth = 6;
    ctx.stroke();

    // Issuer micro-header
    ctx.fillStyle = 'rgba(255,251,235,0.9)';
    ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.issuerLabel, w * 0.48, 36);

    // Crisp currency numerals inside medallion
    const labelMain =
      meta.currency === 'PHP'
        ? `₱${meta.value.toLocaleString('en-US')}`
        : `NT$${meta.value.toLocaleString('en-US')}`;
    const labelCorner = `${meta.value}`;

    ctx.fillStyle = meta.bgStart;
    ctx.font =
      labelMain.length >= 7
        ? '800 36px ui-monospace, SFMono-Regular, Menlo, monospace'
        : '800 44px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelMain, w * 0.48, h * 0.52);

    // Corner numerals
    ctx.fillStyle = meta.inkHex;
    ctx.font = '800 30px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(labelCorner, 34, 52);
    ctx.textAlign = 'right';
    ctx.fillText(labelCorner, w - 34, h - 46);

    // Subtle fold crease highlight down the middle
    const crease = ctx.createLinearGradient(w * 0.46, 0, w * 0.54, 0);
    crease.addColorStop(0, 'rgba(0,0,0,0)');
    crease.addColorStop(0.5, 'rgba(0,0,0,0.18)');
    crease.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = crease;
    ctx.fillRect(w * 0.46, 0, w * 0.08, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy || 1);
  return tex;
}

/** Stamped brass charm tag hanging from the jar's twine collar */
function createCharmTagTexture(region: 'PH' | 'TW'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, '#fcd34d');
    g.addColorStop(0.5, '#d97706');
    g.addColorStop(1, '#92400e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, size - 36, size - 36);

    ctx.fillStyle = '#451a03';
    ctx.font = '800 84px ui-serif, Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(region === 'PH' ? '₱' : 'NT$', size / 2, size / 2 - 12);

    ctx.font = '700 28px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(region === 'PH' ? 'PHP' : 'NTD', size / 2, size / 2 + 54);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Studio softbox curved vertical reflection texture for realistic blown glass */
function createSoftboxHighlightTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const gx = ctx.createLinearGradient(0, 0, w, 0);
    gx.addColorStop(0, 'rgba(255,255,255,0)');
    gx.addColorStop(0.28, 'rgba(255,255,255,0.68)');
    gx.addColorStop(0.42, 'rgba(255,255,255,0.14)');
    gx.addColorStop(0.68, 'rgba(255,255,255,0.34)');
    gx.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gx;
    ctx.fillRect(0, 0, w, h);

    // Feather top and bottom softly
    ctx.globalCompositeOperation = 'destination-in';
    const gy = ctx.createLinearGradient(0, 0, 0, h);
    gy.addColorStop(0, 'rgba(0,0,0,0)');
    gy.addColorStop(0.14, 'rgba(0,0,0,1)');
    gy.addColorStop(0.86, 'rgba(0,0,0,1)');
    gy.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gy;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Minimal frosted side gauge ticks (25 / 50 / 75 / 100%) offset to right side of glass */
function createSideGaugeTexture(
  isDark: boolean,
  accentHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const stroke = isDark ? 'rgba(241,245,249,0.68)' : 'rgba(15,23,42,0.58)';
    const text = isDark ? 'rgba(248,250,252,0.92)' : 'rgba(15,23,42,0.88)';
    const shadow = isDark ? 'rgba(2,6,23,0.92)' : 'rgba(255,255,255,0.88)';

    // Vertical sight-glass hairline
    ctx.strokeStyle = isDark ? 'rgba(241,245,249,0.28)' : 'rgba(15,23,42,0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(64, 34);
    ctx.lineTo(64, h - 34);
    ctx.stroke();

    for (const pct of [25, 50, 75, 100]) {
      const y = h - (pct / 100) * (h - 68) - 34;
      ctx.save();
      ctx.shadowColor = shadow;
      ctx.shadowBlur = 8;
      ctx.strokeStyle = pct === 100 ? accentHex : stroke;
      ctx.lineWidth = pct === 100 ? 7 : 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(42, y);
      ctx.lineTo(88, y);
      ctx.stroke();

      ctx.fillStyle = pct === 100 ? accentHex : text;
      ctx.font = '700 32px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(`${pct}%`, 102, y);
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy || 1);
  return tex;
}

/** Gently curved folded banknote geometry matching sleek 2:1 modern notes */
function createCurvedBillGeometry(): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(0.64, 0.32, 8, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const bend = Math.cos((x / 0.32) * 1.1) * 0.042 - Math.abs(x) * 0.036;
    const twist = (x * y) * 0.18;
    pos.setZ(i, bend + twist);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Ribbed knurling bump texture for antique brass lid collar */
function createLidKnurlTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 6) {
      ctx.fillStyle = '#e5e5e5';
      ctx.fillRect(x, 0, 2.5, h);
      ctx.fillStyle = '#3f3f3f';
      ctx.fillRect(x + 3, 0, 2, h);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export const SavingsJar3D: React.FC<SavingsJar3DProps> = ({
  fillRatio,
  region,
  visualStyle,
  isDark,
  balanceAmount = 0,
  depositPulse,
  replayKey = 0,
  label,
  size = 'hero',
  className = '',
}) => {
  const safeStyle = sanitizeGoalVisualStyle(visualStyle);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const targetFillRef = useRef(Math.max(0, Math.min(1, fillRatio)));
  const regionRef = useRef(region);
  const styleRef = useRef<GoalVisualStyle>(safeStyle);
  const isDarkRef = useRef(isDark);
  const balanceRef = useRef(balanceAmount);
  const lastPulseKeyRef = useRef<number>(depositPulse?.key ?? 0);
  const lastReplayKeyRef = useRef<number>(replayKey);
  const pendingBurstRef = useRef<{
    coins: number;
    bills: number;
    celebrate: boolean;
    fromZero?: boolean;
    breakdown?: CurrencyBreakdownItem[];
  } | null>(null);
  const appearanceDirtyRef = useRef(false);
  const billPaletteDirtyRef = useRef(false);

  targetFillRef.current = Math.max(0, Math.min(1, fillRatio));
  if (balanceRef.current !== balanceAmount) {
    balanceRef.current = balanceAmount;
    billPaletteDirtyRef.current = true;
  }

  if (regionRef.current !== region || isDarkRef.current !== isDark || styleRef.current !== safeStyle) {
    regionRef.current = region;
    isDarkRef.current = isDark;
    styleRef.current = safeStyle;
    appearanceDirtyRef.current = true;
    billPaletteDirtyRef.current = true;
  }

  useEffect(() => {
    if (!depositPulse || depositPulse.key === lastPulseKeyRef.current) return;
    lastPulseKeyRef.current = depositPulse.key;
    pendingBurstRef.current = {
      coins: computeDepositCoinBurst(depositPulse.amount, depositPulse.targetAmount),
      bills: computeDepositBillBurst(depositPulse.amount, depositPulse.targetAmount),
      celebrate: targetFillRef.current >= 0.995,
      breakdown: depositPulse.breakdown,
    };
  }, [depositPulse]);

  useEffect(() => {
    if (replayKey === lastReplayKeyRef.current) return;
    lastReplayKeyRef.current = replayKey;
    pendingBurstRef.current = {
      coins: Math.max(8, Math.min(16, Math.round(targetFillRef.current * 16))),
      bills: Math.max(3, Math.min(6, Math.round(targetFillRef.current * 6))),
      celebrate: targetFillRef.current >= 0.995,
      fromZero: true,
    };
  }, [replayKey]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      const probeCanvas = document.createElement('canvas');
      const probeGl =
        probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (!probeGl) {
        setWebglFailed(true);
        return;
      }
      const software = detectSoftwareGl(probeGl);
      renderer = new THREE.WebGLRenderer({
        antialias: !software,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(software ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = isDarkRef.current ? 1.15 : 1.06;
      renderer.shadowMap.enabled = false;
    } catch {
      setWebglFailed(true);
      return;
    }

    const gl = renderer.getContext();
    const isSoftwareGl = detectSoftwareGl(gl);
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const width = Math.max(120, container.clientWidth || 280);
    const height = Math.max(160, container.clientHeight || 320);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Generous framing so open hinged brass lid + falling cash stay completely inside frame
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(0, 2.08, size === 'compact' ? 7.35 : 7.05);
    camera.lookAt(0, 1.48, 0);

    // Rich 4-point jewelry studio lighting rig (balanced so gold & banknotes stay saturated)
    const hemiLight = new THREE.HemisphereLight(0xfef3c7, 0x0f172a, isDarkRef.current ? 0.78 : 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d2, isDarkRef.current ? 2.1 : 1.85);
    keyLight.position.set(4.8, 6.4, 5.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, isDarkRef.current ? 1.55 : 0.95);
    rimLight.position.set(-4.5, 4.2, -3.6);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xfde68a, 0.42);
    fillLight.position.set(-3.2, 1.4, 4.2);
    scene.add(fillLight);

    // Subtle warm interior uplight illuminating the stacked coins & banknotes
    const innerGlowLight = new THREE.PointLight(
      regionRef.current === 'PH' ? 0x10b981 : 0x0ea5e9,
      0.55,
      3.8,
      1.8
    );
    innerGlowLight.position.set(0, 0.9, 0.3);
    scene.add(innerGlowLight);

    const jarGroup = new THREE.Group();
    scene.add(jarGroup);

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(obj: T): T => {
      disposables.push(obj);
      return obj;
    };

    // 1. Soft radial contact shadow
    let shadowTex = createContactShadowTexture(isDarkRef.current);
    const shadowGeo = track(new THREE.PlaneGeometry(3.45, 3.45));
    const shadowMat = track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: isDarkRef.current ? 0.85 : 0.45,
        depthWrite: false,
      })
    );
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.002;
    jarGroup.add(shadowPlane);

    // 2. Sculpted turned-walnut / styled pedestal stand with recessed metallic ring
    let woodTex = createWoodGrainTexture(isDarkRef.current, styleRef.current);
    const plinthPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(1.30, 0),
      new THREE.Vector2(1.33, 0.035),
      new THREE.Vector2(1.25, 0.065),
      new THREE.Vector2(1.26, 0.115),
      new THREE.Vector2(1.18, 0.155),
      new THREE.Vector2(1.06, 0.155),
      new THREE.Vector2(1.02, 0.125),
      new THREE.Vector2(0, 0.125),
    ];
    const plinthGeo = track(new THREE.LatheGeometry(plinthPts, 48));
    const plinthMat = track(
      new THREE.MeshStandardMaterial({
        map: woodTex,
        metalness: 0.12,
        roughness: 0.48,
      })
    );
    const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
    jarGroup.add(plinthMesh);

    const accentColor = regionRef.current === 'PH' ? 0x10b981 : 0x0ea5e9;
    const accentDeep = regionRef.current === 'PH' ? 0x047857 : 0x0369a1;
    const accentLight = regionRef.current === 'PH' ? 0x6ee7b7 : 0x7dd3fc;

    // Antique brass band around pedestal waist
    const plinthBrassGeo = track(new THREE.TorusGeometry(1.258, 0.017, 10, 56));
    const antiqueBrassMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xd8a346,
        metalness: 0.88,
        roughness: 0.26,
      })
    );
    const plinthBrassRing = new THREE.Mesh(plinthBrassGeo, antiqueBrassMat);
    plinthBrassRing.rotation.x = Math.PI / 2;
    plinthBrassRing.position.y = 0.095;
    jarGroup.add(plinthBrassRing);

    // Subtle glowing accent progress halo nestled on pedestal shoulder
    const plinthHaloGeo = track(new THREE.TorusGeometry(1.12, 0.014, 10, 56));
    const plinthHaloMat = track(
      new THREE.MeshStandardMaterial({
        color: accentLight,
        emissive: accentColor,
        emissiveIntensity: 0.65,
        metalness: 0.3,
        roughness: 0.25,
      })
    );
    const plinthHalo = new THREE.Mesh(plinthHaloGeo, plinthHaloMat);
    plinthHalo.rotation.x = Math.PI / 2;
    plinthHalo.position.y = 0.156;
    jarGroup.add(plinthHalo);

    // 3. Subtle crystal-clear inner energy glow column (NEVER hides the coins/bills!)
    const glowGeo = track(new THREE.CylinderGeometry(INNER_GLOW_RADIUS, INNER_GLOW_RADIUS, 1, 32, 1, true));
    glowGeo.translate(0, 0.5, 0);
    const glowMat = track(
      new THREE.MeshBasicMaterial({
        color: accentColor,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const glowColumn = new THREE.Mesh(glowGeo, glowMat);
    glowColumn.position.y = CAVITY_MIN_Y;
    glowColumn.renderOrder = 3;
    jarGroup.add(glowColumn);

    // Luminous top fill-line ring marking exact progress right at top of money mound
    const fillRingGeo = track(new THREE.TorusGeometry(INNER_GLOW_RADIUS - 0.01, 0.018, 10, 48));
    const fillRingMat = track(
      new THREE.MeshStandardMaterial({
        color: accentLight,
        emissive: accentColor,
        emissiveIntensity: 0.85,
        roughness: 0.2,
        metalness: 0.2,
        transparent: true,
        opacity: 0.9,
      })
    );
    const fillRingMesh = new THREE.Mesh(fillRingGeo, fillRingMat);
    fillRingMesh.rotation.x = Math.PI / 2;
    fillRingMesh.renderOrder = 5;
    jarGroup.add(fillRingMesh);

    // 4. DENSE EMBOSSED GOLD COINS (InstancedMesh, rising tightly from bottom up)
    let coinFaceTex = createCoinFaceTexture(regionRef.current === 'PH' ? '₱' : '$');
    const coinEdgeMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        metalness: 0.86,
        roughness: 0.24,
        emissive: 0x451a03,
        emissiveIntensity: 0.08,
      })
    );
    const coinFaceMat = track(
      new THREE.MeshStandardMaterial({
        map: coinFaceTex,
        metalness: 0.62,
        roughness: 0.26,
        emissive: 0x451a03,
        emissiveIntensity: 0.05,
      })
    );
    const coinGeo = track(new THREE.CylinderGeometry(0.185, 0.185, 0.056, 20));
    const coinsMesh = new THREE.InstancedMesh(
      coinGeo,
      [coinEdgeMat, coinFaceMat, coinFaceMat],
      JAR_MAX_COINS
    );
    coinsMesh.frustumCulled = false;
    coinsMesh.renderOrder = 1;
    const coinSlots = buildCoinSlots(JAR_MAX_COINS, CAVITY_MIN_Y + 0.032, 1.62, 0.78);
    const _color = new THREE.Color();
    for (let i = 0; i < JAR_MAX_COINS; i++) {
      _color.setScalar(0.92 * coinSlots[i].tint);
      coinsMesh.setColorAt(i, _color);
    }
    if (coinsMesh.instanceColor) coinsMesh.instanceColor.needsUpdate = true;
    jarGroup.add(coinsMesh);

    // 5. FOLDED & CURVED REAL BANKNOTES (Multi-color authentic NTD / PHP stacks tucked along glass!)
    const billTexCache = new Map<string, THREE.Texture>();
    const billMatCache = new Map<string, THREE.MeshStandardMaterial>();
    const coinTexCache = new Map<string, THREE.CanvasTexture>();
    const coinMatCache = new Map<string, THREE.MeshStandardMaterial>();

    const texLoader = new THREE.TextureLoader();

    const getDenomBillMaterial = (meta: CurrencyDenominationMeta): THREE.MeshStandardMaterial => {
      const key = `${meta.currency}-${meta.value}`;
      const existing = billMatCache.get(key);
      if (existing) return existing;

      // Immediate fallback canvas texture so frame 1 is never blank
      const fallbackTex = createDenomBanknoteTexture(meta, maxAnisotropy);
      billTexCache.set(key, fallbackTex);
      const mat = new THREE.MeshStandardMaterial({
        map: fallbackTex,
        color: 0xffffff,
        roughness: 0.72,
        metalness: 0.03,
        side: THREE.DoubleSide,
      });
      billMatCache.set(key, mat);

      // Upgrade seamlessly to high-resolution engraved specimen banknote artwork
      const imageUrl = getBanknoteImageUrl(meta.currency, meta.value);
      if (imageUrl) {
        texLoader.load(
          imageUrl,
          (loadedTex) => {
            if (disposed) {
              loadedTex.dispose();
              return;
            }
            loadedTex.colorSpace = THREE.SRGBColorSpace;
            loadedTex.anisotropy = Math.min(8, maxAnisotropy || 1);
            const prev = billTexCache.get(key);
            billTexCache.set(key, loadedTex);
            mat.map = loadedTex;
            mat.color.setHex(0xf8fafc);
            mat.needsUpdate = true;
            if (prev && prev !== loadedTex) prev.dispose();
          },
          undefined,
          () => {
            // Keep procedural fallback if image fails to load
          }
        );
      }

      return mat;
    };

    const getDenomCoinFaceMaterial = (meta: CurrencyDenominationMeta): THREE.MeshStandardMaterial => {
      const key = `${meta.currency}-c-${meta.value}`;
      const existing = coinMatCache.get(key);
      if (existing) return existing;
      const sym = meta.currency === 'PHP' ? `₱${meta.value}` : `${meta.value}`;
      const tex = createCoinFaceTexture(sym, {
        bgStart: meta.bgStart,
        bgMid: meta.bgMid,
        bgEnd: meta.bgEnd,
        ink: meta.inkHex,
      });
      coinTexCache.set(key, tex);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        metalness: 0.66,
        roughness: 0.25,
        emissive: 0x3b1f07,
        emissiveIntensity: 0.05,
      });
      coinMatCache.set(key, mat);
      return mat;
    };

    const preloadCurrencyBillMaterials = (curr: Currency) => {
      const vals = curr === 'NTD' ? [1000, 500, 100] : [1000, 500, 200];
      for (const val of vals) {
        const meta = getDenominationMeta(curr, val);
        if (meta) getDenomBillMaterial(meta);
      }
    };

    const resolveJarBillMats = (): THREE.MeshStandardMaterial[] => {
      const curr: Currency = regionRef.current === 'PH' ? 'PHP' : 'NTD';
      const fallbackVals = curr === 'NTD' ? [1000, 500, 100] : [1000, 500, 200];
      const chosenVals = pickJarBillPaletteValues(balanceRef.current, curr);
      const paddedVals = [...chosenVals, ...fallbackVals]
        .filter((v, idx, arr) => arr.indexOf(v) === idx)
        .slice(0, 3);
      return paddedVals.map((val) => {
        const meta =
          getDenominationMeta(curr, val) ??
          getDenominationMeta(curr, fallbackVals[0])!;
        return getDenomBillMaterial(meta);
      });
    };

    // Preload all core modern banknotes up front so first falling bill never flashes fallback art
    preloadCurrencyBillMaterials(regionRef.current === 'PH' ? 'PHP' : 'NTD');
    const initialBillMats = resolveJarBillMats();
    const billGeo = track(createCurvedBillGeometry());
    const billSlots = buildBillSlots(JAR_MAX_BILLS, CAVITY_MIN_Y + 0.11, 1.48, 0.66);
    const BILL_GROUPS = 3;
    const perGroupCap = Math.ceil(JAR_MAX_BILLS / BILL_GROUPS);
    const billMeshes: THREE.InstancedMesh[] = [];
    for (let g = 0; g < BILL_GROUPS; g++) {
      const bm = new THREE.InstancedMesh(billGeo, initialBillMats[g % initialBillMats.length], perGroupCap);
      bm.frustumCulled = false;
      bm.renderOrder = 2;
      jarGroup.add(bm);
      billMeshes.push(bm);
    }
    const defaultBillMat = initialBillMats[0];

    // 6. Sculpted Artisan Vault Glass Body (LatheGeometry with wide rounded shoulders & rolled lip)
    const jarProfile = [
      new THREE.Vector2(0.0, 0.13),
      new THREE.Vector2(0.84, 0.13),
      new THREE.Vector2(0.99, 0.165),
      new THREE.Vector2(1.05, 0.25),
      new THREE.Vector2(1.04, 0.42),
      new THREE.Vector2(1.06, 0.92),
      new THREE.Vector2(1.075, 1.56),
      new THREE.Vector2(1.06, 1.88),
      new THREE.Vector2(0.99, 2.04),
      new THREE.Vector2(0.84, 2.16),
      new THREE.Vector2(0.70, 2.24),
      new THREE.Vector2(0.68, 2.31),
      new THREE.Vector2(0.735, 2.35),
      new THREE.Vector2(0.695, 2.38),
    ];
    const jarGeo = track(new THREE.LatheGeometry(jarProfile, 52));
    const glassMat = track(
      new THREE.MeshPhysicalMaterial({
        color: isDarkRef.current ? 0xcbeafe : 0xe2e8f0,
        roughness: 0.05,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        ior: 1.52,
        envMapIntensity: isDarkRef.current ? 1.55 : 1.35,
        transparent: true,
        opacity: isDarkRef.current ? 0.13 : 0.15,
        depthWrite: false,
        side: THREE.FrontSide,
      })
    );
    const jarGlassMesh = new THREE.Mesh(jarGeo, glassMat);
    jarGlassMesh.renderOrder = 6;
    jarGroup.add(jarGlassMesh);

    // Subtle glass inner-wall rim edge thickness at heel & shoulder
    const heelGlassGeo = track(new THREE.TorusGeometry(0.985, 0.044, 12, 48));
    const glassEdgeMat = track(
      new THREE.MeshPhysicalMaterial({
        color: isDarkRef.current ? 0xbae6fd : 0xcbd5e1,
        roughness: 0.08,
        metalness: 0.06,
        clearcoat: 1,
        transparent: true,
        opacity: isDarkRef.current ? 0.30 : 0.36,
        depthWrite: false,
      })
    );
    const heelGlassRing = new THREE.Mesh(heelGlassGeo, glassEdgeMat);
    heelGlassRing.rotation.x = Math.PI / 2;
    heelGlassRing.position.y = 0.215;
    heelGlassRing.renderOrder = 5;
    jarGroup.add(heelGlassRing);

    // Soft curved studio softbox reflections for unmistakable blown-glass realism
    const softboxTex = track(createSoftboxHighlightTexture());
    const softboxLeftGeo = track(
      new THREE.CylinderGeometry(1.084, 1.064, 1.54, 12, 1, true, -0.88, 0.30)
    );
    const softboxLeftMat = track(
      new THREE.MeshBasicMaterial({
        map: softboxTex,
        transparent: true,
        opacity: isDarkRef.current ? 0.42 : 0.62,
        depthWrite: false,
        side: THREE.FrontSide,
      })
    );
    const softboxLeft = new THREE.Mesh(softboxLeftGeo, softboxLeftMat);
    softboxLeft.position.y = 1.18;
    softboxLeft.renderOrder = 7;
    jarGroup.add(softboxLeft);

    const softboxRightGeo = track(
      new THREE.CylinderGeometry(1.084, 1.064, 1.32, 8, 1, true, 0.92, 0.14)
    );
    const softboxRightMat = track(
      new THREE.MeshBasicMaterial({
        map: softboxTex,
        transparent: true,
        opacity: isDarkRef.current ? 0.20 : 0.32,
        depthWrite: false,
        side: THREE.FrontSide,
      })
    );
    const softboxRight = new THREE.Mesh(softboxRightGeo, softboxRightMat);
    softboxRight.position.y = 1.18;
    softboxRight.renderOrder = 7;
    jarGroup.add(softboxRight);

    // 7. Side-offset etched level gauge (keeps front belly wide open & angles labels cleanly forward)
    const gaugeHex = regionRef.current === 'PH' ? '#34d399' : '#38bdf8';
    let gaugeTex = createSideGaugeTexture(isDarkRef.current, gaugeHex, maxAnisotropy);
    const gaugeGeo = track(
      new THREE.CylinderGeometry(1.088, 1.072, CAVITY_HEIGHT + 0.18, 20, 1, true, 0.22, 0.56)
    );
    const gaugeMat = track(
      new THREE.MeshBasicMaterial({
        map: gaugeTex,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        side: THREE.FrontSide,
      })
    );
    const gaugeMesh = new THREE.Mesh(gaugeGeo, gaugeMat);
    gaugeMesh.position.y = CAVITY_MIN_Y + CAVITY_HEIGHT / 2;
    gaugeMesh.renderOrder = 9;
    jarGroup.add(gaugeMesh);

    // 8. Antique brass neck collar + braided twine + dangling currency charm tag
    const neckCollarGeo = track(new THREE.CylinderGeometry(0.735, 0.725, 0.13, 44, 1, true));
    const neckCollarMesh = new THREE.Mesh(neckCollarGeo, antiqueBrassMat);
    neckCollarMesh.position.y = 2.25;
    jarGroup.add(neckCollarMesh);

    // Braided leather/twine cord loops around neck
    const twineMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xa16207,
        roughness: 0.92,
        metalness: 0.04,
      })
    );
    for (let i = 0; i < 2; i++) {
      const twineGeo = track(new THREE.TorusGeometry(0.745, 0.022, 8, 44));
      const twine = new THREE.Mesh(twineGeo, twineMat);
      twine.rotation.x = Math.PI / 2;
      twine.rotation.y = i === 0 ? 0.04 : -0.05;
      twine.position.y = 2.165 + i * 0.042;
      jarGroup.add(twine);
    }

    // Dangling brass medallion tag on front-left shoulder
    const charmGroup = new THREE.Group();
    charmGroup.position.set(-0.56, 2.17, 0.56);
    charmGroup.rotation.y = -0.62;
    jarGroup.add(charmGroup);

    const cordGeo = track(new THREE.CylinderGeometry(0.011, 0.011, 0.24, 6));
    const cordMesh = new THREE.Mesh(cordGeo, twineMat);
    cordMesh.position.y = -0.10;
    cordMesh.rotation.z = 0.2;
    charmGroup.add(cordMesh);

    let charmTex = createCharmTagTexture(regionRef.current);
    const tagGeo = track(new THREE.BoxGeometry(0.28, 0.30, 0.032));
    const tagFrontMat = track(
      new THREE.MeshStandardMaterial({
        map: charmTex,
        metalness: 0.72,
        roughness: 0.28,
      })
    );
    const tagMesh = new THREE.Mesh(tagGeo, [
      antiqueBrassMat,
      antiqueBrassMat,
      antiqueBrassMat,
      antiqueBrassMat,
      tagFrontMat,
      tagFrontMat,
    ]);
    tagMesh.position.set(-0.02, -0.34, 0.04);
    tagMesh.rotation.x = -0.32;
    tagMesh.rotation.z = 0.08;
    charmGroup.add(tagMesh);

    // 9. Hinged Artisan Crown Lid (pivots cleanly at back rim so lid stays inside frame!)
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 2.34, -0.70);
    jarGroup.add(lidPivot);

    const knurlTex = track(createLidKnurlTexture());
    const lidBrassMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xe3b152,
        metalness: 0.88,
        roughness: 0.26,
        bumpMap: knurlTex,
        bumpScale: 0.018,
      })
    );
    const lidWoodMat = track(
      new THREE.MeshStandardMaterial({
        map: woodTex,
        metalness: 0.14,
        roughness: 0.42,
      })
    );

    const lidBody = new THREE.Group();
    lidBody.position.set(0, 0, 0.70);
    lidPivot.add(lidBody);

    // Knurled brass skirt rim
    const lidSkirtGeo = track(new THREE.CylinderGeometry(0.79, 0.76, 0.20, 44));
    const lidSkirt = new THREE.Mesh(lidSkirtGeo, lidBrassMat);
    lidSkirt.position.y = 0.09;
    lidBody.add(lidSkirt);

    // Domed walnut inlay crown top
    const lidCrownGeo = track(new THREE.CylinderGeometry(0.72, 0.78, 0.085, 44));
    const lidCrown = new THREE.Mesh(lidCrownGeo, lidWoodMat);
    lidCrown.position.y = 0.22;
    lidBody.add(lidCrown);

    // Raised brass coin-slot bezel
    const slotBezelGeo = track(new THREE.BoxGeometry(0.54, 0.045, 0.15));
    const slotBezel = new THREE.Mesh(slotBezelGeo, antiqueBrassMat);
    slotBezel.position.y = 0.265;
    lidBody.add(slotBezel);

    const slotInnerGeo = track(new THREE.BoxGeometry(0.45, 0.032, 0.068));
    const slotInnerMat = track(
      new THREE.MeshStandardMaterial({ color: 0x160f06, roughness: 0.9, metalness: 0.1 })
    );
    const slotInner = new THREE.Mesh(slotInnerGeo, slotInnerMat);
    slotInner.position.y = 0.278;
    lidBody.add(slotInner);

    // Back wire-bail hinge knuckle detail
    const hingeGeo = track(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 12));
    const hingeMesh = new THREE.Mesh(hingeGeo, antiqueBrassMat);
    hingeMesh.rotation.z = Math.PI / 2;
    hingeMesh.position.set(0, 0.02, -0.72);
    lidBody.add(hingeMesh);

    // 10. Pooled falling money stream (BOTH gleaming coins AND fluttering banknotes!)
    const fallingList: FallingMoney[] = [];
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(coinGeo, [coinEdgeMat, coinFaceMat, coinFaceMat]);
      m.visible = false;
      m.renderOrder = 5;
      jarGroup.add(m);
      fallingList.push({
        mesh: m,
        kind: 'coin',
        active: false,
        delay: 0,
        age: 0,
        x: 0,
        z: 0,
        startY: 3.3,
        vx: 0,
        vz: 0,
        vy: 0,
        swayFreq: 5,
        swayAmp: 0.08,
        spinX: 6,
        spinY: 4,
        spinZ: 4,
        landed: false,
      });
    }
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(billGeo, defaultBillMat);
      m.visible = false;
      m.renderOrder = 5;
      jarGroup.add(m);
      fallingList.push({
        mesh: m,
        kind: 'bill',
        active: false,
        delay: 0,
        age: 0,
        x: 0,
        z: 0,
        startY: 3.4,
        vx: 0,
        vz: 0,
        vy: 0,
        swayFreq: 4.5,
        swayAmp: 0.22,
        spinX: 2.8,
        spinY: 2.2,
        spinZ: 3.1,
        landed: false,
      });
    }

    // 11. Expanding golden impact ripple rings when money splashes into pile
    const rippleGeo = track(new THREE.TorusGeometry(0.28, 0.022, 8, 36));
    const ripples: ImpactRipple[] = [];
    for (let i = 0; i < 4; i++) {
      const rMat = track(
        new THREE.MeshBasicMaterial({
          color: 0xfde68a,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      const rm = new THREE.Mesh(rippleGeo, rMat);
      rm.rotation.x = Math.PI / 2;
      rm.visible = false;
      rm.renderOrder = 8;
      jarGroup.add(rm);
      ripples.push({ mesh: rm, active: false, age: 0, life: 0.55, y: 0.4 });
    }

    // 12. Celebration golden sparkles
    const sparkGeo = track(new THREE.OctahedronGeometry(0.055, 0));
    const sparkMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.0,
        metalness: 0.4,
        roughness: 0.2,
      })
    );
    const sparkles: SparkleParticle[] = [];
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(sparkGeo, sparkMat);
      m.visible = false;
      m.renderOrder = 10;
      jarGroup.add(m);
      sparkles.push({ mesh: m, active: false, age: 0, life: 1.15, vx: 0, vy: 0, vz: 0 });
    }

    const _dummy = new THREE.Object3D();

    let displayedFill = targetFillRef.current;
    let fillVelocity = 0;
    let surgeGlow = 0;
    let bounceScale = 0;
    let lidOpenCurrent = 0;
    let spinOffsetY = 0;
    let spinVelY = 0;
    let isDragging = false;
    let lastPointerX = 0;
    let clockTime = 0;
    let lastFrameMs = performance.now();
    let disposed = false;
    let rafId: number | null = null;
    let timerId: number | null = null;
    let nextRippleIdx = 0;

    const spawnRipple = (y: number) => {
      const r = ripples[nextRippleIdx % ripples.length];
      nextRippleIdx++;
      r.active = true;
      r.age = 0;
      r.life = 0.52;
      r.y = y;
      r.mesh.position.y = y;
      r.mesh.scale.setScalar(0.5);
      r.mesh.visible = true;
    };

    const spawnCelebrationSparkles = (count: number, baseY: number) => {
      let launched = 0;
      for (const sp of sparkles) {
        if (launched >= count) break;
        const a = (launched / count) * Math.PI * 2 + clockTime * 0.6;
        const speed = 1.15 + (launched % 4) * 0.36;
        sp.active = true;
        sp.age = 0;
        sp.life = 1.05 + (launched % 3) * 0.28;
        sp.vx = Math.cos(a) * speed;
        sp.vy = 1.75 + (launched % 4) * 0.42;
        sp.vz = Math.sin(a) * speed;
        sp.mesh.position.set(Math.cos(a) * 0.48, baseY, Math.sin(a) * 0.48);
        sp.mesh.scale.setScalar(1);
        sp.mesh.visible = true;
        launched++;
      }
    };

    const triggerMoneyPour = (
      coinCount: number,
      billCount: number,
      celebrate: boolean,
      fromZero = false,
      breakdown?: CurrencyBreakdownItem[]
    ) => {
      if (fromZero) {
        displayedFill = 0.02;
        fillVelocity = 0.08;
      }

      // Clear any previous falling items so stale bills never mix with a pure coin deposit
      for (const item of fallingList) {
        item.active = false;
        item.mesh.visible = false;
        item.landed = false;
      }

      // Expand exact bill & coin denomination queues from the deposit breakdown
      // (compute take before pushing so loop bound never shrinks mid-iteration!)
      const billQueue: CurrencyDenominationMeta[] = [];
      const coinQueue: CurrencyDenominationMeta[] = [];
      if (breakdown && breakdown.length > 0) {
        for (const item of breakdown) {
          if (item.meta.kind === 'bill') {
            const take = Math.min(item.count, Math.max(0, 6 - billQueue.length));
            for (let k = 0; k < take; k++) {
              billQueue.push(item.meta);
            }
          } else {
            const take = Math.min(item.count, Math.max(0, 16 - coinQueue.length));
            for (let k = 0; k < take; k++) {
              coinQueue.push(item.meta);
            }
          }
        }
      }

      const finalCoinCount =
        breakdown && breakdown.length > 0
          ? coinQueue.length > 0
            ? Math.min(16, Math.max(coinQueue.length, billQueue.length === 0 ? Math.min(16, coinCount) : coinQueue.length))
            : billQueue.length > 0
              ? 0
              : coinCount
          : coinCount;

      const finalBillCount =
        breakdown && breakdown.length > 0
          ? Math.min(6, billQueue.length)
          : billCount;

      // Normal deposits hand off smoothly right inside the open jar mouth as the 2D pop-up arcs down
      const has2DPopup = !fromZero && Boolean(breakdown && breakdown.length > 0);
      const baseCoinDelay = has2DPopup ? 0.38 : 0.06;
      const baseBillDelay = has2DPopup ? 0.42 : 0.04;
      const baseCoinStartY = has2DPopup ? 2.62 : 3.25;
      const baseBillStartY = has2DPopup ? 2.72 : 3.45;

      let launchedCoins = 0;
      let launchedBills = 0;
      for (const item of fallingList) {
        if (item.kind === 'coin' && launchedCoins < finalCoinCount) {
          const i = launchedCoins++;
          const a = (i / Math.max(1, finalCoinCount)) * Math.PI * 2 + clockTime;
          const r = 0.08 + (i % 3) * 0.14;
          const cMeta = coinQueue.length > 0 ? coinQueue[i % coinQueue.length] : null;
          item.mesh.material = cMeta
            ? [coinEdgeMat, getDenomCoinFaceMaterial(cMeta), getDenomCoinFaceMaterial(cMeta)]
            : [coinEdgeMat, coinFaceMat, coinFaceMat];
          item.mesh.scale.setScalar(cMeta && finalBillCount === 0 ? 1.14 : 1.0);
          item.active = true;
          item.delay = baseCoinDelay + i * 0.055;
          item.age = 0;
          item.landed = false;
          item.x = Math.cos(a) * r;
          item.z = Math.sin(a) * r;
          item.startY = baseCoinStartY + (i % 3) * 0.14;
          item.vx = (Math.random() - 0.5) * 0.18;
          item.vz = (Math.random() - 0.5) * 0.18;
          item.vy = -0.35;
          item.spinX = 5.5 + (i % 3) * 2.1;
          item.spinY = 3.8;
          item.spinZ = (i % 2 === 0 ? 1 : -1) * 4.2;
          item.mesh.visible = false;
        } else if (item.kind === 'bill' && launchedBills < finalBillCount) {
          const i = launchedBills++;
          const a = (i / Math.max(1, finalBillCount)) * Math.PI * 2 + 0.4 + clockTime;
          const r = finalBillCount === 1 ? 0.04 : 0.10 + (i % 2) * 0.15;
          const bMeta = billQueue.length > 0 ? billQueue[i % billQueue.length] : null;
          item.mesh.material = bMeta
            ? getDenomBillMaterial(bMeta)
            : resolveJarBillMats()[i % 3];
          item.mesh.scale.setScalar(finalBillCount === 1 ? 1.12 : 0.98);
          item.active = true;
          item.delay = baseBillDelay + i * 0.11;
          item.age = 0;
          item.landed = false;
          item.x = Math.cos(a) * r;
          item.z = Math.sin(a) * r;
          item.startY = baseBillStartY + (i % 2) * 0.16;
          item.vx = (Math.random() - 0.5) * 0.14;
          item.vz = (Math.random() - 0.5) * 0.14;
          item.vy = -0.95;
          item.swayFreq = 4.2 + i * 0.6;
          item.swayAmp = finalBillCount === 1 ? 0.10 : 0.15;
          item.spinX = 2.4 + (i % 2) * 1.1;
          item.spinY = 1.8 + i * 0.5;
          item.spinZ = (i % 2 === 0 ? 1 : -1) * 2.5;
          item.mesh.visible = false;
        }
      }

      surgeGlow = 1.0;
      spinVelY += 0.9;
      if (celebrate) {
        spawnCelebrationSparkles(22, 2.38);
      } else {
        spawnCelebrationSparkles(8, 2.32);
      }
    };

    const updateMoneyPile = (fillVal: number) => {
      const visibleCoins = computeCoinCount(fillVal, JAR_MAX_COINS);
      const topCapY = CAVITY_MIN_Y + Math.max(0.06, fillVal * CAVITY_HEIGHT);

      for (let i = 0; i < JAR_MAX_COINS; i++) {
        if (i < visibleCoins) {
          const s = coinSlots[i];
          const progressScale = fillVal > 0 ? Math.min(1, (s.y - CAVITY_MIN_Y) / 1.62) : 0;
          // Stack densely from the base right up to the live fill line!
          const y = CAVITY_MIN_Y + 0.032 + progressScale * Math.max(0.05, fillVal * (CAVITY_HEIGHT - 0.06));
          _dummy.position.set(s.x, Math.min(topCapY - 0.02, y), s.z);
          _dummy.rotation.set(s.tiltX, s.rotY, s.tiltZ);
          _dummy.scale.setScalar(1);
        } else {
          _dummy.position.set(0, -10, 0);
          _dummy.scale.setScalar(0.001);
        }
        _dummy.updateMatrix();
        coinsMesh.setMatrixAt(i, _dummy.matrix);
      }
      coinsMesh.instanceMatrix.needsUpdate = true;

      const visibleBills = computeBillCount(fillVal, JAR_MAX_BILLS);
      const groupIndices = [0, 0, 0];
      for (let i = 0; i < JAR_MAX_BILLS; i++) {
        const g = i % BILL_GROUPS;
        const slotIdx = groupIndices[g]++;
        if (slotIdx >= perGroupCap) continue;
        if (i < visibleBills) {
          const b = billSlots[i];
          const progressScale = Math.min(1, Math.max(0, (b.y - (CAVITY_MIN_Y + 0.11)) / 1.48));
          const y = CAVITY_MIN_Y + 0.10 + progressScale * Math.max(0.06, fillVal * (CAVITY_HEIGHT - 0.15));
          _dummy.position.set(b.x, Math.min(topCapY - 0.04, y), b.z);
          _dummy.rotation.set(b.rotX, b.rotY, b.rotZ);
          _dummy.scale.setScalar(b.scale);
        } else {
          _dummy.position.set(0, -10, 0);
          _dummy.scale.setScalar(0.001);
        }
        _dummy.updateMatrix();
        billMeshes[g].setMatrixAt(slotIdx, _dummy.matrix);
      }
      for (let g = 0; g < BILL_GROUPS; g++) {
        billMeshes[g].instanceMatrix.needsUpdate = true;
      }
    };

    const syncAppearance = () => {
      const dark = isDarkRef.current;
      const isPh = regionRef.current === 'PH';
      const st = styleRef.current;
      const primary =
        st === 'modern'
          ? 0x38bdf8
          : st === 'luxe'
            ? 0xf59e0b
            : st === 'pastel'
              ? 0xe8a298
              : isPh
                ? 0x10b981
                : 0x0ea5e9;
      const light =
        st === 'modern'
          ? 0xbae6fd
          : st === 'luxe'
            ? 0xfde68a
            : st === 'pastel'
              ? 0xfbcfe8
              : isPh
                ? 0x6ee7b7
                : 0x7dd3fc;
      const metalHex =
        st === 'modern'
          ? 0xcbd5e1
          : st === 'luxe'
            ? 0xfbbf24
            : st === 'pastel'
              ? 0xe6a8a0
              : 0xd8a346;
      const gaugeHexStr =
        st === 'modern'
          ? '#38bdf8'
          : st === 'luxe'
            ? '#fbbf24'
            : st === 'pastel'
              ? '#f4a29e'
              : isPh
                ? '#34d399'
                : '#38bdf8';

      renderer.toneMappingExposure = dark ? 1.12 : 1.04;
      hemiLight.intensity = dark ? 0.78 : 1.05;
      keyLight.intensity = dark ? 2.1 : 1.85;
      rimLight.intensity = dark ? 1.55 : 0.95;
      innerGlowLight.color.setHex(primary);

      shadowMat.opacity = dark ? 0.85 : 0.45;
      const nextShadowTex = createContactShadowTexture(dark);
      shadowMat.map = nextShadowTex;
      shadowMat.needsUpdate = true;
      shadowTex.dispose();
      shadowTex = nextShadowTex;

      const nextWoodTex = createWoodGrainTexture(dark, st);
      plinthMat.map = nextWoodTex;
      lidWoodMat.map = nextWoodTex;
      plinthMat.metalness = st === 'modern' ? 0.55 : st === 'pastel' ? 0.08 : 0.14;
      plinthMat.roughness = st === 'modern' ? 0.28 : st === 'pastel' ? 0.24 : 0.46;
      lidWoodMat.metalness = plinthMat.metalness;
      lidWoodMat.roughness = plinthMat.roughness;
      plinthMat.needsUpdate = true;
      lidWoodMat.needsUpdate = true;
      woodTex.dispose();
      woodTex = nextWoodTex;

      antiqueBrassMat.color.setHex(metalHex);
      lidBrassMat.color.setHex(metalHex);
      plinthHaloMat.color.setHex(light);
      plinthHaloMat.emissive.setHex(primary);
      glowMat.color.setHex(primary);
      fillRingMat.color.setHex(light);
      fillRingMat.emissive.setHex(primary);

      glassMat.color.setHex(
        st === 'luxe'
          ? 0xfef3c7
          : st === 'pastel'
            ? 0xfce7f3
            : st === 'modern'
              ? 0xe0f2fe
              : dark
                ? 0xcbeafe
                : 0xe2e8f0
      );
      glassMat.roughness = st === 'modern' ? 0.22 : 0.05;
      glassMat.opacity = st === 'modern' ? 0.2 : dark ? 0.13 : 0.15;
      glassEdgeMat.color.setHex(st === 'luxe' ? 0xfde68a : st === 'pastel' ? 0xfbcfe8 : dark ? 0xbae6fd : 0xcbd5e1);
      glassEdgeMat.opacity = dark ? 0.30 : 0.36;
      softboxLeftMat.opacity = dark ? 0.42 : 0.62;
      softboxRightMat.opacity = dark ? 0.20 : 0.32;

      const nextCoinTex = createCoinFaceTexture(isPh ? '₱' : '$');
      coinFaceMat.map = nextCoinTex;
      coinFaceMat.needsUpdate = true;
      coinFaceTex.dispose();
      coinFaceTex = nextCoinTex;

      preloadCurrencyBillMaterials(isPh ? 'PHP' : 'NTD');
      const updatedBillMats = resolveJarBillMats();
      for (let g = 0; g < BILL_GROUPS; g++) {
        billMeshes[g].material = updatedBillMats[g % updatedBillMats.length];
      }

      const nextCharmTex = createCharmTagTexture(regionRef.current);
      tagFrontMat.map = nextCharmTex;
      tagFrontMat.needsUpdate = true;
      charmTex.dispose();
      charmTex = nextCharmTex;

      const nextGaugeTex = createSideGaugeTexture(dark, gaugeHexStr, maxAnisotropy);
      gaugeMat.map = nextGaugeTex;
      gaugeMat.needsUpdate = true;
      gaugeTex.dispose();
      gaugeTex = nextGaugeTex;

      appearanceDirtyRef.current = false;
      billPaletteDirtyRef.current = false;
    };

    const syncBillPalette = () => {
      const updatedBillMats = resolveJarBillMats();
      for (let g = 0; g < BILL_GROUPS; g++) {
        if (billMeshes[g].material !== updatedBillMats[g % updatedBillMats.length]) {
          billMeshes[g].material = updatedBillMats[g % updatedBillMats.length];
        }
      }
      billPaletteDirtyRef.current = false;
    };

    if (styleRef.current !== 'classic') {
      syncAppearance();
    }
    updateMoneyPile(displayedFill);

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      lastPointerX = e.clientX;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - lastPointerX;
      lastPointerX = e.clientX;
      spinOffsetY += dx * 0.012;
      spinVelY = dx * 0.08;
    };
    const onPointerUp = () => {
      isDragging = false;
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });

    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed) return;
      for (const entry of entries) {
        const w = Math.max(120, Math.floor(entry.contentRect.width));
        const h = Math.max(160, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(container);

    const afterDraw = (cb: () => void) => {
      if (disposed) return;
      if (!isSoftwareGl) {
        rafId = requestAnimationFrame(cb);
        return;
      }
      const gl2 = gl as WebGL2RenderingContext;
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
          const status = gl2.getSyncParameter(sync, gl2.SYNC_STATUS);
          if (status === gl2.SIGNALED || status === gl2.WAIT_FAILED) {
            gl2.deleteSync(sync);
            timerId = window.setTimeout(cb, 80);
          } else {
            timerId = window.setTimeout(poll, 16);
          }
        };
        timerId = window.setTimeout(poll, 16);
      } else {
        timerId = window.setTimeout(cb, 120);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameMs) / 1000));
      lastFrameMs = now;
      clockTime += dt;

      if (appearanceDirtyRef.current) {
        syncAppearance();
      } else if (billPaletteDirtyRef.current) {
        syncBillPalette();
      }

      if (pendingBurstRef.current) {
        const b = pendingBurstRef.current;
        pendingBurstRef.current = null;
        triggerMoneyPour(b.coins, b.bills, b.celebrate, Boolean(b.fromZero), b.breakdown);
      }

      // Smooth damped spring fill rise toward targetFillRef.current
      const diff = targetFillRef.current - displayedFill;
      const stiffness = 11.5;
      const damping = 5.2;
      fillVelocity += (diff * stiffness - fillVelocity * damping) * dt;
      displayedFill = Math.max(0, Math.min(1.02, displayedFill + fillVelocity * dt));
      if (Math.abs(diff) < 0.001 && Math.abs(fillVelocity) < 0.001) {
        displayedFill = targetFillRef.current;
        fillVelocity = 0;
      }

      const safeFill = Math.max(0, Math.min(1, displayedFill));
      const fillHeight = Math.max(0.004, safeFill * CAVITY_HEIGHT);
      const surfaceY = CAVITY_MIN_Y + fillHeight;

      glowColumn.visible = safeFill > 0.01;
      glowColumn.scale.y = fillHeight;
      glowMat.opacity = 0.09 + surgeGlow * 0.14;

      fillRingMesh.visible = safeFill > 0.01;
      fillRingMesh.position.y = surfaceY;
      fillRingMat.emissiveIntensity =
        safeFill >= 0.995
          ? 0.9 + Math.sin(clockTime * 4.5) * 0.35
          : 0.65 + surgeGlow * 0.85;

      innerGlowLight.position.y = CAVITY_MIN_Y + fillHeight * 0.65;
      innerGlowLight.intensity = 0.28 + safeFill * 0.35 + surgeGlow * 0.55;
      plinthHaloMat.emissiveIntensity = 0.45 + safeFill * 0.45 + surgeGlow * 0.8;

      surgeGlow = Math.max(0, surgeGlow - dt * 0.95);

      updateMoneyPile(safeFill);

      // Animate falling coins & fluttering banknotes pouring straight into the open jar
      let anyFalling = false;
      for (const item of fallingList) {
        if (!item.active) continue;
        anyFalling = true;
        item.age += dt;
        if (item.age < item.delay) continue;

        const t = item.age - item.delay;
        item.mesh.visible = true;
        const grav = item.kind === 'coin' ? 4.8 : 1.75;
        const sway = item.kind === 'bill' ? Math.sin(t * item.swayFreq) * item.swayAmp : 0;
        const y = item.startY + item.vy * t - grav * t * t;
        const x = item.x + item.vx * t + sway;
        const z = item.z + item.vz * t;
        item.mesh.position.set(x, y, z);
        item.mesh.rotation.set(item.spinX * t, item.spinY * t, item.spinZ * t);

        if (!item.landed && y <= surfaceY + 0.08) {
          item.landed = true;
          spawnRipple(Math.min(CAVITY_MAX_Y, surfaceY + 0.03));
          surgeGlow = Math.min(1, surgeGlow + 0.34);
          bounceScale = Math.min(0.052, bounceScale + 0.02);
        }
        if (y <= Math.max(CAVITY_MIN_Y + 0.04, surfaceY - 0.14)) {
          item.active = false;
          item.mesh.visible = false;
        }
      }

      // Hinged lid flips smoothly & briskly backward on back rim
      const lidTarget = anyFalling ? 1 : 0;
      lidOpenCurrent += (lidTarget - lidOpenCurrent) * Math.min(1, dt * (anyFalling ? 11.5 : 6.2));
      lidPivot.rotation.x = -lidOpenCurrent * 1.16;

      // Subtle joyful pendulum swing on dangling currency charm
      charmGroup.rotation.z = Math.sin(clockTime * 2.1) * 0.055 + surgeGlow * Math.sin(clockTime * 9.5) * 0.19;

      // Impact ripples
      for (const r of ripples) {
        if (!r.active) continue;
        r.age += dt;
        if (r.age >= r.life) {
          r.active = false;
          r.mesh.visible = false;
          continue;
        }
        const p = r.age / r.life;
        r.mesh.scale.setScalar(0.5 + p * 2.45);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.72;
      }

      // Celebration sparkles
      for (const sp of sparkles) {
        if (!sp.active) continue;
        sp.age += dt;
        if (sp.age >= sp.life) {
          sp.active = false;
          sp.mesh.visible = false;
          continue;
        }
        sp.vy -= 3.5 * dt;
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.position.z += sp.vz * dt;
        sp.mesh.rotation.y += dt * 4.2;
        sp.mesh.scale.setScalar(Math.max(0.001, 1 - sp.age / sp.life));
      }

      // Gentle weighted jar bounce on deposit impact + smooth spin decay
      bounceScale *= Math.pow(0.02, dt);
      jarGroup.scale.set(1 + bounceScale * 0.45, 1 - bounceScale * 0.65, 1 + bounceScale * 0.45);

      if (!isDragging) {
        spinVelY *= Math.pow(0.08, dt);
        spinOffsetY += spinVelY * dt;
      }
      jarGroup.rotation.y = spinOffsetY + Math.sin(clockTime * 0.55) * 0.18;
      jarGroup.position.y = Math.sin(clockTime * 1.25) * 0.022;

      renderer.render(scene, camera);
      afterDraw(tick);
    };

    tick();

    return () => {
      disposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      shadowTex.dispose();
      woodTex.dispose();
      coinFaceTex.dispose();
      billTexCache.forEach((t) => t.dispose());
      billMatCache.forEach((m) => m.dispose());
      coinTexCache.forEach((t) => t.dispose());
      coinMatCache.forEach((m) => m.dispose());
      charmTex.dispose();
      gaugeTex.dispose();
      envTarget.dispose();
      for (const d of disposables) d.dispose();
      renderer.dispose();
    };
  }, [size]);

  const pct = Math.round(Math.max(0, Math.min(1, fillRatio)) * 100);

  if (webglFailed) {
    return (
      <div
        className={`relative flex items-center justify-center ${className}`}
        role="img"
        aria-label={`${label} savings jar ${pct}% full`}
        data-fill-pct={pct}
      >
        <div className="relative w-28 h-40 rounded-b-3xl rounded-t-xl border-2 border-amber-500/60 overflow-hidden bg-slate-100/60 dark:bg-slate-800/40">
          <div
            className={`absolute inset-x-0 bottom-0 transition-all duration-500 ${
              region === 'PH' ? 'bg-emerald-500/80' : 'bg-sky-500/80'
            }`}
            style={{ height: `${pct}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      data-swipe-ignore="true"
      data-fill-pct={pct}
      data-deposit-burst={depositPulse?.key ?? 0}
      role="img"
      aria-label={`${label} 3D vault savings jar, ${pct}% full`}
      className={`select-none cursor-grab active:cursor-grabbing ${className}`}
      style={{ touchAction: 'pan-y' }}
    />
  );
};
