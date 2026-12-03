// api/_lib/chatgpt.mjs
// ESM version. Reverse-engineered ChatGPT Android anon backend.
// TIDAK resmi — bisa berhenti kapan saja. Pakai dengan risiko sendiri.

import axios from 'axios';
import crypto from 'node:crypto';

const UA =
  'ChatGPT/1.2026.181 (Android 16; Neo/1.0; build 2222222)';
const BASE = 'https://android.chat.openai.com';
const TIMEOUT_MS = 60_000; // total request timeout

const parseCookies = (arr) =>
  Object.fromEntries(
    (arr || []).map((c) =>
      c.split(';')[0].split('=').map((s) => s.trim())
    )
  );

function cleanSpecialTags(text) {
  if (!text) return '';
  text = text.replace(/\ue200entity\ue202([^\ue201]+)\ue201/g, (_m, p1) => {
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

export async function getSession() {
  const deviceId = crypto.randomUUID();

  let res;
  try {
    res = await axios.post(
      `${BASE}/backend-anon/sentinel/chat-requirements`,
      {},
      {
        timeout: 15_000,
        headers: {
          'User-Agent': UA,
          'OAI-Package-Name': 'com.openai.chatgpt',
          'OAI-Client-Type': 'android',
          'OAI-Device-Id': deviceId,
          'Accept-Language': 'id-ID,in;q=0.9',
          'X-Device-Tier': 'upper_mid',
          'X-OpenAI-Target-Path':
            '/backend-anon/sentinel/chat-requirements',
          'ChatGPT-Account-Id': 'default',
          'ChatGPT-Residency-Region': 'no_constraint',
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
      }
    );
  } catch (err) {
    const status = err?.response?.status;
    throw new Error(
      `getSession gagal${status ? ` (HTTP ${status})` : ''}: ${
        err?.message || 'unknown'
      }`
    );
  }

  const cookies = parseCookies(res.headers['set-cookie']);
  const cookieStr = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');

  let oaiSc = cookies['oai-sc'];
  if (!oaiSc && res.data?.token) oaiSc = `0${res.data.token}`;

  const cookie =
    oaiSc && !cookieStr.includes('oai-sc')
      ? `oai-sc=${oaiSc}; ${cookieStr}`
      : cookieStr;

  return { cookie, deviceId, parentMessageId: crypto.randomUUID() };
}

/**
 * Kirim prompt ke backend ChatGPT (anon / authorized).
 *
 * @param {string} prompt
 * @param {object|null} auth    hasil getSession() atau { authorization|token, ... }
 * @param {string|null} chatId  conversation id untuk lanjut chat (opsional)
 * @param {object} [options]
 * @param {AbortSignal} [options.signal]  abort dari caller (mis. request ditutup)
 * @param {(chunk:string)=>void} [options.onToken]  dipanggil tiap potongan teks
 * @returns {Promise<{response:string, chatId:string|null, auth:object}>}
 */
export async function chatgpt(prompt, auth = null, chatId = null, options = {}) {
  const { signal, onToken } = options;

  if (typeof prompt !== 'string' || !prompt.trim()) {
    throw new Error('prompt kosong');
  }

  auth = auth || (await getSession());
  if (!auth.deviceId) auth.deviceId = crypto.randomUUID();
  if (!auth.parentMessageId) auth.parentMessageId = crypto.randomUUID();

  const isAuthorized = !!(auth.authorization || auth.token);
  const baseUrl = isAuthorized
    ? `${BASE}/backend-api`
    : `${BASE}/backend-anon`;

  const currentMessageId = crypto.randomUUID();
  const parentMessageId = auth.parentMessageId;

  const headers = {
    'User-Agent': UA,
    'OAI-Package-Name': 'com.openai.chatgpt',
    'OAI-Client-Type': 'android',
    'OAI-Device-Id': auth.deviceId,
    'Accept-Language': 'id-ID,in;q=0.9',
    'X-Device-Tier': 'upper_mid',
    'X-OpenAI-Target-Path': isAuthorized
      ? '/backend-api/f/conversation'
      : '/backend-anon/f/conversation',
    'ChatGPT-Account-Id': isAuthorized ? auth.accountId || 'default' : 'default',
    'ChatGPT-Residency-Region': 'no_constraint',
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
    Cookie: auth.cookie,
    'X-Sentinel-Payload': JSON.stringify({
      bot_token: {
        failure_reason:
          '-2: Standard Integrity API error (-2): The Play Store app is either not installed or not the official version.\nAsk the user to install an official and recent version of Play Store.\n (https://developer.android.com/google/play/integrity/reference/com/google/android/play/core/integrity/model/StandardIntegrityErrorCode.html#PLAY_STORE_NOT_FOUND).',
        failure_detail:
          '[qdb0.j(SourceFile:9), g4n.a(SourceFile:85), f4n.invokeSuspend(SourceFile:14), kotlin.coroutines.jvm.internal.BaseContinuationImpl.resumeWith(SourceFile:5), qni.run(SourceFile:104), fnf.run(SourceFile:112)]',
      },
    }),
  };

  if (isAuthorized) {
    headers.Authorization = auth.authorization || `Bearer ${auth.token}`;
  }

  const body = {
    action: 'next',
    messages: [
      {
        id: currentMessageId,
        author: { role: 'user' },
        content: { content_type: 'text', parts: [prompt] },
        status: 'finished_successfully',
        recipient: 'all',
      },
    ],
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
    system_hints: [],
    is_onboarding_conversation: false,
    no_auth_ad_preferences: {
      personalization_enabled: true,
      history_enabled: true,
    },
    client_prepare_state: 'none',
    stream: true,
  };

  if (chatId) {
    body.conversation_id = chatId;
    body.parent_message_id = parentMessageId;
  }

  let stream;
  try {
    stream = await axios.post(`${baseUrl}/f/conversation`, body, {
      headers,
      responseType: 'stream',
      timeout: TIMEOUT_MS,
      signal,
    });
  } catch (err) {
    if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
      throw new Error('aborted');
    }
    const status = err?.response?.status;
    throw new Error(
      `chatgpt request gagal${status ? ` (HTTP ${status})` : ''}: ${
        err?.message || 'unknown'
      }`
    );
  }

  return new Promise((resolve, reject) => {
    let text = '';
    let buf = '';
    let lastPath = null;
    let lastOp = null;
    let finalChatId = chatId;
    let currentAssistantMsgId = null;

    const onAbort = () => {
      try {
        stream.data.destroy();
      } catch {}
      reject(new Error('aborted'));
    };
    if (signal) {
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const cleanup = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
    };

    stream.data.on('data', (chunk) => {
      buf += chunk.toString();
      const lines = buf.split('\n');
      buf = lines.pop();

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed === 'data: [DONE]') continue;
        if (!trimmed.startsWith('data: ')) continue;

        try {
          const data = JSON.parse(trimmed.substring(6));

          if (data.conversation_id) finalChatId = data.conversation_id;

          const p = data.p !== undefined ? data.p : lastPath;
          const o = data.o !== undefined ? data.o : lastOp;
          if (data.p !== undefined) lastPath = data.p;
          if (data.o !== undefined) lastOp = data.o;

          if (o === 'add' && data.v && data.v.message) {
            if (data.v.message.author?.role === 'assistant') {
              currentAssistantMsgId = data.v.message.id;
              const parts = data.v.message.content?.parts;
              if (parts && parts[0]) {
                text = parts[0];
                if (onToken) onToken(parts[0]);
              }
            }
          } else if (o === 'patch' && Array.isArray(data.v)) {
            for (const op of data.v) {
              if (
                op.o === 'append' &&
                op.p &&
                op.p.startsWith('/message/content/parts/')
              ) {
                text += op.v;
                if (onToken) onToken(op.v);
              }
            }
          } else if (
            o === 'append' &&
            p &&
            p.startsWith('/message/content/parts/') &&
            typeof data.v === 'string'
          ) {
            text += data.v;
            if (onToken) onToken(data.v);
          }
        } catch {
          // abaikan potongan SSE yang belum lengkap / bukan JSON
        }
      }
    });

    stream.data.on('error', (err) => {
      cleanup();
      reject(
        new Error(`stream error: ${err?.message || 'unknown'}`)
      );
    });

    stream.data.on('end', () => {
      cleanup();
      if (currentAssistantMsgId) auth.parentMessageId = currentAssistantMsgId;
      resolve({
        response: cleanSpecialTags(text),
        chatId: finalChatId,
        auth,
      });
    });
  });
}

export default { getSession, chatgpt };
