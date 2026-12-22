export const AI_PROVIDERS = {
  openai: {
    name: 'OpenAI', endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-6-luna',
    keyEnv: 'OPENAI_API_KEY', keyHint: 'sk-…',
  },
  gemini: {
    name: 'Google Gemini', endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    model: 'gemini-3.5-flash-lite', keyEnv: 'GEMINI_API_KEY', keyHint: 'Google AI Studio API key',
  },
  claude: {
    name: 'Anthropic Claude', endpoint: 'https://api.anthropic.com/v1/messages', model: 'claude-haiku-5-5',
    keyEnv: 'ANTHROPIC_API_KEY', keyHint: 'sk-ant-…',
  },
};
export const DEFAULT_AI_PROVIDER = 'openai';

export function guideRequest(provider, { apiKey, endpoint, model, prompt, workspaceId, browser }) {
  const config = Object.hasOwn(AI_PROVIDERS, provider) ? AI_PROVIDERS[provider] : null;
  const body = { model: model || config?.model, messages: [{ role: 'user', content: prompt }] };
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` };
  if (provider === 'claude') {
    headers['anthropic-version'] = '2026-10-21';
    if (browser) headers['anthropic-dangerous-direct-browser-access'] = 'true';
    if (workspaceId) headers['anthropic-workspace-id'] = workspaceId;
    body.max_tokens = 2_200;
    if (body.model === config.model) body.thinking = { type: 'disabled' };
  } else if (provider === 'gemini' && body.model === config.model) {
    body.max_tokens = 2_200;
    body.reasoning_effort = 'low';
  } else if (provider === 'openai' && body.model === config.model) {
    body.max_completion_tokens = 2_200;
    body.reasoning_effort = 'none';
  }
  return { endpoint: config?.endpoint || endpoint, headers, body };
}

export function guideResult(provider, data) {
  if (provider === 'claude') {
    return {
      text: data.content?.filter(block => block.type === 'text').map(block => block.text).join('\n'),
      finishReason: data.stop_reason === 'max_tokens' ? 'length' : data.stop_reason,
    };
  }
  const choice = data.choices?.[0];
  return { text: choice?.message?.content, finishReason: choice?.finish_reason };
}
