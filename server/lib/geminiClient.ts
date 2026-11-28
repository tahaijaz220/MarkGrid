import type { GoogleGenAI } from "@google/genai";
import {
  getGeminiKeyPoolStatus,
  getNextHealthyGeminiClient,
  hasConfiguredGeminiKeys,
  resetGeminiKeyPoolForTesting,
  setGeminiClientsForTesting,
} from "./geminiKeyManager.js";

export function getGeminiClient(): GoogleGenAI | null {
  return getNextHealthyGeminiClient();
}

export function setGeminiClientForTesting(client: GoogleGenAI | null): void {
  if (client === null) {
    setGeminiClientsForTesting(null);
    resetGeminiKeyPoolForTesting();
    return;
  }
  setGeminiClientsForTesting([client]);
}

export {
  getGeminiKeyPoolStatus,
  hasConfiguredGeminiKeys,
  resetGeminiKeyPoolForTesting,
  setGeminiClientsForTesting,
};
