import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { MaydanFrameState } from './choreography';
import { MaydanRenderOptions, renderMaydanFrame } from './renderer';

export interface Maydan3DPitchCanvasProps
  extends Omit<React.CanvasHTMLAttributes<HTMLCanvasElement>, 'width' | 'height'> {
  width: number;
  height: number;
  /** Optional declarative frame state (rendered automatically whenever changed) */
  frame?: MaydanFrameState | null;
  renderOptions?: Omit<MaydanRenderOptions, 'width' | 'height'>;
}

/**
 * Shared MAYDAN 3D Stadium Pitch Canvas Component used directly by BOTH:
 * - «محرك الـ 3D» (FactoryRendererView)
 * - «حلقات MAYDAN» (MaydanStudio)
 *
 * Guarantees identical 3D stadium lighting, obsidian/turf materials, camera projection,
 * and token geometry with zero alternate or duplicate pitch engines.
 */
export const Maydan3DPitchCanvas = forwardRef<HTMLCanvasElement, Maydan3DPitchCanvasProps>(
  function Maydan3DPitchCanvas(
    { width, height, frame, renderOptions, className = 'w-full h-full block', ...rest },
    forwardedRef
  ) {
    const innerRef = useRef<HTMLCanvasElement | null>(null);

    useImperativeHandle(forwardedRef, () => innerRef.current as HTMLCanvasElement, []);

    const showSubtitles = renderOptions?.showSubtitles ?? true;
    const playerImages = renderOptions?.playerImages;
    const playerAssetsMeta = renderOptions?.playerAssetsMeta;
    const matchCutImage = renderOptions?.matchCutImage;

    useEffect(() => {
      if (!frame) return;
      const canvas = innerRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      const draw = () => {
        renderMaydanFrame(ctx, frame, {
          showSubtitles,
          width,
          height,
          playerImages,
          playerAssetsMeta,
          matchCutImage,
        });
      };

      draw();
      let cancelled = false;
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        void document.fonts.ready.then(() => {
          if (!cancelled) draw();
        });
      }
      return () => {
        cancelled = true;
      };
    }, [frame, width, height, showSubtitles, playerImages, playerAssetsMeta, matchCutImage]);

    return (
      <canvas
        ref={innerRef}
        width={width}
        height={height}
        className={className}
        {...rest}
      />
    );
  }
);
