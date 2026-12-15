// A slow graphics queue can block the browser's event loop for seconds when
// submitted frames pile up. Poll without waiting, leaving input and network live.
export class FrameQueue {
  private pending: WebGLSync[] = [];
  private blockedSince = 0;
  private gl?: WebGL2RenderingContext;

  constructor(context: WebGLRenderingContext | WebGL2RenderingContext) {
    if ('fenceSync' in context) this.gl = context;
  }

  available(): boolean {
    const gl = this.gl;
    if (!gl) return true;
    if (gl.isContextLost()) { this.pending.length = 0; this.blockedSince = 0; return true; }
    while (this.pending.length) {
      const status = gl.clientWaitSync(this.pending[0], 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) {
        if (this.pending.length < 2) return true;
        // Some drivers defer commands while a canvas is covered. Flush once,
        // then fail open if the driver never reports progress.
        if (!this.blockedSince) {
          this.blockedSince = performance.now();
          gl.flush();
        }
        if (performance.now() - this.blockedSince < 5000) return false;
        this.dispose();
        return true;
      }
      this.blockedSince = 0;
      gl.deleteSync(this.pending.shift()!);
      if (status === gl.WAIT_FAILED) {
        this.dispose();
        return true;
      }
    }
    return true;
  }

  submitted(): void {
    const gl = this.gl;
    if (!gl) return;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) this.pending.push(sync);
  }

  dispose(): void {
    for (const sync of this.pending) this.gl?.deleteSync(sync);
    this.pending.length = 0;
    this.gl = undefined;
  }
}
