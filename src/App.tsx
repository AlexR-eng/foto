import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Upload, Camera, Check, Download, AlertCircle, Maximize2 } from 'lucide-react';
import { detectPose, calculateHumanStats, AlignedDimensions } from './services/poseDetection';
import { CollageCanvas } from './components/CollageCanvas';
import confetti from 'canvas-confetti';

interface ImageData {
  file: File | null;
  img: HTMLImageElement | null;
  stats: AlignedDimensions | null;
  loading: boolean;
  error: string | null;
}

const initialImageData: ImageData = {
  file: null,
  img: null,
  stats: null,
  loading: false,
  error: null,
};

export default function App() {
  const [before, setBefore] = useState<ImageData>(initialImageData);
  const [after, setAfter] = useState<ImageData>(initialImageData);
  const [aspectRatio, setAspectRatio] = useState<'1:1' | '9:16'>('1:1');
  const [step, setStep] = useState<'upload' | 'result'>('upload');

  // Overlay toggles
  const [showGrid, setShowGrid] = useState(false);
  const [showAxis, setShowAxis] = useState(false);
  const [showAnatomy, setShowAnatomy] = useState(false);

  const processImage = async (file: File, type: 'before' | 'after') => {
    const setter = type === 'before' ? setBefore : setAfter;
    
    setter(prev => ({ ...prev, file, loading: true, error: null }));

    try {
      const img = new Image();
      const reader = new FileReader();
      
      const loadImage = new Promise<HTMLImageElement>((resolve, reject) => {
        reader.onload = (e) => {
          img.src = e.target?.result as string;
          img.onload = () => resolve(img);
          img.onerror = reject;
        };
        reader.readAsDataURL(file);
      });

      const loadedImg = await loadImage;
      const results = await detectPose(loadedImg);
      const stats = calculateHumanStats(results);

      if (!stats) {
        setter(prev => ({ 
          ...prev, 
          loading: false, 
          error: 'Не удалось найти фигуру человека. Пожалуйста, используйте фото в полный рост.' 
        }));
        return;
      }

      setter(prev => ({ 
        ...prev, 
        img: loadedImg, 
        stats, 
        loading: false 
      }));

    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ошибка при обработке изображения.';
      setter(prev => ({ ...prev, loading: false, error: message }));
    }
  };

  const onDrop = (e: React.DragEvent, type: 'before' | 'after') => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) {
      processImage(file, type);
    }
  };

  const handleDownload = () => {
    const canvas = document.getElementById('collage-preview') as HTMLCanvasElement;
    if (!canvas) return;

    const link = document.createElement('a');
    link.download = `pro-align-collage-${Date.now()}.jpg`;
    link.href = canvas.toDataURL('image/jpeg', 0.9);
    link.click();
    confetti({
      particleCount: 100,
      spread: 70,
      origin: { y: 0.6 }
    });
  };

  const reset = () => {
    setBefore(initialImageData);
    setAfter(initialImageData);
    setStep('upload');
  };

  const canGenerate = before.stats && after.stats && !before.loading && !after.loading;

  return (
    <div className="min-h-screen flex flex-col items-center">
      {/* Header */}
      <header className="h-16 w-full bg-white border-b border-slate-200 flex items-center justify-between px-8 shrink-0 z-10 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-blue-600 rounded-md flex items-center justify-center">
            <Maximize2 className="text-white w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-800 uppercase">
            Pro-Align <span className="text-blue-600 italic font-medium">Collage</span>
          </h1>
        </div>
        
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2 px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full border border-emerald-100">
            <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
            <span className="text-[10px] font-bold uppercase tracking-wider">Приватность 100% (Локальный ИИ)</span>
          </div>
          <button className="text-sm font-medium text-slate-500 hover:text-slate-800 transition-colors">
            Документация
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 md:px-8 py-10 flex flex-col lg:flex-row gap-8 items-start relative">
        <div className="flex-1 w-full flex flex-col items-center min-w-0">
          <AnimatePresence mode="wait">
            {step === 'upload' ? (
              <motion.div 
                key="upload-view"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20, scale: 0.98 }}
                className="w-full flex flex-col gap-8"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 flex-1 min-h-[500px]">
                  {/* Before Container */}
                  <UploadSlot 
                    type="ДО"
                    data={before}
                    onDrop={onDrop}
                    onSelect={(file) => processImage(file, 'before')}
                  />
                  
                  {/* After Container */}
                  <UploadSlot 
                    type="ПОСЛЕ"
                    data={after}
                    onDrop={onDrop}
                    onSelect={(file) => processImage(file, 'after')}
                  />
                </div>

                <div className="flex justify-center mt-4">
                  <button
                    disabled={!canGenerate}
                    onClick={() => setStep('result')}
                    className={`px-12 py-4 rounded font-bold text-sm transition-all flex items-center gap-3 shadow-lg uppercase tracking-widest
                      ${canGenerate 
                        ? 'bg-blue-600 text-white hover:bg-blue-500 shadow-blue-900/10' 
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'}`}
                  >
                    СОЗДАТЬ КОЛЛАЖ
                    {canGenerate && <Check className="w-5 h-5" />}
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.div 
                key="result-view"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="w-full flex flex-col items-center gap-8"
              >
                <div className="relative w-full flex justify-center">
                  {before.img && after.img && before.stats && after.stats && (
                    <div className="bg-white shadow-2xl rounded-sm border border-slate-200 overflow-hidden relative group max-w-full">
                      <CollageCanvas 
                        beforeImg={before.img}
                        afterImg={after.img}
                        beforeStats={before.stats}
                        afterStats={after.stats}
                        aspectRatio={aspectRatio}
                        showGrid={showGrid}
                        showAxis={showAxis}
                        showAnatomy={showAnatomy}
                        onExport={() => {}}
                      />
                      
                      {/* Perspective Labels */}
                      <div className="absolute top-4 left-4 z-20 px-3 py-1 bg-black/50 text-white text-[10px] font-bold uppercase tracking-[0.2em] rounded backdrop-blur-md select-none">
                        ДО
                      </div>
                      <div className="absolute top-4 right-4 z-20 px-3 py-1 bg-blue-600 text-white text-[10px] font-bold uppercase tracking-[0.2em] rounded shadow-lg shadow-blue-900/40 select-none">
                        ПОСЛЕ
                      </div>
                    </div>
                  )}
                  
                  {/* Floating Stats Overlay */}
                  <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex gap-3 z-30">
                     <div className="px-4 py-3 bg-white/95 backdrop-blur-md border border-slate-200 rounded shadow-xl min-w-[120px]">
                        <span className="text-[9px] text-slate-400 font-bold uppercase tracking-widest block mb-1">Коэф. Масштаба</span>
                        <span className="text-blue-600 font-mono text-sm font-bold">
                          {(before.stats!.height / after.stats!.height).toFixed(3)}x
                        </span>
                     </div>
                  </div>
                </div>

                <div className="flex flex-col items-center gap-3">
                  <button 
                    onClick={handleDownload}
                    className="px-12 py-4 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold text-sm transition-all shadow-lg shadow-blue-900/20 flex items-center gap-3 uppercase tracking-widest active:scale-95"
                  >
                    СКАЧАТЬ КОЛЛАЖ
                    <Download className="w-5 h-5" />
                  </button>
                  <button 
                    onClick={reset}
                    className="px-8 py-2 text-slate-400 hover:text-slate-600 bg-slate-100 hover:bg-slate-200 rounded font-bold text-[10px] uppercase tracking-widest transition-colors active:scale-95"
                  >
                    Начать заново
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Global Settings Panel */}
        <div className="w-full lg:w-[320px] shrink-0 sticky top-10 flex flex-col gap-6">
          <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-sm">
            <div className="flex items-center gap-2 mb-6 border-b border-slate-100 pb-3">
              <div className="w-1.5 h-4 bg-blue-600 rounded-full" />
              <h3 className="text-[11px] font-black text-slate-800 uppercase tracking-widest">Аналитика</h3>
            </div>
            
            <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3 px-1">Настройки Формата</h3>
            <div className="grid grid-cols-2 gap-2 mb-8">
              <button 
                onClick={() => setAspectRatio('1:1')}
                className={`py-3 px-3 rounded text-[11px] font-bold border transition-all flex items-center justify-center gap-2 ${aspectRatio === '1:1' ? 'bg-blue-600 border-blue-600 text-white shadow-md' : 'border-slate-200 text-slate-500 hover:bg-slate-50'}`}
              >
                <div className={`w-3 h-3 border ${aspectRatio === '1:1' ? 'border-white' : 'border-slate-400'} rounded-sm`} />
                1:1
              </button>
              <button 
                onClick={() => setAspectRatio('9:16')}
                className={`py-3 px-3 rounded text-[11px] font-bold border transition-all flex items-center justify-center gap-2 ${aspectRatio === '9:16' ? 'bg-blue-600 border-blue-600 text-white shadow-md' : 'border-slate-200 text-slate-500 hover:bg-slate-50'}`}
              >
                <div className={`w-2 h-3.5 border ${aspectRatio === '9:16' ? 'border-white' : 'border-slate-400'} rounded-sm`} />
                9:16
              </button>
            </div>

            <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-4 px-1">Слои Анализа</h3>
            <div className="space-y-2">
              <Toggle label="Анатомические линии" active={showAnatomy} onClick={() => setShowAnatomy(!showAnatomy)} />
              <Toggle label="Диагностическая сетка" active={showGrid} onClick={() => setShowGrid(!showGrid)} />
              <Toggle label="Центральная ось" active={showAxis} onClick={() => setShowAxis(!showAxis)} />
            </div>
          </div>

          {/* Рекомендации по съёмке */}
          <div className="p-5 bg-slate-900 text-white border border-slate-800 rounded-xl shadow-xl">
            <div className="flex items-center gap-2 mb-4 border-b border-slate-800 pb-3">
              <Camera className="w-4 h-4 text-blue-400" />
              <h3 className="text-[11px] font-black text-slate-100 uppercase tracking-widest">Рекомендации к фото</h3>
            </div>
            
            <div className="space-y-4">
              <div className="flex gap-3">
                <div className="flex-shrink-0 w-5 h-5 rounded-full bg-blue-900/50 border border-blue-500 flex items-center justify-center text-[10px] font-bold text-blue-400">
                  1
                </div>
                <div>
                  <h4 className="text-[11px] font-bold text-slate-100 uppercase tracking-wider mb-1">Полный рост</h4>
                  <p className="text-[10px] text-slate-400 leading-relaxed">
                    Снимайте строго во весь рост (от макушки до кончиков пальцев ног). Стопы должны быть полностью видны и стоять на ровном полу.
                  </p>
                </div>
              </div>

              <div className="flex gap-3">
                <div className="flex-shrink-0 w-5 h-5 rounded-full bg-blue-900/50 border border-blue-500 flex items-center justify-center text-[10px] font-bold text-blue-400">
                  2
                </div>
                <div>
                  <h4 className="text-[11px] font-bold text-slate-100 uppercase tracking-wider mb-1">Прямой ракурс</h4>
                  <p className="text-[10px] text-slate-400 leading-relaxed">
                    Держите камеру ровно, параллельно телу, на уровне талии. Избегайте наклона камеры вверх или вниз, чтобы не искажать геометрию.
                  </p>
                </div>
              </div>

              <div className="flex gap-3">
                <div className="flex-shrink-0 w-5 h-5 rounded-full bg-blue-900/50 border border-blue-500 flex items-center justify-center text-[10px] font-bold text-blue-400">
                  3
                </div>
                <div>
                  <h4 className="text-[11px] font-bold text-slate-100 uppercase tracking-wider mb-1">Поза и контраст</h4>
                  <p className="text-[10px] text-slate-400 leading-relaxed">
                    Стойте в одинаковой осанке на обоих снимках. Одежда должна умеренно облегать тело и контрастировать с фоном сзади.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Status Bar */}
      <footer className="h-12 w-full bg-white border-t border-slate-200 px-8 flex items-center justify-between shrink-0 font-sans">
        <div className="flex items-center gap-6 text-[11px] font-medium text-slate-500">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 bg-blue-500 rounded-full"></span>
            Mediapipe AI Engine Активен
          </div>
          <span className="w-px h-4 bg-slate-200"></span>
          <div className="flex items-center gap-1.5 uppercase tracking-wider font-bold text-slate-400">
             v1.4.0-Stable
          </div>
        </div>
        <div className="flex items-center gap-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest">
           <AlertCircle className="w-3.5 h-3.5 text-slate-300" />
           Безопасная Среда Обработки
        </div>
      </footer>
    </div>
  );
}

function Toggle({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={`w-full flex items-center justify-between p-3 rounded-lg border transition-all ${active ? 'bg-slate-50 border-slate-200' : 'border-transparent opacity-60'}`}
    >
      <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">{label}</span>
      <div className={`w-8 h-4 rounded-full relative transition-colors ${active ? 'bg-blue-600' : 'bg-slate-200'}`}>
        <motion.div 
          animate={{ x: active ? 16 : 2 }}
          transition={{ type: "spring", stiffness: 500, damping: 30 }}
          className="absolute top-1 w-2 h-2 bg-white rounded-full shadow-sm"
        />
      </div>
    </button>
  );
}

function UploadSlot({ type, data, onDrop, onSelect }: { 
  type: string; 
  data: ImageData;
  onDrop: (e: React.DragEvent, type: 'before' | 'after') => void;
  onSelect: (file: File) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const internalLabel = type === 'ДО' ? 'before' : 'after';

  return (
    <div 
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => onDrop(e, internalLabel as 'before' | 'after')}
      className="relative flex-1 bg-white rounded-sm border border-slate-200 flex flex-col items-center justify-center overflow-hidden transition-all hover:border-blue-400 group shadow-lg"
    >
      {data.img ? (
        <div className="relative w-full h-full">
          <img src={data.img.src} alt={type} className="w-full h-full object-cover" />
          <div className="absolute top-4 left-4 z-20 px-3 py-1 bg-black/50 text-white text-[10px] font-bold uppercase tracking-[0.2em] rounded backdrop-blur-md">
             {type}
          </div>
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
             <button 
              onClick={() => fileInputRef.current?.click()}
              className="bg-white text-slate-900 px-6 py-2 rounded font-bold text-xs shadow-xl uppercase tracking-widest"
             >
                ЗАМЕНИТЬ
             </button>
          </div>
        </div>
      ) : (
        <div 
          onClick={() => fileInputRef.current?.click()}
          className="cursor-pointer flex flex-col items-center gap-6 p-12 text-center w-full h-full bg-slate-50/50 hover:bg-white transition-colors"
        >
          <div className="relative">
            <div className="w-20 h-20 rounded-xl bg-white border border-slate-200 flex items-center justify-center group-hover:scale-110 transition-transform shadow-sm">
              <Upload className="text-blue-600 w-8 h-8" />
            </div>
            <div className="absolute -bottom-2 -right-2 w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center shadow-lg transform rotate-12">
               <Camera className="text-white w-4 h-4" />
            </div>
          </div>
          <div>
            <span className="block text-3xl font-black text-slate-300 uppercase tracking-tighter mb-2 select-none group-hover:text-blue-600/20 transition-colors">
              {type}
            </span>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-[0.2em]">Перетащите фото или нажмите</p>
          </div>
        </div>
      )}

      {/* Loading Overlay */}
      {data.loading && (
        <div className="absolute inset-0 bg-white/90 backdrop-blur-xl flex flex-col items-center justify-center z-50 text-center px-6">
          <div className="relative w-56 h-72 border border-slate-200 rounded overflow-hidden shadow-2xl bg-white p-2">
             <div className="w-full h-full bg-slate-100 rounded overflow-hidden relative">
                {data.file && <img src={URL.createObjectURL(data.file)} className="w-full h-full object-cover opacity-20 grayscale scale-110" />}
                <motion.div 
                  animate={{ top: ['0%', '100%', '0%'] }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute left-0 w-full h-[2px] scanning-line z-20"
                />
             </div>
          </div>
          <div className="mt-10 flex flex-col items-center gap-2">
             <span className="font-sans text-[11px] text-blue-600 font-black tracking-[0.4em] uppercase animate-pulse">
                АНАЛИЗ БИОМЕТРИКИ
             </span>
             <span className="text-[9px] text-slate-400 uppercase tracking-widest font-bold">Mediapipe Engine v3.0</span>
          </div>
        </div>
      )}

      {/* Error State */}
      {data.error && (
        <div className="absolute inset-0 bg-white p-8 flex flex-col items-center justify-center text-center z-50">
          <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mb-6">
            <AlertCircle className="w-8 h-8 text-red-500" />
          </div>
          <p className="text-sm font-bold text-slate-800 mb-2 uppercase tracking-wide">Ошибка Детекции</p>
          <p className="text-xs font-medium text-slate-500 max-w-[200px] mb-8 leading-relaxed italic">"{data.error}"</p>
          <button 
            onClick={() => fileInputRef.current?.click()}
            className="bg-slate-900 text-white px-8 py-3 rounded font-bold text-[10px] tracking-widest uppercase hover:bg-slate-800 transition-colors"
          >
            ПОПРОБОВАТЬ СНОВА
          </button>
        </div>
      )}

      <input 
        type="file" 
        ref={fileInputRef}
        onChange={(e) => e.target.files?.[0] && onSelect(e.target.files[0])}
        className="hidden" 
        accept="image/*"
      />
    </div>
  );
}
