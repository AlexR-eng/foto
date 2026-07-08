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
  showAnatomy: boolean;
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
  showAnatomy,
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
      
      // Multi-keypoint vertical alignment via weighted linear regression
      const getMidpointY = (landmarks: any[], idx1: number, idx2: number) => {
        const p1 = landmarks[idx1];
        const p2 = landmarks[idx2];
        if (!p1 || !p2) return null;
        const v1 = p1.visibility ?? 1.0;
        const v2 = p2.visibility ?? 1.0;
        const totalWeight = v1 + v2;
        const avgV = totalWeight / 2;
        const y = totalWeight > 0 ? (p1.y * v1 + p2.y * v2) / totalWeight : (p1.y + p2.y) / 2;
        return { y, weight: avgV };
      };

      const pairs: { y1: number; y2: number; weight: number }[] = [];
      const addPair = (idx1: number, idx2: number) => {
        const m1 = getMidpointY(beforeStats.landmarks, idx1, idx2);
        const m2 = getMidpointY(afterStats.landmarks, idx1, idx2);
        if (m1 && m2) {
          const y1_px = m1.y * beforeImg.height;
          const y2_px = m2.y * afterImg.height;
          const weight = Math.max(0.1, m1.weight * m2.weight);
          pairs.push({ y1: y1_px, y2: y2_px, weight });
        }
      };

      addPair(POSE_LANDMARKS.LEFT_EYE, POSE_LANDMARKS.RIGHT_EYE);
      addPair(POSE_LANDMARKS.LEFT_SHOULDER, POSE_LANDMARKS.RIGHT_SHOULDER);
      addPair(POSE_LANDMARKS.LEFT_HIP, POSE_LANDMARKS.RIGHT_HIP);
      addPair(POSE_LANDMARKS.LEFT_KNEE, POSE_LANDMARKS.RIGHT_KNEE);
      addPair(POSE_LANDMARKS.LEFT_ANKLE, POSE_LANDMARKS.RIGHT_ANKLE);

      let a = 1.0;
      let b = 0.0;

      if (pairs.length >= 2) {
        let sumW = 0;
        let sumWy2 = 0;
        let sumWy1 = 0;
        for (const p of pairs) {
          const w = p.weight;
          sumW += w;
          sumWy2 += w * p.y2;
          sumWy1 += w * p.y1;
        }

        const meanY2 = sumWy2 / sumW;
        const meanY1 = sumWy1 / sumW;

        let num = 0;
        let den = 0;
        for (const p of pairs) {
          const w = p.weight;
          num += w * (p.y2 - meanY2) * (p.y1 - meanY1);
          den += w * (p.y2 - meanY2) * (p.y2 - meanY2);
        }

        if (den > 1e-4) {
          a = num / den;
          b = meanY1 - a * meanY2;
        } else {
          const h1_body = beforeStats.height * beforeImg.height;
          const h2_body = afterStats.height * afterImg.height;
          a = h1_body / h2_body;
          b = (beforeStats.ankleY * beforeImg.height) - a * (afterStats.ankleY * afterImg.height);
        }
      } else {
        const h1_body = beforeStats.height * beforeImg.height;
        const h2_body = afterStats.height * afterImg.height;
        a = h1_body / h2_body;
        b = (beforeStats.ankleY * beforeImg.height) - a * (afterStats.ankleY * afterImg.height);
      }

      // Safeguard alignment scaling factor to prevent crazy distortions
      const h1_body = beforeStats.height * beforeImg.height;
      const h2_body = afterStats.height * afterImg.height;
      const fallbackA = h1_body / h2_body;
      const aMin = fallbackA * 0.5;
      const aMax = fallbackA * 2.0;

      if (a < aMin || a > aMax || isNaN(a)) {
        a = fallbackA;
        b = (beforeStats.ankleY * beforeImg.height) - a * (afterStats.ankleY * afterImg.height);
        console.log("AI Alignment: Safeguarded with fallback simple ratio");
      }

      // Compute initial scale factors based on target person height ratio of 75%
      let imgScale1 = targetPersonHeight / h1_body;
      let imgScale2 = imgScale1 * a;

      // Ensure both images cover their pane area fully (minimum scale constraints)
      const coverScale1 = Math.max(targetHeight / beforeImg.height, paneWidth / beforeImg.width);
      const coverScale2 = Math.max(targetHeight / afterImg.height, paneWidth / afterImg.width);

      let globalMultiplier = 1.0;
      globalMultiplier = Math.max(globalMultiplier, coverScale1 / imgScale1);
      globalMultiplier = Math.max(globalMultiplier, coverScale2 / imgScale2);

      // Ensure valid vertical translation region exists where neither image goes out of vertical bounds
      const minS1_from_b1 = targetHeight / Math.max(10, beforeImg.height - b);
      const minS1_from_b2 = targetHeight / Math.max(10, b + a * afterImg.height);

      globalMultiplier = Math.max(globalMultiplier, minS1_from_b1 / imgScale1);
      globalMultiplier = Math.max(globalMultiplier, minS1_from_b2 / imgScale1);

      imgScale1 *= globalMultiplier;
      imgScale2 *= globalMultiplier;

      // Calculate vertical translations (T1 and T2)
      // Center the vertical body of the Before image on the canvas
      const beforeHead_px = (beforeStats.ankleY - beforeStats.height) * beforeImg.height;
      const beforeAnkle_px = beforeStats.ankleY * beforeImg.height;
      const beforeBodyMid_px = (beforeHead_px + beforeAnkle_px) / 2;

      let T1 = targetHeight / 2 - beforeBodyMid_px * imgScale1;

      // Constrain T1 to keep both images covering the canvas vertically
      const T1_min = Math.max(
        targetHeight - beforeImg.height * imgScale1,
        targetHeight - b * imgScale1 - afterImg.height * imgScale2
      );
      const T1_max = Math.min(
        0,
        -b * imgScale1
      );

      if (T1 < T1_min) T1 = T1_min;
      if (T1 > T1_max) T1 = T1_max;

      // Compute T2 based on least-squares regression linear model
      const T2 = T1 + b * imgScale1;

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

        const drawY = isBefore ? T1 : T2;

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
          const lHip = toCanvas(stats.landmarks[POSE_LANDMARKS.LEFT_HIP]);
          const rHip = toCanvas(stats.landmarks[POSE_LANDMARKS.RIGHT_HIP]);
          const midHipX = (lHip && rHip) ? (lHip.x + rHip.x) / 2 : (offsetX + paneWidth / 2);

          ctx.strokeStyle = '#3b82f6';
          ctx.lineWidth = 4;
          ctx.setLineDash([20, 15]);
          ctx.beginPath();
          ctx.moveTo(midHipX, 0);
          ctx.lineTo(midHipX, targetHeight);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        if (showAnatomy) {
          // 1. Draw vertical body structural lines (semi-transparent white)
          const connectJoints = (idx1: number, idx2: number) => {
            const lm1 = stats.landmarks[idx1];
            const lm2 = stats.landmarks[idx2];
            if (lm1 && lm2) {
              const pt1 = toCanvas(lm1);
              const pt2 = toCanvas(lm2);
              ctx.save();
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
              ctx.lineWidth = 5;
              ctx.beginPath();
              ctx.moveTo(pt1.x, pt1.y);
              ctx.lineTo(pt2.x, pt2.y);
              ctx.stroke();
              ctx.restore();
            }
          };

          // Left side vertical connections
          connectJoints(POSE_LANDMARKS.LEFT_SHOULDER, POSE_LANDMARKS.LEFT_HIP);
          connectJoints(POSE_LANDMARKS.LEFT_HIP, POSE_LANDMARKS.LEFT_KNEE);
          connectJoints(POSE_LANDMARKS.LEFT_KNEE, POSE_LANDMARKS.LEFT_ANKLE);

          // Right side vertical connections
          connectJoints(POSE_LANDMARKS.RIGHT_SHOULDER, POSE_LANDMARKS.RIGHT_HIP);
          connectJoints(POSE_LANDMARKS.RIGHT_HIP, POSE_LANDMARKS.RIGHT_KNEE);
          connectJoints(POSE_LANDMARKS.RIGHT_KNEE, POSE_LANDMARKS.RIGHT_ANKLE);

          // 2. Add a point in the middle between the shoulders and lines from the eyes to it
          const lmLShoulder = stats.landmarks[POSE_LANDMARKS.LEFT_SHOULDER];
          const lmRShoulder = stats.landmarks[POSE_LANDMARKS.RIGHT_SHOULDER];
          if (lmLShoulder && lmRShoulder) {
            const ptL = toCanvas(lmLShoulder);
            const ptR = toCanvas(lmRShoulder);
            const midX = (ptL.x + ptR.x) / 2;
            const midY = (ptL.y + ptR.y) / 2;

            // Draw semi-transparent white lines from eyes to this shoulders midpoint
            const lmLEye = stats.landmarks[POSE_LANDMARKS.LEFT_EYE];
            const lmREye = stats.landmarks[POSE_LANDMARKS.RIGHT_EYE];
            
            ctx.save();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
            ctx.lineWidth = 5;
            
            if (lmLEye) {
              const ptLEye = toCanvas(lmLEye);
              ctx.beginPath();
              ctx.moveTo(ptLEye.x, ptLEye.y);
              ctx.lineTo(midX, midY);
              ctx.stroke();
            }
            if (lmREye) {
              const ptREye = toCanvas(lmREye);
              ctx.beginPath();
              ctx.moveTo(ptREye.x, ptREye.y);
              ctx.lineTo(midX, midY);
              ctx.stroke();
            }
            ctx.restore();

            // Draw the middle shoulder dot on top
            ctx.save();
            ctx.fillStyle = '#ef4444'; // distinctive vibrant red
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 4;
            ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
            ctx.shadowBlur = 6;
            ctx.beginPath();
            ctx.arc(midX, midY, 12, 0, 2 * Math.PI);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }

          // 3. Define horizontal line drawer
          const drawAnatomicalLine = (
            label: string,
            leftIdx: number,
            rightIdx: number,
            color: string
          ) => {
            const lmLeft = stats.landmarks[leftIdx];
            const lmRight = stats.landmarks[rightIdx];
            if (!lmLeft || !lmRight) return;

            const ptL = toCanvas(lmLeft);
            const ptR = toCanvas(lmRight);

            const dx = ptR.x - ptL.x;
            const dy = ptR.y - ptL.y;
            const angleRad = Math.atan2(dy, dx);
            const angleDeg = Math.abs((angleRad * 180) / Math.PI);

            const midY = (ptL.y + ptR.y) / 2;

            // Draw horizontal reference line (dashed, grey)
            ctx.save();
            ctx.strokeStyle = 'rgba(100, 116, 139, 0.4)';
            ctx.lineWidth = 3;
            ctx.setLineDash([12, 10]);
            ctx.beginPath();
            ctx.moveTo(ptL.x - 30, midY);
            ctx.lineTo(ptR.x + 30, midY);
            ctx.stroke();
            ctx.restore();

            // Draw actual anatomical line
            ctx.save();
            ctx.strokeStyle = color;
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.moveTo(ptL.x, ptL.y);
            ctx.lineTo(ptR.x, ptR.y);
            ctx.stroke();
            ctx.restore();

            // Draw dots at keypoints
            ctx.save();
            ctx.fillStyle = color;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 3;

            ctx.beginPath();
            ctx.arc(ptL.x, ptL.y, 10, 0, 2 * Math.PI);
            ctx.fill();
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(ptR.x, ptR.y, 10, 0, 2 * Math.PI);
            ctx.fill();
            ctx.stroke();
            ctx.restore();

            // Draw Angle Text Label with nice background, aligned vertically to the sides
            ctx.save();
            ctx.font = 'bold 24px Inter, sans-serif';

            const displayText = `${label}: ${angleDeg.toFixed(1)}°`;
            const paddingY = 10;
            const rectWidth = 300;
            const rectHeight = 36 + paddingY * 2;

            let rectX: number;
            if (isBefore) {
              // Before photo: align label precisely close to the left edge
              rectX = offsetX + 25;
            } else {
              // After photo: align label precisely close to the right edge
              rectX = offsetX + paneWidth - 25 - rectWidth;
            }

            const rectY = midY - rectHeight / 2;

            ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
            ctx.lineWidth = 2;

            ctx.beginPath();
            if ((ctx as any).roundRect) {
              (ctx as any).roundRect(rectX, rectY, rectWidth, rectHeight, 10);
            } else {
              ctx.rect(rectX, rectY, rectWidth, rectHeight);
            }
            ctx.fill();
            ctx.stroke();

            // Draw small color indicator
            ctx.fillStyle = color;
            ctx.beginPath();
            if ((ctx as any).roundRect) {
              (ctx as any).roundRect(rectX + 16, rectY + rectHeight / 2 - 8, 16, 16, 4);
            } else {
              ctx.rect(rectX + 16, rectY + rectHeight / 2 - 8, 16, 16);
            }
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(displayText, rectX + 42, rectY + rectHeight / 2);
            ctx.restore();
          };

          drawAnatomicalLine('Глаза', POSE_LANDMARKS.RIGHT_EYE, POSE_LANDMARKS.LEFT_EYE, '#a855f7');
          drawAnatomicalLine('Плечи', POSE_LANDMARKS.RIGHT_SHOULDER, POSE_LANDMARKS.LEFT_SHOULDER, '#f97316');
          drawAnatomicalLine('Таз', POSE_LANDMARKS.RIGHT_HIP, POSE_LANDMARKS.LEFT_HIP, '#10b981');
          drawAnatomicalLine('Колени', POSE_LANDMARKS.RIGHT_KNEE, POSE_LANDMARKS.LEFT_KNEE, '#eab308');
          drawAnatomicalLine('Щиколотки', POSE_LANDMARKS.RIGHT_ANKLE, POSE_LANDMARKS.LEFT_ANKLE, '#06b6d4');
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
  }, [beforeImg, afterImg, beforeStats, afterStats, aspectRatio, showGrid, showAxis, showAnatomy]);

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
