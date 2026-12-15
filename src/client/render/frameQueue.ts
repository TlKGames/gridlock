// A slow graphics queue can block the browser's event loop for seconds when
// submitted frames pile up. Poll without waiting, leaving input and network live.
export class FrameQueue {
  // A healthy pipelined GPU may always be finishing its newest frame. After
  // 32 polls with progress and no full queue, rest until the next long frame.
  private cleanFrames = 0;
  private pending: WebGLSync[] = [];
  private blockedSince = 0;
  private gl?: WebGL2RenderingContext;

  constructor(context: WebGLRenderingContext | WebGL2RenderingContext) {
    if ('fenceSync' in context) this.gl = context;
  }

  available(frameSeconds = 0): boolean {
    if (frameSeconds >= 0.05) this.cleanFrames = 0;
    if (this.cleanFrames >= 32) return true;
    const gl = this.gl;
    if (!gl) return true;
    if (gl.isContextLost()) { this.pending.length = 0; this.blockedSince = 0; return true; }
    const before = this.pending.length;
    while (this.pending.length) {
      const status = gl.clientWaitSync(this.pending[0], 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) {
        if (this.pending.length < 2) break;
        this.cleanFrames = 0;
        // Some drivers defer commands while a canvas is covered. Flush once,
        // then make room for one recovery submission on timeout. A long
        // startup stall alone must not disable fencing for the entire game.
        if (!this.blockedSince) {
          this.blockedSince = performance.now();
          gl.flush();
        }
        if (performance.now() - this.blockedSince < 5000) return false;
        gl.deleteSync(this.pending.shift()!);
        this.blockedSince = 0;
        return true;
      }
      this.blockedSince = 0;
      gl.deleteSync(this.pending.shift()!);
      if (status === gl.WAIT_FAILED) {
        this.dispose();
        return true;
      }
    }
    if (this.pending.length < before && ++this.cleanFrames >= 32) {
      // Deleting the remaining sync does not cancel or wait for its GPU work.
      if (this.pending.length) gl.deleteSync(this.pending.pop()!);
    }
    return true;
  }

  submitted(): void {
    const gl = this.gl;
    if (!gl || this.cleanFrames >= 32) return;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) this.pending.push(sync);
  }

  dispose(): void {
    for (const sync of this.pending) this.gl?.deleteSync(sync);
    this.pending.length = 0;
    this.gl = undefined;
  }
}
