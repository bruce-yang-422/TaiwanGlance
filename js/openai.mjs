export const OPENAI_CHAT_URL = 'https://api.openai.com/v1/chat/completions';
export const DEFAULT_GUIDE_MODEL = 'gpt-6-luna';

export function guideRequest(model, prompt, endpoint = OPENAI_CHAT_URL) {
  const request = { model, messages: [{ role: 'user', content: prompt }] };
  if (endpoint === OPENAI_CHAT_URL && model === DEFAULT_GUIDE_MODEL) {
    // 導讀只整理既有資料，關閉額外推理並限制輸出長度。
    request.reasoning_effort = 'none';
    request.max_completion_tokens = 2_200;
  }
  return request;
}
