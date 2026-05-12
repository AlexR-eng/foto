import React, { useState, useRef, useCallback } from 'react';
import { Upload, ArrowRight, Download, RefreshCw, CheckCircle2, LayoutGrid, GripHorizontal } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Cropper, { Area, Point } from 'react-easy-crop';

interface PhotoState {
  src: string;
  crop: Point;
  zoom: number;
  croppedAreaPixels: Area | null;
}

export default function App() {
  const [before, setBefore] = useState<PhotoState | null>(null);
  const [after, setAfter] = useState<PhotoState | null>(null);
  const [activeStep, setActiveStep] = useState<'upload' | 'align' | 'result'>('upload');
  const [resultImage, setResultImage] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showGrid, setShowGrid] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, type: 'before' | 'after') => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const initialState = { 
          src: event.target?.result as string, 
          crop: { x: 0, y: 0 }, 
          zoom: 1, 
          croppedAreaPixels: null 
        };
        if (type === 'before') setBefore(initialState);
        else setAfter(initialState);
      };
      reader.readAsDataURL(file);
    }
  };

  const onCropChange = (type: 'before' | 'after', crop: Point) => {
    if (type === 'before') setBefore(prev => prev ? { ...prev, crop } : null);
    else setAfter(prev => prev ? { ...prev, crop } : null);
  };

  const onZoomChange = (type: 'before' | 'after', zoom: number) => {
    if (type === 'before') setBefore(prev => prev ? { ...prev, zoom } : null);
    else setAfter(prev => prev ? { ...prev, zoom } : null);
  };

  const onCropComplete = useCallback((type: 'before' | 'after', croppedArea: Area, croppedAreaPixels: Area) => {
    if (type === 'before') setBefore(prev => prev ? { ...prev, croppedAreaPixels } : null);
    else setAfter(prev => prev ? { ...prev, croppedAreaPixels } : null);
  }, []);

  const createImage = (url: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const image = new Image();
      image.addEventListener('load', () => resolve(image));
      image.addEventListener('error', (error) => reject(error));
      image.src = url;
    });

  const getCroppedCanvas = async (imageSrc: string, pixelCrop: Area) => {
    const image = await createImage(imageSrc);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    if (!ctx) return null;

    canvas.width = pixelCrop.width;
    canvas.height = pixelCrop.height;

    ctx.drawImage(
      image,
      pixelCrop.x,
      pixelCrop.y,
      pixelCrop.width,
      pixelCrop.height,
      0,
      0,
      pixelCrop.width,
      pixelCrop.height
    );

    return canvas;
  };

  const generateResult = async () => {
    if (!before?.croppedAreaPixels || !after?.croppedAreaPixels) return;
    
    setIsGenerating(true);
    try {
      const canvasBefore = await getCroppedCanvas(before.src, before.croppedAreaPixels);
      const canvasAfter = await getCroppedCanvas(after.src, after.croppedAreaPixels);

      if (!canvasBefore || !canvasAfter) return;

      const finalCanvas = canvasRef.current;
      if (!finalCanvas) return;
      const ctx = finalCanvas.getContext('2d');
      if (!ctx) return;

      const targetWidth = 800;
      const targetHeight = 1600;

      finalCanvas.width = targetWidth * 2;
      finalCanvas.height = targetHeight;

      ctx.drawImage(canvasBefore, 0, 0, targetWidth, targetHeight);
      ctx.drawImage(canvasAfter, targetWidth, 0, targetWidth, targetHeight);

      ctx.strokeStyle = "white";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(targetWidth, 0);
      ctx.lineTo(targetWidth, targetHeight);
      ctx.stroke();

      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(40, 40, 120, 60);
      ctx.fillRect(targetWidth + 40, 40, 160, 60);
      
      ctx.fillStyle = "white";
      ctx.font = "bold 32px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("ДО", 100, 82);
      ctx.fillText("ПОСЛЕ", targetWidth + 120, 82);

      setResultImage(finalCanvas.toDataURL('image/jpeg', 0.95));
      setActiveStep('result');
    } catch (e) {
      console.error(e);
    } finally {
      setIsGenerating(false);
    }
  };

  const resetAll = () => {
    setBefore(null);
    setAfter(null);
    setResultImage(null);
    setActiveStep('upload');
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#1D1D1F] font-sans">
      <div className="max-w-7xl mx-auto p-4 md:p-8">
        <header className="flex flex-col md:flex-row items-center justify-between gap-6 mb-12">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-orange-500 rounded-2xl flex items-center justify-center shadow-lg shadow-orange-200">
              <LayoutGrid className="text-white w-7 h-7" />
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tighter uppercase">ФОТО <span className="text-orange-500">СРАВНИТЕЛЬ</span></h1>
              <p className="text-gray-400 text-sm font-medium">Создание идеальных коллажей "До и После"</p>
            </div>
          </div>
          
          {activeStep !== 'upload' && (
            <motion.button 
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              onClick={resetAll}
              className="flex items-center gap-2 px-6 py-3 bg-white border border-gray-200 rounded-2xl text-gray-500 hover:text-black hover:border-gray-300 transition-all font-bold shadow-sm"
            >
              <RefreshCw className="w-4 h-4" /> Начать заново
            </motion.button>
          )}
        </header>

        <main>
          {activeStep === 'upload' && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-12">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <UploadCard 
                  title="Фото ДО" 
                  image={before?.src} 
                  onUpload={(e) => handleImageUpload(e, 'before')} 
                  id="up-before" 
                />
                <UploadCard 
                  title="Фото ПОСЛЕ" 
                  image={after?.src} 
                  onUpload={(e) => handleImageUpload(e, 'after')} 
                  id="up-after" 
                />
              </div>
              
              <div className="flex justify-center flex-col items-center gap-4">
                <button
                  disabled={!before || !after}
                  onClick={() => setActiveStep('align')}
                  className={`
                    group flex items-center gap-4 px-16 py-6 rounded-3xl text-2xl font-black transition-all duration-300
                    ${!before || !after 
                      ? 'bg-gray-100 text-gray-300 cursor-not-allowed' 
                      : 'bg-orange-500 text-white shadow-[0_20px_50px_rgba(249,115,22,0.3)] hover:bg-orange-600 hover:scale-105 active:scale-95'}
                  `}
                >
                  Настроить масштаб <ArrowRight className="w-8 h-8 group-hover:translate-x-2 transition-transform" />
                </button>
                <p className="text-gray-400 text-sm font-medium">После нажатия вы сможете вручную выровнять фотографии</p>
              </div>
            </motion.div>
          )}

          {activeStep === 'align' && before && after && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">
              <div className="bg-white border border-gray-100 p-6 rounded-3xl shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
                <div className="flex flex-col">
                  <span className="font-black text-lg">Выравнивание роста</span>
                  <p className="text-sm text-gray-500">Увеличьте и переместите фото так, чтобы уровень головы и стоп совпадал на обеих линиях сетки.</p>
                </div>
                <button 
                  onClick={() => setShowGrid(!showGrid)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${showGrid ? 'bg-orange-100 text-orange-600' : 'bg-gray-100 text-gray-400'}`}
                >
                  <GripHorizontal className="w-4 h-4" /> {showGrid ? 'Скрыть сетку' : 'Показать сетку'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 h-[600px] md:h-[700px] relative">
                {showGrid && (
                  <div className="absolute inset-0 pointer-events-none z-10 hidden md:block">
                    <div className="absolute top-[20%] left-0 right-0 border-t-2 border-orange-500/40 border-dashed flex justify-center">
                      <span className="bg-orange-500 text-white text-[10px] px-2 py-0.5 rounded-full -mt-2 font-black">УРОВЕНЬ ГОЛОВЫ</span>
                    </div>
                    <div className="absolute bottom-[20%] left-0 right-0 border-t-2 border-blue-500/40 border-dashed flex justify-center">
                      <span className="bg-blue-500 text-white text-[10px] px-2 py-0.5 rounded-full -mt-2 font-black">УРОВЕНЬ СТОП</span>
                    </div>
                  </div>
                )}

                <div className="relative bg-black rounded-3xl overflow-hidden border-4 border-white shadow-xl">
                  <Cropper
                    image={before.src}
                    crop={before.crop}
                    zoom={before.zoom}
                    aspect={1/2}
                    onCropChange={(c) => onCropChange('before', c)}
                    onCropComplete={(_, p) => onCropComplete('before', _, p)}
                    onZoomChange={(z) => onZoomChange('before', z)}
                    showGrid={false}
                    restrictPosition={false}
                  />
                  <div className="absolute top-4 left-4 bg-black/60 backdrop-blur-md text-white px-4 py-1 rounded-full text-xs font-black tracking-widest uppercase">До</div>
                </div>

                <div className="relative bg-black rounded-3xl overflow-hidden border-4 border-white shadow-xl">
                  <Cropper
                    image={after.src}
                    crop={after.crop}
                    zoom={after.zoom}
                    aspect={1/2}
                    onCropChange={(c) => onCropChange('after', c)}
                    onCropComplete={(_, p) => onCropComplete('after', _, p)}
                    onZoomChange={(z) => onZoomChange('after', z)}
                    showGrid={false}
                    restrictPosition={false}
                  />
                  <div className="absolute top-4 left-4 bg-black/60 backdrop-blur-md text-white px-4 py-1 rounded-full text-xs font-black tracking-widest uppercase">После</div>
                </div>
              </div>

              <div className="flex justify-center pt-8">
                <button
                  onClick={generateResult}
                  disabled={isGenerating}
                  className="flex items-center gap-3 px-16 py-6 bg-gray-900 text-white rounded-3xl text-2xl font-black shadow-2xl hover:bg-black hover:scale-105 active:scale-95 transition-all disabled:opacity-50"
                >
                  {isGenerating ? <RefreshCw className="w-8 h-8 animate-spin" /> : <CheckCircle2 className="w-8 h-8" />}
                  Готово, сохранить!
                </button>
              </div>
            </motion.div>
          )}

          {activeStep === 'result' && resultImage && (
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="space-y-8 flex flex-col items-center">
              <div className="bg-white p-2 rounded-[32px] shadow-2xl overflow-hidden ring-1 ring-gray-100 max-w-4xl w-full">
                <img src={resultImage} alt="Результат" className="w-full h-auto rounded-[24px]" />
              </div>
              
              <div className="flex flex-col md:flex-row gap-6">
                <button
                  onClick={() => {
                    const link = document.createElement('a');
                    link.download = 'sravnenie-do-posle.jpg';
                    link.href = resultImage;
                    link.click();
                  }}
                  className="flex items-center justify-center gap-4 px-12 py-6 bg-orange-500 text-white rounded-3xl text-2xl font-black shadow-xl shadow-orange-200 hover:bg-orange-600 transition-all active:scale-95"
                >
                  <Download className="w-8 h-8" /> Скачать итог
                </button>

                <button
                  onClick={resetAll}
                  className="flex items-center justify-center gap-4 px-12 py-6 bg-white border-2 border-gray-100 text-gray-900 rounded-3xl text-xl font-bold hover:bg-gray-50 transition-all active:scale-95"
                >
                  Другие фото
                </button>
              </div>
            </motion.div>
          )}
        </main>
      </div>
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}

function UploadCard({ title, image, onUpload, id }: { title: string, image?: string, onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void, id: string }) {
  return (
    <div className="space-y-4">
      <span className="text-xs font-black text-gray-400 tracking-[0.2em] uppercase ml-2">{title}</span>
      <div className={`relative h-[400px] md:h-[550px] rounded-[40px] border-4 border-dashed transition-all duration-500 flex flex-col items-center justify-center overflow-hidden ${image ? 'border-transparent shadow-xl' : 'border-gray-200 hover:border-orange-400 hover:bg-white'}`}>
        {!image ? (
          <label htmlFor={id} className="absolute inset-0 cursor-pointer flex flex-col items-center justify-center p-12 text-center group">
            <div className="w-24 h-24 bg-gray-50 rounded-[32px] flex items-center justify-center mb-6 group-hover:bg-orange-50 group-hover:scale-110 transition-all duration-500">
              <Upload className="w-10 h-10 text-gray-300 group-hover:text-orange-500 transition-colors" />
            </div>
            <p className="text-xl font-black text-gray-900 mb-2">Выберите файл</p>
            <p className="text-gray-400 font-medium">или перетащите изображение сюда</p>
            <input id={id} type="file" accept="image/*" className="hidden" onChange={onUpload} />
          </label>
        ) : (
          <div className="relative w-full h-full group">
            <img src={image} alt="Загружено" className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col items-center justify-center backdrop-blur-sm">
              <label htmlFor={id} className="cursor-pointer bg-white px-8 py-4 rounded-2xl font-black text-gray-900 shadow-xl hover:scale-110 active:scale-95 transition-transform">
                Заменить фото
              </label>
              <input id={id} type="file" accept="image/*" className="hidden" onChange={onUpload} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

