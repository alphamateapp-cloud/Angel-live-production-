declare module 'svgaplayerweb' {
  export class Parser {
    constructor(element?: HTMLCanvasElement | HTMLElement);
    load(
      url: string,
      success: (videoItem: unknown) => void,
      failure?: (error: unknown) => void
    ): void;
  }

  export class Player {
    loops: number;
    clearsAfterStop: boolean;
    fillMode: 'Forward' | 'Backward';
    constructor(element: string | HTMLElement);
    setVideoItem(videoItem: unknown): void;
    setContentMode(mode: 'Fill' | 'AspectFill' | 'AspectFit'): void;
    startAnimation(reverse?: boolean): void;
    pauseAnimation(): void;
    stopAnimation(clear?: boolean): void;
    clear(): void;
  }

  const SVGA: {
    Parser: typeof Parser;
    Player: typeof Player;
  };
  export default SVGA;
}
