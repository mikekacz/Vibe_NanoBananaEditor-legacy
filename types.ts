
export interface ImageItem {
  id: string;
  url: string;
  base64: string;
  mimeType: string;
  width?: number;
  height?: number;
}

export type ImageSize = "1K" | "2K" | "4K";
export type AspectRatio = "1:1" | "3:4" | "4:3" | "9:16" | "16:9";

export interface ConversationTurn {
  instruction: string;
  resultImageUrl?: string;
  timestamp: number;
  status: 'pending' | 'success' | 'error';
  errorMessage?: string;
  aspectRatio?: AspectRatio;
}

export enum ModelType {
  PRO = 'gemini-3-pro-image-preview',
  FLASH = 'gemini-2.5-flash-image'
}
