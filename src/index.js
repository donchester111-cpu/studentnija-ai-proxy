// ============================================================
// StudentNija AI Proxy v13.0 – Extended Fallbacks + JSON Reasoning
// v15 Postproxy extension: tenant-scoped Facebook Page placements and publish routing.
// ============================================================

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-SM-Device, X-SM-Device-Key',
  'Access-Control-Max-Age': '86400',
};

const MAX_REQUEST_SIZE = 8 * 1024 * 1024;
const REQUEST_TIMEOUT = 60000;
const SEARCH_TIMEOUT = 20000;
const FETCH_TIMEOUT = 20000;
const IMAGE_TIMEOUT = 120000;
const MAX_TEXT_LENGTH = 30000;
const MAX_IMAGE_PROMPT_LENGTH = 2048;

// ============================================================
// MODEL CONFIGURATION – Extended fallbacks for all modes
// ============================================================

const MODELS = {
  chat: [
    { provider: 'groq', model: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B' },
    { provider: 'groq', model: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B' },
    { provider: 'groq', model: 'gemma2-9b-it', label: 'Gemma 2 9B' },
    { provider: 'groq', model: 'mixtral-8x7b-32768', label: 'Mixtral 8x7B' },
    { provider: 'gemini', model: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    { provider: 'gemini', model: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite' },
    { provider: 'gemini', model: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
    { provider: 'github', model: 'gpt-4o-mini', label: 'GPT-4o Mini' },
    { provider: 'github', model: 'Phi-4', label: 'Phi-4' },
    { provider: 'github', model: 'DeepSeek-R1', label: 'DeepSeek R1' },
  ],

  think: [
    // Prioritise reasoning-capable models
    { provider: 'github', model: 'DeepSeek-R1', label: 'DeepSeek R1' },
    { provider: 'github', model: 'Phi-4', label: 'Phi-4 (Reasoning)' },
    { provider: 'gemini', model: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    { provider: 'gemini', model: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite' },
    { provider: 'gemini', model: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
    { provider: 'groq', model: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B (Fallback)' },
    { provider: 'groq', model: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B (Fallback)' },
    { provider: 'groq', model: 'mixtral-8x7b-32768', label: 'Mixtral 8x7B (Fallback)' },
  ],

  expert: [
    { provider: 'gemini', model: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    { provider: 'gemini', model: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite' },
    { provider: 'gemini', model: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
    { provider: 'groq', model: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B' },
    { provider: 'groq', model: 'mixtral-8x7b-32768', label: 'Mixtral 8x7B' },
    { provider: 'github', model: 'DeepSeek-R1', label: 'DeepSeek R1' },
    { provider: 'github', model: 'Phi-4', label: 'Phi-4' },
  ],

  vision: [
    { provider: 'gemini', model: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash Vision' },
    { provider: 'gemini', model: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite Vision' },
    { provider: 'gemini', model: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash Vision' },
    { provider: 'github', model: 'gpt-4o-mini', label: 'GPT-4o Mini Vision' },
    { provider: 'github', model: 'Phi-4', label: 'Phi-4 Vision' },
    { provider: 'groq', model: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B (Fallback)' },
  ],
};

function getImageModels(env) {
  return [
    env.IMAGE_MODEL_PRIMARY || '@cf/black-forest-labs/flux-1-schnell',
    env.IMAGE_MODEL_FALLBACK || '@cf/lykon/dreamshaper-8-lcm',
    env.IMAGE_MODEL_FINAL || '@cf/stabilityai/stable-diffusion-xl-base-1.0',
  ].filter(Boolean);
}

// ============================================================
// MAIN WORKER
// ============================================================

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    // Social OAuth/account routes share this Worker with the original AI proxy.
    if (path.startsWith('/social/')) {
      try { return await handleSocialRoutes(request, env, url); }
      catch (error) {
        console.error('[Social OAuth] Unhandled error:', error);
        return jsonResponse({ success: false, error: 'Social account service failed safely. Please try again.' }, 500);
      }
    }

    if (path === '/health' && request.method === 'GET') {
      return jsonResponse({
        success: true,
        service: 'StudentNija AI Proxy',
        version: '15.0-postproxy-facebook-pages',
        status: 'online',
        timestamp: new Date().toISOString(),
        capabilities: {
          chat: true,
          think: true,
          expert: true,
          vision: true,
          imageGeneration: Boolean(env.AI),
          webSearch: Boolean(env.TAVILY_API_KEY),
          urlReading: true,
          fallbackRouting: true,
        },
        endpoints: ['/ai', '/chat', '/think', '/expert', '/vision', '/image', '/search', '/fetch-url', '/groq', '/gemini', '/github', '/health'],
      });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ success: false, error: 'Only POST requests are accepted.' }, 405);
    }

    let body;
    try {
      const contentLength = Number(request.headers.get('content-length') || 0);
      if (contentLength > MAX_REQUEST_SIZE) {
        return jsonResponse({ success: false, error: 'Request too large.' }, 413);
      }
      body = await request.json();
    } catch {
      return jsonResponse({ success: false, error: 'Invalid JSON body.' }, 400);
    }

    try {
      switch (path) {
        case '/ai':           return await routeAI(body, env);
        case '/chat':         return await chatMode(body, env);
        case '/think':        return await thinkMode(body, env);
        case '/expert':       return await expertMode(body, env);
        case '/vision':       return await visionMode(body, env);
        case '/image':
        case '/generate-image': return await generateImage(body, env);
        case '/search':       return await webSearch(body, env);
        case '/fetch-url':    return await fetchWebPage(body);
        case '/groq':         return await proxyGroq(body, env);
        case '/gemini':       return await proxyGemini(body, env);
        case '/github':       return await proxyGitHub(body, env);
        default:              return jsonResponse({ success: false, error: 'Unknown endpoint.' }, 404);
      }
    } catch (error) {
      console.error('Unhandled error:', error);
      return jsonResponse({ success: false, error: 'Internal server error.' }, 500);
    }
  },
};

// ============================================================
// UNIVERSAL ROUTER
// ============================================================

async function routeAI(body, env) {
  const mode = normalizeMode(body?.mode);
  switch (mode) {
    case 'think':   return await thinkMode(body, env);
    case 'expert':  return await expertMode(body, env);
    case 'vision':  return await visionMode(body, env);
    default:        return await chatMode(body, env);
  }
}

// ============================================================
// MODE HANDLERS
// ============================================================

async function chatMode(body, env) {
  return await executeFallbackChain(MODELS.chat, body, env, { capability: 'chat', thinking: false });
}

async function thinkMode(body, env) {
  const enhancedSystem = buildSystemPrompt(body?.system, `
You are in StudentNija Think Mode. Provide a clear, accurate, and well‑reasoned final answer.
You MUST respond with a JSON object containing two keys: "reasoning" and "answer".
- "reasoning": your step‑by‑step thought process (concise but detailed).
- "answer": the final answer to the user.
Output ONLY the JSON object, nothing else.
`);
  const newBody = { ...body, system: enhancedSystem };
  return await executeFallbackChain(MODELS.think, newBody, env, { capability: 'thinking', thinking: true });
}

async function expertMode(body, env) {
  const enhancedSystem = buildSystemPrompt(body?.system, `
You are in StudentNija Expert Mode. Provide a deep, precise, and structured final answer.
Place any reasoning inside <think> tags.
`);
  const newBody = { ...body, system: enhancedSystem };
  return await executeFallbackChain(MODELS.expert, newBody, env, { capability: 'expert', thinking: true });
}

async function visionMode(body, env) {
  const enhancedSystem = buildSystemPrompt(body?.system, `
You are in StudentNija Vision Mode. Analyze the visual content and provide a clear final answer.
Place any reasoning inside <think> tags.
`);
  const newBody = { ...body, system: enhancedSystem };
  return await executeFallbackChain(MODELS.vision, newBody, env, { capability: 'vision', thinking: true });
}

// ============================================================
// FALLBACK ENGINE – with JSON parsing for Think mode
// ============================================================

async function executeFallbackChain(models, body, env, options = {}) {
  const failures = [];
  const startedAt = Date.now();

  for (let i = 0; i < models.length; i++) {
    const entry = models[i];
    try {
      console.log(`[StudentNija] Trying ${entry.provider}/${entry.model}`);
      const result = await executeModel(entry, body, env, options);
      if (result && result.success) {
        const elapsed = Date.now() - startedAt;
        let rawText = normalizeText(result.data?.text);
        let cleaned = rawText;
        let thoughtSummary = null;

        // If this is Think mode, try to parse JSON
        if (options.thinking) {
          const parsed = parseJSONFromText(rawText);
          if (parsed && parsed.reasoning && parsed.answer) {
            thoughtSummary = parsed.reasoning;
            cleaned = parsed.answer;
          } else {
            // Fallback: try <think> tags
            const { cleaned: c, thinking: t } = stripThinkTags(rawText);
            cleaned = c;
            if (t) thoughtSummary = t;
          }
        } else {
          // For other modes, just strip <think> tags if any
          const { cleaned: c, thinking: t } = stripThinkTags(rawText);
          cleaned = c;
          thoughtSummary = t || result.data?.thoughtSummary || null;
        }

        // Build the thinking object for the UI
        let thinkingObj = null;
        if (options.thinking) {
          const thoughtText = thoughtSummary || generateContextualSummary(extractLatestUserText(body?.messages), cleaned);
          const bullets = thoughtText.split(/\n+/).filter(s => s.trim().length > 0);
          if (bullets.length === 0) bullets.push('Reasoning about the request.');
          thinkingObj = {
            title: `Thought for ${formatThoughtDuration(elapsed)}`,
            bullets: bullets.slice(0, 8),
            model: entry.label || entry.model,
          };
        }

        return jsonResponse({
          success: true,
          text: cleaned,
          thinking: thinkingObj,
          thoughtSummary: thoughtSummary,
          provider: entry.provider,
          model: entry.model,
          modelLabel: entry.label || entry.model,
          mode: options.capability || 'chat',
          fallbackUsed: i > 0,
          fallbackPosition: i + 1,
          thoughtDuration: options.thinking ? formatThoughtDuration(elapsed) : null,
          fallbackAttempts: i,
          failures: failures.length ? failures : undefined,
        });
      }
      failures.push({ provider: entry.provider, model: entry.model, reason: 'Unsuccessful response' });
    } catch (error) {
      console.warn(`[StudentNija fallback] ${entry.provider}/${entry.model} failed:`, error?.message || error);
      failures.push({ provider: entry.provider, model: entry.model, reason: classifyFailure(error) });
    }
  }

  return jsonResponse(
    { success: false, error: 'All AI models are currently unavailable.', fallbackExhausted: true, failures },
    503
  );
}

// ============================================================
// HELPERS: JSON parsing, think tag stripping, contextual summary
// ============================================================

function parseJSONFromText(text) {
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && parsed.reasoning && parsed.answer) {
      return parsed;
    }
  } catch (e) {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        if (parsed && typeof parsed === 'object' && parsed.reasoning && parsed.answer) {
          return parsed;
        }
      } catch (e2) {}
    }
  }
  return null;
}

function stripThinkTags(text) {
  if (typeof text !== 'string') return { cleaned: text, thinking: null };
  const match = text.match(/<think>([\s\S]*?)<\/think>/);
  if (match) {
    const thinking = match[1].trim();
    const cleaned = text.replace(/<think>[\s\S]*?<\/think>/, '').trim();
    return { cleaned, thinking };
  }
  return { cleaned: text, thinking: null };
}

function generateContextualSummary(userText, assistantText) {
  const query = userText || 'the request';
  const answer = assistantText || '';
  let firstSentence = answer.split(/[.!?]/)[0]?.trim() || '';
  if (firstSentence.length > 120) firstSentence = firstSentence.slice(0, 120) + '…';
  const bullets = [
    `Understanding the request: "${query.slice(0, 80)}"`,
  ];
  if (firstSentence) {
    bullets.push(`Providing a response: "${firstSentence}"`);
  } else {
    bullets.push('Analyzing the request and preparing a structured answer.');
  }
  bullets.push('Checking the answer for accuracy and clarity before responding.');
  return bullets.join('\n');
}

// ============================================================
// MODEL EXECUTION (GROQ, GEMINI, GITHUB)
// ============================================================

async function executeModel(entry, body, env, options) {
  switch (entry.provider) {
    case 'groq':   return await callGroqModel(entry.model, body, env, options);
    case 'gemini': return await callGeminiModel(entry.model, body, env, options);
    case 'github': return await callGitHubModel(entry.model, body, env, options);
    default: throw new Error(`Unknown provider: ${entry.provider}`);
  }
}

// ---------- GROQ ----------
async function callGroqModel(model, body, env, options) {
  if (!env.GROQ_API_KEY) throw new Error('GROQ_API_KEY missing');
  const messages = normalizeOpenAIMessages(body?.messages || [], body?.system);
  const payload = {
    model,
    messages,
    temperature: body?.temperature ?? 0.7,
    max_tokens: body?.max_tokens ?? body?.maxTokens ?? 4000,
    stream: false,
  };
  const response = await fetchWithTimeout('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, REQUEST_TIMEOUT);
  if (!response.ok) throw await createProviderError(response, 'Groq');
  const data = await response.json();
  const text = extractOpenAIText(data);
  if (!text) throw new Error('Empty Groq response');
  return {
    success: true,
    data: { text, thoughtSummary: null },
  };
}

// ---------- GEMINI ----------
async function callGeminiModel(model, body, env, options) {
  if (!env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY missing');
  const contents = convertToGeminiContents(body?.messages || [], body?.files || []);
  const requestBody = {
    contents: contents.filter(c => c && Array.isArray(c.parts) && c.parts.length),
  };
  if (body?.system) requestBody.systemInstruction = { parts: [{ text: String(body.system) }] };
  const generationConfig = {
    temperature: body?.temperature ?? 0.7,
    maxOutputTokens: 8192,
    ...(body?.generationConfig || {}),
  };
  if (options.thinking) {
    generationConfig.thinkingConfig = { thinkingBudget: 1024 };
  }
  requestBody.generationConfig = generationConfig;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
  const response = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  }, REQUEST_TIMEOUT);
  if (!response.ok) throw await createProviderError(response, 'Gemini');
  const data = await response.json();
  const extracted = extractGeminiResponse(data);
  if (!extracted.text) throw new Error('Empty Gemini response');
  return {
    success: true,
    data: {
      text: extracted.text,
      thoughtSummary: extracted.thoughtSummary || null,
    },
  };
}

// ---------- GITHUB ----------
async function callGitHubModel(model, body, env, options) {
  if (!env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN missing');
  const messages = normalizeGitHubMessages(body?.messages || [], body?.system);
  const payload = {
    model,
    messages,
    temperature: body?.temperature ?? 0.7,
    max_tokens: body?.max_tokens ?? body?.maxTokens ?? 4000,
  };
  const endpoint = env.GITHUB_MODELS_ENDPOINT || 'https://models.inference.ai.azure.com/chat/completions';
  const response = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  }, REQUEST_TIMEOUT);
  if (!response.ok) throw await createProviderError(response, 'GitHub Models');
  const data = await response.json();
  const text = extractOpenAIText(data);
  if (!text) throw new Error('Empty GitHub response');
  return {
    success: true,
    data: { text, thoughtSummary: null },
  };
}

// ============================================================
// IMAGE GENERATION (unchanged)
// ============================================================

async function generateImage(body, env) {
  if (!env.AI || typeof env.AI.run !== 'function') {
    return errorResponse('Image generation is unavailable – Cloudflare AI binding not configured.', 503);
  }

  const prompt = String(body?.prompt || '').trim();
  if (!prompt) return errorResponse('A prompt is required.', 400);
  if (prompt.length > MAX_IMAGE_PROMPT_LENGTH) return errorResponse('Prompt too long.', 400);

  const models = getImageModels(env);
  const failures = [];
  const startedAt = Date.now();

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      console.log(`[StudentNija Image] Trying ${model}`);
      const result = await runWorkersAIWithTimeout(env.AI, model, { prompt }, IMAGE_TIMEOUT);
      const normalized = await normalizeImageResult(result);
      if (!normalized) throw new Error('No image data returned.');
      return new Response(normalized.bytes, {
        status: 200,
        headers: {
          ...corsHeaders,
          'Content-Type': normalized.contentType || 'image/jpeg',
          'Cache-Control': 'no-store',
          'X-StudentNija-Provider': 'cloudflare-workers-ai',
          'X-StudentNija-Model': model,
          'X-StudentNija-Fallback': String(i > 0),
          'X-StudentNija-Duration': String(Date.now() - startedAt),
        },
      });
    } catch (error) {
      console.warn(`[StudentNija Image Fallback] ${model} failed:`, error?.message || error);
      failures.push({ model, reason: classifyFailure(error) });
    }
  }

  return jsonResponse(
    { success: false, error: 'Image generation failed after trying all models.', fallbackExhausted: true, failures },
    503
  );
}

async function runWorkersAIWithTimeout(ai, model, input, timeout) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Image generation timed out.')), timeout);
  });
  try {
    return await Promise.race([ai.run(model, input), timeoutPromise]);
  } finally {
    clearTimeout(timer);
  }
}

async function normalizeImageResult(result) {
  if (!result) return null;
  if (result instanceof ArrayBuffer || result instanceof Uint8Array) {
    return { bytes: result, contentType: 'image/jpeg' };
  }
  if (typeof result.image === 'string') {
    return { bytes: base64ToArrayBuffer(result.image), contentType: 'image/jpeg' };
  }
  if (result.image instanceof ArrayBuffer || result.image instanceof Uint8Array) {
    return { bytes: result.image, contentType: 'image/jpeg' };
  }
  if (typeof result.data === 'string') {
    return { bytes: base64ToArrayBuffer(result.data), contentType: 'image/png' };
  }
  if (result.data instanceof ArrayBuffer || result.data instanceof Uint8Array) {
    return { bytes: result.data, contentType: 'image/png' };
  }
  if (result.body && typeof result.body.getReader === 'function') {
    return { bytes: await streamToArrayBuffer(result.body), contentType: 'image/png' };
  }
  if (typeof result.getReader === 'function') {
    return { bytes: await streamToArrayBuffer(result), contentType: 'image/png' };
  }
  return null;
}

// ============================================================
// WEB SEARCH & URL FETCHING (unchanged)
// ============================================================

async function webSearch(body, env) {
  if (!env.TAVILY_API_KEY) return errorResponse('Web search unavailable – Tavily API key missing.', 503);
  const query = String(body?.query || '').trim();
  if (!query) return errorResponse('Search query required.', 400);
  if (query.length > 500) return errorResponse('Query too long.', 400);

  const searchDepth = body?.search_depth === 'advanced' ? 'advanced' : 'basic';
  const maxResults = Math.min(Math.max(Number(body?.max_results) || 5, 1), 10);

  const response = await fetchWithTimeout('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: env.TAVILY_API_KEY,
      query,
      search_depth: searchDepth,
      max_results: maxResults,
      include_answer: true,
      include_raw_content: false,
      include_images: false,
    }),
  }, SEARCH_TIMEOUT);

  if (!response.ok) throw await createProviderError(response, 'Web Search');
  const data = await response.json();
  const results = Array.isArray(data?.results) ? data.results.map(item => ({
    title: String(item?.title || ''),
    url: String(item?.url || ''),
    content: String(item?.content || ''),
    score: Number(item?.score || 0),
    publishedDate: item?.published_date || null,
    source: getHostname(item?.url),
  })) : [];

  return jsonResponse({ success: true, query, answer: data?.answer || null, results });
}

async function fetchWebPage(body) {
  const targetUrl = String(body?.url || '').trim();
  if (!targetUrl) return errorResponse('URL required.', 400);
  let parsedUrl;
  try { parsedUrl = new URL(targetUrl); } catch { return errorResponse('Invalid URL.', 400); }
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) return errorResponse('Only HTTP/HTTPS URLs allowed.', 400);

  const response = await fetchWithTimeout(parsedUrl.toString(), {
    method: 'GET',
    headers: {
      'User-Agent': 'StudentNijaAI/1.0 Educational Research Bot',
      Accept: 'text/html,application/xhtml+xml,text/plain,application/pdf',
    },
  }, FETCH_TIMEOUT);

  if (!response.ok) return jsonResponse({ success: false, error: 'Could not fetch URL.' }, response.status);
  const contentType = response.headers.get('content-type') || '';
  const rawText = await response.text();
  let cleanText = rawText;
  if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
    cleanText = extractReadableText(rawText);
  }
  cleanText = cleanText.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT_LENGTH);
  return jsonResponse({
    success: true,
    url: parsedUrl.toString(),
    title: extractTitle(rawText),
    contentType,
    content: cleanText,
  });
}

// ============================================================
// DIRECT PROXY ENDPOINTS (unchanged)
// ============================================================

async function proxyGroq(body, env) {
  const model = body?.model || 'llama-3.3-70b-versatile';
  const result = await callGroqModel(model, body, env, {});
  return jsonResponse({ success: true, text: result.data.text, provider: 'groq', model });
}

async function proxyGemini(body, env) {
  const model = body?.model || 'gemini-2.5-flash';
  const result = await callGeminiModel(model, body, env, { thinking: body?.thinking !== false });
  return jsonResponse({ success: true, text: result.data.text, thoughtSummary: result.data.thoughtSummary, provider: 'gemini', model });
}

async function proxyGitHub(body, env) {
  const model = body?.model;
  if (!model) return errorResponse('Model required.', 400);
  const result = await callGitHubModel(model, body, env, {});
  return jsonResponse({ success: true, text: result.data.text, provider: 'github', model });
}

// ============================================================
// UTILITY FUNCTIONS
// ============================================================

function normalizeMode(mode) {
  const m = String(mode || 'chat').toLowerCase().trim();
  if (['think', 'thinking'].includes(m)) return 'think';
  if (m === 'expert') return 'expert';
  if (m === 'vision') return 'vision';
  return 'chat';
}

function buildSystemPrompt(existing, addition) {
  return [existing ? String(existing).trim() : '', String(addition || '').trim()].filter(Boolean).join('\n\n');
}

function normalizeText(value) {
  if (typeof value === 'string') return value.trim();
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if (typeof value.text === 'string') return value.text.trim();
    if (typeof value.content === 'string') return value.content.trim();
    if (Array.isArray(value.parts)) return value.parts.map(p => typeof p === 'string' ? p : p?.text || '').join('').trim();
    return '';
  }
  return String(value).trim();
}

function formatThoughtDuration(ms) {
  if (ms < 1000) return 'less than a second';
  const sec = Math.round(ms / 1000);
  return `${sec} second${sec === 1 ? '' : 's'}`;
}

function classifyFailure(error) {
  const status = error?.status;
  if (status === 429) return 'rate_limit';
  if (status === 401 || status === 403) return 'authentication';
  if (status === 408 || status === 504) return 'timeout';
  if (status >= 500) return 'provider_unavailable';
  if (String(error?.message || '').toLowerCase().includes('timeout')) return 'timeout';
  return 'provider_error';
}

function extractLatestUserText(messages = []) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg?.role !== 'user') continue;
    if (typeof msg.content === 'string') return msg.content;
    if (Array.isArray(msg.content)) return msg.content.filter(p => p?.type === 'text').map(p => String(p.text || '')).join(' ');
  }
  return '';
}

// ---------- Gemini content conversion ----------
function convertToGeminiContents(messages = [], files = []) {
  const contents = [];
  for (const msg of messages) {
    if (!msg || !msg.role) continue;
    const role = msg.role === 'assistant' ? 'model' : 'user';
    const parts = [];
    if (typeof msg.content === 'string' && msg.content.trim()) parts.push({ text: msg.content });
    if (Array.isArray(msg.content)) {
      for (const part of msg.content) {
        if (part?.type === 'text') parts.push({ text: String(part.text || '') });
        if (part?.type === 'image_url') {
          const inline = parseDataUrl(part.image_url?.url);
          if (inline) parts.push({ inlineData: inline });
        }
      }
    }
    if (parts.length) contents.push({ role, parts });
  }
  for (const file of files) {
    if (!file?.mimeType || !file?.data) continue;
    contents.push({ role: 'user', parts: [{ inlineData: { mimeType: file.mimeType, data: stripDataUrlPrefix(file.data) } }] });
  }
  return contents;
}

// ---------- OpenAPI message normalization ----------
function normalizeOpenAIMessages(messages = [], system) {
  const result = [];
  if (system) result.push({ role: 'system', content: String(system) });
  for (const msg of messages) {
    if (!msg?.role) continue;
    result.push({ role: msg.role, content: normalizeMessageContent(msg.content) });
  }
  return result;
}

function normalizeGitHubMessages(messages = [], system) {
  const result = [];
  if (system) result.push({ role: 'system', content: String(system) });
  for (const msg of messages) {
    if (!msg?.role) continue;
    if (typeof msg.content === 'string') { result.push({ role: msg.role, content: msg.content }); continue; }
    if (Array.isArray(msg.content)) {
      const parts = [];
      for (const part of msg.content) {
        if (part?.type === 'text') parts.push({ type: 'text', text: String(part.text || '') });
        if (part?.type === 'image_url' && part.image_url?.url) {
          parts.push({ type: 'image_url', image_url: { url: part.image_url.url } });
        }
      }
      result.push({ role: msg.role, content: parts });
    }
  }
  return result;
}

function normalizeMessageContent(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.filter(p => p?.type === 'text').map(p => String(p.text || '')).join('\n');
  return normalizeText(content);
}

// ---------- Response extraction ----------
function extractOpenAIText(data) {
  const choice = data?.choices?.[0];
  const content = choice?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) return content.map(p => typeof p === 'string' ? p : String(p?.text || '')).join('').trim();
  return '';
}

function extractGeminiResponse(data) {
  let text = '', thoughtParts = [];
  const candidates = Array.isArray(data?.candidates) ? data.candidates : [];
  for (const candidate of candidates) {
    const parts = candidate?.content?.parts || [];
    for (const part of parts) {
      if (typeof part?.text !== 'string') continue;
      if (part.thought === true) {
        thoughtParts.push(part.text);
      } else {
        text += part.text;
      }
    }
  }
  return {
    text: text.trim(),
    thoughtSummary: thoughtParts.join('\n\n').trim() || null,
  };
}

// ---------- HTML extraction ----------
function extractReadableText(html) {
  return html
    .replace(/<(script|style|noscript|svg|iframe|canvas|nav|footer|header|aside)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function extractTitle(html) {
  const match = String(html || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match ? match[1].replace(/\s+/g, ' ').trim() : null;
}

function getHostname(url) {
  try { return new URL(url).hostname; } catch { return ''; }
}

function truncate(str, max) {
  const s = String(str || '');
  return s.length > max ? s.slice(0, max) + '…' : s;
}

// ---------- Data URL helpers ----------
function parseDataUrl(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function stripDataUrlPrefix(value) {
  if (typeof value !== 'string') return value;
  return value.replace(/^data:[^;]+;base64,/, '');
}

// ---------- Stream to ArrayBuffer ----------
async function streamToArrayBuffer(stream) {
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) { chunks.push(value); total += value.byteLength; }
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result.buffer;
}

// ---------- Base64 ----------
function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

// ---------- Fetch with timeout ----------
async function fetchWithTimeout(url, options = {}, timeout = 30000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('Request timed out.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- Provider error helper ----------
async function createProviderError(response, provider) {
  let message = `${provider} request failed with HTTP ${response.status}`;
  try {
    const text = await response.text();
    console.error(`${provider} raw error:`, text);
    if (text) message += `: ${text.slice(0, 1000)}`;
  } catch {}
  const error = new Error(message);
  error.status = response.status;
  return error;
}

// ---------- JSON / error responses ----------
function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function errorResponse(message, status = 500) {
  return jsonResponse({ success: false, error: message }, status);
}

// ============================================================
// SOCIAL MANAGER ACCOUNT CONNECTIONS
// OAuth code is exchanged here; provider secrets and tokens never
// enter the DroidScript source or WebView.
// Required binding: SOCIAL_KV (Cloudflare KV)
// Required secret: SOCIAL_ENCRYPTION_KEY (random secret, 32+ chars)
// ============================================================

const SOCIAL_META_VERSION_DEFAULT = 'v25.0';
const SOCIAL_DEVICE_RE = /^[A-Za-z0-9_-]{12,80}$/;

async function handleSocialRoutes(request, env, url) {
  const path = url.pathname;
  if (!env.SOCIAL_KV) return errorResponse('Social storage is not configured. Add the SOCIAL_KV binding.', 503);
  if (!env.SOCIAL_ENCRYPTION_KEY || String(env.SOCIAL_ENCRYPTION_KEY).length < 32) {
    return errorResponse('Social storage encryption is not configured. Add SOCIAL_ENCRYPTION_KEY as a Worker secret (32+ characters).', 503);
  }

  // Postproxy redirects back here after the customer completes hosted OAuth.
  if (path === '/social/postproxy/callback' && request.method === 'GET') {
    return await postproxyOAuthCallback(env, url);
  }

  if (path.startsWith('/social/postproxy/')) {
    if (!env.POSTPROXY_API_KEY) return errorResponse('Postproxy is not configured. Add POSTPROXY_API_KEY as a Worker secret.', 503);
    const device = await requireSocialDevice(request, env, path === '/social/postproxy/bootstrap' || path === '/social/postproxy/profiles');
    if (device instanceof Response) return device;
    return await handlePostproxyRoute(request, env, url, device);
  }

  // Retain the previous direct-OAuth routes for backward compatibility.
  if (path === '/social/oauth/callback' && request.method === 'GET') return await socialOAuthCallback(request, env, url);
  if (path === '/social/whatsapp/launch' && request.method === 'GET') return await socialWhatsAppLaunch(env, url);
  if (path === '/social/whatsapp/complete' && request.method === 'POST') return await socialWhatsAppComplete(request, env, url);
  const device = await requireSocialDevice(request, env, path === '/social/oauth/start' || path === '/social/connections');
  if (device instanceof Response) return device;
  if (path === '/social/oauth/start' && request.method === 'POST') {
    let body; try { body = await request.json(); } catch { return errorResponse('Invalid JSON body.', 400); }
    return await socialOAuthStart(env, url, device, body || {});
  }
  if (path === '/social/connections' && request.method === 'GET') return await socialConnections(env, device);
  if (path === '/social/disconnect' && request.method === 'POST') {
    let body; try { body = await request.json(); } catch { return errorResponse('Invalid JSON body.', 400); }
    return await socialDisconnect(env, device, String(body.platform || '').toLowerCase());
  }
  return errorResponse('Unknown social account endpoint.', 404);
}

const POSTPROXY_BASE = 'https://api.postproxy.dev';
const POSTPROXY_PLATFORMS = new Set(['facebook','instagram','tiktok','linkedin','youtube','twitter','threads','pinterest','whatsapp','telegram','bluesky']);

async function postproxyFetch(token, path, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', 'Bearer ' + token);
  headers.set('Accept', 'application/json');
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await fetch(POSTPROXY_BASE + path, {
    method: options.method || 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { message: raw.slice(0, 300) }; }
  if (!response.ok) {
    const details = data.error || data.message || (Array.isArray(data.errors) ? data.errors.join(', ') : '') || ('Postproxy returned HTTP ' + response.status);
    throw new Error(String(details).slice(0, 280));
  }
  return data;
}

async function savePostproxyTenant(env, device, tenant) {
  await env.SOCIAL_KV.put('postproxy:tenant:' + device.id, JSON.stringify(await socialEncrypt(env, tenant)));
}

async function getPostproxyTenant(env, device) {
  const encrypted = await env.SOCIAL_KV.get('postproxy:tenant:' + device.id, 'json');
  return encrypted ? await socialDecrypt(env, encrypted) : null;
}

async function ensurePostproxyTenant(env, device) {
  let tenant = await getPostproxyTenant(env, device) || { groupId: null, keyId: null, scopedKey: null };
  if (!tenant.groupId) {
    const group = await postproxyFetch(env.POSTPROXY_API_KEY, '/api/profile_groups', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'social-manager-group-' + device.id },
      body: { profile_group: { name: 'Social Manager ' + device.id.slice(-8) } },
    });
    tenant.groupId = group.id || (group.data && group.data.id) || (group.profile_group && group.profile_group.id);
    if (!tenant.groupId) throw new Error('Postproxy created a customer group but did not return its ID.');
    await savePostproxyTenant(env, device, tenant);
  }
  if (!tenant.scopedKey) {
    const key = await postproxyFetch(env.POSTPROXY_API_KEY, '/api/api_keys', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'social-manager-key-' + device.id },
      body: { name: 'Social Manager ' + device.id.slice(-8), profile_group_id: tenant.groupId },
    });
    tenant.keyId = key.id || (key.data && key.data.id) || null;
    tenant.scopedKey = key.token || (key.data && key.data.token) || null;
    if (!tenant.scopedKey) throw new Error('Postproxy did not return the customer-scoped API key.');
    await savePostproxyTenant(env, device, tenant);
  }
  return tenant;
}

async function postproxyProfiles(tenant) {
  const result = await postproxyFetch(tenant.scopedKey, '/api/profiles');
  return Array.isArray(result.data) ? result.data : (Array.isArray(result.profiles) ? result.profiles : []);
}

async function postproxyProfilePlacements(tenant, profileId) {
  const result = await postproxyFetch(tenant.scopedKey, '/api/profiles/' + encodeURIComponent(profileId) + '/placements');
  return Array.isArray(result.data) ? result.data : (Array.isArray(result.placements) ? result.placements : []);
}

async function handlePostproxyRoute(request, env, url, device) {
  const path = url.pathname;
  let body = {};
  if (request.method === 'POST') {
    try { body = await request.json(); } catch { return errorResponse('Invalid JSON body.', 400); }
  }
  try {
    if (path === '/social/postproxy/bootstrap' && request.method === 'POST') {
      const tenant = await ensurePostproxyTenant(env, device);
      return jsonResponse({ success: true, tenantReady: true, profileGroupId: tenant.groupId });
    }

    const tenant = await ensurePostproxyTenant(env, device);

    if (path === '/social/postproxy/profiles' && request.method === 'GET') {
      const profiles = await postproxyProfiles(tenant);
      return jsonResponse({ success: true, profiles: profiles.map(p => ({
        id: p.id, platform: p.platform, username: p.username || null,
        name: p.name || p.display_name || null, avatar_url: p.avatar_url || p.profile_picture_url || null,
        status: p.status || 'active', placements_sync_status: p.placements_sync_status || null, profile_group_id: p.profile_group_id || tenant.groupId,
      })) });
    }


    if (path === '/social/postproxy/placements' && request.method === 'GET') {
      const profileId = String(url.searchParams.get('profile_id') || '');
      if (!profileId) return errorResponse('Choose a connected social account first.', 400);
      const profiles = await postproxyProfiles(tenant);
      const profile = profiles.find(p => String(p.id) === profileId);
      if (!profile) return errorResponse('That social account is not connected to this customer.', 404);
      if (String(profile.platform || '').toLowerCase() !== 'facebook') return errorResponse('Page selection is only available for Facebook accounts.', 400);
      const placements = await postproxyProfilePlacements(tenant, profileId);
      return jsonResponse({
        success: true,
        profileId,
        platform: 'facebook',
        syncStatus: profile.placements_sync_status || null,
        placements: placements.filter(p => p && p.id).map(p => ({
          id: String(p.id),
          name: String(p.name || 'Facebook Page'),
          avatar_url: p.avatar_url || null
        }))
      });
    }

    if (path === '/social/postproxy/connect' && request.method === 'POST') {
      const platform = String(body.platform || '').toLowerCase();
      if (!POSTPROXY_PLATFORMS.has(platform)) return errorResponse('That platform is not supported by this connection flow.', 400);
      const ticket = socialRandom(40);
      const redirectUrl = url.origin + '/social/postproxy/callback?ticket=' + encodeURIComponent(ticket);
      await env.SOCIAL_KV.put('postproxy:ticket:' + ticket, JSON.stringify({ deviceId: device.id, createdAt: Date.now() }), { expirationTtl: 1800 });
      // Leave WhatsApp onboarding unspecified so Postproxy can present its supported setup choices.
      const payload = { platform, redirect_url: redirectUrl };
      const result = await postproxyFetch(tenant.scopedKey, '/api/profile_groups/' + encodeURIComponent(tenant.groupId) + '/initialize_connection', { method: 'POST', body: payload });
      const connectUrl = result.url || (result.data && result.data.url);
      if (!connectUrl) throw new Error('Postproxy did not return a connection URL.');
      return jsonResponse({ success: true, url: connectUrl });
    }

    if (path === '/social/postproxy/disconnect' && request.method === 'POST') {
      const profileId = String(body.profileId || '');
      if (!profileId) return errorResponse('Choose a connected account to disconnect.', 400);
      const profiles = await postproxyProfiles(tenant);
      if (!profiles.some(p => String(p.id) === profileId)) return errorResponse('That profile does not belong to this customer.', 404);
      const result = await postproxyFetch(tenant.scopedKey, '/api/profiles/' + encodeURIComponent(profileId), { method: 'DELETE' });
      return jsonResponse({ success: true, result });
    }

    if (path === '/social/postproxy/publish' && request.method === 'POST') {
      const text = String(body.text || '').trim();
      const profileIds = Array.isArray(body.profileIds) ? body.profileIds.map(String).filter(Boolean) : [];
      const facebookPageIds = body.facebookPageIds && typeof body.facebookPageIds === 'object' && !Array.isArray(body.facebookPageIds) ? body.facebookPageIds : {};
      const mediaUrl = String(body.mediaUrl || '').trim();
      const scheduledAt = String(body.scheduledAt || '').trim();
      if (!text && !mediaUrl) return errorResponse('Add post text or a media URL.', 400);
      if (!profileIds.length) return errorResponse('Select at least one connected social account.', 400);
      const profiles = await postproxyProfiles(tenant);
      const allowed = new Set(profiles.map(p => String(p.id)));
      if (profileIds.some(id => !allowed.has(id))) return errorResponse('One or more selected accounts are not connected to this customer.', 403);
      const selectedProfiles = profileIds.map(id => profiles.find(p => String(p.id) === id)).filter(Boolean);
      const platforms = selectedProfiles.map(p => String(p.platform || '').toLowerCase());
      if (platforms.some(p => ['instagram','tiktok','youtube'].includes(p)) && !mediaUrl) {
        return errorResponse('Instagram, TikTok and YouTube posts require a public image or video URL.', 400);
      }
      const facebookProfiles = selectedProfiles.filter(p => String(p.platform || '').toLowerCase() === 'facebook');
      if (facebookProfiles.length > 1) return errorResponse('Select one Facebook connection per post. You can choose its destination Page below the account.', 400);
      const platformOptions = {};
      if (facebookProfiles.length) {
        const facebookProfile = facebookProfiles[0];
        const pageId = String(facebookPageIds[facebookProfile.id] || '').trim();
        if (!pageId) return errorResponse('Choose a Facebook Page before publishing.', 400);
        const placements = await postproxyProfilePlacements(tenant, facebookProfile.id);
        if (!placements.length) {
          if (facebookProfile.placements_sync_status === 'syncing') return errorResponse('Your Facebook Pages are still syncing in Postproxy. Tap Refresh in the app and try again shortly.', 409);
          if (facebookProfile.placements_sync_status === 'failed') return errorResponse('Postproxy could not sync your Facebook Pages. Reconnect Facebook in Accounts, then refresh the Page list.', 409);
          return errorResponse('No Facebook Pages are available for this connection. Confirm the Facebook login manages a Page and has Page access.', 409);
        }
        if (!placements.some(p => String(p && p.id || '') === pageId)) {
          return errorResponse('The selected Facebook Page is no longer available. Refresh the Page list and select it again.', 409);
        }
        platformOptions.facebook = { page_id: pageId };
      }
      const post = { body: text };
      if (scheduledAt) {
        const d = new Date(scheduledAt);
        if (isNaN(d.getTime()) || d.getTime() <= Date.now()) return errorResponse('Choose a valid future scheduling time.', 400);
        post.scheduled_at = d.toISOString();
      }
      const payload = { post, profiles: profileIds, profile_group_id: tenant.groupId };
      if (mediaUrl) payload.media = [mediaUrl];
      if (Object.keys(platformOptions).length) payload.platforms = platformOptions;
      const result = await postproxyFetch(tenant.scopedKey, '/api/posts', { method: 'POST', body: payload });
      return jsonResponse({ success: true, post: result });
    }

    if (path === '/social/postproxy/comments' && request.method === 'GET') {
      const profileId = String(url.searchParams.get('profile_id') || '');
      let query = '/api/comments?per_page=50&page=1';
      if (profileId) {
        const profiles = await postproxyProfiles(tenant);
        if (!profiles.some(p => String(p.id) === profileId)) return errorResponse('That profile does not belong to this customer.', 404);
        query += '&profiles=' + encodeURIComponent(profileId);
      }
      const result = await postproxyFetch(tenant.scopedKey, query);
      return jsonResponse({ success: true, comments: Array.isArray(result.data) ? result.data : [] });
    }

    if (path === '/social/postproxy/comments/reply' && request.method === 'POST') {
      const profileId = String(body.profileId || ''), postId = String(body.postId || ''), commentId = String(body.commentId || ''), text = String(body.text || '').trim();
      if (!profileId || !postId || !commentId || !text) return errorResponse('Profile, post, comment and reply text are required.', 400);
      const profiles = await postproxyProfiles(tenant);
      if (!profiles.some(p => String(p.id) === profileId)) return errorResponse('That profile does not belong to this customer.', 404);
      const result = await postproxyFetch(tenant.scopedKey, '/api/posts/' + encodeURIComponent(postId) + '/comments?profile_id=' + encodeURIComponent(profileId), {
        method: 'POST', body: { body: text, parent_id: commentId },
      });
      return jsonResponse({ success: true, reply: result });
    }

    if (path === '/social/postproxy/chats' && request.method === 'GET') {
      const profileId = String(url.searchParams.get('profile_id') || '');
      const profiles = await postproxyProfiles(tenant);
      if (!profiles.some(p => String(p.id) === profileId)) return errorResponse('Choose a connected profile owned by this customer.', 404);
      const result = await postproxyFetch(tenant.scopedKey, '/api/profiles/' + encodeURIComponent(profileId) + '/chats?per_page=50&page=1');
      return jsonResponse({ success: true, chats: Array.isArray(result.data) ? result.data : [] });
    }

    if (path === '/social/postproxy/messages' && request.method === 'GET') {
      const chatId = String(url.searchParams.get('chat_id') || '');
      if (!chatId) return errorResponse('Choose a conversation.', 400);
      const result = await postproxyFetch(tenant.scopedKey, '/api/chats/' + encodeURIComponent(chatId) + '/messages?per_page=50&page=1');
      return jsonResponse({ success: true, messages: Array.isArray(result.data) ? result.data : [] });
    }

    if (path === '/social/postproxy/messages' && request.method === 'POST') {
      const chatId = String(body.chatId || ''), text = String(body.text || '').trim();
      if (!chatId || !text) return errorResponse('Conversation and message text are required.', 400);
      const result = await postproxyFetch(tenant.scopedKey, '/api/chats/' + encodeURIComponent(chatId) + '/messages', { method: 'POST', body: { body: text } });
      return jsonResponse({ success: true, message: result });
    }

    return errorResponse('Unknown Postproxy endpoint.', 404);
  } catch (error) {
    console.error('[Postproxy]', path, error?.message || error);
    return errorResponse(String(error?.message || 'Postproxy request failed.').slice(0, 260), 502);
  }
}

async function postproxyOAuthCallback(env, url) {
  const ticket = String(url.searchParams.get('ticket') || '');
  if (!ticket || !/^[A-Za-z0-9_-]{30,80}$/.test(ticket)) return socialCallbackPage(false, 'This connection link is invalid or has expired. Return to Social Manager AI and try again.');
  const raw = await env.SOCIAL_KV.get('postproxy:ticket:' + ticket);
  if (!raw) return socialCallbackPage(false, 'This connection session has expired. Return to Social Manager AI and connect again.');
  await env.SOCIAL_KV.delete('postproxy:ticket:' + ticket);
  let ticketData;
  try { ticketData = JSON.parse(raw); } catch { return socialCallbackPage(false, 'The connection session could not be verified.'); }
  if (url.searchParams.get('failure') === 'true') {
    return socialCallbackPage(false, 'The social platform did not complete the connection (' + String(url.searchParams.get('error_code') || 'cancelled') + '). You can return to the app and try again.');
  }
  const profileId = String(url.searchParams.get('id') || '');
  if (!profileId) return socialCallbackPage(false, 'The provider returned without a profile ID. Return to the app and refresh your connections.');
  const encrypted = await env.SOCIAL_KV.get('postproxy:tenant:' + ticketData.deviceId, 'json');
  if (!encrypted) return socialCallbackPage(false, 'The customer connection record was not found. Return to the app and try again.');
  try {
    const tenant = await socialDecrypt(env, encrypted);
    const profiles = await postproxyProfiles(tenant);
    const profile = profiles.find(p => String(p.id) === profileId);
    if (!profile) return socialCallbackPage(false, 'The provider returned, but the new profile is not available yet. Reopen Socials in the app and refresh.');
    return socialCallbackPage(true, (profile.name || profile.username || profile.platform || 'Your social profile') + ' is now connected to Social Manager AI.');
  } catch (error) {
    console.error('[Postproxy callback verification]', error?.message || error);
    return socialCallbackPage(false, 'The account authorization finished, but verification failed. Return to the app and refresh.');
  }
}

async function requireSocialDevice(request, env, allowRegister) {
  const deviceId = String(request.headers.get('X-SM-Device') || '');
  const deviceKey = String(request.headers.get('X-SM-Device-Key') || '');
  if (!SOCIAL_DEVICE_RE.test(deviceId) || deviceKey.length < 32 || deviceKey.length > 256) {
    return errorResponse('This app installation is not identified. Restart Social Manager AI and try again.', 401);
  }
  const keyHash = await socialSha256(deviceKey);
  const recordKey = `device:${deviceId}`;
  const existing = await env.SOCIAL_KV.get(recordKey, 'json');
  if (!existing) {
    if (!allowRegister) return errorResponse('This app installation has not been registered. Tap Connect again.', 401);
    await env.SOCIAL_KV.put(recordKey, JSON.stringify({ keyHash, createdAt: Date.now() }));
  } else if (existing.keyHash !== keyHash) {
    return errorResponse('This app installation could not be verified.', 403);
  }
  return { id: deviceId, keyHash };
}

async function socialOAuthStart(env, url, device, body) {
  const platform = String(body.platform || '').toLowerCase();
  const redirectUri = `${url.origin}/social/oauth/callback`;
  const state = socialRandom(32);
  const entry = { platform, deviceId: device.id, deviceHash: device.keyHash, redirectUri, createdAt: Date.now() };
  let authorizeUrl = '';

  if (platform === 'instagram') {
    const clientId = env.INSTAGRAM_CLIENT_ID || env.META_APP_ID;
    if (!clientId || !(env.INSTAGRAM_CLIENT_SECRET || env.META_APP_SECRET)) return socialMissingConfig('Instagram', 'INSTAGRAM_CLIENT_ID and INSTAGRAM_CLIENT_SECRET (or META credentials)');
    const scopes = env.INSTAGRAM_SCOPES || 'instagram_business_basic,instagram_business_content_publish,instagram_business_manage_comments,instagram_business_manage_messages';
    const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: scopes, state, enable_fb_login: '0', force_authentication: '1' });
    authorizeUrl = `https://www.instagram.com/oauth/authorize?${q}`;
  } else if (platform === 'facebook' || platform === 'messenger') {
    if (!env.META_APP_ID || !env.META_APP_SECRET) return socialMissingConfig(platform, 'META_APP_ID and META_APP_SECRET');
    const scopes = platform === 'messenger'
      ? (env.FACEBOOK_MESSENGER_SCOPES || 'public_profile,pages_show_list,pages_read_engagement,pages_messaging,pages_manage_metadata')
      : (env.FACEBOOK_SCOPES || 'public_profile,pages_show_list,pages_read_engagement,pages_manage_posts,pages_manage_engagement');
    const q = new URLSearchParams({ client_id: env.META_APP_ID, redirect_uri: redirectUri, response_type: 'code', scope: scopes, state });
    authorizeUrl = `https://www.facebook.com/${env.META_GRAPH_VERSION || SOCIAL_META_VERSION_DEFAULT}/dialog/oauth?${q}`;
  } else if (platform === 'tiktok') {
    if (!env.TIKTOK_CLIENT_KEY || !env.TIKTOK_CLIENT_SECRET) return socialMissingConfig('TikTok', 'TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET');
    const scopes = env.TIKTOK_SCOPES || 'user.info.basic,video.list,video.publish';
    const q = new URLSearchParams({ client_key: env.TIKTOK_CLIENT_KEY, redirect_uri: redirectUri, response_type: 'code', scope: scopes, state });
    authorizeUrl = `https://www.tiktok.com/v2/auth/authorize/?${q}`;
  } else if (platform === 'youtube') {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return socialMissingConfig('YouTube', 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET');
    const scopes = env.GOOGLE_YOUTUBE_SCOPES || 'openid email profile https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.upload';
    const q = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri, response_type: 'code', scope: scopes, state, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true' });
    authorizeUrl = `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
  } else if (platform === 'linkedin') {
    if (!env.LINKEDIN_CLIENT_ID || !env.LINKEDIN_CLIENT_SECRET) return socialMissingConfig('LinkedIn', 'LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET');
    const scopes = env.LINKEDIN_SCOPES || 'openid profile email w_member_social';
    const q = new URLSearchParams({ response_type: 'code', client_id: env.LINKEDIN_CLIENT_ID, redirect_uri: redirectUri, state, scope: scopes });
    authorizeUrl = `https://www.linkedin.com/oauth/v2/authorization?${q}`;
  } else if (platform === 'x') {
    if (!env.X_CLIENT_ID) return socialMissingConfig('X', 'X_CLIENT_ID (and X_CLIENT_SECRET when using a confidential client)');
    const verifier = socialRandom(48);
    const challenge = await socialBase64Url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    entry.codeVerifier = verifier;
    const scopes = env.X_SCOPES || 'users.read tweet.read tweet.write offline.access';
    const q = new URLSearchParams({ response_type: 'code', client_id: env.X_CLIENT_ID, redirect_uri: redirectUri, scope: scopes, state, code_challenge: challenge, code_challenge_method: 'S256' });
    authorizeUrl = `https://twitter.com/i/oauth2/authorize?${q}`;
  } else if (platform === 'whatsapp') {
    if (!env.META_APP_ID || !env.META_APP_SECRET || !env.META_WHATSAPP_CONFIG_ID) return socialMissingConfig('WhatsApp Business', 'META_APP_ID, META_APP_SECRET and META_WHATSAPP_CONFIG_ID');
    const ticket = socialRandom(36);
    await env.SOCIAL_KV.put(`wa_ticket:${ticket}`, JSON.stringify({ deviceId: device.id, deviceHash: device.keyHash, createdAt: Date.now() }), { expirationTtl: 600 });
    authorizeUrl = `${url.origin}/social/whatsapp/launch?ticket=${encodeURIComponent(ticket)}`;
  } else {
    return errorResponse('This social platform is not supported.', 400);
  }

  if (platform !== 'whatsapp') {
    await env.SOCIAL_KV.put(`oauth_state:${state}`, JSON.stringify(entry), { expirationTtl: 600 });
  }
  return jsonResponse({ success: true, platform, authorizeUrl, redirectUri, expiresIn: 600 });
}

function socialMissingConfig(platform, names) {
  return errorResponse(`${platform} login is not configured. Add ${names} as Worker variables/secrets, then try again.`, 503);
}

async function socialOAuthCallback(request, env, url) {
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const providerError = url.searchParams.get('error_description') || url.searchParams.get('error');
  if (providerError) return socialCallbackPage(false, `The platform did not authorize this connection: ${providerError}`);
  if (!code || !state) return socialCallbackPage(false, 'The platform did not return an authorization code. Please try Connect again.');

  const stateKey = `oauth_state:${state}`;
  const pending = await env.SOCIAL_KV.get(stateKey, 'json');
  if (!pending || Date.now() - Number(pending.createdAt || 0) > 600000) return socialCallbackPage(false, 'This sign-in request expired. Return to the app and try Connect again.');
  await env.SOCIAL_KV.delete(stateKey);
  const device = await env.SOCIAL_KV.get(`device:${pending.deviceId}`, 'json');
  if (!device || device.keyHash !== pending.deviceHash) return socialCallbackPage(false, 'The app installation could not be verified.');

  try {
    const account = await socialExchangeCode(env, pending, code, url.origin);
    account.platform = pending.platform;
    account.connectedAt = new Date().toISOString();
    account.needsReauth = false;
    const encrypted = await socialEncrypt(env, account);
    await env.SOCIAL_KV.put(`connection:${pending.deviceId}:${pending.platform}`, JSON.stringify(encrypted));
    return socialCallbackPage(true, `${account.platformLabel || pending.platform} account connected${account.profile?.username ? ` as @${account.profile.username}` : account.profile?.name ? ` as ${account.profile.name}` : ''}. Return to Social Manager AI.`);
  } catch (error) {
    console.error(`[Social OAuth] ${pending.platform} exchange failed:`, error?.message || error);
    return socialCallbackPage(false, `Could not complete ${pending.platform} login. ${String(error?.message || 'Please check the app permissions and try again.').slice(0, 220)}`);
  }
}

async function socialExchangeCode(env, pending, code, origin) {
  const platform = pending.platform;
  const redirectUri = pending.redirectUri;
  let tokenData = null, profile = {}, extra = {};
  if (platform === 'instagram') {
    const clientId = env.INSTAGRAM_CLIENT_ID || env.META_APP_ID;
    const clientSecret = env.INSTAGRAM_CLIENT_SECRET || env.META_APP_SECRET;
    const shortToken = await socialForm('https://api.instagram.com/oauth/access_token', { client_id: clientId, client_secret: clientSecret, grant_type: 'authorization_code', redirect_uri: redirectUri, code });
    const longUrl = new URL('https://graph.instagram.com/access_token');
    longUrl.search = new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: clientSecret, access_token: shortToken.access_token }).toString();
    tokenData = await socialJsonFetch(longUrl.toString());
    const access = tokenData.access_token || shortToken.access_token;
    profile = await socialJsonFetch(`https://graph.instagram.com/me?fields=user_id,username,account_type&access_token=${encodeURIComponent(access)}`);
    tokenData.access_token = access;
    tokenData.expires_in = Number(tokenData.expires_in || shortToken.expires_in || 5184000);
  } else if (platform === 'facebook' || platform === 'messenger') {
    const version = env.META_GRAPH_VERSION || SOCIAL_META_VERSION_DEFAULT;
    const tokenUrl = new URL(`https://graph.facebook.com/${version}/oauth/access_token`);
    tokenUrl.search = new URLSearchParams({ client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET, redirect_uri: redirectUri, code }).toString();
    tokenData = await socialJsonFetch(tokenUrl.toString());
    // Exchange for a long-lived user token when Meta permits it.
    try {
      const longUrl = new URL(`https://graph.facebook.com/${version}/oauth/access_token`);
      longUrl.search = new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET, fb_exchange_token: tokenData.access_token }).toString();
      const longToken = await socialJsonFetch(longUrl.toString());
      if (longToken.access_token) tokenData = longToken;
    } catch (e) { console.warn('[Social OAuth] Could not exchange long-lived Meta token:', e?.message || e); }
    profile = await socialJsonFetch(`https://graph.facebook.com/${version}/me?fields=id,name,picture.type(large)&access_token=${encodeURIComponent(tokenData.access_token)}`);
    try {
      const pages = await socialJsonFetch(`https://graph.facebook.com/${version}/me/accounts?fields=id,name,access_token,category,tasks&access_token=${encodeURIComponent(tokenData.access_token)}`);
      extra.pages = (pages.data || []).map(p => ({ id: p.id, name: p.name, category: p.category || '', tasks: p.tasks || [], access_token: p.access_token }));
    } catch (e) { extra.pages = []; extra.pageLookupWarning = 'Page access could not be read. Check pages_show_list permission.'; }
    tokenData.expires_in = Number(tokenData.expires_in || 5184000);
  } else if (platform === 'tiktok') {
    tokenData = await socialForm('https://open.tiktokapis.com/v2/oauth/token/', { client_key: env.TIKTOK_CLIENT_KEY, client_secret: env.TIKTOK_CLIENT_SECRET, code, grant_type: 'authorization_code', redirect_uri: redirectUri });
    if (tokenData.error && tokenData.error !== 'ok') throw new Error(tokenData.error_description || tokenData.error);
    const access = tokenData.access_token || tokenData.data?.access_token;
    profile = await socialJsonFetch('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url', { headers: { Authorization: `Bearer ${access}` } });
    profile = profile.data?.user || profile.user || profile;
    if (tokenData.data) tokenData = tokenData.data;
  } else if (platform === 'youtube') {
    tokenData = await socialForm('https://oauth2.googleapis.com/token', { code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri, grant_type: 'authorization_code' });
    profile = await socialJsonFetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { Authorization: `Bearer ${tokenData.access_token}` } });
    const channel = profile.items?.[0];
    profile = channel ? { id: channel.id, name: channel.snippet?.title, avatar: channel.snippet?.thumbnails?.default?.url } : { name: 'YouTube account authorized' };
  } else if (platform === 'linkedin') {
    tokenData = await socialForm('https://www.linkedin.com/oauth/v2/accessToken', { grant_type: 'authorization_code', code, client_id: env.LINKEDIN_CLIENT_ID, client_secret: env.LINKEDIN_CLIENT_SECRET, redirect_uri: redirectUri });
    profile = await socialJsonFetch('https://api.linkedin.com/v2/userinfo', { headers: { Authorization: `Bearer ${tokenData.access_token}` } });
  } else if (platform === 'x') {
    const fields = { grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: pending.codeVerifier, client_id: env.X_CLIENT_ID };
    const headers = {};
    if (env.X_CLIENT_SECRET) headers.Authorization = `Basic ${btoa(`${env.X_CLIENT_ID}:${env.X_CLIENT_SECRET}`)}`;
    tokenData = await socialForm('https://api.x.com/2/oauth2/token', fields, headers);
    profile = await socialJsonFetch('https://api.x.com/2/users/me?user.fields=profile_image_url,username,name', { headers: { Authorization: `Bearer ${tokenData.access_token}` } });
    profile = profile.data || profile;
  } else {
    throw new Error('Unsupported OAuth platform.');
  }

  const accessToken = tokenData.access_token;
  if (!accessToken) throw new Error('The platform did not return an access token.');
  const now = Date.now();
  return {
    platform, platformLabel: socialPlatformLabel(platform),
    accessToken, refreshToken: tokenData.refresh_token || null,
    tokenType: tokenData.token_type || 'Bearer',
    scope: tokenData.scope || tokenData.scopes || null,
    expiresAt: tokenData.expires_in ? now + Number(tokenData.expires_in) * 1000 : null,
    refreshExpiresAt: tokenData.refresh_expires_in ? now + Number(tokenData.refresh_expires_in) * 1000 : null,
    profile: socialNormalizeProfile(platform, profile), extra
  };
}

async function socialWhatsAppLaunch(env, url) {
  const ticket = url.searchParams.get('ticket') || '';
  const pending = await env.SOCIAL_KV.get(`wa_ticket:${ticket}`, 'json');
  if (!pending || Date.now() - Number(pending.createdAt || 0) > 600000) return new Response('This WhatsApp connection request expired. Return to the app and try again.', { status: 410, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  const appId = String(env.META_APP_ID || '');
  const configId = String(env.META_WHATSAPP_CONFIG_ID || '');
  const version = String(env.META_GRAPH_VERSION || SOCIAL_META_VERSION_DEFAULT);
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect WhatsApp Business</title><style>body{margin:0;background:#0b1220;color:#f5f7fb;font:16px Arial,sans-serif;display:grid;min-height:100vh;place-items:center}.card{width:min(88%,420px);background:#142238;border:1px solid #2b405a;border-radius:22px;padding:26px;text-align:center}button{background:#087f5b;color:white;border:0;border-radius:13px;padding:15px 22px;font-weight:bold;font-size:15px;width:100%}p{color:#aebed0;line-height:1.5}#status{margin-top:18px;font-size:13px}</style></head><body><div class="card"><h2>Connect WhatsApp Business</h2><p>Continue to Meta to choose your business, WhatsApp account and phone number. Approve the requested access to finish connecting.</p><button id="connect">Continue with Meta</button><div id="status">Your account credentials are entered only on Meta.</div></div><script async defer crossorigin="anonymous" src="https://connect.facebook.net/en_US/sdk.js"></script><script>
window.fbAsyncInit=function(){FB.init({appId:${JSON.stringify(appId)},cookie:true,xfbml:false,version:${JSON.stringify(version)}});};
var signupData={};window.addEventListener('message',function(event){if(!/facebook\.com$/.test(new URL(event.origin).hostname))return;var d=event.data;if(d&&d.type==='WA_EMBEDDED_SIGNUP'){try{signupData=typeof d.data==='string'?JSON.parse(d.data):d.data||{};}catch(e){signupData={};}}});
document.getElementById('connect').onclick=function(){var s=document.getElementById('status');s.textContent='Opening Meta sign-in...';if(!window.FB){s.textContent='Meta login did not load. Check your internet connection.';return;}FB.login(function(response){var code=response&&response.authResponse&&response.authResponse.code;if(!code){s.textContent='Meta sign-in was cancelled or did not return an authorization code.';return;}s.textContent='Finishing WhatsApp setup...';fetch('/social/whatsapp/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket:${JSON.stringify(ticket)},code:code,sessionInfo:signupData})}).then(function(r){return r.text().then(function(t){var j;try{j=JSON.parse(t)}catch(e){throw new Error(t.slice(0,200))}if(!r.ok||!j.success)throw new Error(j.error||'Connection failed');return j;});}).then(function(){s.textContent='WhatsApp Business connected. Return to Social Manager AI.';document.getElementById('connect').style.display='none';}).catch(function(e){s.textContent='Could not finish setup: '+e.message;});},{config_id:${JSON.stringify(configId)},auth_type:'rerequest',response_type:'code',override_default_response_type:true,extras:{setup:{}}});};
</script></body></html>`;
  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

async function socialWhatsAppComplete(request, env, url) {
  let body; try { body = await request.json(); } catch { return errorResponse('Invalid signup response.', 400); }
  const ticket = String(body.ticket || '');
  const pending = await env.SOCIAL_KV.get(`wa_ticket:${ticket}`, 'json');
  if (!pending || Date.now() - Number(pending.createdAt || 0) > 600000) return errorResponse('This WhatsApp signup request expired. Start again from the app.', 410);
  await env.SOCIAL_KV.delete(`wa_ticket:${ticket}`);
  const device = await env.SOCIAL_KV.get(`device:${pending.deviceId}`, 'json');
  if (!device || device.keyHash !== pending.deviceHash) return errorResponse('The app installation could not be verified.', 403);
  try {
    const version = env.META_GRAPH_VERSION || SOCIAL_META_VERSION_DEFAULT;
    const tokenUrl = new URL(`https://graph.facebook.com/${version}/oauth/access_token`);
    tokenUrl.search = new URLSearchParams({ client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET, code: String(body.code || '') }).toString();
    const tokenData = await socialJsonFetch(tokenUrl.toString());
    if (!tokenData.access_token) throw new Error('Meta did not return a WhatsApp access token.');
    const info = body.sessionInfo || {};
    const wabaId = info.waba_id || info.wabaId || info.whatsapp_business_account_id || null;
    const phoneNumberId = info.phone_number_id || info.phoneNumberId || null;
    const account = { platform:'whatsapp', platformLabel:'WhatsApp Business', accessToken:tokenData.access_token, refreshToken:null, tokenType:'Bearer', scope:'whatsapp_business_management,whatsapp_business_messaging', expiresAt:tokenData.expires_in ? Date.now()+Number(tokenData.expires_in)*1000 : null, profile:{ id:wabaId, name:'WhatsApp Business', username:null, avatar:null }, extra:{ wabaId, phoneNumberId, businessId:info.business_id||info.businessId||null, sessionInfo:info }, connectedAt:new Date().toISOString(), needsReauth:false };
    await env.SOCIAL_KV.put(`connection:${pending.deviceId}:whatsapp`, JSON.stringify(await socialEncrypt(env, account)));
    return jsonResponse({ success:true, connected:true, platform:'whatsapp', profile:account.profile });
  } catch (error) {
    console.error('[Social OAuth] WhatsApp signup failed:', error?.message || error);
    return errorResponse(`WhatsApp setup failed: ${String(error?.message || 'Meta authorization failed').slice(0,220)}`, 400);
  }
}

async function socialConnections(env, device) {
  const platforms = ['instagram','facebook','messenger','tiktok','whatsapp','youtube','linkedin','x'];
  const connections = [];
  for (const platform of platforms) {
    const encrypted = await env.SOCIAL_KV.get(`connection:${device.id}:${platform}`, 'json');
    if (!encrypted) continue;
    try {
      let record = await socialDecrypt(env, encrypted);
      const refreshed = await socialMaybeRefresh(env, platform, record);
      record = refreshed.record;
      if (refreshed.changed) await env.SOCIAL_KV.put(`connection:${device.id}:${platform}`, JSON.stringify(await socialEncrypt(env, record)));
      connections.push({ platform, platformLabel:record.platformLabel || socialPlatformLabel(platform), profile:record.profile || {}, scopes:record.scope || null, connectedAt:record.connectedAt || null, expiresAt:record.expiresAt || null, needsReauth:!!record.needsReauth, pages:(record.extra?.pages || []).map(p => ({id:p.id,name:p.name,category:p.category,tasks:p.tasks})), whatsapp: platform === 'whatsapp' ? { wabaId:record.extra?.wabaId || null, phoneNumberId:record.extra?.phoneNumberId || null, businessId:record.extra?.businessId || null } : undefined });
    } catch (e) { connections.push({ platform, platformLabel:socialPlatformLabel(platform), needsReauth:true, error:'Saved connection could not be read. Reconnect this account.' }); }
  }
  return jsonResponse({ success:true, connections });
}

async function socialMaybeRefresh(env, platform, record) {
  const now = Date.now();
  const remaining = record.expiresAt ? Number(record.expiresAt) - now : null;
  const thresholds = { instagram:30*86400000, tiktok:7*86400000, youtube:7*86400000, linkedin:7*86400000, x:7*86400000, facebook:2*86400000, messenger:2*86400000, whatsapp:2*86400000 };
  if (remaining === null || remaining > (thresholds[platform] || 0)) return {record,changed:false};
  try {
    let token = null;
    if (platform === 'instagram' && remaining > 0) {
      const u = new URL('https://graph.instagram.com/refresh_access_token');
      u.search = new URLSearchParams({ grant_type:'ig_refresh_token', access_token:record.accessToken }).toString();
      token = await socialJsonFetch(u.toString());
    } else if (platform === 'tiktok' && record.refreshToken) {
      const result = await socialForm('https://open.tiktokapis.com/v2/oauth/token/', { client_key:env.TIKTOK_CLIENT_KEY, client_secret:env.TIKTOK_CLIENT_SECRET, grant_type:'refresh_token', refresh_token:record.refreshToken });
      token = result.data || result;
    } else if (platform === 'youtube' && record.refreshToken) {
      token = await socialForm('https://oauth2.googleapis.com/token', { client_id:env.GOOGLE_CLIENT_ID, client_secret:env.GOOGLE_CLIENT_SECRET, grant_type:'refresh_token', refresh_token:record.refreshToken });
    } else if (platform === 'linkedin' && record.refreshToken && env.LINKEDIN_CLIENT_ID && env.LINKEDIN_CLIENT_SECRET) {
      token = await socialForm('https://www.linkedin.com/oauth/v2/accessToken', { client_id:env.LINKEDIN_CLIENT_ID, client_secret:env.LINKEDIN_CLIENT_SECRET, grant_type:'refresh_token', refresh_token:record.refreshToken });
    } else if (platform === 'x' && record.refreshToken) {
      const fields = { grant_type:'refresh_token', refresh_token:record.refreshToken, client_id:env.X_CLIENT_ID };
      const headers = {}; if (env.X_CLIENT_SECRET) headers.Authorization = `Basic ${btoa(`${env.X_CLIENT_ID}:${env.X_CLIENT_SECRET}`)}`;
      token = await socialForm('https://api.x.com/2/oauth2/token', fields, headers);
    }
    if (token && token.access_token) {
      record.accessToken = token.access_token;
      if (token.refresh_token) record.refreshToken = token.refresh_token;
      if (token.scope) record.scope = token.scope;
      record.expiresAt = now + Number(token.expires_in || 3600) * 1000;
      record.needsReauth = false;
      return {record,changed:true};
    }
    if (remaining <= 0) { record.needsReauth = true; return {record,changed:true}; }
    return {record,changed:false};
  } catch (error) {
    console.warn(`[Social OAuth] ${platform} token refresh failed:`, error?.message || error);
    if (remaining <= 0) { record.needsReauth = true; return {record,changed:true}; }
    return {record,changed:false};
  }
}

async function socialDisconnect(env, device, platform) {
  const allowed = ['instagram','facebook','messenger','tiktok','whatsapp','youtube','linkedin','x'];
  if (!allowed.includes(platform)) return errorResponse('Unknown social platform.', 400);
  await env.SOCIAL_KV.delete(`connection:${device.id}:${platform}`);
  return jsonResponse({ success:true, disconnected:true, platform });
}

function socialNormalizeProfile(platform, data) {
  if (platform === 'instagram') return { id:data.user_id || data.id || null, username:data.username || null, name:data.username || 'Instagram Professional', avatar:null, accountType:data.account_type || null };
  if (platform === 'facebook' || platform === 'messenger') return { id:data.id || null, name:data.name || 'Facebook account', username:null, avatar:data.picture?.data?.url || null };
  if (platform === 'tiktok') return { id:data.open_id || null, name:data.display_name || 'TikTok account', username:data.display_name || null, avatar:data.avatar_url || null };
  if (platform === 'youtube') return data;
  if (platform === 'linkedin') return { id:data.sub || null, name:data.name || [data.given_name,data.family_name].filter(Boolean).join(' ') || 'LinkedIn member', username:data.email || null, avatar:data.picture || null };
  if (platform === 'x') return { id:data.id || null, name:data.name || 'X account', username:data.username || null, avatar:data.profile_image_url || null };
  return data || {};
}

function socialPlatformLabel(platform) {
  return ({instagram:'Instagram',facebook:'Facebook',messenger:'Messenger',tiktok:'TikTok',whatsapp:'WhatsApp Business',youtube:'YouTube',linkedin:'LinkedIn',x:'X'})[platform] || platform;
}

async function socialForm(url, fields, extraHeaders = {}) {
  const body = new URLSearchParams();
  for (const [key,value] of Object.entries(fields)) if (value !== undefined && value !== null && value !== '') body.set(key, String(value));
  return await socialJsonFetch(url, { method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded', ...extraHeaders }, body:body.toString() });
}

async function socialJsonFetch(url, options = {}) {
  const response = await fetchWithTimeout(url, { ...options, headers:{ Accept:'application/json', ...(options.headers || {}) } }, 30000);
  const raw = await response.text();
  let data; try { data = raw ? JSON.parse(raw) : {}; } catch { throw new Error(`Provider returned HTTP ${response.status} with a non-JSON response: ${raw.slice(0,180)}`); }
  if (!response.ok || data.error || data.errors || data.success === false) {
    const detail = data.error_description || data.error?.message || data.error?.description || data.message || data.error || `HTTP ${response.status}`;
    throw new Error(String(detail).slice(0,240));
  }
  return data;
}

async function socialSha256(value) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return Array.from(new Uint8Array(hash)).map(b=>b.toString(16).padStart(2,'0')).join('');
}

function socialRandom(length) {
  const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const bytes=new Uint8Array(length); crypto.getRandomValues(bytes);
  let out=''; for (let i=0;i<bytes.length;i++) out += chars[bytes[i] % chars.length]; return out;
}

async function socialBase64Url(buffer) {
  const bytes = new Uint8Array(buffer); let binary=''; for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}

async function socialEncrypt(env, value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(env.SOCIAL_ENCRYPTION_KEY)));
  const key = await crypto.subtle.importKey('raw', digest, {name:'AES-GCM'}, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(value));
  const cipher = await crypto.subtle.encrypt({name:'AES-GCM',iv}, key, plain);
  return { v:1, iv:await socialBase64Url(iv), data:await socialBase64Url(cipher) };
}

async function socialDecrypt(env, encrypted) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(env.SOCIAL_ENCRYPTION_KEY)));
  const key = await crypto.subtle.importKey('raw', digest, {name:'AES-GCM'}, false, ['decrypt']);
  const decode = s => Uint8Array.from(atob(String(s).replace(/-/g,'+').replace(/_/g,'/') + '='.repeat((4-String(s).length%4)%4)), c=>c.charCodeAt(0));
  const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(encrypted.iv)}, key, decode(encrypted.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

function socialCallbackPage(success, message) {
  const color = success ? '#17c58b' : '#ff7c83';
  const safe = String(message || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Social Manager AI</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1220;color:#f6f8fb;font:16px Arial,sans-serif}.card{max-width:430px;margin:24px;padding:28px;border:1px solid #2b405a;border-radius:22px;background:#142238;text-align:center}h2{color:${color}}p{color:#b3c1d1;line-height:1.6}</style></head><body><div class="card"><h2>${success?'Account connected':'Connection not completed'}</h2><p>${safe}</p><p>You can close this page and return to Social Manager AI.</p></div></body></html>`;
  return new Response(html, { status:200, headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'} });
}
