import React, { useState, useRef, useEffect } from 'react';
import { 
  Camera, 
  Upload, 
  Image as ImageIcon, 
  Copy, 
  Download, 
  Languages, 
  FileText, 
  Eraser, 
  History as HistoryIcon, 
  ChevronLeft, 
  Check, 
  Loader2,
  Trash2,
  Volume2,
  ExternalLink,
  Sparkles,
  Maximize2,
  Scan,
  MessageSquare
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { jsPDF } from 'jspdf';
import html2pdf from 'html2pdf.js';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { 
  extractTextFromImage, 
  translateText, 
  summarizeText, 
  askQuestionAboutText,
  cleanFormatting,
  ScanMode 
} from './services/geminiService';
import { cn } from './utils/cn';

interface ScanHistory {
  id: string;
  timestamp: number;
  image: string;
  text: string;
  mode: ScanMode;
}

type Screen = 'home' | 'processing' | 'result' | 'history';

export default function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [image, setImage] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState<string>('');
  const [mode, setMode] = useState<ScanMode>('document');
  const [history, setHistory] = useState<ScanHistory[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [targetLanguage, setTargetLanguage] = useState('Hindi');
  const [currentMimeType, setCurrentMimeType] = useState<string>('image/png');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [isAsking, setIsAsking] = useState(false);

  const languages = [
    'Hindi', 'Gujarati', 'English', 'Marathi', 'Bengali', 'Tamil', 'Telugu', 
    'Spanish', 'French', 'German', 'Japanese', 'Chinese', 'Arabic', 'Russian'
  ];
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pdfContentRef = useRef<HTMLDivElement>(null);

  // Load history from localStorage
  useEffect(() => {
    const savedHistory = localStorage.getItem('meeralens_history');
    if (savedHistory) {
      setHistory(JSON.parse(savedHistory));
    }
  }, []);

  // Save history to localStorage
  const saveToHistory = (img: string, text: string, scanMode: ScanMode) => {
    const newEntry: ScanHistory = {
      id: Date.now().toString(),
      timestamp: Date.now(),
      image: img,
      text: text,
      mode: scanMode
    };
    const updatedHistory = [newEntry, ...history].slice(0, 20);
    setHistory(updatedHistory);
    localStorage.setItem('meeralens_history', JSON.stringify(updatedHistory));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const processFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      setImage(result);
      setCurrentMimeType(file.type || 'image/png');
      handleStartScan(result, file.type || 'image/png');
    };
    reader.readAsDataURL(file);
  };

  const handleStartScan = async (imgData: string, mimeType: string = 'image/png') => {
    setScreen('processing');
    setIsLoading(true);
    setQuestion('');
    setAnswer('');
    try {
      const text = await extractTextFromImage(imgData, mode, mimeType);
      setExtractedText(text);
      saveToHistory(imgData, text, mode);
      setScreen('result');
    } catch (error) {
      console.error("Scan failed:", error);
      alert("Failed to extract text. Please try again.");
      setScreen('home');
    } finally {
      setIsLoading(false);
    }
  };

  const startCamera = async () => {
    setIsCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.error("Camera error:", err);
      alert("Could not access camera.");
      setIsCameraOpen(false);
    }
  };

  const capturePhoto = () => {
    if (videoRef.current && canvasRef.current) {
      const context = canvasRef.current.getContext('2d');
      if (context) {
        canvasRef.current.width = videoRef.current.videoWidth;
        canvasRef.current.height = videoRef.current.videoHeight;
        context.drawImage(videoRef.current, 0, 0);
        const dataUrl = canvasRef.current.toDataURL('image/png');
        setImage(dataUrl);
        stopCamera();
        handleStartScan(dataUrl);
      }
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
    }
    setIsCameraOpen(false);
  };

  const handleCopy = async () => {
    if (!extractedText.trim()) {
      alert("No text to copy!");
      return;
    }
    try {
      await navigator.clipboard.writeText(extractedText);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch (err) {
      console.error("Copy failed:", err);
      // Fallback for older browsers or restricted iframes
      const textArea = document.createElement("textarea");
      textArea.value = extractedText;
      document.body.appendChild(textArea);
      textArea.select();
      try {
        document.execCommand('copy');
        setIsCopied(true);
        setTimeout(() => setIsCopied(false), 2000);
      } catch (e) {
        alert("Failed to copy text. Please select and copy manually.");
      }
      document.body.removeChild(textArea);
    }
  };

  const downloadPDF = async () => {
    if (!pdfContentRef.current) {
      alert("Export component not ready. Please try again.");
      return;
    }
    if (!extractedText.trim()) {
      alert("No text to export!");
      return;
    }
    
    setIsLoading(true);
    
    // Safety timeout to unlock the UI if PDF generation hangs (15 seconds)
    const timeoutId = setTimeout(() => {
      setIsLoading(false);
      alert("PDF generation is taking longer than expected. The UI has been unlocked. Please try again.");
    }, 15000);
    
    try {
      // Wait for fonts to be ready if possible
      if ('fonts' in document) {
        await (document as any).fonts.ready;
      }
      
      // Small delay to ensure any pending state changes are rendered
      await new Promise(resolve => setTimeout(resolve, 500));
      
      const element = pdfContentRef.current;
      const opt = {
        margin:       0.5,
        filename:     'meeralens-export.pdf',
        image:        { type: 'jpeg' as const, quality: 0.98 },
        html2canvas:  { 
          scale: 2, 
          useCORS: true, 
          logging: false,
          letterRendering: true,
          allowTaint: true,
          backgroundColor: '#ffffff'
        },
        jsPDF:        { unit: 'in' as const, format: 'letter' as const, orientation: 'portrait' as const, compress: true }
      };

      // Use html2pdf to handle multi-language fonts correctly
      const worker = html2pdf().set(opt).from(element);
      await worker.save();
      
      clearTimeout(timeoutId);
    } catch (err: any) {
      clearTimeout(timeoutId);
      console.error("PDF Export error:", err);
      alert("PDF Export failed. Error: " + (err.message || "Unknown error"));
    } finally {
      setIsLoading(false);
    }
  };

  const downloadWord = async () => {
    if (!extractedText.trim()) {
      alert("No text to export!");
      return;
    }
    setIsLoading(true);
    try {
      const doc = new Document({
        sections: [{
          properties: {},
          children: [
            new Paragraph({
              children: [new TextRun(extractedText)],
            }),
          ],
        }],
      });

      const blob = await Packer.toBlob(doc);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'meeralens-export.docx';
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Word Export failed:", err);
      alert("Word Export failed. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleTranslate = async () => {
    if (!extractedText.trim()) return;
    setIsLoading(true);
    try {
      const translated = await translateText(extractedText, targetLanguage);
      setExtractedText(translated);
    } catch (error) {
      console.error("Translation failed:", error);
      alert("Translation failed. Please check your connection.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSummarize = async () => {
    if (!extractedText.trim()) return;
    setIsLoading(true);
    try {
      const summary = await summarizeText(extractedText, targetLanguage);
      setExtractedText(summary);
    } catch (error) {
      console.error("Summarization failed:", error);
      alert("Summarization failed. Please check your connection.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleAskQuestion = async () => {
    if (!question.trim() || !extractedText.trim()) return;
    setIsAsking(true);
    try {
      const res = await askQuestionAboutText(extractedText, question, targetLanguage);
      setAnswer(res);
    } catch (error) {
      console.error("Q&A failed:", error);
      alert("Failed to get an answer. Please try again.");
    } finally {
      setIsAsking(false);
    }
  };

  const handleClean = async () => {
    if (!extractedText.trim()) return;
    setIsLoading(true);
    try {
      const cleaned = await cleanFormatting(extractedText);
      setExtractedText(cleaned);
    } catch (error) {
      console.error("Cleaning failed:", error);
      alert("Cleaning failed. Please check your connection.");
    } finally {
      setIsLoading(false);
    }
  };

  const speakText = () => {
    if (!extractedText.trim()) {
      alert("No text to speak!");
      return;
    }
    window.speechSynthesis.cancel(); // Stop any current speech
    
    const utterance = new SpeechSynthesisUtterance(extractedText);
    
    // Language mapping for TTS
    const langMap: Record<string, string> = {
      'Hindi': 'hi-IN',
      'Gujarati': 'gu-IN',
      'English': 'en-US',
      'Marathi': 'mr-IN',
      'Bengali': 'bn-IN',
      'Tamil': 'ta-IN',
      'Telugu': 'te-IN',
      'Spanish': 'es-ES',
      'French': 'fr-FR',
      'German': 'de-DE',
      'Japanese': 'ja-JP',
      'Chinese': 'zh-CN',
      'Arabic': 'ar-SA',
      'Russian': 'ru-RU'
    };

    // 1. Check if the text contains Devanagari (Hindi/Marathi)
    const hasDevanagari = /[\u0900-\u097F]/.test(extractedText);
    // 2. Check if the text contains Gujarati
    const hasGujarati = /[\u0A80-\u0AFF]/.test(extractedText);
    // 3. Check if text contains Japanese/Chinese characters
    const hasCJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f]/.test(extractedText);

    if (hasGujarati) {
      utterance.lang = 'gu-IN';
    } else if (hasDevanagari) {
      // Default to Hindi for Devanagari, or Marathi if target is Marathi
      utterance.lang = targetLanguage === 'Marathi' ? 'mr-IN' : 'hi-IN';
    } else if (hasCJK) {
      utterance.lang = targetLanguage === 'Japanese' ? 'ja-JP' : 'zh-CN';
    } else {
      // Use the selected target language as the primary hint
      utterance.lang = langMap[targetLanguage] || 'en-US';
    }

    window.speechSynthesis.speak(utterance);
  };

  const applyImageEffect = async (effect: 'enhance' | 'deskew' | 'denoise') => {
    if (!image || !currentMimeType.includes('image')) {
      alert("Image processing is only available for photos.");
      return;
    }
    
    setIsLoading(true);
    try {
      const img = new Image();
      img.src = image;
      
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error("Could not create canvas context");

      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;

      if (effect === 'enhance') {
        // Increase contrast and brightness
        const contrast = 1.3; 
        const brightness = 10;
        for (let i = 0; i < data.length; i += 4) {
          data[i] = Math.min(255, Math.max(0, (data[i] - 128) * contrast + 128 + brightness));
          data[i+1] = Math.min(255, Math.max(0, (data[i+1] - 128) * contrast + 128 + brightness));
          data[i+2] = Math.min(255, Math.max(0, (data[i+2] - 128) * contrast + 128 + brightness));
        }
      } else if (effect === 'denoise') {
        // Simple noise reduction via thresholding and grayscale
        for (let i = 0; i < data.length; i += 4) {
          const avg = (data[i] + data[i+1] + data[i+2]) / 3;
          // Push pixels towards white or black to reduce mid-tone noise
          const val = avg > 200 ? 255 : avg < 40 ? 0 : avg;
          data[i] = data[i+1] = data[i+2] = val;
        }
      } else if (effect === 'deskew') {
        // Binarization (Black & White) - extremely effective for OCR
        for (let i = 0; i < data.length; i += 4) {
          const avg = (data[i] + data[i+1] + data[i+2]) / 3;
          const val = avg > 130 ? 255 : 0;
          data[i] = data[i+1] = data[i+2] = val;
        }
      }

      ctx.putImageData(imageData, 0, 0);
      const newDataUrl = canvas.toDataURL('image/png');
      setImage(newDataUrl);
      
      // Re-scan with the improved image
      await handleStartScan(newDataUrl, 'image/png');
    } catch (err) {
      console.error("Image processing failed:", err);
      alert("Failed to process image.");
    } finally {
      setIsLoading(false);
    }
  };

  const deleteHistoryItem = (id: string) => {
    const updated = history.filter(item => item.id !== id);
    setHistory(updated);
    localStorage.setItem('textsnap_history', JSON.stringify(updated));
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 to-white text-slate-900 font-sans selection:bg-orange-200">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/80 backdrop-blur-md border-bottom border-orange-100 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2 cursor-pointer" onClick={() => setScreen('home')}>
          <div className="w-10 h-10 bg-orange-500 rounded-xl flex items-center justify-center text-white shadow-lg shadow-orange-200">
            <Scan size={24} />
          </div>
          <div>
            <h1 className="font-bold text-xl tracking-tight">Meera_Lens</h1>
            <p className="text-[10px] uppercase tracking-widest text-orange-600 font-semibold">Vision to Text</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button 
            onClick={() => setScreen('history')}
            className="p-2 hover:bg-orange-50 rounded-full transition-colors text-slate-600"
          >
            <HistoryIcon size={22} />
          </button>
          <div className="w-8 h-8 rounded-full bg-slate-200 overflow-hidden border border-slate-300">
            <img src="https://picsum.photos/seed/user/100/100" alt="User" referrerPolicy="no-referrer" />
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-6 pb-24">
        <AnimatePresence mode="wait">
          {screen === 'home' && (
            <motion.div 
              key="home"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-12"
            >
              <div className="text-center space-y-4 pt-12">
                <motion.h2 
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="text-4xl md:text-6xl font-extrabold tracking-tight text-slate-900"
                >
                  Turn any image into <br />
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-500 to-amber-500">
                    editable text instantly
                  </span>
                </motion.h2>
                <p className="text-slate-500 text-lg max-w-xl mx-auto">
                  High-accuracy AI OCR supporting English, Hindi, and Gujarati. 
                  Perfect for documents, posters, and handwriting.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
                {/* Upload Card */}
                <div 
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const file = e.dataTransfer.files?.[0];
                    if (file) processFile(file);
                  }}
                  className="group relative bg-white p-8 rounded-3xl border-2 border-dashed border-orange-200 hover:border-orange-500 transition-all cursor-pointer overflow-hidden"
                >
                  <div className="absolute inset-0 bg-orange-50 opacity-0 group-hover:opacity-100 transition-opacity" />
                  <div className="relative z-10 flex flex-col items-center text-center space-y-4">
                    <div className="w-16 h-16 bg-orange-100 text-orange-600 rounded-2xl flex items-center justify-center group-hover:scale-110 transition-transform">
                      <Upload size={32} />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold">Upload Document</h3>
                      <p className="text-slate-500 text-sm">Drag & drop or browse files</p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2">
                      {['JPG', 'PNG', 'WEBP', 'PDF', 'DOCX', 'PPTX'].map(ext => (
                        <span key={ext} className="px-2 py-1 bg-slate-100 text-[10px] font-bold rounded-md text-slate-500">{ext}</span>
                      ))}
                    </div>
                  </div>
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    className="hidden" 
                    accept="image/*,.pdf,.docx,.pptx" 
                    onChange={handleFileUpload}
                  />
                </div>

                {/* Camera Card */}
                <div 
                  onClick={startCamera}
                  className="group relative bg-orange-500 p-8 rounded-3xl shadow-xl shadow-orange-200 hover:bg-orange-600 transition-all cursor-pointer overflow-hidden text-white"
                >
                  <div className="absolute top-0 right-0 p-4 opacity-20">
                    <Camera size={120} />
                  </div>
                  <div className="relative z-10 flex flex-col items-center text-center space-y-4 h-full justify-center">
                    <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center group-hover:scale-110 transition-transform">
                      <Camera size={32} />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold">Open Camera</h3>
                      <p className="text-orange-100 text-sm">Capture text in real-time</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Mode Selection */}
              <div className="max-w-4xl mx-auto">
                <h4 className="text-sm font-bold uppercase tracking-widest text-slate-400 mb-4 text-center">Scan Mode</h4>
                <div className="flex flex-wrap justify-center gap-3">
                  {(['document', 'poster', 'handwriting', 'screenshot'] as ScanMode[]).map((m) => (
                    <button
                      key={m}
                      onClick={() => setMode(m)}
                      className={cn(
                        "px-6 py-3 rounded-2xl font-semibold capitalize transition-all border-2",
                        mode === m 
                          ? "bg-white border-orange-500 text-orange-600 shadow-md" 
                          : "bg-white border-transparent text-slate-500 hover:border-orange-200"
                      )}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Recent Scans Preview */}
              {history.length > 0 && (
                <div className="max-w-4xl mx-auto space-y-6">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xl font-bold">Recent Scans</h4>
                    <button onClick={() => setScreen('history')} className="text-orange-600 font-semibold text-sm hover:underline">View All</button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {history.slice(0, 4).map((item) => (
                      <div 
                        key={item.id} 
                        onClick={() => {
                          setImage(item.image);
                          setExtractedText(item.text);
                          setMode(item.mode);
                          setQuestion('');
                          setAnswer('');
                          setScreen('result');
                        }}
                        className="group relative aspect-square rounded-2xl overflow-hidden cursor-pointer border border-slate-200"
                      >
                        <img src={item.image} alt="Scan" className="w-full h-full object-cover group-hover:scale-110 transition-transform" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-3">
                          <p className="text-white text-[10px] font-medium line-clamp-2">{item.text}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {screen === 'processing' && (
            <motion.div 
              key="processing"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center justify-center min-h-[60vh] space-y-8"
            >
              <div className="relative w-64 h-64 bg-white rounded-3xl shadow-inner flex items-center justify-center overflow-hidden border border-orange-100">
                {image && (
                  currentMimeType.includes('image') ? (
                    <img src={image} alt="Processing" className="w-full h-full object-contain opacity-40" />
                  ) : (
                    <div className="flex flex-col items-center gap-3 text-orange-200">
                      <FileText size={80} strokeWidth={1.5} />
                      <p className="text-[10px] font-bold uppercase tracking-widest bg-orange-50 px-2 py-1 rounded text-orange-400">
                        {currentMimeType.split('/')[1] || 'DOC'}
                      </p>
                    </div>
                  )
                )}
                <div className="absolute inset-0 border-2 border-orange-500 rounded-3xl overflow-hidden pointer-events-none">
                  <motion.div 
                    animate={{ top: ['0%', '100%', '0%'] }}
                    transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                    className="absolute left-0 right-0 h-1 bg-orange-500 shadow-[0_0_20px_rgba(249,115,22,1)] z-10"
                  />
                  <div className="absolute inset-0 bg-orange-500/5" />
                </div>
              </div>
              <div className="text-center space-y-2">
                <h3 className="text-2xl font-bold text-slate-800 tracking-tight">Scanning Document...</h3>
                <p className="text-slate-500 text-sm">Meera_Lens is reading your content</p>
              </div>
              <div className="flex gap-2">
                <div className="w-2 h-2 bg-orange-500 rounded-full animate-bounce" style={{ animationDelay: '0s' }} />
                <div className="w-2 h-2 bg-orange-500 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }} />
                <div className="w-2 h-2 bg-orange-500 rounded-full animate-bounce" style={{ animationDelay: '0.4s' }} />
              </div>
            </motion.div>
          )}

          {screen === 'result' && (
            <motion.div 
              key="result"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="space-y-6"
            >
              <div className="flex items-center justify-between">
                <button 
                  onClick={() => {
                    setScreen('home');
                    setQuestion('');
                    setAnswer('');
                  }}
                  className="flex items-center gap-2 text-slate-600 hover:text-orange-600 font-semibold transition-colors"
                >
                  <ChevronLeft size={20} />
                  Back to Home
                </button>
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 bg-orange-100 text-orange-600 text-xs font-bold rounded-full uppercase tracking-wider">
                    {mode} Mode
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Left: Image Preview */}
                <div className="space-y-4">
                  <div className="bg-white p-4 rounded-3xl shadow-xl shadow-slate-200/50 border border-slate-100">
                    <div className="relative aspect-auto min-h-[300px] max-h-[600px] rounded-2xl overflow-hidden bg-slate-50 flex items-center justify-center">
                      {image && (
                        currentMimeType.includes('image') ? (
                          <img src={image} alt="Original" className="max-w-full max-h-full object-contain" />
                        ) : (
                          <div className="flex flex-col items-center gap-4 p-12 text-slate-400">
                            <FileText size={80} strokeWidth={1} />
                            <div className="text-center">
                              <p className="font-bold text-slate-600">Document Loaded</p>
                              <p className="text-xs uppercase tracking-widest mt-1">{currentMimeType.split('/')[1]}</p>
                            </div>
                          </div>
                        )
                      )}
                      <button className="absolute top-4 right-4 p-2 bg-white/80 backdrop-blur rounded-full shadow-md hover:bg-white transition-colors">
                        <Maximize2 size={18} className="text-slate-600" />
                      </button>
                    </div>
                  </div>
                  
                  {/* AI Enhancements */}
                  <div className="flex flex-wrap gap-2">
                    <button 
                      onClick={() => applyImageEffect('enhance')}
                      disabled={isLoading || !currentMimeType.includes('image')}
                      className="flex items-center gap-2 px-4 py-2 bg-white rounded-xl border border-slate-200 text-sm font-medium hover:border-orange-300 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Sparkles size={16} className="text-orange-500" />
                      Auto Enhance
                    </button>
                    <button 
                      onClick={() => applyImageEffect('deskew')}
                      disabled={isLoading || !currentMimeType.includes('image')}
                      className="flex items-center gap-2 px-4 py-2 bg-white rounded-xl border border-slate-200 text-sm font-medium hover:border-orange-300 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Maximize2 size={16} className="text-blue-500" />
                      Binarize (OCR Fix)
                    </button>
                    <button 
                      onClick={() => applyImageEffect('denoise')}
                      disabled={isLoading || !currentMimeType.includes('image')}
                      className="flex items-center gap-2 px-4 py-2 bg-white rounded-xl border border-slate-200 text-sm font-medium hover:border-orange-300 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Eraser size={16} className="text-purple-500" />
                      Denoise
                    </button>
                  </div>
                </div>

                {/* Right: Editable Text */}
                <div className="flex flex-col h-full space-y-4">
                  <div className="flex-1 bg-white rounded-3xl shadow-xl shadow-slate-200/50 border border-slate-100 flex flex-col overflow-hidden">
                    <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                      <h3 className="font-bold text-slate-700 flex items-center gap-2">
                        <FileText size={18} />
                        Extracted Text
                      </h3>
                      <div className="flex items-center gap-2">
                        <button 
                          onClick={handleCopy}
                          className={cn(
                            "p-2 rounded-lg transition-all flex items-center gap-2 text-sm font-bold",
                            isCopied ? "bg-green-100 text-green-600" : "hover:bg-orange-100 text-orange-600"
                          )}
                        >
                          {isCopied ? <Check size={16} /> : <Copy size={16} />}
                          {isCopied ? "Copied" : "Copy"}
                        </button>
                      </div>
                    </div>
                    <textarea 
                      value={extractedText}
                      onChange={(e) => setExtractedText(e.target.value)}
                      className="flex-1 p-6 text-slate-700 leading-relaxed focus:outline-none resize-none min-h-[400px]"
                      placeholder="Extracted text will appear here..."
                    />
                  </div>

                  {/* Smart Actions Grid */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 bg-white p-2 rounded-2xl border border-slate-100 shadow-sm">
                      <Languages size={16} className="text-slate-400 ml-2" />
                      <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Translate to:</span>
                      <select 
                        value={targetLanguage}
                        onChange={(e) => setTargetLanguage(e.target.value)}
                        className="flex-1 bg-transparent text-sm font-bold text-orange-600 focus:outline-none cursor-pointer"
                      >
                        {languages.map(lang => (
                          <option key={lang} value={lang}>{lang}</option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <button 
                        onClick={handleTranslate}
                        disabled={isLoading}
                        className="flex flex-col items-center justify-center p-4 bg-white rounded-2xl border border-slate-200 hover:border-orange-300 hover:shadow-lg transition-all group"
                      >
                        <Languages size={20} className="text-indigo-500 mb-2 group-hover:scale-110 transition-transform" />
                        <span className="text-xs font-bold text-slate-600">Translate</span>
                      </button>
                      <button 
                        onClick={handleSummarize}
                        disabled={isLoading}
                        className="flex flex-col items-center justify-center p-4 bg-white rounded-2xl border border-slate-200 hover:border-orange-300 hover:shadow-lg transition-all group"
                      >
                        <Sparkles size={20} className="text-amber-500 mb-2 group-hover:scale-110 transition-transform" />
                        <span className="text-xs font-bold text-slate-600">Summarize</span>
                      </button>
                      <button 
                        onClick={handleClean}
                        disabled={isLoading}
                        className="flex flex-col items-center justify-center p-4 bg-white rounded-2xl border border-slate-200 hover:border-orange-300 hover:shadow-lg transition-all group"
                      >
                        <Eraser size={20} className="text-emerald-500 mb-2 group-hover:scale-110 transition-transform" />
                        <span className="text-xs font-bold text-slate-600">Clean</span>
                      </button>
                      <button 
                        onClick={speakText}
                        className="flex flex-col items-center justify-center p-4 bg-white rounded-2xl border border-slate-200 hover:border-orange-300 hover:shadow-lg transition-all group"
                      >
                        <Volume2 size={20} className="text-rose-500 mb-2 group-hover:scale-110 transition-transform" />
                        <span className="text-xs font-bold text-slate-600">Speak</span>
                      </button>
                    </div>
                  </div>

                  {/* Export Options */}
                  <div className="flex gap-3">
                    <button 
                      onClick={downloadPDF}
                      className="flex-1 flex items-center justify-center gap-2 py-4 bg-slate-900 text-white rounded-2xl font-bold hover:bg-slate-800 transition-all shadow-lg shadow-slate-200"
                    >
                      <Download size={20} />
                      Export PDF
                    </button>
                    <button 
                      onClick={downloadWord}
                      className="flex-1 flex items-center justify-center gap-2 py-4 bg-white border-2 border-slate-900 text-slate-900 rounded-2xl font-bold hover:bg-slate-50 transition-all"
                    >
                      <ExternalLink size={20} />
                      Export Word
                    </button>
                  </div>

                  {/* Q&A Section */}
                  <div className="bg-orange-50 p-6 rounded-3xl border border-orange-100 space-y-4">
                    <div className="flex items-center gap-3 text-orange-600">
                      <MessageSquare size={20} />
                      <h3 className="font-bold">Ask anything about this document</h3>
                    </div>
                    <div className="relative">
                      <input 
                        type="text"
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        placeholder="e.g., What is the main topic? or Summarize in 2 lines"
                        className="w-full p-4 pr-12 bg-white rounded-2xl border border-orange-200 focus:outline-none focus:ring-2 focus:ring-orange-500 text-sm"
                        onKeyDown={(e) => e.key === 'Enter' && handleAskQuestion()}
                      />
                      <button 
                        onClick={handleAskQuestion}
                        disabled={isAsking || !question.trim()}
                        className="absolute right-2 top-2 p-2 bg-orange-500 text-white rounded-xl hover:bg-orange-600 transition-all disabled:opacity-50"
                      >
                        {isAsking ? <Loader2 size={20} className="animate-spin" /> : <ChevronLeft size={20} className="rotate-180" />}
                      </button>
                    </div>
                    {answer && (
                      <motion.div 
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="p-4 bg-white rounded-2xl border border-orange-100 text-slate-700 text-sm leading-relaxed shadow-sm"
                      >
                        <div className="flex items-center gap-2 text-[10px] font-bold text-orange-500 uppercase tracking-widest mb-2">
                          <Sparkles size={12} />
                          AI Answer
                        </div>
                        {answer}
                      </motion.div>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {screen === 'history' && (
            <motion.div 
              key="history"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-8"
            >
              <div className="flex items-center justify-between">
                <button 
                  onClick={() => {
                    setScreen('home');
                    setQuestion('');
                    setAnswer('');
                  }}
                  className="flex items-center gap-2 text-slate-600 hover:text-orange-600 font-semibold transition-colors"
                >
                  <ChevronLeft size={20} />
                  Back to Home
                </button>
                <h2 className="text-2xl font-bold">Scan History</h2>
              </div>

              {history.length === 0 ? (
                <div className="text-center py-20 space-y-4">
                  <div className="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mx-auto text-slate-400">
                    <HistoryIcon size={40} />
                  </div>
                  <p className="text-slate-500">No recent scans found.</p>
                  <button 
                    onClick={() => setScreen('home')}
                    className="px-6 py-2 bg-orange-500 text-white rounded-xl font-bold"
                  >
                    Start Scanning
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {history.map((item) => (
                    <div 
                      key={item.id}
                      className="bg-white p-4 rounded-3xl border border-slate-100 shadow-sm hover:shadow-md transition-all flex gap-4 group"
                    >
                      <div className="w-24 h-24 rounded-2xl overflow-hidden flex-shrink-0 border border-slate-100">
                        <img src={item.image} alt="Scan" className="w-full h-full object-cover" />
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-orange-600 bg-orange-50 px-2 py-0.5 rounded">
                              {item.mode}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {new Date(item.timestamp).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-sm text-slate-600 line-clamp-2 font-medium">{item.text}</p>
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          <button 
                            onClick={() => {
                              setImage(item.image);
                              setExtractedText(item.text);
                              setMode(item.mode);
                              setQuestion('');
                              setAnswer('');
                              setScreen('result');
                            }}
                            className="text-xs font-bold text-orange-600 hover:underline"
                          >
                            View Result
                          </button>
                          <button 
                            onClick={() => deleteHistoryItem(item.id)}
                            className="p-1.5 text-slate-400 hover:text-red-500 transition-colors"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Camera Overlay */}
      <AnimatePresence>
        {isCameraOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black flex flex-col"
          >
            <div className="relative flex-1 flex items-center justify-center">
              <video 
                ref={videoRef} 
                autoPlay 
                playsInline 
                className="w-full h-full object-cover"
              />
              {/* Scan Frame Overlay */}
              <div className="absolute inset-0 flex items-center justify-center p-12">
                <div className="w-full max-w-md aspect-[3/4] border-2 border-white/50 rounded-3xl relative">
                  <div className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-orange-500 rounded-tl-xl" />
                  <div className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-orange-500 rounded-tr-xl" />
                  <div className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-orange-500 rounded-bl-xl" />
                  <div className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-orange-500 rounded-br-xl" />
                  
                  <motion.div 
                    animate={{ top: ['10%', '90%', '10%'] }}
                    transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
                    className="absolute left-4 right-4 h-0.5 bg-orange-500/50 shadow-[0_0_10px_rgba(249,115,22,0.5)]"
                  />
                </div>
              </div>
              
              <button 
                onClick={stopCamera}
                className="absolute top-6 left-6 p-3 bg-white/10 backdrop-blur rounded-full text-white hover:bg-white/20 transition-all"
              >
                <ChevronLeft size={24} />
              </button>
            </div>
            
            <div className="bg-black p-8 flex items-center justify-center gap-12">
              <div className="w-12 h-12 rounded-full border-2 border-white/20" />
              <button 
                onClick={capturePhoto}
                className="w-20 h-20 rounded-full bg-white flex items-center justify-center p-1 shadow-xl"
              >
                <div className="w-full h-full rounded-full border-4 border-black/5 flex items-center justify-center">
                  <div className="w-14 h-14 rounded-full bg-orange-500" />
                </div>
              </button>
              <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center text-white">
                <ImageIcon size={20} />
              </div>
            </div>
            <canvas ref={canvasRef} className="hidden" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Action Button (Mobile Only) */}
      {screen === 'home' && !isCameraOpen && (
        <button 
          onClick={startCamera}
          className="md:hidden fixed bottom-8 right-8 w-16 h-16 bg-orange-500 text-white rounded-full shadow-2xl shadow-orange-300 flex items-center justify-center z-30 active:scale-95 transition-transform"
        >
          <Camera size={28} />
        </button>
      )}

      {/* Footer */}
      <footer className="mt-auto py-8 text-center text-slate-400 text-xs font-medium border-t border-orange-50/50">
        <p className="flex items-center justify-center gap-2">
          <Sparkles size={14} className="text-orange-400" />
          AI Powered Document Scanner
        </p>
        <p className="mt-1">© 2026 Meera_Lens • Secure & Private OCR</p>
      </footer>

      {/* Global Loading Overlay */}
      {isLoading && screen !== 'processing' && (
        <div className="fixed inset-0 z-[100] bg-white/60 backdrop-blur-sm flex items-center justify-center">
          <div className="bg-white p-6 rounded-3xl shadow-2xl flex flex-col items-center space-y-4 border border-orange-100">
            <Loader2 className="w-10 h-10 text-orange-500 animate-spin" />
            <p className="font-bold text-slate-700">Processing...</p>
          </div>
        </div>
      )}

      {/* Hidden PDF Content for Export */}
      <div style={{ position: 'fixed', left: '-5000px', top: 0, opacity: 0, pointerEvents: 'none' }}>
        <div 
          ref={pdfContentRef} 
          className="p-10 text-slate-900 bg-white" 
          style={{ 
            width: '800px', 
            fontFamily: '"Inter", "Noto Sans Devanagari", "Noto Sans Gujarati", sans-serif', 
            whiteSpace: 'pre-wrap', 
            fontSize: '12pt',
            lineHeight: '1.6',
            color: '#000000'
          }}
        >
          {extractedText}
        </div>
      </div>
    </div>
  );
}
