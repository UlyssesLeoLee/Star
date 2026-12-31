// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * 2D Spatial QuadTree Index for Infinite Canvas Viewport Culling,
 * Marquee Box Selection, and Point Hit-Testing in O(log N + K) time.
 */

export interface SpatialBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpatialItem<T = string> extends SpatialBounds {
  id: string;
  data: T;
}

function rectsIntersect(a: SpatialBounds, b: SpatialBounds): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

function rectContainsPoint(r: SpatialBounds, px: number, py: number): boolean {
  return px >= r.x && px <= r.x + r.width && py >= r.y && py <= r.y + r.height;
}

export class CanvasQuadTree<T = string> {
  private readonly bounds: SpatialBounds;
  private readonly capacity: number;
  private readonly maxDepth: number;
  private readonly depth: number;
  private items: SpatialItem<T>[] = [];
  private children: [
    CanvasQuadTree<T>,
    CanvasQuadTree<T>,
    CanvasQuadTree<T>,
    CanvasQuadTree<T>,
  ] | null = null;

  constructor(
    bounds: SpatialBounds,
    opts?: { capacity?: number; maxDepth?: number; depth?: number },
  ) {
    this.bounds = bounds;
    this.capacity = Math.max(2, opts?.capacity ?? 8);
    this.maxDepth = Math.max(1, opts?.maxDepth ?? 8);
    this.depth = opts?.depth ?? 0;
  }

  private subdivide(): void {
    const hw = this.bounds.width / 2;
    const hh = this.bounds.height / 2;
    const { x, y } = this.bounds;
    const nextOpts = {
      capacity: this.capacity,
      maxDepth: this.maxDepth,
      depth: this.depth + 1,
    };
    this.children = [
      new CanvasQuadTree<T>({ x, y, width: hw, height: hh }, nextOpts),
      new CanvasQuadTree<T>({ x: x + hw, y, width: hw, height: hh }, nextOpts),
      new CanvasQuadTree<T>({ x, y: y + hh, width: hw, height: hh }, nextOpts),
      new CanvasQuadTree<T>({ x: x + hw, y: y + hh, width: hw, height: hh }, nextOpts),
    ];
    const existing = this.items;
    this.items = [];
    for (const item of existing) {
      this.insertIntoChildrenOrStay(item);
    }
  }

  private insertIntoChildrenOrStay(item: SpatialItem<T>): void {
    if (!this.children) {
      this.items.push(item);
      return;
    }
    let matchedChild: CanvasQuadTree<T> | null = null;
    let intersectCount = 0;
    for (const child of this.children) {
      if (rectsIntersect(child.bounds, item)) {
        matchedChild = child;
        intersectCount += 1;
      }
    }
    // Keep spanning items at parent level to avoid duplicate storage across quadrants
    if (intersectCount === 1 && matchedChild) {
      matchedChild.insert(item);
    } else {
      this.items.push(item);
    }
  }

  insert(item: SpatialItem<T>): boolean {
    if (!rectsIntersect(this.bounds, item)) return false;
    if (this.children) {
      this.insertIntoChildrenOrStay(item);
      return true;
    }
    this.items.push(item);
    if (this.items.length > this.capacity && this.depth < this.maxDepth) {
      this.subdivide();
    }
    return true;
  }

  queryRange(range: SpatialBounds, out: SpatialItem<T>[] = []): SpatialItem<T>[] {
    if (!rectsIntersect(this.bounds, range)) return out;
    for (const item of this.items) {
      if (rectsIntersect(item, range)) out.push(item);
    }
    if (this.children) {
      for (const child of this.children) {
        child.queryRange(range, out);
      }
    }
    return out;
  }

  queryPoint(px: number, py: number, out: SpatialItem<T>[] = []): SpatialItem<T>[] {
    if (!rectContainsPoint(this.bounds, px, py)) return out;
    for (const item of this.items) {
      if (rectContainsPoint(item, px, py)) out.push(item);
    }
    if (this.children) {
      for (const child of this.children) {
        child.queryPoint(px, py, out);
      }
    }
    return out;
  }

  static buildFromItems<T>(
    items: ReadonlyArray<SpatialItem<T>>,
    padding = 200,
  ): CanvasQuadTree<T> {
    if (items.length === 0) {
      return new CanvasQuadTree<T>({ x: -1000, y: -1000, width: 2000, height: 2000 });
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const it of items) {
      if (it.x < minX) minX = it.x;
      if (it.y < minY) minY = it.y;
      if (it.x + it.width > maxX) maxX = it.x + it.width;
      if (it.y + it.height > maxY) maxY = it.y + it.height;
    }
    const tree = new CanvasQuadTree<T>({
      x: minX - padding,
      y: minY - padding,
      width: Math.max(100, maxX - minX + padding * 2),
      height: Math.max(100, maxY - minY + padding * 2),
    });
    for (const it of items) tree.insert(it);
    return tree;
  }
}
