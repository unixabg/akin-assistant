// AKIN search + AI proxy (v5) — complete file, paste over everything and Deploy.
//
// - Searches DuckDuckGo (lite endpoint first; html endpoint as backup)
// - Composes a spoken answer with free Workers AI (?ai=1) using a fallback
//   list of current models, so future model deprecations degrade gracefully
// - ?debug=1 shows endpoint status, block detection, parse markers, and AI errors
//
// SETUP (once):
//   Settings -> Bindings -> Add -> Workers AI, variable name exactly:  AI
//
// ROBOT SETTINGS (Custom URL provider):
//   URL:           https://YOUR-WORKER.workers.dev/?ai=1&q={query}
//   answer field:  answer

const UA = 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const MODELS = [
  '@cf/meta/llama-4-scout-17b-16e-instruct',
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
];

function strip(x) {
  return x
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function looksBlocked(html) {
  return /anomaly|challenge|captcha|unusual traffic|not a robot|confirm this search was made by a human/i.test(html);
}

// Endpoint 1 (preferred): lite.duckduckgo.com — single-quoted attrs, softer bot treatment
async function tryLiteEndpoint(q) {
  const r = await fetch('https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(q), {
    headers: { 'User-Agent': UA, 'Accept': 'text/html', 'Accept-Language': 'en-US,en;q=0.9' }
  });
  const html = await r.text();
  const results = [];
  const links = [...html.matchAll(/<a[^>]*class=['"]?result-link['"]?[^>]*>([\s\S]*?)<\/a>/gi)];
  const snips = [...html.matchAll(/<td[^>]*class=['"]?result-snippet['"]?[^>]*>([\s\S]*?)<\/td>/gi)];
  for (let i = 0; i < Math.min(links.length, 5); i++) {
    results.push({ title: strip(links[i][1]), snippet: snips[i] ? strip(snips[i][1]) : '' });
  }
  return { endpoint: 'lite.duckduckgo.com', status: r.status, html, results };
}

// Endpoint 2 (backup): html.duckduckgo.com — often CAPTCHA-blocked from datacenter IPs
async function tryHtmlEndpoint(q) {
  const r = await fetch('https://html.duckduckgo.com/html/', {
    method: 'POST',
    headers: {
      'User-Agent': UA,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Accept': 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
      'Referer': 'https://html.duckduckgo.com/'
    },
    body: 'q=' + encodeURIComponent(q) + '&b='
  });
  const html = await r.text();
  const results = [];
  const blocks = html.split('result__body').slice(1, 8);
  for (const b of blocks) {
    const t = b.match(/class=['"]?result__a['"]?[^>]*>([\s\S]*?)<\/a>/i);
    const s = b.match(/class=['"]?result__snippet['"]?[^>]*>([\s\S]*?)<\/a>/i);
    if (t) results.push({ title: strip(t[1]), snippet: s ? strip(s[1]) : '' });
    if (results.length >= 5) break;
  }
  return { endpoint: 'html.duckduckgo.com', status: r.status, html, results };
}

export default {
  async fetch(request, env) {
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Content-Type': 'application/json; charset=utf-8'
    };
    const url = new URL(request.url);
    const q = url.searchParams.get('q');
    const useAI = url.searchParams.get('ai') === '1';
    const debug = url.searchParams.get('debug') === '1';
    if (!q) return new Response(JSON.stringify({ error: 'missing ?q=' }), { status: 400, headers });

    // ---- 1. search ----
    let results = [], attempts = [];
    for (const fn of [tryLiteEndpoint, tryHtmlEndpoint]) {
      try {
        const a = await fn(q);
        attempts.push({
          endpoint: a.endpoint,
          status: a.status,
          resultCount: a.results.length,
          blocked: looksBlocked(a.html),
          rawMarkers: {
            'result-link': (a.html.match(/result-link/g) || []).length,
            'result__a': (a.html.match(/result__a/g) || []).length
          },
          htmlPreview: debug ? strip(a.html).slice(0, 400) : undefined
        });
        if (a.results.length) { results = a.results; break; }
      } catch (e) {
        attempts.push({ endpoint: fn.name, error: e.message });
      }
    }

    // ---- 2. snippet answer (also the fallback if AI is off/over quota) ----
    let answer, source;
    if (results.length) {
      answer = results.slice(0, 2).map(x => x.title + '. ' + x.snippet).join(' ').slice(0, 550);
      source = 'DuckDuckGo';
    } else {
      answer = attempts.some(a => a.blocked)
        ? 'The search service is blocking automated requests right now.'
        : 'DuckDuckGo found no results for that.';
      source = 'DuckDuckGo (no results)';
    }

    // ---- 3. free Workers AI composes the spoken answer ----
    if (useAI && env.AI) {
      const context = results.map((r, i) => (i + 1) + '. ' + r.title + ' — ' + r.snippet).join('\n');
      for (const model of MODELS) {
        try {
          const out = await env.AI.run(model, {
            messages: [
              { role: 'system', content: 'You are AKIN, a friendly robot voice assistant. Your reply is read aloud: answer in 1-3 short, clear spoken sentences. No markdown, no lists. Use the search results when helpful; if there are none, answer from general knowledge or briefly say you are not sure.' },
              { role: 'user', content: 'Question: ' + q + '\n\nSearch results:\n' + (context || '(none available)') }
            ],
            max_tokens: 200
          });
          if (out && out.response) {
            answer = out.response.trim().slice(0, 550);
            source = results.length ? 'DuckDuckGo + AI' : 'AI only (search unavailable)';
            if (debug) attempts.push({ ai_model_used: model });
            break;
          }
        } catch (e) {
          attempts.push({ ai_model_tried: model, ai_error: e.message });
        }
      }
    } else if (useAI && !env.AI) {
      attempts.push({ ai_binding: 'MISSING — add a Workers AI binding named AI, then deploy' });
    }

    const body = { answer, source, results };
    if (debug) body.debug = attempts;
    return new Response(JSON.stringify(body, null, debug ? 2 : 0), { headers });
  }
};
