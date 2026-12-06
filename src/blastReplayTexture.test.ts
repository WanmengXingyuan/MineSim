import { expect, it, vi } from 'vitest';
import { onReplayTextureReady, replayTextures } from './blastReplayTexture';

it('updates the first paused view without resizing an allocated GPU texture', () => {
  let decode: () => void = () => { throw new Error('Atlas did not start decoding'); };
  class AtlasImage {
    naturalWidth = 1024;
    naturalHeight = 512;
    onload = () => {};
    set src(_url: string) { decode = () => this.onload(); }
  }
  vi.stubGlobal('Image', AtlasImage);
  const canvas = {
    width: 0, height: 0,
    getContext: () => ({
      drawImage: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(canvas.width * canvas.height * 4).fill(135) }),
    }),
  };
  vi.stubGlobal('document', {createElement: () => canvas});
  const redraw = vi.fn();
  const stop = onReplayTextureReady(redraw);
  try {
    const tiles = Object.values(replayTextures());
    const allocated = tiles.map(t => [t.image.width, t.image.height]);
    decode();
    expect(tiles.map(t => [t.image.width, t.image.height])).toEqual(allocated);
    expect(tiles.every(t => t.version > 1)).toBe(true);
    expect(redraw).toHaveBeenCalledOnce();
  } finally {
    stop();
    vi.unstubAllGlobals();
  }
});
