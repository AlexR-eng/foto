import { Pose, Results } from '@mediapipe/pose';

// MediaPipe keypoint indices
export const POSE_LANDMARKS = {
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
  LEFT_EYE: 2,
  RIGHT_EYE: 5,
};

let posePromise: Promise<Pose> | null = null;
let processingQueue: Promise<void> = Promise.resolve();

export async function initPoseDetection() {
  if (posePromise) return posePromise;

  posePromise = (async () => {
    const pose = new Pose({
      locateFile: (file) => {
        return `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`;
      },
    });

    await pose.initialize();

    pose.setOptions({
      modelComplexity: 2, // Heavy model for maximum precision (supports detailed line drawing futures)
      smoothLandmarks: true,
      enableSegmentation: false,
      smoothSegmentation: false,
      minDetectionConfidence: 0.35,
      minTrackingConfidence: 0.35,
    });

    return pose;
  })();

  return posePromise;
}

export async function detectPose(imageElement: HTMLImageElement): Promise<Results> {
  const pose = await initPoseDetection();
  
  // Downscale image if it exceeds 1024px in width or height to drastically optimize performance
  // Normalization stays identical because coordinates are returned relative to image borders (0.0 to 1.0)
  const maxDim = 1024;
  let source: HTMLImageElement | HTMLCanvasElement = imageElement;
  
  if (imageElement.width > maxDim || imageElement.height > maxDim) {
    const canvas = document.createElement('canvas');
    let { width, height } = imageElement;
    if (width > height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(imageElement, 0, 0, width, height);
      source = canvas;
      console.log(`AI: Downscaling image from ${imageElement.width}x${imageElement.height} to ${width}x${height} for fast estimation`);
    }
  }
  
  return new Promise<Results>((resolve, reject) => {
    // Increased timeout to 30000ms to avoid errors on slower devices or slow CDN downloads
    const timeout = setTimeout(() => {
      reject(new Error("Превышено время обработки (30 сек). Пожалуйста, сделайте фото менее объемным, попробуйте другое изображение или обновите страницу."));
    }, 30000);

    // Chain to ensure only one image is processed by the Mediapipe instance at a time
    processingQueue = processingQueue.then(async () => {
      try {
        console.log("AI: Starting pose analysis...");
        
        // Wrap results listener in a promise for the current run
        const resultsPromise = new Promise<Results>((res) => {
          pose.onResults((results) => {
            res(results);
          });
        });

        await pose.send({ image: source });
        const results = await resultsPromise;
        
        console.log("AI: Analysis complete.");
        clearTimeout(timeout);
        resolve(results);
      } catch (err) {
        console.error("AI Error:", err);
        clearTimeout(timeout);
        reject(err instanceof Error ? err : new Error(String(err)));
      } finally {
        // Clean up the global instance listener to avoid memory leaks/collisions
        pose.onResults(() => {});
      }
    }).catch((err) => {
      // Ensure the queue remains functional for the next request even if this one failed
      console.warn("AI Queue: Item failed, moving to next task.", err);
    });
  });
}

export interface AlignedDimensions {
  height: number;
  center: { x: number; y: number };
  ankleY: number;
  landmarks: any; // Raw landmarks for overlay drawing
}

export function calculateHumanStats(results: Results): AlignedDimensions | null {
  if (!results.poseLandmarks || results.poseLandmarks.length === 0) return null;

  const landmarks = results.poseLandmarks;
  
  // Helper to get weighted midpoint based on visibility (for profile shots)
  const getWeightedMidpoint = (idx1: number, idx2: number) => {
    const p1 = landmarks[idx1];
    const p2 = landmarks[idx2];
    
    // In profile, one side often has low visibility (~ < 0.5)
    // We favor the more visible landmark
    const v1 = p1.visibility ?? 0.5;
    const v2 = p2.visibility ?? 0.5;
    const totalV = v1 + v2;
    
    if (totalV === 0) return { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    
    return {
      x: (p1.x * v1 + p2.x * v2) / totalV,
      y: (p1.y * v1 + p2.y * v2) / totalV
    };
  };

  const nose = landmarks[POSE_LANDMARKS.NOSE];
  
  // Robust Ankle calculation
  const ankleMid = getWeightedMidpoint(POSE_LANDMARKS.LEFT_ANKLE, POSE_LANDMARKS.RIGHT_ANKLE);
  const avgAnkleY = ankleMid.y;
  
  // Use the minimum Y (highest point, e.g. eyes/ears) and maximum Y (lowest point, e.g. toes)
  let minY = 1.0;
  for (const lm of landmarks) {
    if (lm.visibility && lm.visibility > 0.5) {
      if (lm.y < minY) minY = lm.y;
    }
  }
  
  // Approximate top of head by adding some distance above the highest facial landmark (eyes/ears)
  // Distance from nose to highest visible landmark:
  const highestToNose = nose.y - minY;
  // Top of head is roughly another 'highestToNose' above the highest facial feature, 
  // or just use a fixed ratio of the body.
  const estimatedTopHeadY = minY - (highestToNose > 0.01 ? highestToNose : 0.03);

  // We still use ankle for alignment, but for scaling we use full person body height
  const humanHeight = avgAnkleY - estimatedTopHeadY;

  // Horizontal center: Weighted midpoint of torso
  const shoulderMid = getWeightedMidpoint(POSE_LANDMARKS.LEFT_SHOULDER, POSE_LANDMARKS.RIGHT_SHOULDER);
  const hipMid = getWeightedMidpoint(POSE_LANDMARKS.LEFT_HIP, POSE_LANDMARKS.RIGHT_HIP);
  
  const avgTorsoX = (shoulderMid.x + hipMid.x) / 2;
  const avgTorsoY = (shoulderMid.y + hipMid.y) / 2;

  // Final check to see if person is reasonably complete
  if (humanHeight < 0.1) return null; // Too small or weird detection

  return {
    height: humanHeight,
    center: { x: avgTorsoX, y: avgTorsoY },
    ankleY: avgAnkleY,
    landmarks: landmarks
  };
}
