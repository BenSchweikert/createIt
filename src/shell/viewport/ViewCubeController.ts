/**
 * ViewCube: a cube of 26 clickable pieces (6 faces, 12 edges, 8 corners).
 * Clicking a piece looks at the model from that direction; dragging orbits.
 */
import {
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  DirectionalLight,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshLambertMaterial,
  OrthographicCamera,
  Raycaster,
  Scene,
  Vector2,
  WebGLRenderer,
  type Material,
} from 'three';
import type { Vec3 } from '../../core/services';
import type { ViewportController } from './ViewportController';

export interface CubeLabels {
  front: string;
  back: string;
  top: string;
  bottom: string;
  right: string;
  left: string;
}

const BASE_COLOR = 0xe9edf2;
const HOVER_COLOR = 0x8fc3f0;
const DRAG_THRESHOLD = 3;

/** BoxGeometry material order: +X, -X, +Y, -Y, +Z, -Z. */
const FACE_SLOTS: { dir: Vec3; slot: number; label: keyof CubeLabels }[] = [
  { dir: [1, 0, 0], slot: 0, label: 'right' },
  { dir: [-1, 0, 0], slot: 1, label: 'left' },
  { dir: [0, 1, 0], slot: 2, label: 'top' },
  { dir: [0, -1, 0], slot: 3, label: 'bottom' },
  { dir: [0, 0, 1], slot: 4, label: 'front' },
  { dir: [0, 0, -1], slot: 5, label: 'back' },
];

export const dirKey = (d: Vec3) => d.join(',');

export class ViewCubeController {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-0.9, 0.9, 0.9, -0.9, -10, 10);
  private readonly pieces: Mesh[] = [];
  private readonly raycaster = new Raycaster();
  private hovered: Mesh | null = null;
  private press: { x: number; y: number; dragging: boolean; pointerId: number } | null = null;
  private frame = 0;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly viewport: ViewportController,
    labels: CubeLabels,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.add(new AmbientLight(0xffffff, 1.6));
    const light = new DirectionalLight(0xffffff, 1.2);
    light.position.set(0, 0, 1);
    this.camera.add(light);
    this.scene.add(this.camera);
    this.buildPieces();
    this.setLabels(labels);

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.unsubscribe = viewport.onViewChange(() => this.requestRender());
    this.resize();
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.unsubscribe();
    this.renderer.dispose();
  }

  setLabels(labels: CubeLabels): void {
    for (const piece of this.pieces) {
      const face = FACE_SLOTS.find((f) => dirKey(f.dir) === piece.userData.key);
      if (!face) continue;
      const materials = piece.material as Material[];
      const old = materials[face.slot] as MeshLambertMaterial;
      old.map?.dispose();
      old.map = labelTexture(labels[face.label]);
      old.needsUpdate = true;
    }
    this.requestRender();
  }

  /** Client coordinates of a piece's center, for tests and accessibility helpers. */
  clientPointOf(dir: Vec3): { x: number; y: number } | null {
    const piece = this.pieces.find((p) => p.userData.key === dirKey(dir));
    if (!piece) return null;
    this.updateCamera();
    const ndc = piece.position.clone().project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + ((ndc.x + 1) / 2) * rect.width, y: rect.top + ((1 - ndc.y) / 2) * rect.height };
  }

  private buildPieces(): void {
    const edges = new LineSegments(
      new EdgesGeometry(new BoxGeometry(1.001, 1.001, 1.001)),
      new LineBasicMaterial({ color: 0x6b7785 }),
    );
    this.scene.add(edges);
    // Large face centers (0.72) with thin edge and corner strips (0.14), as on Inventor's cube.
    const size = (c: number) => (c === 0 ? 0.72 : 0.14);
    const pos = (c: number) => c * 0.43;
    for (const i of [-1, 0, 1])
      for (const j of [-1, 0, 1])
        for (const k of [-1, 0, 1]) {
          if (i === 0 && j === 0 && k === 0) continue;
          const materials = Array.from({ length: 6 }, () => new MeshLambertMaterial({ color: BASE_COLOR }));
          const piece = new Mesh(new BoxGeometry(size(i), size(j), size(k)), materials);
          piece.position.set(pos(i), pos(j), pos(k));
          piece.userData.dir = [i, j, k] as Vec3;
          piece.userData.key = dirKey([i, j, k]);
          this.pieces.push(piece);
          this.scene.add(piece);
        }
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.renderer.setSize(Math.max(1, rect.width), Math.max(1, rect.height), false);
    this.requestRender();
  }

  private updateCamera(): void {
    const view = this.viewport.getView();
    this.camera.position.copy(view.dir).multiplyScalar(5);
    this.camera.up.copy(view.up);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
  }

  private requestRender(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.updateCamera();
      this.renderer.render(this.scene, this.camera);
    });
  }

  private pick(e: PointerEvent): Mesh | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
    this.updateCamera();
    this.raycaster.setFromCamera(ndc, this.camera);
    return (this.raycaster.intersectObjects(this.pieces, false)[0]?.object as Mesh | undefined) ?? null;
  }

  private setHovered(piece: Mesh | null): void {
    if (piece === this.hovered) return;
    for (const p of [this.hovered, piece]) {
      if (!p) continue;
      const color = p === piece ? HOVER_COLOR : BASE_COLOR;
      for (const m of p.material as MeshLambertMaterial[]) m.color.setHex(color);
    }
    this.hovered = piece;
    this.canvas.style.cursor = piece ? 'pointer' : 'default';
    this.requestRender();
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.press = { x: e.clientX, y: e.clientY, dragging: false, pointerId: e.pointerId };
    this.canvas.setPointerCapture(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.press) {
      this.setHovered(this.pick(e));
      return;
    }
    const dx = e.clientX - this.press.x;
    const dy = e.clientY - this.press.y;
    if (!this.press.dragging && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (!this.press.dragging) {
      this.press.dragging = true;
      this.viewport.markHistory();
      this.setHovered(null);
    }
    this.press.x = e.clientX;
    this.press.y = e.clientY;
    this.viewport.orbitBy(dx, dy);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.press) return;
    const wasDrag = this.press.dragging;
    this.canvas.releasePointerCapture(this.press.pointerId);
    this.press = null;
    if (wasDrag) return;
    const piece = this.pick(e);
    if (piece) this.viewport.lookFrom(piece.userData.dir as Vec3);
  };

  private onPointerLeave = (): void => {
    if (!this.press) this.setHovered(null);
  };
}

function labelTexture(text: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e9edf2';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#2f3a46';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let fontSize = 36;
  do {
    ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
    fontSize -= 1;
  } while (ctx.measureText(text).width > 120 && fontSize > 12);
  ctx.fillText(text, 64, 66);
  const texture = new CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

