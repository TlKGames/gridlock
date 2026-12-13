import type { VendorSong } from '../../shared/packs/types';
import { renderSong } from './vendorSynth';

self.onmessage = ({ data }: MessageEvent<VendorSong>) => {
  const samples = renderSong(data);
  self.postMessage(samples, { transfer: [samples.buffer] });
};
