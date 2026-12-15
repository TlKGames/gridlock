// A slow graphics queue can block the browser's event loop for seconds when
// submitted frames pile up. Poll without waiting, leaving input and network live.
export class FrameQueue {
  // Retire probes early at a sustained 40+ FPS. Slower or untimed callers
  // still need the full observation window. Never count a poll as a frame.
  private fastFrames = 0;
  private resting = false;
  private cleanFrames = 0;
  private pending: WebGLSync[] = [];
  private blockedSince = 0;
  private gl?: WebGL2RenderingContext;

  constructor(context: WebGLRenderingContext | WebGL2RenderingContext) {
    if ('fenceSync' in context) this.gl = context;
  }

  available(frameSeconds = 0): boolean {
    if (frameSeconds >= 0.05) {
      this.resting = false;
      this.cleanFrames = this.fastFrames = 0;
    }
    if (this.resting) return true;
    const gl = this.gl;
    if (!gl) return true;
    if (gl.isContextLost()) {
      this.pending.length = this.blockedSince = this.cleanFrames = this.fastFrames = 0;
      return true;
    }
    const before = this.pending.length;
    while (this.pending.length) {
      const status = gl.clientWaitSync(this.pending[0], 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) {
        if (this.pending.length < 2) break;
        this.cleanFrames = this.fastFrames = 0;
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
    if (this.pending.length < before) this.cleanFrames++;
    if (frameSeconds > 0) this.fastFrames = frameSeconds <= 0.025 ? this.fastFrames + 1 : 0;
    if (this.cleanFrames >= 32 || (this.cleanFrames >= 8 && this.fastFrames >= 8)) {
      this.resting = true;
      // Deleting the remaining sync does not cancel or wait for its GPU work.
      if (this.pending.length) gl.deleteSync(this.pending.pop()!);
    }
    return true;
  }

  submitted(): void {
    const gl = this.gl;
    if (!gl || this.resting) return;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) this.pending.push(sync);
  }

  dispose(): void {
    for (const sync of this.pending) this.gl?.deleteSync(sync);
    this.pending.length = 0;
    this.gl = undefined;
  }
}
