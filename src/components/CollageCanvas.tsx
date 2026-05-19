import React, { useRef, useEffect } from 'react';
import { AlignedDimensions, POSE_LANDMARKS } from '../services/poseDetection';

interface CollageCanvasProps {
  beforeImg: HTMLImageElement;
  afterImg: HTMLImageElement;
  beforeStats: AlignedDimensions;
  afterStats: AlignedDimensions;
  aspectRatio: '1:1' | '9:16';
  showGrid: boolean;
  showAxis: boolean;
  onExport: (blob: Blob) => void;
}

export const CollageCanvas: React.FC<CollageCanvasProps> = ({
  beforeImg,
  afterImg,
  beforeStats,
  afterStats,
  aspectRatio,
  showGrid,
  showAxis,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const targetHeight = 2000;
      const targetWidth = aspectRatio === '1:1' ? targetHeight : (targetHeight * 9) / 16;
      
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      const paneWidth = targetWidth / 2;
      
      const targetPersonHeight = targetHeight * 0.75;
      
      const p1_px = beforeStats.height * beforeImg.height;
      const p2_px = afterStats.height * afterImg.height;

      let imgScale1 = targetPersonHeight / p1_px;
      let imgScale2 = targetPersonHeight / p2_px;

      const coverScale1 = Math.max(targetHeight / beforeImg.height, paneWidth / beforeImg.width);
      const coverScale2 = Math.max(targetHeight / afterImg.height, paneWidth / afterImg.width);

      let globalMultiplier = Math.max(1.0, coverScale1 / imgScale1, coverScale2 / imgScale2);

      const a1_top = beforeStats.ankleY * beforeImg.height * imgScale1;
      const a1_bot = (1 - beforeStats.ankleY) * beforeImg.height * imgScale1;
      
      const a2_top = afterStats.ankleY * afterImg.height * imgScale2;
      const a2_bot = (1 - afterStats.ankleY) * afterImg.height * imgScale2;

      let alignK = 1.0;
      alignK = Math.max(alignK, targetHeight / (a1_top + a1_bot));
      alignK = Math.max(alignK, targetHeight / (a1_top + a2_bot));
      alignK = Math.max(alignK, targetHeight / (a2_top + a1_bot));
      alignK = Math.max(alignK, targetHeight / (a2_top + a2_bot));

      globalMultiplier = Math.max(globalMultiplier, alignK);

      imgScale1 *= globalMultiplier;
      imgScale2 *= globalMultiplier;

      const final_a1_top = a1_top * globalMultiplier;
      const final_a1_bot = a1_bot * globalMultiplier;
      const final_a2_top = a2_top * globalMultiplier;
      const final_a2_bot = a2_bot * globalMultiplier;

      const minBaselineY = Math.max(targetHeight - final_a1_bot, targetHeight - final_a2_bot);
      const maxBaselineY = Math.min(final_a1_top, final_a2_top);

      // Dynamically calculate ideal baselineY to center the person vertically
      // We assume feet take up about 5% of the person's height below the ankle
      const personH = targetPersonHeight * globalMultiplier;
      const idealBaselineY = (targetHeight / 2) + (0.475 * personH);

      let baselineY = idealBaselineY;
      if (baselineY < minBaselineY) baselineY = minBaselineY;
      if (baselineY > maxBaselineY) baselineY = maxBaselineY;

      const renderImage = (
        img: HTMLImageElement,
        stats: AlignedDimensions,
        offsetX: number,
        isBefore: boolean
      ) => {
        const imgScale = isBefore ? imgScale1 : imgScale2;

        let drawX = offsetX + (paneWidth / 2) - (stats.center.x * img.width * imgScale);
        
        if (drawX + (img.width * imgScale) < offsetX + paneWidth) {
          drawX = offsetX + paneWidth - (img.width * imgScale);
        }
        if (drawX > offsetX) {
          drawX = offsetX;
        }

        let drawY = baselineY - (stats.ankleY * img.height * imgScale);
        // We do not clamp drawY because we want to guarantee the ankles stay at exactly baselineY
        // If it goes out of bounds, our alignK calculations should have prevented it.

        ctx.save();
        ctx.beginPath();
        ctx.rect(offsetX, 0, paneWidth, targetHeight);
        ctx.clip();

        ctx.drawImage(
          img,
          drawX,
          drawY,
          img.width * imgScale,
          img.height * imgScale
        );

        // Helper to transform raw landmark to canvas space
        const toCanvas = (lm: { x: number; y: number }) => ({
          x: drawX + lm.x * img.width * imgScale,
          y: drawY + lm.y * img.height * imgScale
        });

        if (showAxis) {
          const lAnkle = toCanvas(stats.landmarks[POSE_LANDMARKS.LEFT_ANKLE]);
          const rAnkle = toCanvas(stats.landmarks[POSE_LANDMARKS.RIGHT_ANKLE]);
          const midAnkleX = (lAnkle.x + rAnkle.x) / 2;

          ctx.strokeStyle = '#3b82f6';
          ctx.lineWidth = 4;
          ctx.setLineDash([20, 15]);
          ctx.beginPath();
          ctx.moveTo(midAnkleX, 0);
          ctx.lineTo(midAnkleX, targetHeight);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        ctx.restore();
      };

      // Fill background
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, targetWidth, targetHeight);

      // Render images and dynamic layers
      renderImage(beforeImg, beforeStats, 0, true);
      renderImage(afterImg, afterStats, paneWidth, false);

      // Diagnostic Grid (Drawn last to be continuous)
      if (showGrid) {
        ctx.strokeStyle = 'rgba(200, 200, 200, 0.3)';
        ctx.lineWidth = 2;
        const gridStep = targetHeight * 0.05;
        
        // Horizontal lines
        for (let y = 0; y <= targetHeight; y += gridStep) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(targetWidth, y);
          ctx.stroke();
        }
        
        // Vertical lines
        for (let x = 0; x <= targetWidth; x += gridStep) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, targetHeight);
          ctx.stroke();
        }
      }

      // Final Divider
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(paneWidth, 0);
      ctx.lineTo(paneWidth, targetHeight);
      ctx.stroke();
    };

    render();
  }, [beforeImg, afterImg, beforeStats, afterStats, aspectRatio, showGrid, showAxis]);

  return (
    <div className="w-full h-full flex flex-col items-center gap-4">
      <canvas
        ref={canvasRef}
        className="max-w-full max-h-[70vh] shadow-2xl rounded-lg bg-white object-contain"
        id="collage-preview"
      />
    </div>
  );
};
