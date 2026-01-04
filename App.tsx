
import React, { useState, useEffect, useRef } from 'react';
import { ImageItem, ConversationTurn, ModelType, ImageSize, AspectRatio } from './types';
import { generateOrEditImage } from './services/geminiService';
import ApiKeyScreen from './components/ApiKeyScreen';

const App: React.FC = () => {
  const [hasApiKey, setHasApiKey] = useState<boolean | null>(null);
  const [baseImages, setBaseImages] = useState<ImageItem[]>([]);
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [currentInstruction, setCurrentInstruction] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [activeTab, setActiveTab] = useState<'context' | 'history'>('context');
  const [resolution, setResolution] = useState<ImageSize>("1K");
  const [selectedImage, setSelectedImage] = useState<{ url: string; prompt: string; aspectRatio?: AspectRatio } | null>(null);
  
  // States for editing previous instructions
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');
  
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    console.debug("[App] Component mounted, checking API key");
    checkApiKey();
  }, []);

  useEffect(() => {
    if (scrollRef.current && editingIndex === null) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [turns, isProcessing, editingIndex]);

  const checkApiKey = async () => {
    try {
      // @ts-ignore
      const hasKey = await window.aistudio.hasSelectedApiKey();
      console.debug("[App] API Key status check:", hasKey);
      setHasApiKey(hasKey);
    } catch (e) {
      console.error("[App] Failed to check API key status:", e);
      setHasApiKey(false);
    }
  };

  const getClosestAspectRatio = (width: number, height: number): AspectRatio => {
    const ratio = width / height;
    const targets: { ratio: number; value: AspectRatio }[] = [
      { ratio: 1, value: "1:1" },
      { ratio: 3 / 4, value: "3:4" },
      { ratio: 4 / 3, value: "4:3" },
      { ratio: 9 / 16, value: "9:16" },
      { ratio: 16 / 9, value: "16:9" }
    ];
    
    const closest = targets.reduce((prev, curr) => 
      Math.abs(curr.ratio - ratio) < Math.abs(prev.ratio - ratio) ? curr : prev
    ).value;
    
    console.debug(`[App] Calculated aspect ratio for ${width}x${height}: ${closest}`);
    return closest;
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    console.debug(`[App] Processing ${files.length} uploaded files`);
    Array.from(files).forEach((file: File) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const url = event.target?.result as string;
        const base64 = url.split(',')[1];
        
        const img = new Image();
        img.onload = () => {
          console.debug(`[App] File processed: ${file.name} (${img.naturalWidth}x${img.naturalHeight})`);
          const newImage: ImageItem = {
            id: Math.random().toString(36).substr(2, 9),
            url: url,
            base64: base64,
            mimeType: file.type,
            width: img.naturalWidth,
            height: img.naturalHeight
          };
          setBaseImages(prev => [...prev, newImage]);
        };
        img.src = url;
      };
      reader.readAsDataURL(file);
    });
  };

  const removeBaseImage = (id: string) => {
    console.debug("[App] Removing base image:", id);
    setBaseImages(prev => prev.filter(img => img.id !== id));
  };

  const determineTargetAspectRatio = (currentTurns: ConversationTurn[]): AspectRatio => {
    // If it's a follow-up, use the previous turn's aspect ratio
    const lastSuccessTurn = [...currentTurns].reverse().find(t => t.status === 'success');
    if (lastSuccessTurn?.aspectRatio) {
      console.debug("[App] Inheriting aspect ratio from previous turn:", lastSuccessTurn.aspectRatio);
      return lastSuccessTurn.aspectRatio;
    }

    // If we have uploaded images, base it on the first one
    if (baseImages.length > 0 && baseImages[0].width && baseImages[0].height) {
      const ratio = getClosestAspectRatio(baseImages[0].width, baseImages[0].height);
      console.debug("[App] Using aspect ratio from context image:", ratio);
      return ratio;
    }

    console.debug("[App] Using default 1:1 aspect ratio");
    return "1:1";
  };

  const executeTurnGeneration = async (instruction: string, turnIndex: number, previousImage: string | null, targetRatio: AspectRatio) => {
    console.debug(`[App] Executing turn ${turnIndex} generation`, { targetRatio });
    setIsProcessing(true);
    try {
      const result = await generateOrEditImage(instruction, baseImages, previousImage, ModelType.PRO, resolution, targetRatio);
      
      console.debug(`[App] Turn ${turnIndex} generation success`);
      setTurns(prev => prev.map((t, idx) => 
        idx === turnIndex 
          ? { ...t, status: 'success', resultImageUrl: result.imageUrl, aspectRatio: targetRatio } 
          : t
      ));
    } catch (error: any) {
      console.error(`[App] Turn ${turnIndex} generation failed:`, error);
      let errorMsg = error.message || "An unexpected error occurred.";
      
      if (errorMsg.includes("Requested entity was not found")) {
        console.warn("[App] Key error detected, resetting key status");
        setHasApiKey(false);
      }

      setTurns(prev => prev.map((t, idx) => 
        idx === turnIndex 
          ? { ...t, status: 'error', errorMessage: errorMsg } 
          : t
      ));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentInstruction.trim() || isProcessing) return;

    const instruction = currentInstruction;
    console.debug("[App] Submitting new instruction:", instruction);
    setCurrentInstruction('');

    const targetRatio = determineTargetAspectRatio(turns);
    const lastSuccessTurn = [...turns].reverse().find(t => t.status === 'success');
    const previousImage = lastSuccessTurn?.resultImageUrl || null;

    const newTurn: ConversationTurn = {
      instruction,
      timestamp: Date.now(),
      status: 'pending',
      aspectRatio: targetRatio
    };

    const newIndex = turns.length;
    setTurns(prev => [...prev, newTurn]);
    await executeTurnGeneration(instruction, newIndex, previousImage, targetRatio);
  };

  const startEditing = (idx: number, currentText: string) => {
    console.debug(`[App] Starting edit for turn ${idx}`);
    setEditingIndex(idx);
    setEditValue(currentText);
  };

  const handleEditSubmit = async (idx: number) => {
    if (!editValue.trim() || isProcessing) return;
    
    const newInstruction = editValue;
    console.debug(`[App] Submitting edit for turn ${idx}:`, newInstruction);
    setEditingIndex(null);
    
    const newTurns = turns.slice(0, idx + 1);
    
    // Determine ratio for this turn (based on state BEFORE this turn)
    const ratioContext = turns.slice(0, idx);
    const targetRatio = determineTargetAspectRatio(ratioContext);

    newTurns[idx] = {
      ...newTurns[idx],
      instruction: newInstruction,
      status: 'pending',
      resultImageUrl: undefined,
      errorMessage: undefined,
      aspectRatio: targetRatio
    };
    
    setTurns(newTurns);
    
    const previousImage = idx > 0 ? newTurns[idx - 1].resultImageUrl || null : null;
    await executeTurnGeneration(newInstruction, idx, previousImage, targetRatio);
  };

  const successfulTurns = turns.filter(t => t.status === 'success' && t.resultImageUrl);

  const getAspectRatioClass = (ratio?: AspectRatio) => {
    switch (ratio) {
      case "1:1": return "aspect-square";
      case "3:4": return "aspect-[3/4]";
      case "4:3": return "aspect-[4/3]";
      case "9:16": return "aspect-[9/16]";
      case "16:9": return "aspect-[16/9]";
      default: return "aspect-square";
    }
  };

  if (hasApiKey === null) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  if (!hasApiKey) {
    return <ApiKeyScreen onKeySelected={() => {
      console.debug("[App] API Key selected callback triggered");
      setHasApiKey(true);
    }} />;
  }

  return (
    <div className="max-w-6xl mx-auto h-screen flex flex-col p-4 md:p-6 overflow-hidden">
      {/* Header */}
      <header className="flex items-center justify-between mb-6 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-yellow-500 rounded-lg flex items-center justify-center shadow-lg shadow-yellow-500/20">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-slate-900" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M4 3a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V5a2 2 0 00-2-2H4zm12 12H4l4-8 3 6 2-4 3 6z" clipRule="evenodd" />
            </svg>
          </div>
          <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400">
            NanoBanana Studio
          </h1>
        </div>
        <div className="flex items-center gap-2">
           <div className="hidden sm:flex bg-slate-900 border border-slate-800 p-1 rounded-xl">
            {(["1K", "2K", "4K"] as ImageSize[]).map((res) => (
              <button
                key={res}
                onClick={() => {
                  console.debug(`[App] Resolution changed to ${res}`);
                  setResolution(res);
                }}
                className={`px-3 py-1 text-[10px] font-bold rounded-lg transition-all ${resolution === res ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-500 hover:text-slate-300'}`}
              >
                {res}
              </button>
            ))}
          </div>
          <div className="px-3 py-1 bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-medium rounded-full">
            Gemini 3 Pro Active
          </div>
        </div>
      </header>

      <div className="flex-1 flex flex-col md:flex-row gap-6 min-h-0">
        {/* Left Sidebar */}
        <aside className="w-full md:w-80 shrink-0 flex flex-col gap-4 overflow-hidden">
          <div className="bg-slate-900/50 border border-slate-800 rounded-2xl flex flex-col h-full overflow-hidden">
            {/* Tabs */}
            <div className="flex p-1 bg-slate-950/50 border-b border-slate-800">
              <button 
                onClick={() => setActiveTab('context')}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${activeTab === 'context' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
              >
                Context
              </button>
              <button 
                onClick={() => setActiveTab('history')}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${activeTab === 'history' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
              >
                History ({successfulTurns.length})
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-4 scrollbar-thin">
              {activeTab === 'context' ? (
                <div className="space-y-4">
                  <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest px-1">Source Assets</h3>
                  <label className="block border-2 border-dashed border-slate-700 hover:border-slate-500 rounded-xl p-6 cursor-pointer transition-colors group">
                    <input type="file" multiple accept="image/*" onChange={handleFileUpload} className="hidden" />
                    <div className="text-center">
                      <svg className="mx-auto h-6 w-6 text-slate-500 group-hover:text-slate-300 transition-colors" stroke="currentColor" fill="none" viewBox="0 0 48 48">
                        <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      <p className="mt-2 text-[10px] font-medium text-slate-400">Upload Reference</p>
                    </div>
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    {baseImages.map(img => (
                      <div key={img.id} className="relative aspect-square group rounded-lg overflow-hidden border border-slate-800 bg-black cursor-pointer" onClick={() => setSelectedImage({ url: img.url, prompt: 'Reference Image' })}>
                        <img src={img.url} className="w-full h-full object-cover" />
                        <button 
                          onClick={(e) => { e.stopPropagation(); removeBaseImage(img.id); }}
                          className="absolute top-1 right-1 bg-red-500/80 hover:bg-red-600 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
                            <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                          </svg>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest px-1">Session History</h3>
                  {successfulTurns.length === 0 ? (
                    <div className="py-12 text-center text-slate-600">
                      <p className="text-xs">No generations yet</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {[...successfulTurns].reverse().map((turn, i) => (
                        <div 
                          key={i} 
                          className="flex gap-3 p-2 bg-slate-800/40 rounded-xl border border-slate-700/50 hover:bg-slate-800 transition-colors cursor-pointer group"
                          onClick={() => setSelectedImage({ url: turn.resultImageUrl!, prompt: turn.instruction, aspectRatio: turn.aspectRatio })}
                        >
                          <img src={turn.resultImageUrl} className="w-14 h-14 object-cover rounded-lg border border-slate-700 shadow-sm shrink-0" />
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] text-slate-500 font-mono mb-1">PROMPT</p>
                            <p className="text-xs text-slate-300 truncate font-medium group-hover:text-white transition-colors">
                              {turn.instruction}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mt-auto p-4 border-t border-slate-800 flex gap-2">
              <button 
                onClick={() => { 
                  console.debug("[App] Session reset triggered");
                  setBaseImages([]); 
                  setTurns([]); 
                }}
                className="flex-1 py-2 text-xs font-semibold text-slate-500 hover:text-red-400 border border-slate-800 rounded-lg hover:border-red-900/30 transition-all"
              >
                Reset Session
              </button>
            </div>
          </div>
        </aside>

        {/* Main Feed */}
        <main className="flex-1 flex flex-col min-h-0 bg-slate-900/30 border border-slate-800 rounded-3xl overflow-hidden relative">
          <div 
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-4 md:p-8 space-y-8 scroll-smooth"
          >
            {turns.length === 0 && !isProcessing && (
              <div className="h-full flex flex-col items-center justify-center opacity-50 text-center px-4">
                <div className="w-16 h-16 rounded-full bg-slate-800 flex items-center justify-center mb-4 text-slate-400">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                  </svg>
                </div>
                <h3 className="text-lg font-medium text-slate-200">Start Designing</h3>
                <p className="max-w-xs text-sm mt-2 text-slate-500">Provide an instruction or context images to generate your first result.</p>
              </div>
            )}

            {turns.map((turn, idx) => (
              <div key={idx} className="space-y-4">
                {/* User Message */}
                <div className="flex justify-end group/msg">
                  <div className="bg-blue-600 px-4 py-2 rounded-2xl rounded-tr-none max-w-[80%] shadow-lg shadow-blue-900/10 border border-white/10 relative">
                    {editingIndex === idx ? (
                      <div className="flex flex-col gap-2 min-w-[200px]">
                        <textarea
                          autoFocus
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          className="bg-slate-900/50 border border-white/20 rounded-lg p-2 text-sm text-white outline-none focus:ring-1 focus:ring-white/30"
                          rows={2}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleEditSubmit(idx);
                            }
                            if (e.key === 'Escape') setEditingIndex(null);
                          }}
                        />
                        <div className="flex justify-end gap-2">
                          <button 
                            onClick={() => setEditingIndex(null)}
                            className="text-[10px] font-bold text-white/50 hover:text-white"
                          >
                            CANCEL
                          </button>
                          <button 
                            onClick={() => handleEditSubmit(idx)}
                            className="text-[10px] font-bold text-white bg-white/20 px-2 py-1 rounded hover:bg-white/30"
                          >
                            SAVE & RE-GENERATE
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="text-sm font-medium pr-6">{turn.instruction}</p>
                        <button 
                          onClick={() => startEditing(idx, turn.instruction)}
                          className="absolute top-2 right-2 p-1 text-white/40 hover:text-white transition-opacity md:opacity-0 group-hover/msg:opacity-100"
                          title="Edit instruction"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
                            <path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z" />
                          </svg>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* AI Result */}
                <div className="flex justify-start">
                  <div className={`bg-slate-800/80 border border-slate-700/50 p-2 rounded-3xl rounded-tl-none w-full max-w-lg shadow-2xl overflow-hidden`}>
                    {turn.status === 'pending' ? (
                      <div className={`${getAspectRatioClass(turn.aspectRatio)} flex flex-col items-center justify-center gap-4 bg-slate-900/50 rounded-2xl animate-pulse`}>
                         <div className="flex space-x-2">
                           <div className="w-3 h-3 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                           <div className="w-3 h-3 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                           <div className="w-3 h-3 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                         </div>
                         <p className="text-xs text-slate-500 font-medium">Model is generating ({resolution}, {turn.aspectRatio})...</p>
                      </div>
                    ) : turn.status === 'error' ? (
                      <div className="p-10 text-center">
                        <div className="w-12 h-12 bg-red-500/10 text-red-500 rounded-full flex items-center justify-center mx-auto mb-3">
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                          </svg>
                        </div>
                        <p className="text-sm text-red-400 font-bold mb-1">Generation Failed</p>
                        <p className="text-xs text-slate-500 leading-relaxed">{turn.errorMessage}</p>
                      </div>
                    ) : (
                      <div className="relative group cursor-zoom-in overflow-hidden" onClick={() => setSelectedImage({ url: turn.resultImageUrl!, prompt: turn.instruction, aspectRatio: turn.aspectRatio })}>
                        <img 
                          src={turn.resultImageUrl} 
                          className={`w-full ${getAspectRatioClass(turn.aspectRatio)} object-cover rounded-2xl shadow-inner border border-slate-700 transition-transform duration-500 group-hover:scale-[1.02]`} 
                          alt="Generated output"
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <span className="text-white text-xs font-bold bg-black/60 px-4 py-2 rounded-full border border-white/20 backdrop-blur-md">View Large</span>
                        </div>
                        <a 
                          href={turn.resultImageUrl} 
                          download={`nanobanana-${idx}.png`}
                          onClick={(e) => e.stopPropagation()}
                          className="absolute bottom-4 right-4 bg-blue-600 hover:bg-blue-500 text-white p-2.5 rounded-xl opacity-0 group-hover:opacity-100 transition-all scale-90 group-hover:scale-100 shadow-xl border border-white/20"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                          </svg>
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Sticky Input Bar */}
          <div className="p-4 bg-slate-900 border-t border-slate-800">
            <form onSubmit={handleSubmit} className="flex gap-2 bg-slate-800 p-2 rounded-2xl border border-slate-700 focus-within:ring-2 focus-within:ring-blue-500/50 transition-all">
              <input 
                value={currentInstruction}
                onChange={(e) => setCurrentInstruction(e.target.value)}
                placeholder={turns.length > 0 ? "Edit this image... (e.g. 'Add a sunset')" : "Imagine something amazing..."}
                className="flex-1 bg-transparent border-none outline-none px-4 py-2 text-sm placeholder:text-slate-500"
                disabled={isProcessing}
              />
              <button 
                type="submit"
                disabled={isProcessing || !currentInstruction.trim()}
                className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:hover:bg-blue-600 text-white p-2 rounded-xl transition-colors shadow-lg shadow-blue-900/20"
              >
                {isProcessing ? (
                  <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                ) : (
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                    <path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z" />
                  </svg>
                )}
              </button>
            </form>
            <div className="mt-2 sm:hidden flex justify-center">
               <div className="flex bg-slate-900 border border-slate-800 p-1 rounded-xl">
                {(["1K", "2K", "4K"] as ImageSize[]).map((res) => (
                  <button
                    key={res}
                    onClick={() => {
                      console.debug(`[App] Resolution changed to ${res}`);
                      setResolution(res);
                    }}
                    className={`px-4 py-1.5 text-[10px] font-bold rounded-lg transition-all ${resolution === res ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-500 hover:text-slate-300'}`}
                  >
                    {res}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </main>
      </div>

      {/* Image Modal */}
      {selectedImage && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-sm p-4 animate-in fade-in duration-200"
          onClick={() => {
            console.debug("[App] Closing image modal");
            setSelectedImage(null);
          }}
        >
          <button 
            className="absolute top-6 right-6 text-white/50 hover:text-white transition-colors"
            onClick={() => setSelectedImage(null)}
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          
          <div 
            className="relative max-w-4xl w-full max-h-[90vh] flex flex-col gap-4 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-900/50 p-2 rounded-3xl border border-white/10 shadow-2xl overflow-hidden">
              <img 
                src={selectedImage.url} 
                className={`w-full ${getAspectRatioClass(selectedImage.aspectRatio)} h-auto object-contain rounded-2xl max-h-[70vh] mx-auto`}
                alt="Enlarged result"
              />
            </div>
            
            <div className="bg-slate-900 border border-slate-800 p-6 rounded-3xl shadow-xl">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <p className="text-[10px] text-slate-500 font-bold tracking-[0.2em] mb-2">INSTRUCTION</p>
                  <p className="text-slate-200 font-medium leading-relaxed">
                    {selectedImage.prompt}
                  </p>
                  {selectedImage.aspectRatio && (
                    <span className="inline-block mt-2 px-2 py-0.5 bg-slate-800 rounded text-[10px] text-slate-400 font-mono">
                      RATIO: {selectedImage.aspectRatio}
                    </span>
                  )}
                </div>
                <a 
                  href={selectedImage.url} 
                  download="nano-banana-pro.png"
                  className="bg-blue-600 hover:bg-blue-500 text-white px-6 py-3 rounded-2xl font-semibold flex items-center gap-2 transition-all shadow-lg shadow-blue-900/20"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Save Image
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
