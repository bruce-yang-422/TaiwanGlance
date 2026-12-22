export const AI_PROVIDERS = {
  openai: {
    name: 'OpenAI', endpoint: 'https://api.openai.com/v1/chat/completions',
    keyEnv: 'OPENAI_API_KEY', keyHint: 'sk-…',
    models: [
      { id: 'gpt-6-luna', name: 'GPT-6 Luna', rates: ['0.10', '0.50'], docs: 'https://developers.openai.com/api/docs/models/gpt-6-luna#pricing' },
      { id: 'gpt-6.1-terra', name: 'GPT-6.1 Terra', docs: 'https://developers.openai.com/api/docs/models/gpt-6.1-terra#pricing' },
    ],
  },
  gemini: {
    name: 'Google Gemini', endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    keyEnv: 'GEMINI_API_KEY', keyHint: 'Google AI Studio API key',
    models: [
      { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite', rates: ['0.30', '2.50'], docs: 'https://aistudio.google.com/docs/models/gemini-3.5-flash-lite#pricing' },
      { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', docs: 'https://aistudio.google.com/docs/models/gemini-3.8-flash#pricing' },
    ],
  },
  claude: {
    name: 'Anthropic Claude', endpoint: 'https://api.anthropic.com/v1/messages',
    keyEnv: 'ANTHROPIC_API_KEY', keyHint: 'sk-ant-…',
    models: [
      { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', rates: ['0.10', '0.50'], docs: 'https://platform.claude.com/docs/en/models/haiku-5-5/overview#pricing' },
      { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', docs: 'https://platform.claude.com/docs/en/models/sonnet-5-6/overview#pricing' },
    ],
  },
};
export const DEFAULT_AI_PROVIDER = 'openai';

export function guideRequest(provider, { apiKey, endpoint, model, prompt, workspaceId, browser }) {
  const config = Object.hasOwn(AI_PROVIDERS, provider) ? AI_PROVIDERS[provider] : null;
  const body = { model: model || config?.models[0].id, messages: [{ role: 'user', content: prompt }] };
  const preset = config?.models.find(option => option.id === body.model);
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` };
  if (provider === 'claude') {
    headers['anthropic-version'] = '2026-10-21';
    if (browser) headers['anthropic-dangerous-direct-browser-access'] = 'true';
    if (workspaceId) headers['anthropic-workspace-id'] = workspaceId;
    body.max_tokens = 2_200;
    if (preset === config.models[0]) body.thinking = { type: 'disabled' };
    else if (preset) body.output_config = { effort: 'low' };
  } else if (provider === 'gemini' && preset) {
    body.max_tokens = 2_200;
    body.reasoning_effort = 'low';
  } else if (provider === 'openai' && preset) {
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
