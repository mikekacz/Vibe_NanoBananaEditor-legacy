
import React from 'react';

interface ApiKeyScreenProps {
  onKeySelected: () => void;
}

const ApiKeyScreen: React.FC<ApiKeyScreenProps> = ({ onKeySelected }) => {
  const handleOpenSelectKey = async () => {
    try {
      // @ts-ignore - window.aistudio is injected
      await window.aistudio.openSelectKey();
      // Per guidelines: assume successful and proceed immediately
      onKeySelected();
    } catch (error) {
      console.error("Failed to open key selector", error);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[80vh] px-4 text-center">
      <div className="w-20 h-20 mb-6 bg-yellow-500 rounded-2xl flex items-center justify-center shadow-lg shadow-yellow-500/20">
        <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-slate-900" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
        </svg>
      </div>
      <h1 className="text-3xl font-bold mb-4">NanoBanana Pro Access</h1>
      <p className="text-slate-400 max-w-md mb-8">
        To use Gemini 3 Pro Image (Nano Banana PRO), you must select a valid API key from a paid GCP project.
      </p>
      <div className="bg-slate-900/50 border border-slate-800 p-6 rounded-xl mb-8 max-w-md">
        <p className="text-sm text-slate-300 mb-4">
          Make sure your account has billing enabled. Visit the 
          <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline ml-1">
            billing documentation
          </a> for details.
        </p>
        <button
          onClick={handleOpenSelectKey}
          className="w-full py-3 px-6 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg transition-all shadow-lg shadow-blue-900/20"
        >
          Select API Key
        </button>
      </div>
    </div>
  );
};

export default ApiKeyScreen;
