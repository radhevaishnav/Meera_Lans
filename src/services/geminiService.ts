import { GoogleGenAI, GenerateContentResponse } from "@google/genai";

const getAI = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set. Please check your environment variables.");
  }
  return new GoogleGenAI({ apiKey });
};

export type ScanMode = 'document' | 'poster' | 'handwriting' | 'screenshot';

export const extractTextFromImage = async (
  base64Data: string,
  mode: ScanMode = 'document',
  mimeType: string = "image/png"
): Promise<string> => {
  const ai = getAI();
  const model = "gemini-2.5-flash"; // Flash is good for vision and documents

  const prompts: Record<ScanMode, string> = {
    document: "Extract all text from this document. Maintain the structure, paragraphs, and formatting as much as possible. Support English, Hindi, and Gujarati.",
    poster: "Extract all text from this poster/graphic image. Identify headings and body text. Support English, Hindi, and Gujarati.",
    handwriting: "Carefully transcribe the handwriting in this image. If some parts are illegible, use [unclear]. Support English, Hindi, and Gujarati.",
    screenshot: "Extract all text from this screenshot. Maintain the layout of the UI text. Support English, Hindi, and Gujarati."
  };

  const filePart = {
    inlineData: {
      data: base64Data.includes(',') ? base64Data.split(',')[1] : base64Data,
      mimeType: mimeType,
    },
  };

  const response: GenerateContentResponse = await ai.models.generateContent({
    model,
    contents: { parts: [{ text: prompts[mode] }, filePart] },
  });

  return response.text || "No text detected.";
};

export const translateText = async (text: string, targetLang: string): Promise<string> => {
  if (!text.trim()) return text;
  const ai = getAI();
  const model = "gemini-3-flash-preview"; // Recommended for text tasks
  const response = await ai.models.generateContent({
    model,
    contents: { parts: [{ text: `Translate the following text to ${targetLang}:\n\n${text}` }] },
  });
  return response.text || text;
};

export const summarizeText = async (text: string, targetLang?: string): Promise<string> => {
  if (!text.trim()) return text;
  const ai = getAI();
  const model = "gemini-3-flash-preview";
  
  const prompt = targetLang 
    ? `Summarize the following text concisely in ${targetLang} language:\n\n${text}`
    : `Summarize the following text concisely in the same language as the input text:\n\n${text}`;

  const response = await ai.models.generateContent({
    model,
    contents: { parts: [{ text: prompt }] },
  });
  return response.text || text;
};

export const askQuestionAboutText = async (text: string, question: string, targetLang: string): Promise<string> => {
  if (!text.trim() || !question.trim()) return "";
  const ai = getAI();
  const model = "gemini-3-flash-preview";
  const response = await ai.models.generateContent({
    model,
    contents: { 
      parts: [{ 
        text: `Context: ${text}\n\nQuestion: ${question}\n\nPlease answer the question based on the context provided. Provide the answer in ${targetLang} language.` 
      }] 
    },
  });
  return response.text || "I couldn't find an answer to that question.";
};

export const cleanFormatting = async (text: string): Promise<string> => {
  if (!text.trim()) return text;
  const ai = getAI();
  const model = "gemini-3-flash-preview";
  const response = await ai.models.generateContent({
    model,
    contents: { parts: [{ text: `Clean the formatting of the following text. Remove unnecessary line breaks, fix common OCR errors, and make it readable while preserving the core content:\n\n${text}` }] },
  });
  return response.text || text;
};
