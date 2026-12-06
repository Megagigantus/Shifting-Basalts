declare module 'd3-delaunay' {
  export interface Voronoi {
    cellPolygon(i: number): [number, number][] | null
  }

  export class Delaunay {
    static from(points: ArrayLike<[number, number]>): Delaunay
    neighbors(i: number): Iterable<number>
    voronoi(bounds: [number, number, number, number]): Voronoi
  }
}
