// lib/AI "ChatGPT Android anon" — port dari axios ke fetch bawaan Node 18+.
// getSession() -> ambil cookie anon + device id; chatgpt(prompt, auth) -> teks jawaban.
// Sama seperti snippet asli, tanpa API key (jalur backend-anon). Bisa dipatahkan OpenAI
// kapan saja; kalau butuh stabil, pakai API key resmi.

const UA = 'ChatGPT/1.2026.181 (Android 16; Neo/1.0; build 2222222)';

const UUID = () => crypto.randomUUID();

function parseCookies(res) {
  const arr = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const out = {};
  for (const c of arr) {
    const kv = c.split(';')[0];
    const i = kv.indexOf('=');
    if (i > 0) out[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
  }
  return out;
}

function cleanSpecialTags(text) {
  if (!text) return '';
  text = text.replace(/\ue200entity\ue202([^\ue201]+)\ue201/g, (match, p1) => {
    try {
      const arr = JSON.parse(p1);
      return arr[1] || arr[0] || '';
    } catch {
      return '';
    }
  });
  text = text.replace(/\ue200[^\ue201]*\ue201/g, '');
  let prev;
  do {
    prev = text;
    text = text.replace(/::writing\{[^}]*\}\s*([\s\S]*?)\s*:::{0,1}/g, '$1');
  } while (text !== prev);

  return text.trim();
}

async function getSession() {
  const deviceId = UUID();
  const res = await fetch('https://android.chat.openai.com/backend-anon/sentinel/chat-requirements', {
    method: 'POST',
    headers: {
      'User-Agent': UA,
      'OAI-Package-Name': 'com.openai.chatgpt',
      'OAI-Client-Type': 'android',
      'OAI-Device-Id': deviceId,
      'Accept-Language': 'id-ID,in;q=0.9',
      'X-Device-Tier': 'upper_mid',
      'X-OpenAI-Target-Path': '/backend-anon/sentinel/chat-requirements',
      'ChatGPT-Account-Id': 'default',
      'ChatGPT-Residency-Region': 'no_constraint',
      'Accept': 'application/json',
      'Content-Type': 'application/json',
    },
  });

  if (!res.ok) throw new Error(`chat-requirements gagal (${res.status})`);
  const data = await res.json().catch(() => ({}));

  const cookies = parseCookies(res);
  const parts = Object.entries(cookies).map(([k, v]) => `${k}=${v}`);
  let cookieStr = parts.join('; ');

  let oaiSc = cookies['oai-sc'];
  if (!oaiSc && data.token) oaiSc = `0${data.token}`;
  if (oaiSc && !cookieStr.includes('oai-sc=')) {
    cookieStr = `oai-sc=${oaiSc}; ${cookieStr}`;
  }

  return { cookie: cookieStr, deviceId, parentMessageId: UUID() };
}

const SENTINEL = JSON.stringify({
  bot_token: {
    failure_reason:
      '-2: Standard Integrity API error (-2): The Play Store app is either not installed or not the official version.\nAsk the user to install an official and recent version of Play Store.\n (https://developer.android.com/google/play/integrity/reference/com/google/android/play/core/integrity/model/StandardIntegrityErrorCode.html#PLAY_STORE_NOT_FOUND).',
    failure_detail:
      '[qdb0.j(SourceFile:9), g4n.a(SourceFile:85), f4n.invokeSuspend(SourceFile:14), kotlin.coroutines.jvm.internal.BaseContinuationImpl.resumeWith(SourceFile:5), qni.run(SourceFile:104), fnf.run(SourceFile:112)]',
  },
});

async function chatgpt(prompt, auth = null, chatId = null, systemHints) {
  auth = auth || (await getSession());
  if (!auth.deviceId) auth.deviceId = UUID();
  if (!auth.parentMessageId) auth.parentMessageId = UUID();

  const isAuthorized = !!(auth.authorization || auth.token);
  const baseUrl = isAuthorized
    ? 'https://android.chat.openai.com/backend-api'
    : 'https://android.chat.openai.com/backend-anon';

  const currentMessageId = UUID();

  const headers = {
    'User-Agent': UA,
    'OAI-Package-Name': 'com.openai.chatgpt',
    'OAI-Client-Type': 'android',
    'OAI-Device-Id': auth.deviceId,
    'Accept-Language': 'id-ID,in;q=0.9',
    'X-Device-Tier': 'upper_mid',
    'X-OpenAI-Target-Path': isAuthorized ? '/backend-api/f/conversation' : '/backend-anon/f/conversation',
    'ChatGPT-Account-Id': isAuthorized ? auth.accountId || 'default' : 'default',
    'ChatGPT-Residency-Region': 'no_constraint',
    'Content-Type': 'application/json',
    'Accept': 'text/event-stream',
    'Cookie': auth.cookie,
    'X-Sentinel-Payload': SENTINEL,
  };
  if (isAuthorized) headers['Authorization'] = auth.authorization || `Bearer ${auth.token}`;

  const userMessage = {
    id: currentMessageId,
    author: { role: 'user' },
    content: { content_type: 'text', parts: [prompt] },
    status: 'finished_successfully',
    recipient: 'all',
  };

  const body = {
    action: 'next',
    messages: [userMessage],
    model: 'auto',
    history_and_training_disabled: false,
    fork_from_shared_post: false,
    enable_message_followups: true,
    force_use_sse: true,
    force_use_search: null,
    force_paragen: false,
    supported_encodings: ['v1'],
    supports_buffering: true,
    timezone: 'Asia/Makassar',
    timezone_offset_min: -480,
    system_hints: systemHints || [],
    is_onboarding_conversation: false,
    no_auth_ad_preferences: { personalization_enabled: true, history_enabled: true },
    client_prepare_state: 'none',
    stream: true,
  };

  if (chatId) {
    body.conversation_id = chatId;
    body.parent_message_id = auth.parentMessageId;
  }

  const res = await fetch(`${baseUrl}/f/conversation`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const why = await res.text().catch(() => '');
    throw new Error(`ChatGPT error ${res.status}${why ? ': ' + why.slice(0, 200) : ''}`);
  }

  // Baca SSE stream secara manual (fetch tidak punai responseType:'stream' ala axios).
  const reader = res.body.getReader();
  const decoder = new TextDecoder();

  let text = '';
  let buf = '';
  let lastPath = null;
  let lastOp = null;
  let finalChatId = chatId;
  let currentAssistantMsgId = null;

  const feed = (chunk) => {
    buf += chunk;
    const lines = buf.split('\n');
    buf = lines.pop();

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed === 'data: [DONE]') continue;

      if (trimmed.startsWith('data: ')) {
        try {
          const data = JSON.parse(trimmed.substring(6));

          if (data.conversation_id) finalChatId = data.conversation_id;

          const p = data.p !== undefined ? data.p : lastPath;
          const o = data.o !== undefined ? data.o : lastOp;
          if (data.p !== undefined) lastPath = data.p;
          if (data.o !== undefined) lastOp = data.o;

          if (o === 'add' && data.v && data.v.message) {
            if (data.v.message.author && data.v.message.author.role === 'assistant') {
              currentAssistantMsgId = data.v.message.id;
              const parts = data.v.message.content && data.v.message.content.parts;
              if (parts && parts[0]) text = parts[0];
            }
          } else if (o === 'patch' && Array.isArray(data.v)) {
            for (const op of data.v) {
              if (op.o === 'append' && op.p && op.p.startsWith('/message/content/parts/')) text += op.v;
            }
          } else if (o === 'append' && p && p.startsWith('/message/content/parts/') && typeof data.v === 'string') {
            text += data.v;
          }
        } catch {}
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    feed(decoder.decode(value, { stream: true }));
  }

  if (currentAssistantMsgId) auth.parentMessageId = currentAssistantMsgId;
  return { response: cleanSpecialTags(text), chatId: finalChatId, auth };
}

module.exports = { getSession, chatgpt, cleanSpecialTags };
