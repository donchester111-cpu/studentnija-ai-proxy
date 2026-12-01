// ============================================================
// StudentNija AI Proxy v19.4 – Postproxy Tenant Encryption Recovery + PBKDF2 Fix
// v19 adds in-app registration/login, account-level customer IDs, legacy-device migration and clearer KV/Postproxy diagnostics.
// Existing HTML/CSS/UI JavaScript remain together in Html/index.html; this file is the Cloudflare Worker.
// ============================================================

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-SM-Device, X-SM-Device-Key',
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
        version: '19.3-pbkdf2-100k-registration-fix',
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
          automation: true,
          mediaLibrary: Boolean(env.SOCIAL_MEDIA),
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
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runAutomationTick(env));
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
// Required secret: SOCIAL_ENCRYPTION_KEY (original secret; do not rotate without migration)
// Optional secret: SOCIAL_ENCRYPTION_KEY_PREVIOUS (previous value, for key rotation recovery)
// ============================================================

const SOCIAL_META_VERSION_DEFAULT = 'v25.0';
const SOCIAL_DEVICE_RE = /^[A-Za-z0-9_-]{12,80}$/;

async function handleSocialRoutes(request, env, url) {
  const path = url.pathname;
  if (!env.SOCIAL_KV) return errorResponse('Social storage is not configured. Add the SOCIAL_KV binding.', 503);
  if (!env.SOCIAL_ENCRYPTION_KEY || String(env.SOCIAL_ENCRYPTION_KEY).length < 32) {
    return errorResponse('Social storage encryption is not configured. Add SOCIAL_ENCRYPTION_KEY as a Worker secret (32+ characters).', 503);
  }

  // In-app account registration/login. These routes are the only social routes
  // that do not require an existing customer session.
  if (path.startsWith('/social/auth/')) {
    return await handleSocialAuthRoutes(request, env, url);
  }

  // Postproxy redirects back here after the customer completes hosted OAuth.
  if (path === '/social/postproxy/callback' && request.method === 'GET') {
    return await postproxyOAuthCallback(env, url);
  }

  if (path.startsWith('/social/postproxy/')) {
    if (!env.POSTPROXY_API_KEY) return errorResponse('Postproxy is not configured. Add POSTPROXY_API_KEY as a Worker secret.', 503);
    const device = await requireSocialUser(request, env);
    if (device instanceof Response) return device;
    return await handlePostproxyRoute(request, env, url, device);
  }

  if (path.startsWith('/social/automation/')) {
    const device = await requireSocialUser(request, env);
    if (device instanceof Response) return device;
    if (!env.POSTPROXY_API_KEY) return errorResponse('Postproxy is not configured. Add POSTPROXY_API_KEY as a Worker secret.', 503);
    return await handleAutomationRoute(request, env, url, device);
  }

  // Retain the previous direct-OAuth routes for backward compatibility.
  if (path === '/social/oauth/callback' && request.method === 'GET') return await socialOAuthCallback(request, env, url);
  if (path === '/social/whatsapp/launch' && request.method === 'GET') return await socialWhatsAppLaunch(env, url);
  if (path === '/social/whatsapp/complete' && request.method === 'POST') return await socialWhatsAppComplete(request, env, url);
  const device = await requireSocialUser(request, env);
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

// ============================================================
// SERVER-SIDE AUTOMATION + PER-ACCOUNT MEDIA LIBRARY
// Required additional binding: SOCIAL_MEDIA (Cloudflare R2 bucket)
// Cron trigger: every minute. All automation switches default OFF.
// ============================================================

const AUTOMATION_MEDIA_MAX = 50 * 1024 * 1024;
const AUTOMATION_MEDIA_TYPES = new Set([
  'image/jpeg','image/png','image/gif','image/webp',
  'video/mp4','video/quicktime','video/webm','video/x-m4v'
]);

async function handleAutomationRoute(request, env, url, device) {
  const path = url.pathname;
  let body = {};
  let upload = null;
  if (request.method === 'POST' || request.method === 'PUT') {
    const contentType = String(request.headers.get('Content-Type') || '').toLowerCase();
    if (contentType.includes('multipart/form-data')) {
      if (path !== '/social/automation/media') return errorResponse('Multipart data is accepted only for media-library uploads.', 415);
      try {
        const form = await request.formData();
        const raw = form.get('payload');
        body = typeof raw === 'string' ? JSON.parse(raw) : {};
        upload = form.get('mediaFile');
      } catch { return errorResponse('The selected media upload was not valid.', 400); }
    } else {
      try { body = await request.json(); } catch { return errorResponse('Invalid JSON body.', 400); }
    }
  }

  try {
    if (path === '/social/automation/config' && request.method === 'GET') {
      const config = await env.SOCIAL_KV.get('automation:config:' + device.id, 'json') || { version: 1, paused: false, timezone: 'Africa/Lagos', profiles: {} };
      return jsonResponse({ success: true, config });
    }

    if (path === '/social/automation/config' && (request.method === 'POST' || request.method === 'PUT')) {
      const incoming = body.config && typeof body.config === 'object' ? body.config : body;
      const current = await env.SOCIAL_KV.get('automation:config:' + device.id, 'json') || {};
      const timezone = String(incoming.timezone || 'Africa/Lagos').slice(0, 80);
      try { new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date()); }
      catch { return errorResponse('Choose a valid time zone, such as Africa/Lagos.', 400); }
      const profiles = {};
      const rawProfiles = incoming.profiles && typeof incoming.profiles === 'object' ? incoming.profiles : {};
      const ids = Object.keys(rawProfiles).slice(0, 30);
      for (const profileId of ids) {
        const raw = rawProfiles[profileId] || {};
        const previous = current.profiles && current.profiles[profileId] || {};
        if ((raw.autoComments === true && previous.autoComments !== true) || (raw.autoDM === true && previous.autoDM !== true)) {
          await env.SOCIAL_KV.delete('automation:last-inbox-check:' + device.id + ':' + profileId);
        }
        profiles[profileId] = {
          autoPost: raw.autoPost === true,
          autoComments: raw.autoComments === true,
          autoDM: raw.autoDM === true,
          scheduleTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(raw.scheduleTime || '09:00')) ? String(raw.scheduleTime || '09:00') : '09:00',
          activeFrom: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(raw.activeFrom || '08:00')) ? String(raw.activeFrom || '08:00') : '08:00',
          activeUntil: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(raw.activeUntil || '22:00')) ? String(raw.activeUntil || '22:00') : '22:00',
          replyInterval: [1,5,10,15,30,60].includes(Number(raw.replyInterval)) ? Number(raw.replyInterval) : 5,
          days: Array.isArray(raw.days) ? Array.from(new Set(raw.days.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))) : [1,2,3,4,5,6,0],
          timezone,
          goal: String(raw.goal || '').slice(0, 600),
          how: String(raw.how || '').slice(0, 1200),
          instructions: String(raw.instructions || '').slice(0, 4000),
          destinationId: String(raw.destinationId || '').slice(0, 200),
          format: String(raw.format || '').slice(0, 40),
          brand: String(raw.brand || '').slice(0, 200),
          niche: String(raw.niche || '').slice(0, 300),
          audience: String(raw.audience || '').slice(0, 500),
          voice: String(raw.voice || '').slice(0, 500),
          language: String(raw.language || 'English').slice(0, 100),
          contentRules: String(raw.contentRules || '').slice(0, 2500),
          commentRules: String(raw.commentRules || '').slice(0, 2500),
          dmRules: String(raw.dmRules || '').slice(0, 2500),
          avoid: String(raw.avoid || '').slice(0, 2500),
        };
      }
      const config = { version: 1, paused: incoming.paused === true, timezone, profiles, updatedAt: Date.now() };
      await env.SOCIAL_KV.put('automation:config:' + device.id, JSON.stringify(config));
      return jsonResponse({ success: true, config });
    }

    if (path === '/social/automation/media' && request.method === 'GET') {
      const profileId = String(url.searchParams.get('profile_id') || '');
      if (!profileId) return errorResponse('Choose a connected account.', 400);
      await assertAutomationProfile(env, device, profileId);
      const items = await env.SOCIAL_KV.get(automationMediaKey(device.id, profileId), 'json') || [];
      return jsonResponse({ success: true, media: items });
    }

    if (path === '/social/automation/media' && request.method === 'POST') {
      if (!env.SOCIAL_MEDIA || typeof env.SOCIAL_MEDIA.put !== 'function') return errorResponse('Media storage is not configured. Add the SOCIAL_MEDIA R2 bucket binding.', 503);
      const profileId = String(body.profileId || '');
      if (!profileId || !upload || typeof upload.arrayBuffer !== 'function' || Number(upload.size) < 1) return errorResponse('Choose one image or video to add to this account.', 400);
      await assertAutomationProfile(env, device, profileId);
      if (Number(upload.size) > AUTOMATION_MEDIA_MAX) return errorResponse('Media files must be 50 MB or smaller.', 413);
      let mime = String(upload.type || '').toLowerCase();
      const ext = String(upload.name || '').toLowerCase().split('.').pop();
      const byExt = { jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', gif:'image/gif', webp:'image/webp', mp4:'video/mp4', mov:'video/quicktime', m4v:'video/x-m4v', webm:'video/webm' };
      if (!AUTOMATION_MEDIA_TYPES.has(mime)) mime = byExt[ext] || mime;
      if (!AUTOMATION_MEDIA_TYPES.has(mime)) return errorResponse('Only JPEG, PNG, GIF, WebP, MP4, MOV and WebM media are accepted.', 415);
      const id = socialRandom(22);
      const objectKey = 'automation-media/' + device.id + '/' + profileId + '/' + id;
      const items = await env.SOCIAL_KV.get(automationMediaKey(device.id, profileId), 'json') || [];
      if (items.length >= 100) return errorResponse('Each account library can hold up to 100 unused media files. Remove some files first.', 409);
      await env.SOCIAL_MEDIA.put(objectKey, upload.stream ? upload.stream() : await upload.arrayBuffer(), {
        httpMetadata: { contentType: mime },
        customMetadata: { deviceId: device.id, profileId, mediaId: id, originalName: String(upload.name || ('media.' + ext)).slice(0, 180) }
      });
      await env.SOCIAL_KV.delete('automation:notice:dedupe:' + device.id + ':' + profileId + ':empty-library');
      const item = { id, profileId, name: String(upload.name || ('media.' + ext)).slice(0, 180), type: mime, size: Number(upload.size), uploadedAt: new Date().toISOString() };
      items.push(item);
      await env.SOCIAL_KV.put(automationMediaKey(device.id, profileId), JSON.stringify(items));
      return jsonResponse({ success: true, media: item, count: items.length });
    }

    const deleteMatch = path.match(/^\/social\/automation\/media\/([A-Za-z0-9_-]{8,80})$/);
    if (deleteMatch && request.method === 'DELETE') {
      if (!env.SOCIAL_MEDIA || typeof env.SOCIAL_MEDIA.delete !== 'function') return errorResponse('Media storage is not configured.', 503);
      const profileId = String(url.searchParams.get('profile_id') || '');
      if (!profileId) return errorResponse('Choose the account that owns this media.', 400);
      await assertAutomationProfile(env, device, profileId);
      const items = await env.SOCIAL_KV.get(automationMediaKey(device.id, profileId), 'json') || [];
      const item = items.find(x => x && x.id === deleteMatch[1]);
      if (!item) return errorResponse('That media item is not in this account library.', 404);
      await env.SOCIAL_MEDIA.delete(automationMediaObjectKey(device.id, profileId, item.id));
      const remaining = items.filter(x => x.id !== item.id);
      await env.SOCIAL_KV.put(automationMediaKey(device.id, profileId), JSON.stringify(remaining));
      if (!remaining.length) await automationPausePostIfEmpty(env, device.id, profileId);
      return jsonResponse({ success: true, deletedId: item.id, remaining: remaining.length });
    }

    if (path === '/social/automation/history' && request.method === 'GET') {
      const profileId = String(url.searchParams.get('profile_id') || '');
      if (!profileId) return errorResponse('Choose a connected account.', 400);
      await assertAutomationProfile(env, device, profileId);
      const history = await env.SOCIAL_KV.get('automation:history:' + device.id + ':' + profileId, 'json') || [];
      return jsonResponse({ success: true, history });
    }

    if (path === '/social/automation/notifications' && request.method === 'GET') {
      const items = await env.SOCIAL_KV.get('automation:notifications:' + device.id, 'json') || [];
      const since = Number(url.searchParams.get('since') || 0);
      return jsonResponse({ success: true, notifications: items.filter(n => Number(n.createdAt || 0) > since) });
    }

    return errorResponse('Unknown automation endpoint.', 404);
  } catch (error) {
    console.error('[Social Manager automation]', error?.message || error);
    return errorResponse(String(error?.message || 'Automation service failed safely.').slice(0, 220), 500);
  }
}

function automationMediaKey(deviceId, profileId) {
  return 'automation:media:' + deviceId + ':' + profileId;
}
function automationMediaObjectKey(deviceId, profileId, mediaId) {
  return 'automation-media/' + deviceId + '/' + profileId + '/' + mediaId;
}
async function automationPausePostIfEmpty(env, deviceId, profileId) {
  const media = await env.SOCIAL_KV.get(automationMediaKey(deviceId, profileId), 'json') || [];
  if (media.length) return false;
  const configKey = 'automation:config:' + deviceId;
  const config = await env.SOCIAL_KV.get(configKey, 'json');
  const settings = config && config.profiles && config.profiles[profileId];
  if (!settings || settings.autoPost !== true) return false;
  settings.autoPost = false;
  config.profiles[profileId] = settings;
  await env.SOCIAL_KV.put(configKey, JSON.stringify(config));
  await automationNotify(env, deviceId, profileId, 'empty-library', 'Auto Post paused: media library empty', 'The last image or video was used or removed. Auto Post is now OFF. Upload more media and switch it on again.');
  return true;
}
async function assertAutomationProfile(env, device, profileId) {
  const tenant = await getPostproxyTenant(env, device);
  if (!tenant || !tenant.scopedKey) throw new Error('Connect your social account first.');
  const profiles = await postproxyProfiles(tenant);
  if (!profiles.some(p => String(p.id) === String(profileId))) throw new Error('That profile does not belong to this device.');
  return { tenant, profiles };
}

async function automationNotify(env, deviceId, profileId, code, title, message) {
  const dedupeKey = 'automation:notice:dedupe:' + deviceId + ':' + profileId + ':' + code;
  if (await env.SOCIAL_KV.get(dedupeKey)) return;
  await env.SOCIAL_KV.put(dedupeKey, '1', { expirationTtl: 21600 });
  const key = 'automation:notifications:' + deviceId;
  const list = await env.SOCIAL_KV.get(key, 'json') || [];
  list.push({ id: socialRandom(14), profileId, title: String(title || 'Social Manager AI'), message: String(message || ''), createdAt: Date.now() });
  await env.SOCIAL_KV.put(key, JSON.stringify(list.slice(-80)));
}

function automationLocalParts(date, timezone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone || 'Africa/Lagos', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date);
  const obj = {};
  for (const p of parts) if (p.type !== 'literal') obj[p.type] = p.value;
  const dayMap = { Sun:0, Mon:1, Tue:2, Wed:3, Thu:4, Fri:5, Sat:6 };
  return { day: dayMap[obj.weekday], date: obj.year + '-' + obj.month + '-' + obj.day, time: obj.hour + ':' + obj.minute, minute: Number(obj.minute) };
}

async function automationAI(env, profile, config, purpose, sourceText, maxTokens) {
  const instructionSections = [
    'You are an autonomous social media account assistant. Follow the account owner instructions exactly unless they conflict with law, platform rules, privacy, safety, or truthfulness.',
    'Never invent prices, offers, stock, delivery promises, product specifications, policies, testimonials, or facts. Do not expose private information. Do not impersonate customers.',
    'Account: ' + String(profile.name || profile.username || profile.platform || 'social account'),
    'Platform: ' + String(profile.platform || ''),
    'Brand: ' + String(config.brand || ''),
    'Niche: ' + String(config.niche || ''),
    'Audience: ' + String(config.audience || ''),
    'Preferred voice: ' + String(config.voice || config.how || 'clear, helpful and natural'),
    'Language: ' + String(config.language || 'English'),
    'Owner objective / why: ' + String(config.goal || ''),
    'How to act: ' + String(config.how || ''),
    'Extra instructions: ' + String(config.instructions || ''),
    'Content rules: ' + String(config.contentRules || ''),
    'Comment rules: ' + String(config.commentRules || ''),
    'Direct-message rules: ' + String(config.dmRules || ''),
    'Always avoid: ' + String(config.avoid || ''),
  ];
  const task = purpose === 'post'
    ? 'Write one original platform-native caption for the selected media. Return only the caption text, with relevant hashtags only where natural. Keep within the platform limit.'
    : purpose === 'comment'
      ? 'Write one concise public reply to the comment. Acknowledge what was said, be respectful, do not argue or make promises. Return only the reply text.'
      : 'Write one concise private customer-service reply to the latest inbound message. Do not send a sales pitch unless requested. If the issue requires account access, refunds, legal/medical advice, or a human decision, say a team member will follow up. Return only the reply text.';
  const prompt = task + '\n\n' + String(sourceText || '').slice(0, 7000);
  const response = await routeAI({ mode: 'chat', system: instructionSections.join('\n'), messages: [{ role: 'user', content: prompt }], temperature: 0.55, max_tokens: maxTokens || 500 }, env);
  if (!response.ok) throw new Error('AI provider is temporarily unavailable.');
  const data = await response.json();
  const text = String(data.text || '').trim();
  if (!data.success || !text) throw new Error('AI did not return a usable response.');
  return text;
}

async function automationAppendHistory(env, deviceId, profileId, item) {
  const key = 'automation:history:' + deviceId + ':' + profileId;
  const rows = await env.SOCIAL_KV.get(key, 'json') || [];
  rows.unshift(item);
  await env.SOCIAL_KV.put(key, JSON.stringify(rows.slice(0, 60)));
}

async function automationPublishOne(env, deviceId, profile, config, tenant, mediaItem, timezoneSlot) {
  if (!env.SOCIAL_MEDIA) throw new Error('SOCIAL_MEDIA R2 binding is not configured.');
  const object = await env.SOCIAL_MEDIA.get(automationMediaObjectKey(deviceId, profile.id, mediaItem.id));
  if (!object) throw new Error('The selected media file is missing from storage.');
  const platform = String(profile.platform || '').toLowerCase();
  const mime = String(mediaItem.type || object.httpMetadata?.contentType || 'application/octet-stream');
  const isVideo = mime.startsWith('video/');
  if (platform === 'youtube' && !isVideo) throw new Error('YouTube requires a video. Add a video to this account library.');
  if (platform === 'google_business' && isVideo) throw new Error('Google Business Profile currently accepts image media only in this automation flow.');
  if (platform === 'bluesky') {
    // The current upload worker flow does not combine mixed image/video and sends one media file per post.
  }

  let format = String(config.format || '');
  if (!format) {
    if (platform === 'tiktok') format = isVideo ? 'video' : 'image';
    else if (platform === 'instagram') format = isVideo ? 'reel' : 'post';
    else if (platform === 'facebook') format = 'post';
    else if (platform === 'youtube') format = 'video';
    else if (platform === 'pinterest') format = 'pin';
    else if (platform === 'google_business') format = 'standard';
    else format = 'post';
  }
  if (platform === 'youtube' && format !== 'video' && format !== 'short') format = 'video';
  const needsPlacement = POSTPROXY_PLACEMENT_PLATFORMS.has(platform);
  let platformOptions = { format };
  if (needsPlacement) {
    const destinationId = String(config.destinationId || '');
    if (!destinationId) throw new Error('Choose the publishing destination for this account before turning on Auto Post.');
    const placements = await postproxyProfilePlacements(tenant, profile.id);
    const personalLinkedIn = platform === 'linkedin' && destinationId === '__personal__';
    const placementExists = placements.some(p => personalLinkedIn ? p.id === null : String(p.id) === destinationId);
    if (!placementExists) throw new Error('The saved publishing destination is no longer available. Refresh it in the app.');
    const param = { facebook:'page_id', linkedin:'organization_id', pinterest:'board_id', telegram:'chat_id', google_business:'location_id' }[platform];
    if (!personalLinkedIn) platformOptions[param] = destinationId;
  }
  const previousPosts = await env.SOCIAL_KV.get('automation:history:' + deviceId + ':' + profile.id, 'json') || [];
  const historyContext = previousPosts.slice(0, 10).map((item, index) => (index + 1) + '. ' + String(item.caption || '').slice(0, 220)).join('\n');
  const mediaText = 'Media selected for this scheduled post: ' + mediaItem.name + ' (' + (isVideo ? 'video' : 'image') + ').';
  const caption = await automationAI(env, profile, config, 'post', mediaText + '\nObjective: ' + (config.goal || 'Share useful, relevant content with the audience.') + (historyContext ? '\nRecent posts from this account (avoid repeating the same hook, angle or wording):\n' + historyContext : ''), platform === 'youtube' ? 700 : 600);
  const title = caption.split(/[.!?\n]/)[0].trim().slice(0, platform === 'youtube' ? 95 : 100) || 'New update';
  if (platform === 'youtube') platformOptions.title = title;
  if (platform === 'pinterest') platformOptions.title = title;

  const buffer = await object.arrayBuffer();
  const file = new File([buffer], mediaItem.name || ('social-media-' + mediaItem.id), { type: mime });
  const form = new FormData();
  form.append('post[body]', caption);
  form.append('profiles[]', String(profile.id));
  form.append('profile_group_id', String(tenant.groupId));
  form.append('media[]', file, file.name);
  for (const [key, value] of Object.entries(platformOptions)) {
    if (value !== undefined && value !== null && value !== '') form.append('platforms[' + platform + '][' + key + ']', String(value));
  }
  const result = await postproxyFetch(tenant.scopedKey, '/api/posts', { method: 'POST', body: form });

  // Record the exact asset and accepted Postproxy job before removing the
  // asset from the active queue, so history survives the cleanup step.
  const postData = result.data || result.post || result;
  await automationAppendHistory(env, deviceId, profile.id, {
    id: String(postData.id || postData.post_id || socialRandom(12)),
    mediaId: String(mediaItem.id), platform, mediaName: mediaItem.name,
    mediaType: mime, caption, postedAt: new Date().toISOString(),
    status: String(postData.status || 'queued'),
    postproxyId: String(postData.id || postData.post_id || '')
  });
  const listKey = automationMediaKey(deviceId, profile.id);
  const current = await env.SOCIAL_KV.get(listKey, 'json') || [];
  const remaining = current.filter(x => x.id !== mediaItem.id);
  await env.SOCIAL_KV.put(listKey, JSON.stringify(remaining));
  // Postproxy already received its multipart copy; now delete the private source.
  await env.SOCIAL_MEDIA.delete(automationMediaObjectKey(deviceId, profile.id, mediaItem.id));
  await automationNotify(env, deviceId, profile.id, 'post-' + timezoneSlot, 'Auto post queued', 'Your ' + platform + ' post was accepted by Postproxy. The media item was removed from this account’s active library.');
  if (!remaining.length) await automationPausePostIfEmpty(env, deviceId, profile.id);
}

async function automationRunComments(env, deviceId, profile, config, tenant) {
  const platform = String(profile.platform || '').toLowerCase();
  const supported = new Set(['facebook','instagram','threads','tiktok','google_business']);
  if (!supported.has(platform)) return;
  if (platform === 'facebook' || platform === 'google_business') {
    try {
      const profileRes = await postproxyFetch(tenant.scopedKey, '/api/profiles/' + encodeURIComponent(profile.id) + '/comments?per_page=50&page=1');
      const profileComments = Array.isArray(profileRes.data) ? profileRes.data : [];
      for (const comment of profileComments.slice(0, 20)) {
        if (!comment || !comment.id || !(comment.body || comment.text)) continue;
        if (comment.is_own === true || comment.author_is_profile === true) continue;
        if (Array.isArray(comment.replies) && comment.replies.length) continue;
        const dedupe = 'automation:profile-comment:done:' + deviceId + ':' + profile.id + ':' + comment.id;
        if (await env.SOCIAL_KV.get(dedupe)) continue;
        const reply = await automationAI(env, profile, config, 'comment',
          'Author: ' + String(comment.author_name || comment.author_username || 'visitor') + '\nReview or Page recommendation: ' + String(comment.body || comment.text || ''), 300);
        await postproxyFetch(tenant.scopedKey, '/api/profiles/' + encodeURIComponent(profile.id) + '/comments', {
          method: 'POST', body: { body: reply, parent_id: String(comment.id) }
        });
        await env.SOCIAL_KV.put(dedupe, '1', { expirationTtl: 2592000 });
        await automationNotify(env, deviceId, profile.id, 'profile-comment-' + comment.id, 'AI replied to a review', 'A response was queued on ' + platform + '.');
      }
    } catch (error) {
      await automationNotify(env, deviceId, profile.id, 'profile-comment-error-' + new Date().toISOString().slice(0, 13), 'Review replies need attention', String(error.message || error).slice(0, 180));
    }
  }
  if (platform === 'google_business') return;
  const res = await postproxyFetch(tenant.scopedKey, '/api/comments?per_page=50&page=1&profiles=' + encodeURIComponent(profile.id));
  const comments = Array.isArray(res.data) ? res.data : [];
  for (const comment of comments.slice(0, 20)) {
    if (!comment || !comment.id || !comment.post_id || !(comment.body || comment.text)) continue;
    if (comment.is_own === true || comment.author_is_profile === true) continue;
    if (Array.isArray(comment.replies) && comment.replies.length) continue;
    const dedupe = 'automation:comment:done:' + deviceId + ':' + profile.id + ':' + comment.id;
    if (await env.SOCIAL_KV.get(dedupe)) continue;
    const text = await automationAI(env, profile, config, 'comment',
      'Author: ' + String(comment.author_username || comment.author_name || 'visitor') + '\nComment: ' + String(comment.body || comment.text || '') + '\nPost context: ' + String(comment.post_body || comment.post_text || ''), 300);
    await postproxyFetch(tenant.scopedKey, '/api/posts/' + encodeURIComponent(comment.post_id) + '/comments?profile_id=' + encodeURIComponent(profile.id), {
      method: 'POST', body: { body: text, parent_id: String(comment.id) }
    });
    await env.SOCIAL_KV.put(dedupe, '1', { expirationTtl: 2592000 });
    await automationNotify(env, deviceId, profile.id, 'comment-' + comment.id, 'AI replied to a comment', 'A reply was queued for a new comment on ' + platform + '.');
  }
}

async function automationRunDMs(env, deviceId, profile, config, tenant) {
  const platform = String(profile.platform || '').toLowerCase();
  const supported = new Set(['facebook','instagram','whatsapp','telegram','bluesky']);
  if (!supported.has(platform)) return;
  const chatRes = await postproxyFetch(tenant.scopedKey, '/api/profiles/' + encodeURIComponent(profile.id) + '/chats?per_page=50&page=1');
  const chats = Array.isArray(chatRes.data) ? chatRes.data : [];
  for (const chat of chats.slice(0, 30)) {
    if (!chat || !chat.id) continue;
    // Read the same conversation feed used by the app inbox and compare its
    // newest inbound/outbound activity; this also works when chat summaries
    // omit last_inbound_at / last_outbound_at.
    const messagesRes = await postproxyFetch(tenant.scopedKey, '/api/chats/' + encodeURIComponent(chat.id) + '/messages?per_page=30&page=1');
    const messages = Array.isArray(messagesRes.data) ? messagesRes.data : [];
    const inboundMessages = messages.filter(m => m && (m.direction === 'inbound' || m.is_inbound === true) && (m.body || m.text));
    const outboundMessages = messages.filter(m => m && (m.direction === 'outbound' || m.is_outbound === true));
    inboundMessages.sort((a, b) => (Date.parse(b.created_at || b.sent_at || '1970-01-01T00:00:00Z') || 0) - (Date.parse(a.created_at || a.sent_at || '1970-01-01T00:00:00Z') || 0));
    outboundMessages.sort((a, b) => (Date.parse(b.created_at || b.sent_at || '1970-01-01T00:00:00Z') || 0) - (Date.parse(a.created_at || a.sent_at || '1970-01-01T00:00:00Z') || 0));
    const inbound = inboundMessages[0];
    if (!inbound) continue;
    const inboundTimestamp = inbound.created_at || inbound.sent_at || chat.last_inbound_at || '';
    const outboundTimestamp = (outboundMessages[0] && (outboundMessages[0].created_at || outboundMessages[0].sent_at)) || chat.last_outbound_at || '';
    const inboundAt = inboundTimestamp ? Date.parse(inboundTimestamp) : NaN;
    const outboundAt = outboundTimestamp ? Date.parse(outboundTimestamp) : 0;
    if (!Number.isFinite(inboundAt) || (Number.isFinite(outboundAt) && inboundAt <= outboundAt)) continue;
    if ((platform === 'facebook' || platform === 'instagram' || platform === 'whatsapp') && Date.now() - inboundAt > 24 * 60 * 60 * 1000) {
      await automationNotify(env, deviceId, profile.id, 'dm-window-' + chat.id + '-' + String(inbound.id || inboundAt), 'Message needs attention', 'A ' + platform + ' conversation is outside the 24-hour free-form reply window. Please review it manually.');
      continue;
    }
    const inboundKey = String(inbound.id || inbound.created_at || inbound.sent_at || inboundAt);
    const dedupe = 'automation:dm:done:' + deviceId + ':' + profile.id + ':' + chat.id;
    if ((await env.SOCIAL_KV.get(dedupe)) === inboundKey) continue;
    const reply = await automationAI(env, profile, config, 'dm',
      'Conversation participant: ' + String(chat.participant_name || chat.participant_username || 'customer') + '\nLatest inbound message: ' + String(inbound.body || inbound.text || ''), 350);
    await postproxyFetch(tenant.scopedKey, '/api/chats/' + encodeURIComponent(chat.id) + '/messages', { method: 'POST', body: { body: reply } });
    await env.SOCIAL_KV.put(dedupe, inboundKey, { expirationTtl: 2592000 });
    await automationNotify(env, deviceId, profile.id, 'dm-' + chat.id + '-' + inboundKey, 'AI replied to a message', 'A private reply was queued on ' + platform + '.');
  }
}

function automationMediaCompatible(platform, item) {
  const type = String(item && item.type || '').toLowerCase();
  if (platform === 'youtube') return type.startsWith('video/');
  if (platform === 'google_business') return type.startsWith('image/');
  return type.startsWith('image/') || type.startsWith('video/');
}

function automationTimeInWindow(time, from, until) {
  const start = String(from || '08:00'), end = String(until || '22:00');
  if (start === end) return true;
  return start < end ? time >= start && time < end : time >= start || time < end;
}

async function runAutomationTick(env) {
  if (!env.SOCIAL_KV || !env.POSTPROXY_API_KEY || !env.SOCIAL_ENCRYPTION_KEY) return;
  let cursor;
  do {
    const page = await env.SOCIAL_KV.list({ prefix: 'automation:config:', cursor, limit: 100 });
    for (const key of page.keys || []) {
      const deviceId = key.name.slice('automation:config:'.length);
      try {
        const config = await env.SOCIAL_KV.get(key.name, 'json');
        if (!config || config.paused || !config.profiles || typeof config.profiles !== 'object') continue;
        const tenant = await getPostproxyTenant(env, { id: deviceId });
        if (!tenant || !tenant.scopedKey) continue;
        const profiles = await postproxyProfiles(tenant);
        const now = new Date();
        for (const [profileId, settings] of Object.entries(config.profiles)) {
          if (!settings || (!settings.autoPost && !settings.autoComments && !settings.autoDM)) continue;
          const profile = profiles.find(p => String(p.id) === String(profileId) && String(p.status || 'active') !== 'inactive');
          if (!profile) continue;
          const timezone = settings.timezone || config.timezone || 'Africa/Lagos';
          const local = automationLocalParts(now, timezone);
          const activeDays = Array.isArray(settings.days) && settings.days.includes(local.day);
          if (settings.autoPost && activeDays && settings.scheduleTime === local.time) {
            const slot = local.date + '-' + local.time;
            const lastSlot = await env.SOCIAL_KV.get('automation:last-post:' + deviceId + ':' + profileId);
            const attemptSlot = await env.SOCIAL_KV.get('automation:last-attempt:' + deviceId + ':' + profileId);
            if (lastSlot !== slot && attemptSlot !== slot) {
              await env.SOCIAL_KV.put('automation:last-attempt:' + deviceId + ':' + profileId, slot, { expirationTtl: 172800 });
              const media = await env.SOCIAL_KV.get(automationMediaKey(deviceId, profileId), 'json') || [];
              const candidate = media.find(item => automationMediaCompatible(String(profile.platform || '').toLowerCase(), item));
              if (!candidate) {
                settings.autoPost = false;
                config.profiles[profileId] = settings;
                await env.SOCIAL_KV.put(key.name, JSON.stringify(config));
                const detail = media.length ? 'No unused media file is compatible with this platform. YouTube needs a video; Google Business Profile needs an image. Your files remain in the library.' : 'This account has no remaining images or videos. Add more media and switch Auto Post on again.';
                await automationNotify(env, deviceId, profileId, 'empty-library', 'Auto Post paused: no usable media', detail);
              } else {
                try {
                  await automationPublishOne(env, deviceId, profile, settings, tenant, candidate, slot);
                  await env.SOCIAL_KV.put('automation:last-post:' + deviceId + ':' + profileId, slot, { expirationTtl: 2592000 });
                } catch (e) {
                  await automationNotify(env, deviceId, profileId, 'post-error-' + slot, 'Auto Post needs attention', String(e.message || e).slice(0, 220));
                }
              }
            }
          }
          const inReplyWindow = activeDays && automationTimeInWindow(local.time, settings.activeFrom, settings.activeUntil);
          const intervalMinutes = [1,5,10,15,30,60].includes(Number(settings.replyInterval)) ? Number(settings.replyInterval) : 5;
          if (inReplyWindow && (settings.autoComments || settings.autoDM)) {
            const checkKey = 'automation:last-inbox-check:' + deviceId + ':' + profileId;
            const lastCheck = Number(await env.SOCIAL_KV.get(checkKey) || 0);
            if (Date.now() - lastCheck >= intervalMinutes * 60 * 1000) {
              await env.SOCIAL_KV.put(checkKey, String(Date.now()), { expirationTtl: 604800 });
              if (settings.autoComments) {
                try { await automationRunComments(env, deviceId, profile, settings, tenant); }
                catch (e) { await automationNotify(env, deviceId, profileId, 'comment-error-' + new Date().toISOString().slice(0, 13), 'Auto Comment needs attention', String(e.message || e).slice(0, 180)); }
              }
              if (settings.autoDM) {
                try { await automationRunDMs(env, deviceId, profile, settings, tenant); }
                catch (e) { await automationNotify(env, deviceId, profileId, 'dm-error-' + new Date().toISOString().slice(0, 13), 'Auto DM needs attention', String(e.message || e).slice(0, 180)); }
              }
            }
          }
        }
      } catch (error) {
        console.error('[Automation tick]', deviceId, error?.message || error);
      }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
}

const POSTPROXY_BASE = 'https://api.postproxy.dev';
const POSTPROXY_PLATFORMS = new Set(['facebook','instagram','tiktok','linkedin','youtube','twitter','threads','pinterest','whatsapp','telegram','bluesky','google_business']);
const POSTPROXY_PLACEMENT_PLATFORMS = new Set(['facebook','linkedin','pinterest','telegram','google_business']);

async function postproxyFetch(token, path, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', 'Bearer ' + token);
  headers.set('Accept', 'application/json');
  const isMultipart = options.body !== undefined && typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (isMultipart) headers.delete('Content-Type');
  else if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await fetch(POSTPROXY_BASE + path, {
    method: options.method || 'GET',
    headers,
    body: options.body === undefined ? undefined : (isMultipart ? options.body : JSON.stringify(options.body)),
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
  if (tenant && tenant.groupId) {
    await env.SOCIAL_KV.put('postproxy:group-owner:' + String(tenant.groupId), JSON.stringify({
      userId: String(device.id),
      assignedAt: Date.now(),
    }));
  }
}

async function postproxyGroupsOwnedByUser(env, userId) {
  const owned = [];
  let cursor;
  do {
    const page = await env.SOCIAL_KV.list({ prefix: 'postproxy:group-owner:', limit: 1000, ...(cursor ? { cursor } : {}) });
    for (const item of (page.keys || [])) {
      const groupId = String(item.name.slice('postproxy:group-owner:'.length));
      if (!groupId) continue;
      const owner = await env.SOCIAL_KV.get(item.name, 'json');
      if (owner && String(owner.userId || '') === String(userId)) owned.push(groupId);
    }
    cursor = page.list_complete ? undefined : page.cursor;
    if (!page.list_complete && !cursor) throw new Error('KV returned an incomplete group-owner page without a cursor.');
  } while (cursor);
  return [...new Set(owned)];
}

async function getPostproxyTenant(env, device) {
  const mappingKey = 'postproxy:tenant:' + device.id;
  const encrypted = await env.SOCIAL_KV.get(mappingKey, 'json');
  if (!encrypted) return null;
  try {
    return await socialDecrypt(env, encrypted);
  } catch (decryptError) {
    // Older builds persisted a separate, non-secret group-owner index. It can
    // recover the group assignment without decrypting the lost scoped API key.
    // The scoped key is re-created for that SAME group below; no other group's
    // profiles are exposed and no new profile group is allocated.
    const ownedGroups = await postproxyGroupsOwnedByUser(env, device.id);
    if (ownedGroups.length === 1) {
      console.warn('[Postproxy tenant recovery] Mapping decryption failed; recovering owned group from its verified owner index.');
      return { groupId: ownedGroups[0], keyId: null, scopedKey: null, recoveredFromOwnerIndex: true };
    }
    if (ownedGroups.length > 1) {
      throw new Error('The saved Postproxy mapping cannot be decrypted and this customer owns more than one group. Restore the previous SOCIAL_ENCRYPTION_KEY before reconnecting; no group was changed.');
    }
    throw new Error('The saved Postproxy mapping cannot be decrypted and no matching group-owner index exists. Restore the exact previous SOCIAL_ENCRYPTION_KEY or set it as SOCIAL_ENCRYPTION_KEY_PREVIOUS. Do not delete SOCIAL_KV. Original cause: ' + String(decryptError?.message || decryptError).slice(0, 140));
  }
}

// Postproxy creates the first profile group automatically when an account is opened.
// Social Manager AI keeps one isolated Postproxy group per app installation/customer.
// An existing group is reused only if it is not already assigned to another app device.
async function postproxyListProfileGroups(token) {
  const result = await postproxyFetch(token, '/api/profile_groups');
  if (Array.isArray(result.data)) return result.data;
  if (result.data && Array.isArray(result.data.data)) return result.data.data;
  if (Array.isArray(result.profile_groups)) return result.profile_groups;
  if (Array.isArray(result.groups)) return result.groups;
  throw new Error('Postproxy returned an unrecognised profile-group list. No group was created. Check that POSTPROXY_API_KEY is the full-account API key for the correct Postproxy environment.');
}

async function postproxyMappedGroupIds(env) {
  const mapped = new Set();
  if (!env.SOCIAL_KV || typeof env.SOCIAL_KV.list !== 'function') {
    throw new Error('SOCIAL_KV is bound, but key listing is unavailable. Rebind SOCIAL_KV to the existing Cloudflare KV namespace.');
  }

  try {
    // New records are indexed by Postproxy group ID. This is fast to read and
    // avoids decrypting every customer's credential record on every signup.
    let ownerCursor;
    do {
      const page = await env.SOCIAL_KV.list({ prefix: 'postproxy:group-owner:', limit: 1000, ...(ownerCursor ? { cursor: ownerCursor } : {}) });
      for (const item of (page.keys || [])) {
        const groupId = item.name.slice('postproxy:group-owner:'.length);
        if (groupId) mapped.add(String(groupId));
      }
      ownerCursor = page.list_complete ? undefined : page.cursor;
      if (!page.list_complete && !ownerCursor) throw new Error('KV returned an incomplete group-owner page without a cursor.');
    } while (ownerCursor);

    // Migrate legacy tenant records where possible. If a record cannot be
    // decrypted but has an explicit group-owner index, that group is already
    // reserved above and is safe. If no owner index exists, fail closed rather
    // than risk reallocating a group whose customer cannot be identified.
    let tenantCursor;
    do {
      const page = await env.SOCIAL_KV.list({ prefix: 'postproxy:tenant:', limit: 1000, ...(tenantCursor ? { cursor: tenantCursor } : {}) });
      for (const item of (page.keys || [])) {
        const saved = await env.SOCIAL_KV.get(item.name, 'json');
        if (!saved) continue;
        let tenant;
        if (saved && typeof saved === 'object' && saved.iv && saved.data) {
          try {
            tenant = await socialDecrypt(env, saved);
          } catch (decryptError) {
            const ownerGroups = await postproxyGroupsOwnedByUser(env, item.name.slice('postproxy:tenant:'.length));
            if (ownerGroups.length > 0) continue; // Already reserved by the owner index.
            throw new Error('Could not decrypt legacy mapping ' + item.name + ' and it has no owner index. Restore the previous SOCIAL_ENCRYPTION_KEY or configure SOCIAL_ENCRYPTION_KEY_PREVIOUS.');
          }
        } else if (saved && typeof saved === 'object' && saved.groupId) {
          tenant = saved;
        } else {
          throw new Error('Saved mapping ' + item.name + ' has an unsupported format. No group was reallocated.');
        }
        if (tenant && tenant.groupId) mapped.add(String(tenant.groupId));
      }
      tenantCursor = page.list_complete ? undefined : page.cursor;
      if (!page.list_complete && !tenantCursor) throw new Error('KV returned an incomplete tenant-mapping page without a cursor.');
    } while (tenantCursor);
  } catch (error) {
    const detail = String(error && error.message || error || 'Unknown KV error').slice(0, 220);
    console.error('[Postproxy group mapping] ' + detail);
    throw new Error('Could not verify customer-to-group ownership in SOCIAL_KV. No Postproxy group was reused or created. Cause: ' + detail + ' Check that SOCIAL_KV points to the original namespace and SOCIAL_ENCRYPTION_KEY has not changed.');
  }
  return mapped;
}

async function resolvePostproxyGroup(env, device) {
  const token = env.POSTPROXY_API_KEY;
  const groups = await postproxyListProfileGroups(token);
  const wantedId = String(env.POSTPROXY_PROFILE_GROUP_ID || '').trim();
  const legacyName = 'Social Manager ' + device.id.slice(-8);

  const assignedGroupIds = await postproxyMappedGroupIds(env);

  // Optional legacy setting: it can identify the intended default group for
  // the first installation that claims it. Once mapped to a device, it is
  // never reused by another installation, so a global variable cannot merge tenants.
  if (wantedId && !assignedGroupIds.has(wantedId)) {
    let explicit = groups.find(g => String(g && g.id || '') === wantedId);
    if (!explicit) {
      const found = await postproxyFetch(token, '/api/profile_groups/' + encodeURIComponent(wantedId));
      explicit = found.data || found.profile_group || found;
    }
    if (explicit && explicit.id) return explicit;
    throw new Error('POSTPROXY_PROFILE_GROUP_ID was set, but Postproxy could not find that profile group.');
  }

  const unassignedGroups = groups.filter(g => g && g.id && !assignedGroupIds.has(String(g.id)));
  const legacy = unassignedGroups.find(g => String(g.name || '') === legacyName);
  if (legacy) return legacy;

  // Prefer one clearly app-labelled seed group when present. In the currently
  // linked Postproxy workspace, the only named app group is "Social"; this
  // avoids treating the generic Default group as the customer's app workspace.
  const preferredGroups = unassignedGroups.filter(g => {
    const name = String(g.name || '').trim().toLowerCase();
    return name === 'social' || name === 'social manager' || name === 'social manager ai';
  });
  if (preferredGroups.length === 1) return preferredGroups[0];

  // Claim the one unassigned/default group when it is unambiguous. This makes
  // the first app installation reuse Postproxy's signup-created group.
  if (unassignedGroups.length === 1) return unassignedGroups[0];
  if (unassignedGroups.length > 1) {
    throw new Error('Several Postproxy groups are not assigned to a Social Manager customer. For safety, the app will not guess or expose another customer’s social accounts. Keep one unassigned group for initial setup, or assign the correct group to this device in the Social Manager tenant records.');
  }

  // Every existing group is already assigned to an app installation (or no
  // default group exists). A new customer needs a separate group of their own.
  try {
    const created = await postproxyFetch(token, '/api/profile_groups', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'social-manager-group-' + device.id },
      body: { profile_group: { name: legacyName } },
    });
    const group = created.id || (created.data && created.data.id) || (created.profile_group && created.profile_group.id)
      ? (created.data && created.data.id ? created.data : (created.profile_group || created)) : null;
    if (!group || !group.id) throw new Error('Postproxy did not return the ID of the newly created profile group.');
    return group;
  } catch (error) {
    const message = String(error?.message || error);
    if (/profile.?group.*limit|group limit reached|maximum.*groups/i.test(message)) {
      throw new Error('Postproxy has reached the profile-group allowance on the API account used by Social Manager AI. This app creates one isolated group per customer; it cannot safely reuse another customer’s group. Confirm POSTPROXY_API_KEY belongs to the paid Business/SaaS account-wide workspace and that the account has available group capacity.');
    }
    if (/no such permission|permission denied|account-wide|scoped/i.test(message)) {
      throw new Error('Postproxy rejected group creation. POSTPROXY_API_KEY must be a full-account API key, not a profile-group-scoped key.');
    }
    throw error;
  }
}
async function ensurePostproxyTenant(env, device) {
  let tenant = await getPostproxyTenant(env, device) || { groupId: null, keyId: null, scopedKey: null };
  if (!tenant.groupId) {
    const group = await resolvePostproxyGroup(env, device);
    tenant.groupId = String(group.id);
    await savePostproxyTenant(env, device, tenant);
  }
  if (!tenant.scopedKey) {
    let key;
    try {
      key = await postproxyFetch(env.POSTPROXY_API_KEY, '/api/api_keys', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'social-manager-key-' + device.id },
        body: { name: 'Social Manager ' + device.id.slice(-8), profile_group_id: tenant.groupId },
      });
    } catch (error) {
      const message = String(error?.message || error);
      if (/no such permission|permission denied|scoped api key/i.test(message)) {
        throw new Error('POSTPROXY_API_KEY must be a full-account API key. A profile-group-scoped key cannot create the customer-scoped API key required by Social Manager AI.');
      }
      throw error;
    }
    tenant.keyId = key.id || (key.data && key.data.id) || null;
    tenant.scopedKey = key.token || (key.data && key.data.token) || null;
    if (!tenant.scopedKey) throw new Error('Postproxy did not return the customer-scoped API key.');
    delete tenant.recoveredFromOwnerIndex;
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
  let uploadFiles = [];
  if (request.method === 'POST') {
    const incomingType = String(request.headers.get('Content-Type') || '').toLowerCase();
    if (incomingType.includes('multipart/form-data')) {
      if (path !== '/social/postproxy/publish') return errorResponse('Multipart uploads are only supported for post publishing.', 415);
      try {
        const incomingForm = await request.formData();
        const rawPayload = incomingForm.get('payload');
        if (typeof rawPayload !== 'string') return errorResponse('Media upload metadata is missing.', 400);
        body = JSON.parse(rawPayload);
        uploadFiles = incomingForm.getAll('mediaFiles').filter(file => file && typeof file.arrayBuffer === 'function' && Number(file.size) > 0);
      } catch { return errorResponse('Invalid multipart media upload.', 400); }
    } else {
      try { body = await request.json(); } catch { return errorResponse('Invalid JSON body.', 400); }
    }
  }
  try {
    if (path === '/social/postproxy/bootstrap' && request.method === 'POST') {
      const tenant = await ensurePostproxyTenant(env, device);
      return jsonResponse({ success: true, tenantReady: true, profileGroupId: tenant.groupId });
    }

    // Read-only health check for the app's Postproxy + customer mapping path.
    // It deliberately does not claim or create a profile group or API key.
    if (path === '/social/postproxy/diagnostics' && request.method === 'GET') {
      const kvProbe = await env.SOCIAL_KV.list({ prefix: 'postproxy:group-owner:', limit: 1000 });
      if (!kvProbe || !Array.isArray(kvProbe.keys)) throw new Error('SOCIAL_KV returned an invalid key-list response. Check the Cloudflare KV binding.');
      const mapped = await postproxyMappedGroupIds(env);
      const groups = await postproxyListProfileGroups(env.POSTPROXY_API_KEY);
      const tenant = await getPostproxyTenant(env, device);
      return jsonResponse({
        success: true,
        diagnostics: {
          customerAccount: device.id,
          kvBinding: 'ok',
          kvOwnershipIndex: 'ok',
          mappedCustomerGroups: mapped.size,
          postproxyApi: 'ok',
          visibleProfileGroups: groups.length,
          customerWorkspaceReady: !!(tenant && tenant.groupId && tenant.scopedKey),
          customerGroupAssigned: !!(tenant && tenant.groupId),
        },
      });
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
      const platform = String(profile.platform || '').toLowerCase();
      if (!POSTPROXY_PLACEMENT_PLATFORMS.has(platform)) return errorResponse('This account does not have selectable publishing destinations.', 400);
      const placements = await postproxyProfilePlacements(tenant, profileId);
      return jsonResponse({
        success: true, profileId, platform, syncStatus: profile.placements_sync_status || null,
        placements: placements.filter(p => p && (p.id !== undefined)).map(p => ({
          id: p.id === null ? null : String(p.id), name: String(p.name || 'Publishing destination'),
          avatar_url: p.avatar_url || null, metadata: p.metadata || {}
        }))
      });
    }

    if (path === '/social/postproxy/connect' && request.method === 'POST') {
      const platform = String(body.platform || '').toLowerCase();
      if (!POSTPROXY_PLATFORMS.has(platform)) return errorResponse('That platform is not supported by this connection flow.', 400);
      const refreshConnection = body.refresh_connection === true || body.refreshConnection === true;
      const endpoint = '/api/profile_groups/' + encodeURIComponent(tenant.groupId) + '/initialize_connection';
      if (platform === 'bluesky') {
        const identifier = String(body.identifier || '').trim();
        const appPassword = String(body.app_password || '').trim();
        if (!identifier || !appPassword) return errorResponse('Bluesky requires your handle and an app password. Create one in Bluesky Settings > App Passwords; do not use your main password.', 400);
        const result = await postproxyFetch(tenant.scopedKey, endpoint, { method: 'POST', body: { platform: 'bluesky', identifier, app_password: appPassword, ...(refreshConnection ? { refresh_connection: true } : {}) } });
        return jsonResponse({ success: true, connected: true, profile: result.profile || result.data || result });
      }
      if (platform === 'telegram') {
        const botToken = String(body.bot_token || '').trim();
        if (!botToken) return errorResponse('Telegram requires a bot token from @BotFather. Create a bot with /newbot and submit its token.', 400);
        const result = await postproxyFetch(tenant.scopedKey, endpoint, { method: 'POST', body: { platform: 'telegram', bot_token: botToken, ...(refreshConnection ? { refresh_connection: true } : {}) } });
        return jsonResponse({ success: true, connected: true, profile: result.profile || result.data || result, nextStep: result.next_step || null });
      }
      const ticket = socialRandom(40);
      const redirectUrl = url.origin + '/social/postproxy/callback?ticket=' + encodeURIComponent(ticket);
      await env.SOCIAL_KV.put('postproxy:ticket:' + ticket, JSON.stringify({ deviceId: device.id, createdAt: Date.now() }), { expirationTtl: 1800 });
      const payload = { platform, redirect_url: redirectUrl };
      if (refreshConnection) payload.refresh_connection = true;
      // WhatsApp onboarding is intentionally left unspecified; Postproxy presents its setup choices.
      const result = await postproxyFetch(tenant.scopedKey, endpoint, { method: 'POST', body: payload });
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
      const profileIds = Array.isArray(body.profileIds) ? Array.from(new Set(body.profileIds.map(String).filter(Boolean))) : [];
      const destinations = body.destinations && typeof body.destinations === 'object' && !Array.isArray(body.destinations) ? body.destinations : {};
      const settings = body.settings && typeof body.settings === 'object' && !Array.isArray(body.settings) ? body.settings : {};
      const mediaUrls = Array.isArray(body.mediaUrls) ? body.mediaUrls.map(x => String(x || '').trim()).filter(Boolean) : (String(body.mediaUrl || '').trim() ? [String(body.mediaUrl).trim()] : []);
      const threadLines = Array.isArray(body.thread) ? body.thread.map(x => String(x || '').trim()).filter(Boolean) : [];
      const scheduledAt = String(body.scheduledAt || '').trim();
      const allowedMediaTypes = new Set(['image/jpeg','image/png','image/gif','image/webp','video/mp4','video/quicktime','video/webm','video/x-m4v']);
      const mimeByExtension = {jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',mp4:'video/mp4',mov:'video/quicktime',m4v:'video/x-m4v',webm:'video/webm'};
      const MAX_MEDIA_FILE = 50 * 1024 * 1024;
      const MAX_MEDIA_TOTAL = 70 * 1024 * 1024;
      if (uploadFiles.length > 35) return errorResponse('You can attach up to 35 media files in one post.', 400);
      let uploadedBytes = 0;
      try { uploadFiles = uploadFiles.map(file => {
        let mime = String(file.type || '').toLowerCase();
        if (!allowedMediaTypes.has(mime)) {
          const extension = String(file.name || '').toLowerCase().split('.').pop();
          mime = mimeByExtension[extension] || mime;
        }
        if (!allowedMediaTypes.has(mime)) throw new Error('Unsupported media type for ' + String(file.name || 'selected file') + '.');
        if (Number(file.size) > MAX_MEDIA_FILE) throw new Error(String(file.name || 'A selected file') + ' exceeds the 50 MB per-file limit.');
        uploadedBytes += Number(file.size) || 0;
        return file.type === mime ? file : new File([file], String(file.name || 'upload'), { type: mime, lastModified: file.lastModified || Date.now() });
      }); } catch (mediaValidationError) { return errorResponse(String(mediaValidationError.message || mediaValidationError), 400); }
      if (uploadedBytes > MAX_MEDIA_TOTAL) return errorResponse('Selected local media exceeds the 70 MB total upload limit.', 413);
      const mediaCount = mediaUrls.length + uploadFiles.length;
      const mediaKinds = mediaUrls.map(raw => { try { const path = new URL(raw).pathname.toLowerCase(); if (/\.(mp4|mov|avi|m4v|webm)$/.test(path)) return 'video'; if (/\.(jpe?g|png|gif|webp)$/.test(path)) return 'image'; if (/\.(pdf|docx?|pptx?)$/.test(path)) return 'document'; return 'unknown'; } catch { return 'unknown'; } }).concat(uploadFiles.map(file => String(file.type || '').toLowerCase().indexOf('video/') === 0 ? 'video' : 'image'));
      if (!profileIds.length) return errorResponse('Select at least one connected social account.', 400);
      if (!text && !mediaCount && !(settings[profileIds[0]] && settings[profileIds[0]].format === 'photo')) return errorResponse('Add post text or media first.', 400);
      if (mediaCount > 35) return errorResponse('You can attach up to 35 media items in one post.', 400);
      for (const mediaUrl of mediaUrls) {
        let u; try { u = new URL(mediaUrl); } catch { return errorResponse('One or more media links are not valid URLs.', 400); }
        if (u.protocol !== 'https:' || !u.hostname || ['localhost','127.0.0.1'].includes(u.hostname)) return errorResponse('Media links must be public HTTPS URLs.', 400);
      }
      const profiles = await postproxyProfiles(tenant);
      const allowed = new Map(profiles.map(p => [String(p.id), p]));
      if (profileIds.some(id => !allowed.has(id))) return errorResponse('One or more selected accounts are not connected to this customer.', 403);
      const selectedProfiles = profileIds.map(id => allowed.get(id));
      const platformIds = selectedProfiles.map(p => String(p.platform || '').toLowerCase());
      if (platformIds.some(p => p === 'whatsapp')) return errorResponse('WhatsApp Business is messaging-only and cannot publish posts.', 400);
      if (platformIds.some(p => !POSTPROXY_PLATFORMS.has(p))) return errorResponse('One or more selected accounts are not supported for publishing.', 400);
      if (new Set(platformIds).size !== platformIds.length) return errorResponse('Only one connected profile per platform can be targeted in a single Postproxy post. Select one account for each platform.', 400);

      const limits = { facebook:63206, instagram:2200, tiktok:2200, linkedin:3000, youtube:5000, twitter:280, threads:500, pinterest:500, bluesky:300, telegram:4096, google_business:1500 };
      for (const profile of selectedProfiles) {
        const platform = String(profile.platform || '').toLowerCase();
        const opts = settings[profile.id] && typeof settings[profile.id] === 'object' ? settings[profile.id] : {};
        const format = String(opts.format || (platform === 'tiktok' ? 'video' : platform === 'google_business' ? 'standard' : platform === 'pinterest' ? 'pin' : 'post'));
        const len = Array.from(text).length;
        if (text && limits[platform] && len > ((platform === 'facebook' && format === 'reel') ? 2200 : limits[platform])) return errorResponse('Your ' + platform + ' text exceeds the documented character limit (' + limits[platform] + ').', 400);
        const maxMedia = { facebook:10, instagram:10, tiktok:format === 'image' ? 35 : 1, linkedin:20, youtube:1, twitter:4, threads:20, pinterest:1, bluesky:4, telegram:10, google_business:1 }[platform];
        if (mediaCount > maxMedia) return errorResponse('Too many media items for ' + platform + '. Maximum for this format: ' + maxMedia + '.', 400);
        if (['instagram','tiktok','youtube','pinterest'].includes(platform) && !mediaCount) return errorResponse(platform + ' requires media. Add public media URLs before publishing.', 400);
        if (platform === 'facebook' && ['reel','story'].includes(format) && !mediaCount) return errorResponse('Facebook Reels and Stories require media.', 400);
        if (platform === 'google_business' && format === 'photo' && !mediaCount) return errorResponse('Google Business gallery photos require one image URL.', 400);
        if (platform === 'youtube' && mediaCount !== 1) return errorResponse('YouTube requires exactly one video URL.', 400);
        if (platform === 'youtube' && mediaKinds[0] === 'image') return errorResponse('YouTube requires a video URL, not an image URL.', 400);
        if (platform === 'facebook' && format === 'reel' && mediaKinds[0] === 'image') return errorResponse('Facebook Reels require a video URL.', 400);
        if (platform === 'facebook' && format === 'story' && mediaKinds[0] === 'document') return errorResponse('Facebook Stories support image or video media, not documents.', 400);
        if (platform === 'facebook' && format === 'post' && mediaKinds.includes('image') && mediaKinds.includes('video')) return errorResponse('Facebook feed posts cannot mix images and video in the same post.', 400);
        if (platform === 'instagram' && format === 'reel' && mediaKinds[0] === 'image') return errorResponse('Instagram Reels require a video URL.', 400);
        if (platform === 'bluesky' && mediaKinds.includes('image') && mediaKinds.includes('video')) return errorResponse('Bluesky cannot mix images and video in the same post.', 400);
        if (platform === 'tiktok' && format === 'video' && mediaKinds[0] === 'image') return errorResponse('TikTok video mode requires a video URL.', 400);
        if (platform === 'tiktok' && format === 'image' && mediaKinds.some(k => k === 'video' || k === 'document')) return errorResponse('TikTok photo mode accepts image URLs only.', 400);
        if (platform === 'google_business' && mediaKinds.some(k => k === 'video' || k === 'document')) return errorResponse('Google Business local posts accept image media only; video is not supported.', 400);
        if (platform === 'youtube' && !String(opts.title || '').trim()) return errorResponse('YouTube requires a video title.', 400);
        if (platform === 'pinterest' && mediaCount !== 1) return errorResponse('Pinterest Pins require exactly one media item.', 400);
        if (platform === 'instagram' && ['reel','story'].includes(format) && mediaCount !== 1) return errorResponse('Instagram Reels and Stories require exactly one media item.', 400);
        if (platform === 'facebook' && ['reel','story'].includes(format) && mediaCount !== 1) return errorResponse('Facebook Reels and Stories require exactly one media item.', 400);
        if (platform === 'tiktok' && format === 'video' && mediaCount !== 1) return errorResponse('TikTok video posts require exactly one video URL.', 400);
        if (platform === 'tiktok' && format === 'image' && (!mediaCount || mediaCount > 35)) return errorResponse('TikTok photo posts require 1–35 image URLs.', 400);
        if (platform === 'twitter' && format === 'post' && mediaCount > 4) return errorResponse('X posts support up to four images or one video.', 400);
        if (platform === 'google_business' && format === 'photo' && (profileIds.length !== 1 || text || mediaCount !== 1)) return errorResponse('Google Business gallery photos must be published alone with exactly one image URL and no post text.', 400);
        if (platform === 'twitter' && format === 'poll' && mediaCount) return errorResponse('X polls cannot include media.', 400);
        if (platform === 'linkedin' && format === 'poll' && mediaCount) return errorResponse('LinkedIn polls cannot include media.', 400);
        if (['facebook','instagram'].includes(platform) && format === 'story' && text) return errorResponse(platform + ' Stories do not support text captions. Clear the post text and publish the media only.', 400);
        if (platform === 'facebook' && opts.link && (format !== 'post' || mediaCount)) return errorResponse('Facebook native link posts are feed-post only and cannot be combined with media.', 400);
        if (platform === 'facebook' && opts.countries && format !== 'post') return errorResponse('Facebook country targeting applies to feed posts only.', 400);
        if (platform === 'facebook' && opts.location_id && format === 'story') return errorResponse('Facebook Stories do not support location tags.', 400);
        if (platform === 'instagram' && opts.location_id && format === 'story') return errorResponse('Instagram Stories do not support location tags.', 400);
        if (platform === 'instagram' && format === 'story' && opts.alt_text) return errorResponse('Instagram Story posts do not support feed-image alt text.', 400);
        if (platform === 'google_business' && format === 'photo' && (!mediaCount || mediaCount !== 1)) return errorResponse('Google Business gallery Photo requires exactly one image URL.', 400);
      }
      const hasPoll = selectedProfiles.some(p => { const s=settings[p.id]||{}; return ['twitter','linkedin'].includes(String(p.platform||'').toLowerCase()) && String(s.format||'post') === 'poll'; });
      if (hasPoll && threadLines.length) return errorResponse('Polls cannot be combined with thread replies.', 400);
      if (threadLines.length && selectedProfiles.some(p => !['twitter','threads','bluesky'].includes(String(p.platform||'').toLowerCase()))) return errorResponse('Postproxy post chains are supported only for X, Threads and Bluesky. Remove other platforms or clear thread replies.', 400);
      if (threadLines.length > 20) return errorResponse('A thread can contain at most 20 reply posts.', 400);
      const threadLimit = Math.min(...selectedProfiles.map(p => ({twitter:280,threads:500,bluesky:300}[String(p.platform||'').toLowerCase()] || 500)));
      for (const line of threadLines) { if (Array.from(line).length > threadLimit) return errorResponse('Each thread reply exceeds the selected platform character limit (' + threadLimit + ').', 400); }
      for (const line of threadLines) { const max = selectedProfiles.some(p => String(p.platform || '').toLowerCase() === 'twitter') ? 280 : 500; if (Array.from(line).length > max) return errorResponse('Each thread reply exceeds the supported character limit (' + max + ').', 400); }

      const platformOptions = {};
      const allow = {
        facebook: ['format','title','first_comment','made_with_ai','alt_text','link','countries','location_id','collaborators'],
        instagram: ['format','first_comment','disable_comment','made_with_ai','alt_text','location_id','share_to_feed','cover_url','audio_name','audio_id','audio_volume','video_volume','strip_audio'],
        tiktok: ['format','privacy_status','made_with_ai','disable_comment','disable_duet','disable_stitch','upload_as_draft','title','photo_cover_index','auto_add_music','audio_id','audio_volume','brand_content_toggle','brand_organic_toggle','cover_url','thumb_offset'],
        youtube: ['title','privacy_status','made_for_kids','contains_synthetic_media','tags','playlist_id','category_id'],
        linkedin: ['format','poll_question','poll_options','poll_duration_days','alt_text','document_title','countries'],
        twitter: ['format','poll_options','poll_duration_minutes','alt_text'],
        threads: ['topic_tag','alt_text'],
        pinterest: ['title','destination_link','alt_text','cover_url','thumb_offset'],
        telegram: ['parse_mode','disable_link_preview','disable_notification'],
        bluesky: ['alt_text'],
        google_business: ['format','event_title','event_start_date','event_end_date','event_start_time','event_end_time','offer_coupon_code','offer_redeem_url','offer_terms','cta_action_type','cta_url','language_code']
      };
      const placementParam = { facebook:'page_id', linkedin:'organization_id', pinterest:'board_id', telegram:'chat_id', google_business:'location_id' };
      for (const profile of selectedProfiles) {
        const profileId = String(profile.id), platform = String(profile.platform || '').toLowerCase();
        const src = settings[profileId] && typeof settings[profileId] === 'object' ? settings[profileId] : {};
        const out = {};
        for (const key of (allow[platform] || [])) {
          let value = src[key];
          if (value === undefined || value === null || value === '') continue;
          if (['made_with_ai','disable_comment','made_for_kids','contains_synthetic_media','disable_duet','disable_stitch','upload_as_draft','disable_link_preview','disable_notification','share_to_feed','strip_audio','auto_add_music','brand_content_toggle','brand_organic_toggle'].includes(key)) value = value === true || value === 'true';
          if (['poll_options','tags','countries','collaborators'].includes(key)) value = Array.isArray(value) ? value : String(value).split(key === 'poll_options' ? /\r?\n/ : ',').map(x => String(x).trim()).filter(Boolean);
          if (['poll_duration_days','poll_duration_minutes','photo_cover_index','audio_volume','video_volume'].includes(key)) value = Number(value);
          if (key === 'thumb_offset' && platform === 'pinterest') value = Number(value);
          if (key === 'thumb_offset' && platform === 'tiktok') value = String(value);
          out[key] = value;
        }
        const format = String(out.format || (platform === 'tiktok' ? 'video' : platform === 'google_business' ? 'standard' : platform === 'pinterest' ? 'pin' : 'post'));
        if (placementParam[platform]) {
          const destination = String(destinations[profileId] || '').trim();
          const placements = await postproxyProfilePlacements(tenant, profileId);
          if (platform === 'linkedin' && destination === '__personal__') {
            if (!placements.some(p => p && p.id === null)) return errorResponse('Your LinkedIn profile does not expose a personal-profile placement. Refresh destinations and choose an organization.', 409);
            if (destination && destination !== '__personal__') out.organization_id = destination;
          } else {
            if (!destination) return errorResponse('Choose a ' + ({facebook:'Facebook Page',linkedin:'LinkedIn organization',pinterest:'Pinterest board',telegram:'Telegram channel',google_business:'Google Business location'}[platform]) + ' before publishing.', 400);
            if (!placements.some(p => String(p && p.id !== null ? p.id : '') === destination)) return errorResponse('The selected destination is no longer available for ' + platform + '. Refresh the destination list and select it again.', 409);
            out[placementParam[platform]] = destination;
          }
        }
        if (platform === 'twitter' && format === 'poll') {
          if (!Array.isArray(out.poll_options) || out.poll_options.length < 2 || out.poll_options.length > 4 || out.poll_options.some(x => Array.from(x).length > 25)) return errorResponse('X polls need 2–4 options, each no longer than 25 characters.', 400);
          if (!Number.isInteger(out.poll_duration_minutes) || out.poll_duration_minutes < 5 || out.poll_duration_minutes > 10080) return errorResponse('Choose an X poll duration from 5 minutes to 7 days.', 400);
          if (Array.from(text).length > 280) return errorResponse('X poll question must be 280 characters or fewer.', 400);
        }
        if (platform === 'linkedin' && format === 'poll') {
          if (!out.poll_question || Array.from(out.poll_question).length < 1 || Array.from(out.poll_question).length > 140) return errorResponse('LinkedIn poll questions must be 1–140 characters.', 400);
          if (!Array.isArray(out.poll_options) || out.poll_options.length < 2 || out.poll_options.length > 4 || out.poll_options.some(x => Array.from(x).length > 30)) return errorResponse('LinkedIn polls need 2–4 options, each no longer than 30 characters.', 400);
          if (![1,3,7,14].includes(out.poll_duration_days)) return errorResponse('LinkedIn poll duration must be 1, 3, 7 or 14 days.', 400);
        }
        if (platform === 'youtube' && out.title && Array.from(out.title).length > 100) return errorResponse('YouTube titles must be 100 characters or fewer.', 400);
        if (platform === 'pinterest' && out.title && Array.from(out.title).length > 100) return errorResponse('Pinterest titles must be 100 characters or fewer.', 400);
        if (platform === 'facebook') {
          if (out.link) { let u; try { u = new URL(out.link); } catch { return errorResponse('Facebook link preview must be a valid HTTP or HTTPS URL.', 400); } if (!['http:','https:'].includes(u.protocol)) return errorResponse('Facebook link preview must use HTTP or HTTPS.', 400); }
          if (out.countries && (!Array.isArray(out.countries) || out.countries.length > 25 || out.countries.some(c => !/^[A-Za-z]{2}$/.test(c)))) return errorResponse('Facebook country targeting requires ISO 3166-1 alpha-2 codes (maximum 25).', 400);
          if (out.collaborators && (format !== 'reel' || out.collaborators.length > 10 || out.collaborators.some(x => !/^\d+$/.test(x)))) return errorResponse('Facebook Reel collaborators must be up to 10 numeric Page IDs.', 400);
          if (out.location_id && !/^\d+$/.test(String(out.location_id))) return errorResponse('Facebook location_id must be a numeric Facebook Page ID.', 400);
          if (format !== 'reel') delete out.title;
          if (format !== 'reel') delete out.collaborators;
          if (format === 'story') { delete out.location_id; delete out.first_comment; delete out.made_with_ai; delete out.alt_text; }
        }
        if (platform === 'instagram') {
          if (out.location_id && !/^\d+$/.test(String(out.location_id))) return errorResponse('Instagram location_id must be a numeric Facebook Page ID with an address.', 400);
          if (format !== 'post') delete out.alt_text;
          if (format === 'story') { delete out.location_id; delete out.first_comment; delete out.disable_comment; delete out.cover_url; delete out.audio_name; delete out.audio_id; delete out.audio_volume; delete out.video_volume; delete out.share_to_feed; }
          if (format !== 'reel') { delete out.disable_comment; delete out.cover_url; delete out.audio_name; delete out.audio_id; delete out.audio_volume; delete out.video_volume; delete out.share_to_feed; }
          if (format !== 'reel' && format !== 'story') delete out.strip_audio;
          for (const k of ['audio_volume','video_volume']) if (out[k] !== undefined && (!Number.isInteger(out[k]) || out[k] < 0 || out[k] > 100)) return errorResponse('Instagram audio and video volume must be integers from 0 to 100.', 400);
        }
        if (platform === 'tiktok') {
          if (out.title && (format !== 'image' || Array.from(out.title).length > 90)) return errorResponse('TikTok photo titles are allowed only for image posts and must be 90 characters or fewer.', 400);
          if (out.photo_cover_index !== undefined && (!Number.isInteger(out.photo_cover_index) || out.photo_cover_index < 0 || out.photo_cover_index >= mediaCount)) return errorResponse('TikTok photo cover index must point to an attached photo (zero-based).', 400);
          if (out.audio_volume !== undefined && (!Number.isInteger(out.audio_volume) || out.audio_volume < 0 || out.audio_volume > 100)) return errorResponse('TikTok audio volume must be an integer from 0 to 100.', 400);
          if (out.thumb_offset !== undefined && (!/^\d+$/.test(String(out.thumb_offset)))) return errorResponse('TikTok video thumbnail offset must be a non-negative millisecond value.', 400);
          if (out.cover_url) { let u; try { u = new URL(out.cover_url); } catch { return errorResponse('TikTok cover image URL must be valid.', 400); } if (u.protocol !== 'https:') return errorResponse('TikTok cover image URL must use HTTPS.', 400); }
          if (format === 'video') { delete out.photo_cover_index; delete out.auto_add_music; }
          if (format === 'image') { delete out.disable_duet; delete out.disable_stitch; delete out.cover_url; delete out.thumb_offset; }
          if (out.brand_content_toggle && out.brand_organic_toggle) return errorResponse('Choose either third-party paid partnership or own-brand promotion, not both.', 400);
        }
        if (platform === 'linkedin') {
          if (out.countries && !out.organization_id) return errorResponse('LinkedIn country targeting is available only when publishing to an organization page.', 400);
          if (out.document_title && (Array.from(out.document_title).length > 200 || format === 'poll')) return errorResponse('LinkedIn document title must be 200 characters or fewer and cannot be used on a poll.', 400);
          if (out.countries && (!Array.isArray(out.countries) || out.countries.length > 25 || out.countries.some(c => !/^[A-Za-z]{2}$/.test(c)))) return errorResponse('LinkedIn country targeting requires ISO 3166-1 alpha-2 codes (maximum 25).', 400);
        }
        if (platform === 'pinterest') {
          if (out.destination_link) { let u; try { u = new URL(out.destination_link); } catch { return errorResponse('Pinterest destination link must be a valid URL.', 400); } if (!['http:','https:'].includes(u.protocol)) return errorResponse('Pinterest destination link must use HTTP or HTTPS.', 400); }
          if (out.cover_url) { let u; try { u = new URL(out.cover_url); } catch { return errorResponse('Pinterest video cover URL must be valid.', 400); } if (u.protocol !== 'https:') return errorResponse('Pinterest video cover URL must use HTTPS.', 400); }
          if (out.thumb_offset !== undefined && (!Number.isInteger(out.thumb_offset) || out.thumb_offset < 0)) return errorResponse('Pinterest thumbnail offset must be a non-negative whole number of seconds.', 400);
          if (mediaKinds[0] !== 'video') { delete out.cover_url; delete out.thumb_offset; }
        }
        if (platform === 'google_business') {
          if (format === 'event' || format === 'offer') {
            if (!out.event_start_date || !out.event_end_date) return errorResponse('Google Business events and offers require start and end dates.', 400);
            if (out.event_end_date < out.event_start_date) return errorResponse('Google Business end date cannot be before the start date.', 400);
            if (format === 'event' && !out.event_title) return errorResponse('Google Business events require an event title.', 400);
          }
          if (out.cta_action_type && out.cta_action_type !== 'CALL' && !out.cta_url) return errorResponse('Add a URL for the selected Google Business call to action.', 400);
          if (format === 'photo') {
            if (mediaCount !== 1) return errorResponse('Google Business gallery photos require exactly one image URL.', 400);
            for (const key of ['event_title','event_start_date','event_end_date','event_start_time','event_end_time','offer_coupon_code','offer_redeem_url','offer_terms','cta_action_type','cta_url','language_code']) delete out[key];
          }
        }
        delete out.format;
        if (format !== 'post' || ['facebook','instagram','tiktok','linkedin','twitter','google_business'].includes(platform)) out.format = format;
        if (platform === 'tiktok') {
          if (src.allow_comment !== undefined) out.disable_comment = !(src.allow_comment === true || src.allow_comment === 'true');
          if (src.allow_duet !== undefined) out.disable_duet = !(src.allow_duet === true || src.allow_duet === 'true');
          if (src.allow_stitch !== undefined) out.disable_stitch = !(src.allow_stitch === true || src.allow_stitch === 'true');
        }
        if (Object.keys(out).length) platformOptions[platform] = out;
      }
      const post = {};
      if (text) post.body = text;
      if (scheduledAt) {
        const d = new Date(scheduledAt);
        if (isNaN(d.getTime()) || d.getTime() <= Date.now()) return errorResponse('Choose a valid future scheduling time.', 400);
        post.scheduled_at = d.toISOString();
      }
      let result;
      if (uploadFiles.length) {
        // Postproxy accepts multipart media[] uploads. Preserve typed platform options as JSON.
        const form = new FormData();
        if (text) form.append('post[body]', text);
        if (scheduledAt) form.append('post[scheduled_at]', post.scheduled_at);
        profileIds.forEach(id => form.append('profiles[]', id));
        form.append('profile_group_id', tenant.groupId);
        mediaUrls.forEach(mediaUrl => form.append('media[]', mediaUrl));
        uploadFiles.forEach((file, index) => form.append('media[]', file, String(file.name || ('media-' + index))));
        const appendNestedFormValue = (target, key, value) => {
          if (value === undefined || value === null) return;
          if (Array.isArray(value)) { value.forEach((item, index) => appendNestedFormValue(target, key + '[' + index + ']', item)); return; }
          if (typeof value === 'object') { Object.entries(value).forEach(([childKey, childValue]) => appendNestedFormValue(target, key + '[' + childKey + ']', childValue)); return; }
          target.append(key, typeof value === 'boolean' ? String(value) : String(value));
        };
        if (Object.keys(platformOptions).length) appendNestedFormValue(form, 'platforms', platformOptions);
        if (threadLines.length) threadLines.forEach((line, index) => form.append('thread[' + index + '][body]', line));
        result = await postproxyFetch(tenant.scopedKey, '/api/posts', { method: 'POST', body: form });
      } else {
        const payload = { post, profiles: profileIds, profile_group_id: tenant.groupId };
        if (mediaCount) payload.media = mediaUrls;
        if (Object.keys(platformOptions).length) payload.platforms = platformOptions;
        if (threadLines.length) payload.thread = threadLines.map(body => ({ body }));
        result = await postproxyFetch(tenant.scopedKey, '/api/posts', { method: 'POST', body: payload });
      }
      return jsonResponse({ success: true, post: result });
    }

    if (path === '/social/postproxy/posts' && request.method === 'GET') {
      const postId = String(url.searchParams.get('post_id') || '').trim();
      if (!postId) return errorResponse('Choose a Postproxy post ID.', 400);
      const result = await postproxyFetch(tenant.scopedKey, '/api/posts/' + encodeURIComponent(postId));
      return jsonResponse({ success: true, post: result.data || result });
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

    if (path === '/social/postproxy/profile-comments' && request.method === 'GET') {
      const profileId = String(url.searchParams.get('profile_id') || ''), placementId = String(url.searchParams.get('placement_id') || '');
      if (!profileId) return errorResponse('Choose a Facebook Page or Google Business Profile.', 400);
      const profiles = await postproxyProfiles(tenant);
      const profile = profiles.find(p => String(p.id) === profileId);
      if (!profile) return errorResponse('That profile does not belong to this customer.', 404);
      const platform = String(profile.platform || '').toLowerCase();
      if (!['facebook','google_business'].includes(platform)) return errorResponse('Profile reviews are available only for Facebook Pages and Google Business Profiles.', 400);
      let endpoint = '/api/profiles/' + encodeURIComponent(profileId) + '/comments?per_page=50&page=1';
      if (placementId) {
        const placements = await postproxyProfilePlacements(tenant, profileId);
        if (!placements.some(p => String(p && p.id) === placementId)) return errorResponse('The selected Page or location is not available for this profile.', 409);
        endpoint += '&placement_id=' + encodeURIComponent(placementId);
      }
      const result = await postproxyFetch(tenant.scopedKey, endpoint);
      return jsonResponse({ success: true, comments: Array.isArray(result.data) ? result.data : [] });
    }

    if (path === '/social/postproxy/profile-comments/reply' && request.method === 'POST') {
      const profileId = String(body.profileId || ''), commentId = String(body.commentId || ''), text = String(body.text || '').trim();
      if (!profileId || !commentId || !text) return errorResponse('Profile, review and reply text are required.', 400);
      const profiles = await postproxyProfiles(tenant);
      const profile = profiles.find(p => String(p.id) === profileId);
      if (!profile) return errorResponse('That profile does not belong to this customer.', 404);
      if (!['facebook','google_business'].includes(String(profile.platform || '').toLowerCase())) return errorResponse('Profile review replies are not supported for this platform.', 400);
      const result = await postproxyFetch(tenant.scopedKey, '/api/profiles/' + encodeURIComponent(profileId) + '/comments', { method: 'POST', body: { body: text, parent_id: commentId } });
      return jsonResponse({ success: true, reply: result });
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

    if (path === '/social/postproxy/templates' && request.method === 'GET') {
      const profileId = String(url.searchParams.get('profile_id') || '');
      if (!profileId) return errorResponse('Choose a WhatsApp Business account.', 400);
      const profiles = await postproxyProfiles(tenant);
      const profile = profiles.find(p => String(p.id) === profileId);
      if (!profile) return errorResponse('That profile does not belong to this customer.', 404);
      if (String(profile.platform || '').toLowerCase() !== 'whatsapp') return errorResponse('Message templates are available only for WhatsApp Business profiles.', 400);
      const result = await postproxyFetch(tenant.scopedKey, '/api/profiles/' + encodeURIComponent(profileId) + '/templates?status=approved');
      const rows = Array.isArray(result.data) ? result.data : [];
      return jsonResponse({ success: true, templates: rows.filter(t => String(t.status || '').toUpperCase() === 'APPROVED').map(t => ({
        id: t.id || null, name: String(t.name || ''), language: String(t.language || 'en_US'),
        status: String(t.status || ''), variable_count: Number(t.variable_count || 0)
      })).filter(t => t.name) });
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
      const chatId = String(body.chatId || '').trim();
      if (!chatId) return errorResponse('Choose a conversation first.', 400);
      let messagePayload;
      if (body.template && typeof body.template === 'object') {
        const name = String(body.template.name || '').trim();
        const language = String(body.template.language || 'en_US').trim();
        const variables = Array.isArray(body.template.variables) ? body.template.variables.map(v => String(v)) : [];
        const profileId = String(body.profileId || '').trim();
        if (!name || !language || !profileId) return errorResponse('Choose an approved WhatsApp template and connected WhatsApp profile.', 400);
        const profiles = await postproxyProfiles(tenant);
        const profile = profiles.find(p => String(p.id) === profileId);
        if (!profile || String(profile.platform || '').toLowerCase() !== 'whatsapp') return errorResponse('The selected template does not belong to a connected WhatsApp Business profile.', 403);
        const templateResult = await postproxyFetch(tenant.scopedKey, '/api/profiles/' + encodeURIComponent(profileId) + '/templates/' + encodeURIComponent(name) + '?language=' + encodeURIComponent(language));
        const template = templateResult.data || templateResult.template || templateResult;
        if (String(template.status || '').toUpperCase() !== 'APPROVED') return errorResponse('This WhatsApp template is not approved and cannot be sent.', 409);
        const expected = Number(template.variable_count || 0);
        if (variables.length !== expected) return errorResponse('This WhatsApp template requires exactly ' + expected + ' variable value(s).', 400);
        if (variables.length > 100 || variables.some(v => v.length > 1024)) return errorResponse('WhatsApp template variables exceed the supported size.', 400);
        messagePayload = { template: { name, language, variables } };
      } else {
        const text = String(body.text || '').trim();
        if (!text) return errorResponse('Conversation and message text are required.', 400);
        messagePayload = { body: text };
      }
      const result = await postproxyFetch(tenant.scopedKey, '/api/chats/' + encodeURIComponent(chatId) + '/messages', { method: 'POST', body: messagePayload });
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

const SOCIAL_AUTH_SESSION_TTL = 60 * 60 * 24 * 30;
// Cloudflare Workers Web Crypto rejects PBKDF2 iteration counts above 100,000.
// Keep registration and verification on the same supported work factor.
const SOCIAL_PASSWORD_ITERATIONS = 100000;

function socialUserPublic(user) {
  return { id: String(user.id), email: String(user.email), displayName: String(user.displayName || '') };
}

async function socialPasswordHash(password, salt, iterations = SOCIAL_PASSWORD_ITERATIONS) {
  const count = Number(iterations);
  if (!Number.isInteger(count) || count < 100000 || count > SOCIAL_PASSWORD_ITERATIONS) {
    throw new Error('PBKDF2 iteration count must be exactly 100000 in this Worker.');
  }
  const material = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(String(password)), 'PBKDF2', false, ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    salt: new TextEncoder().encode(String(salt)),
    iterations: count,
    hash: 'SHA-256',
  }, material, 256);
  return Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function socialConstantTimeEqual(a, b) {
  const left = String(a || ''), right = String(b || '');
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

function socialBearerToken(request) {
  const header = String(request.headers.get('Authorization') || '');
  const match = header.match(/^Bearer\s+([A-Za-z0-9_-]{40,120})$/i);
  return match ? match[1] : '';
}

async function createSocialSession(env, user) {
  const token = socialRandom(64);
  const tokenHash = await socialSha256(token);
  const now = Date.now();
  const expiresAt = now + SOCIAL_AUTH_SESSION_TTL * 1000;
  await env.SOCIAL_KV.put('social:session:' + tokenHash, JSON.stringify({
    userId: user.id,
    createdAt: now,
    expiresAt,
  }), { expirationTtl: SOCIAL_AUTH_SESSION_TTL });
  return { sessionToken: token, expiresAt: new Date(expiresAt).toISOString() };
}

async function resolveSocialSession(request, env) {
  const token = socialBearerToken(request);
  if (!token) return null;
  const tokenHash = await socialSha256(token);
  const sessionKey = 'social:session:' + tokenHash;
  const session = await env.SOCIAL_KV.get(sessionKey, 'json');
  if (!session || !session.userId || Number(session.expiresAt || 0) <= Date.now()) {
    if (session) await env.SOCIAL_KV.delete(sessionKey);
    return null;
  }
  const user = await env.SOCIAL_KV.get('social:user:' + session.userId, 'json');
  if (!user || user.status === 'disabled') return null;
  return { user, sessionKey, tokenHash };
}

async function requireSocialUser(request, env) {
  const resolved = await resolveSocialSession(request, env);
  if (!resolved) return errorResponse('Please sign in to your Social Manager account, then retry.', 401);
  const installationId = String(request.headers.get('X-SM-Device') || '');
  return {
    id: String(resolved.user.id),
    userId: String(resolved.user.id),
    email: String(resolved.user.email || ''),
    displayName: String(resolved.user.displayName || ''),
    installationId: SOCIAL_DEVICE_RE.test(installationId) ? installationId : null,
  };
}

async function migrateLegacyInstallationData(env, request, user) {
  const installationId = String(request.headers.get('X-SM-Device') || '');
  const installationKey = String(request.headers.get('X-SM-Device-Key') || '');
  if (!SOCIAL_DEVICE_RE.test(installationId) || installationKey.length < 32 || installationKey.length > 256) return;

  try {
    const installation = await env.SOCIAL_KV.get('device:' + installationId, 'json');
    if (!installation || !installation.keyHash || !socialConstantTimeEqual(await socialSha256(installationKey), installation.keyHash)) return;

    // Move previously connected direct-OAuth profiles to the authenticated
    // customer account. These values are already encrypted; copy them as-is.
    for (const platform of ['instagram','facebook','messenger','tiktok','whatsapp','youtube','linkedin','x']) {
      const oldConnectionKey = 'connection:' + installationId + ':' + platform;
      const newConnectionKey = 'connection:' + user.id + ':' + platform;
      if (!(await env.SOCIAL_KV.get(newConnectionKey))) {
        const oldConnection = await env.SOCIAL_KV.get(oldConnectionKey);
        if (oldConnection !== null) await env.SOCIAL_KV.put(newConnectionKey, oldConnection);
      }
    }

    const legacyTenantKey = 'postproxy:tenant:' + installationId;
    const currentTenantKey = 'postproxy:tenant:' + user.id;
    const currentTenant = await env.SOCIAL_KV.get(currentTenantKey, 'json');
    if (!currentTenant) {
      const legacySaved = await env.SOCIAL_KV.get(legacyTenantKey, 'json');
      if (legacySaved) {
        let tenant = legacySaved;
        if (legacySaved && legacySaved.iv && legacySaved.data) tenant = await socialDecrypt(env, legacySaved);
        if (tenant && tenant.groupId) await savePostproxyTenant(env, { id: user.id }, tenant);
      }
    }

    // Preserve the old installation's automation preferences when the new
    // account workspace has not saved its own configuration yet.
    const oldConfigKey = 'automation:config:' + installationId;
    const newConfigKey = 'automation:config:' + user.id;
    const newConfigExists = await env.SOCIAL_KV.get(newConfigKey);
    const oldConfig = await env.SOCIAL_KV.get(oldConfigKey, 'json');
    if (!newConfigExists && oldConfig) {
      await env.SOCIAL_KV.put(newConfigKey, JSON.stringify(oldConfig));
      for (const profileId of Object.keys(oldConfig.profiles || {})) {
        const oldMediaKey = automationMediaKey(installationId, profileId);
        const newMediaKey = automationMediaKey(user.id, profileId);
        const alreadyMigrated = await env.SOCIAL_KV.get(newMediaKey);
        const oldItems = await env.SOCIAL_KV.get(oldMediaKey, 'json') || [];
        if (!alreadyMigrated && oldItems.length) {
          let canCopy = true;
          if (env.SOCIAL_MEDIA && typeof env.SOCIAL_MEDIA.get === 'function' && typeof env.SOCIAL_MEDIA.put === 'function') {
            for (const item of oldItems) {
              if (!item || !item.id) continue;
              const oldObjectKey = automationMediaObjectKey(installationId, profileId, item.id);
              const newObjectKey = automationMediaObjectKey(user.id, profileId, item.id);
              const object = await env.SOCIAL_MEDIA.get(oldObjectKey);
              if (!object) { canCopy = false; break; }
              await env.SOCIAL_MEDIA.put(newObjectKey, object.body, {
                httpMetadata: object.httpMetadata,
                customMetadata: { deviceId: user.id, profileId, mediaId: item.id, migratedFrom: installationId },
              });
            }
          } else {
            canCopy = false;
          }
          if (canCopy) await env.SOCIAL_KV.put(newMediaKey, JSON.stringify(oldItems));
        }
        for (const suffix of ['history:', 'last-post:', 'last-attempt:', 'last-inbox-check:']) {
          const oldKey = 'automation:' + suffix + installationId + ':' + profileId;
          const newKey = 'automation:' + suffix + user.id + ':' + profileId;
          const existing = await env.SOCIAL_KV.get(newKey);
          const oldValue = await env.SOCIAL_KV.get(oldKey);
          if (!existing && oldValue !== null) await env.SOCIAL_KV.put(newKey, oldValue);
        }
      }
    }
    const oldNotificationsKey = 'automation:notifications:' + installationId;
    const newNotificationsKey = 'automation:notifications:' + user.id;
    if (!(await env.SOCIAL_KV.get(newNotificationsKey))) {
      const notices = await env.SOCIAL_KV.get(oldNotificationsKey);
      if (notices !== null) await env.SOCIAL_KV.put(newNotificationsKey, notices);
    }
  } catch (error) {
    // Login must remain available even if legacy data needs manual repair.
    console.error('[Social account legacy migration]', String(error && error.message || error).slice(0, 220));
  }
}

async function handleSocialAuthRoutes(request, env, url) {
  const path = url.pathname;
  if (path === '/social/auth/register' && request.method === 'POST') {
    let stage = 'reading account details';
    try {
      if (!env.SOCIAL_KV || typeof env.SOCIAL_KV.get !== 'function' || typeof env.SOCIAL_KV.put !== 'function') {
        return errorResponse('Account storage is unavailable. Check the SOCIAL_KV binding on the Worker.', 503);
      }
      let body;
      try { body = await request.json(); }
      catch { return errorResponse('Enter valid account details.', 400); }

      stage = 'validating account details';
      const displayName = String(body.displayName || body.name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (displayName.length < 2) return errorResponse('Enter your name (at least 2 characters).', 400);
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return errorResponse('Enter a valid email address.', 400);
      if (password.length < 10 || password.length > 128) return errorResponse('Use a password between 10 and 128 characters.', 400);

      stage = 'checking whether the email is already registered';
      const emailHash = await socialSha256(email);
      const emailKey = 'social:user-email:' + emailHash;
      const existingId = await env.SOCIAL_KV.get(emailKey);
      if (existingId) return errorResponse('An account already exists for this email. Sign in instead.', 409);

      stage = 'creating the secure password hash';
      const userId = 'usr_' + socialRandom(32);
      const salt = socialRandom(32);
      const passwordHash = await socialPasswordHash(password, salt);
      const user = {
        id: userId,
        email,
        displayName,
        passwordSalt: salt,
        passwordHash,
        passwordIterations: SOCIAL_PASSWORD_ITERATIONS,
        status: 'active',
        createdAt: new Date().toISOString(),
      };

      stage = 'saving the customer account';
      await env.SOCIAL_KV.put('social:user:' + userId, JSON.stringify(user));
      await env.SOCIAL_KV.put(emailKey, userId);

      // Legacy migration is deliberately non-blocking: an old device record
      // must never prevent a new customer from creating an account.
      stage = 'migrating existing device data';
      await migrateLegacyInstallationData(env, request, user);

      stage = 'creating the sign-in session';
      let session;
      try {
        session = await createSocialSession(env, user);
      } catch (sessionError) {
        console.error('[Social account registration] Account saved but session creation failed:', String(sessionError?.message || sessionError).slice(0, 240));
        return errorResponse('Your account was created, but the sign-in session could not be saved. Please switch to Sign in and use the same email and password.', 503);
      }
      return jsonResponse({ success: true, user: socialUserPublic(user), ...session }, 201);
    } catch (error) {
      const detail = String(error && error.message || error || 'Unknown error')
        .replace(/(Bearer\s+)[A-Za-z0-9._~-]+/gi, '$1[redacted]')
        .replace(/(api[_-]?key|secret|password)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
        .slice(0, 220);
      console.error('[Social account registration] Failed while ' + stage + ': ' + detail);
      return errorResponse('Account creation failed while ' + stage + '. ' + detail, 500);
    }
  }

  if (path === '/social/auth/login' && request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch { return errorResponse('Enter your email and password.', 400); }
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length > 128) {
      return errorResponse('Email or password is incorrect.', 401);
    }
    const emailHash = await socialSha256(email);
    const userId = await env.SOCIAL_KV.get('social:user-email:' + emailHash);
    const user = userId ? await env.SOCIAL_KV.get('social:user:' + userId, 'json') : null;
    if (!user || user.status === 'disabled') return errorResponse('Email or password is incorrect.', 401);
    const iterations = Number(user.passwordIterations || SOCIAL_PASSWORD_ITERATIONS);
    if (!Number.isInteger(iterations) || iterations !== SOCIAL_PASSWORD_ITERATIONS) {
      return errorResponse('This account uses an unsupported password-hash setting. Account recovery is required before signing in.', 409);
    }
    const candidate = await socialPasswordHash(password, user.passwordSalt, iterations);
    if (!socialConstantTimeEqual(candidate, user.passwordHash)) return errorResponse('Email or password is incorrect.', 401);
    await migrateLegacyInstallationData(env, request, user);
    const session = await createSocialSession(env, user);
    return jsonResponse({ success: true, user: socialUserPublic(user), ...session });
  }

  if (path === '/social/auth/session' && request.method === 'GET') {
    const resolved = await resolveSocialSession(request, env);
    if (!resolved) return errorResponse('Your session has expired. Please sign in again.', 401);
    return jsonResponse({ success: true, user: socialUserPublic(resolved.user) });
  }

  if (path === '/social/auth/logout' && request.method === 'POST') {
    const resolved = await resolveSocialSession(request, env);
    if (resolved) await env.SOCIAL_KV.delete(resolved.sessionKey);
    return jsonResponse({ success: true, loggedOut: true });
  }

  return errorResponse('Unknown account endpoint.', 404);
}

async function socialOAuthStart(env, url, device, body) {
  const platform = String(body.platform || '').toLowerCase();
  const redirectUri = `${url.origin}/social/oauth/callback`;
  const state = socialRandom(32);
  const entry = { platform, userId: device.id, redirectUri, createdAt: Date.now() };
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
    await env.SOCIAL_KV.put(`wa_ticket:${ticket}`, JSON.stringify({ userId: device.id, createdAt: Date.now() }), { expirationTtl: 600 });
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
  const userId = String(pending.userId || pending.deviceId || '');
  const user = userId ? await env.SOCIAL_KV.get(`social:user:${userId}`, 'json') : null;
  if (!user || user.status === 'disabled') return socialCallbackPage(false, 'The customer account for this connection could not be verified. Sign in again and reconnect.');

  try {
    const account = await socialExchangeCode(env, pending, code, url.origin);
    account.platform = pending.platform;
    account.connectedAt = new Date().toISOString();
    account.needsReauth = false;
    const encrypted = await socialEncrypt(env, account);
    await env.SOCIAL_KV.put(`connection:${userId}:${pending.platform}`, JSON.stringify(encrypted));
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
  const userId = String(pending.userId || pending.deviceId || '');
  const user = userId ? await env.SOCIAL_KV.get(`social:user:${userId}`, 'json') : null;
  if (!user || user.status === 'disabled') return errorResponse('The customer account for this WhatsApp connection could not be verified. Sign in again and reconnect.', 403);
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
    await env.SOCIAL_KV.put(`connection:${userId}:whatsapp`, JSON.stringify(await socialEncrypt(env, account)));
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

async function socialDecryptWithSecret(secret, encrypted) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(secret)));
  const key = await crypto.subtle.importKey('raw', digest, {name:'AES-GCM'}, false, ['decrypt']);
  const decode = s => Uint8Array.from(atob(String(s).replace(/-/g,'+').replace(/_/g,'/') + '='.repeat((4-String(s).length%4)%4)), c=>c.charCodeAt(0));
  const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(encrypted.iv)}, key, decode(encrypted.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

async function socialDecrypt(env, encrypted) {
  try {
    return await socialDecryptWithSecret(env.SOCIAL_ENCRYPTION_KEY, encrypted);
  } catch (currentError) {
    const previous = String(env.SOCIAL_ENCRYPTION_KEY_PREVIOUS || '');
    if (previous && previous !== String(env.SOCIAL_ENCRYPTION_KEY || '')) {
      try {
        return await socialDecryptWithSecret(previous, encrypted);
      } catch (previousError) {
        throw new Error('Decryption failed with both SOCIAL_ENCRYPTION_KEY and SOCIAL_ENCRYPTION_KEY_PREVIOUS. Restore the exact original encryption secret.');
      }
    }
    throw currentError;
  }
}

function socialCallbackPage(success, message) {
  const color = success ? '#17c58b' : '#ff7c83';
  const safe = String(message || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Social Manager AI</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1220;color:#f6f8fb;font:16px Arial,sans-serif}.card{max-width:430px;margin:24px;padding:28px;border:1px solid #2b405a;border-radius:22px;background:#142238;text-align:center}h2{color:${color}}p{color:#b3c1d1;line-height:1.6}</style></head><body><div class="card"><h2>${success?'Account connected':'Connection not completed'}</h2><p>${safe}</p><p>You can close this page and return to Social Manager AI.</p></div></body></html>`;
  return new Response(html, { status:200, headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'} });
}
