import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { useMusicSourceStore } from '../../services/music-source/music-source-store';
import { useLicenseStore } from '../../stores/license-store';
import {
  encodePayloadToBase64Chunks,
  lxWebViewBridge,
} from '../../services/music-source/lx-webview-bridge';

export function buildLxSandboxHtml(): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; connect-src 'none'; img-src 'none'; media-src 'none'; style-src 'none'; frame-src about:;" />
</head>
<body>
<script>
(function () {
  var rnBridge = window.ReactNativeWebView;
  try {
    Object.defineProperty(window, 'ReactNativeWebView', {
      value: undefined,
      configurable: false,
      writable: false,
    });
  } catch (_) {}
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function utf8Encode(str) {
    var bytes = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        var n = str.charCodeAt(++i);
        var cp = ((c - 0xd800) << 10) + (n - 0xdc00) + 0x10000;
        bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return new Uint8Array(bytes);
  }
  function utf8Decode(bytes) {
    if (typeof TextDecoder !== 'undefined') {
      try { return new TextDecoder('utf-8').decode(bytes); } catch (e) {}
    }
    var out = '', i = 0;
    while (i < bytes.length) {
      var b1 = bytes[i++];
      if (b1 < 0x80) out += String.fromCharCode(b1);
      else if ((b1 & 0xe0) === 0xc0) out += String.fromCharCode(((b1 & 0x1f) << 6) | ((bytes[i++] || 0) & 0x3f));
      else if ((b1 & 0xf0) === 0xe0) out += String.fromCharCode(((b1 & 0x0f) << 12) | (((bytes[i++] || 0) & 0x3f) << 6) | ((bytes[i++] || 0) & 0x3f));
      else {
        var b2 = bytes[i++] || 0, b3 = bytes[i++] || 0, b4 = bytes[i++] || 0;
        var cp = (((b1 & 0x07) << 18) | ((b2 & 0x3f) << 12) | ((b3 & 0x3f) << 6) | (b4 & 0x3f)) - 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      }
    }
    return out;
  }
  function b64Encode(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i += 3) {
      var b0 = bytes[i], h1 = i + 1 < bytes.length, h2 = i + 2 < bytes.length;
      var b1 = h1 ? bytes[i + 1] : 0, b2 = h2 ? bytes[i + 2] : 0;
      var t = (b0 << 16) | (b1 << 8) | b2;
      out += B64[(t >> 18) & 0x3f] + B64[(t >> 12) & 0x3f] + (h1 ? B64[(t >> 6) & 0x3f] : '=') + (h2 ? B64[t & 0x3f] : '=');
    }
    return out;
  }
  function b64Decode(str) {
    var clean = String(str || '').replace(/[\\r\\n\\s]/g, '').replace(/-/g, '+').replace(/_/g, '/');
    var arr = [];
    for (var i = 0; i < clean.length; i += 4) {
      var c0 = B64.indexOf(clean[i] || ''), c1 = B64.indexOf(clean[i + 1] || '');
      var ch2 = clean[i + 2], ch3 = clean[i + 3];
      var c2 = ch2 && ch2 !== '=' ? B64.indexOf(ch2) : 0;
      var c3 = ch3 && ch3 !== '=' ? B64.indexOf(ch3) : 0;
      if (c0 < 0 || c1 < 0) continue;
      arr.push((c0 << 2) | (c1 >> 4));
      if (ch2 && ch2 !== '=') arr.push(((c1 & 0x0f) << 4) | (c2 >> 2));
      if (ch3 && ch3 !== '=') arr.push(((c2 & 0x03) << 6) | c3);
    }
    return new Uint8Array(arr);
  }
  function hexEncode(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += ('0' + bytes[i].toString(16)).slice(-2);
    return s;
  }
  function hexDecode(hex) {
    var clean = String(hex || '').replace(/[^0-9a-fA-F]/g, '');
    var out = new Uint8Array(Math.floor(clean.length / 2));
    for (var i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
  function attachBufferToString(bytes) {
    Object.defineProperty(bytes, 'toString', {
      value: function (encoding) { return bufferToString(bytes, encoding || 'utf8'); },
      configurable: true,
      enumerable: false,
      writable: true,
    });
    return bytes;
  }
  function bufferFrom(input, enc) {
    if (input instanceof Uint8Array) return attachBufferToString(new Uint8Array(input));
    if (input instanceof ArrayBuffer) return attachBufferToString(new Uint8Array(input));
    if (Array.isArray(input)) return attachBufferToString(new Uint8Array(input.map(function (n) { return Number(n) & 0xff; })));
    var e = String(enc || 'utf8').toLowerCase();
    var s = String(input == null ? '' : input);
    if (e === 'base64') return attachBufferToString(b64Decode(s));
    if (e === 'hex') return attachBufferToString(hexDecode(s));
    return attachBufferToString(utf8Encode(s));
  }
  function bufferToString(input, fmt) {
    var bytes = input instanceof Uint8Array ? input : bufferFrom(input);
    var f = String(fmt || 'utf8').toLowerCase();
    if (f === 'base64') return b64Encode(bytes);
    if (f === 'hex') return hexEncode(bytes);
    return utf8Decode(bytes);
  }
  var MD5_S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  var MD5_K = [];
  for (var ki = 0; ki < 64; ki++) MD5_K.push(Math.floor(Math.abs(Math.sin(ki + 1)) * 4294967296) >>> 0);
  function md5Hex(input) {
    var data = typeof input === 'string' ? utf8Encode(input) : bufferFrom(input);
    var bitLen = data.length * 8;
    var paddedLen = (((data.length + 8) >>> 6) + 1) * 64;
    var padded = new Uint8Array(paddedLen);
    padded.set(data);
    padded[data.length] = 0x80;
    var view = new DataView(padded.buffer);
    view.setUint32(paddedLen - 8, bitLen >>> 0, true);
    view.setUint32(paddedLen - 4, Math.floor(bitLen / 4294967296) >>> 0, true);
    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (var off = 0; off < paddedLen; off += 64) {
      var M = new Uint32Array(16);
      for (var j = 0; j < 16; j++) M[j] = view.getUint32(off + j * 4, true);
      var A = a0, B = b0, C = c0, D = d0;
      for (var i = 0; i < 64; i++) {
        var F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        var sum = (A + F + MD5_K[i] + M[g]) >>> 0;
        var sh = MD5_S[i];
        var rot = ((sum << sh) | (sum >>> (32 - sh))) >>> 0;
        A = D; D = C; C = B; B = (B + rot) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    var out = new Uint8Array(16), ov = new DataView(out.buffer);
    ov.setUint32(0, a0, true); ov.setUint32(4, b0, true); ov.setUint32(8, c0, true); ov.setUint32(12, d0, true);
    return hexEncode(out);
  }
  function randomBytes(size) {
    var out = new Uint8Array(Math.max(0, size || 0));
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) { crypto.getRandomValues(out); return attachBufferToString(out); }
    for (var i = 0; i < out.length; i++) out[i] = Math.floor(Math.random() * 256);
    return attachBufferToString(out);
  }
  var SBOX = new Uint8Array([99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22]);
  var RCON = [0,1,2,4,8,16,32,64,128,27,54];
  function xtime(a) { return ((a << 1) ^ (a & 128 ? 27 : 0)) & 255; }
  function aesExpand(key) {
    var nk = key.length / 4, rounds = nk + 6, total = 4 * (rounds + 1), w = new Uint8Array(total * 4);
    w.set(key);
    for (var i = nk; i < total; i++) {
      var t0 = w[(i-1)*4], t1 = w[(i-1)*4+1], t2 = w[(i-1)*4+2], t3 = w[(i-1)*4+3];
      if (i % nk === 0) { var tmp = t0; t0 = SBOX[t1] ^ RCON[i/nk]; t1 = SBOX[t2]; t2 = SBOX[t3]; t3 = SBOX[tmp]; }
      else if (nk > 6 && i % nk === 4) { t0 = SBOX[t0]; t1 = SBOX[t1]; t2 = SBOX[t2]; t3 = SBOX[t3]; }
      w[i*4] = w[(i-nk)*4] ^ t0; w[i*4+1] = w[(i-nk)*4+1] ^ t1; w[i*4+2] = w[(i-nk)*4+2] ^ t2; w[i*4+3] = w[(i-nk)*4+3] ^ t3;
    }
    return { rk: w, rounds: rounds };
  }
  function aesBlock(block, rk, rounds) {
    var s = new Uint8Array(block);
    function ark(r) { var o = r * 16; for (var i = 0; i < 16; i++) s[i] ^= rk[o + i]; }
    ark(0);
    for (var r = 1; r <= rounds; r++) {
      for (var i = 0; i < 16; i++) s[i] = SBOX[s[i]];
      var t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
      t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
      t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;
      if (r < rounds) {
        for (var c = 0; c < 4; c++) {
          var k = c * 4, a0 = s[k], a1 = s[k+1], a2 = s[k+2], a3 = s[k+3], x = a0 ^ a1 ^ a2 ^ a3;
          s[k] = a0 ^ x ^ xtime(a0 ^ a1); s[k+1] = a1 ^ x ^ xtime(a1 ^ a2);
          s[k+2] = a2 ^ x ^ xtime(a2 ^ a3); s[k+3] = a3 ^ x ^ xtime(a3 ^ a0);
        }
      }
      ark(r);
    }
    return s;
  }
  function aesEncrypt(buf, mode, key, iv) {
    var data = bufferFrom(buf), kRaw = bufferFrom(key), m = String(mode || 'aes-128-cbc').toLowerCase();
    var kLen = m.indexOf('256') >= 0 ? 32 : m.indexOf('192') >= 0 ? 24 : 16;
    var kb = kRaw.length === kLen ? kRaw : (function () { var z = new Uint8Array(kLen); z.set(kRaw.slice(0, kLen)); return z; })();
    var exp = aesExpand(kb), pad = 16 - (data.length % 16), padded = new Uint8Array(data.length + pad);
    padded.set(data); padded.fill(pad, data.length);
    var ecb = m.indexOf('ecb') >= 0, prev = new Uint8Array(16);
    if (!ecb && iv != null) prev.set(bufferFrom(iv).slice(0, 16));
    var out = new Uint8Array(padded.length);
    for (var o = 0; o < padded.length; o += 16) {
      var blk = padded.slice(o, o + 16);
      if (!ecb) for (var i = 0; i < 16; i++) blk[i] ^= prev[i];
      var enc = aesBlock(blk, exp.rk, exp.rounds);
      out.set(enc, o);
      if (!ecb) prev.set(enc);
    }
    return attachBufferToString(out);
  }

  function postToNative(obj) {
    if (rnBridge && rnBridge.postMessage) {
      rnBridge.postMessage(JSON.stringify(obj));
    }
  }

  var scripts = {};
  var pendingHttp = {};
  var reqSeq = 0;
  var chunkBuffers = {};

  function loadScript(msg) {
    var scriptKey = msg.scriptKey;
    var meta = msg.meta || {};
    var registeredHandler = null;
    var declaredPlatforms = [];
    var declaredSources = {};
    var inited = false;
    var pendingInitReqs = 0;
    var resolveInited;
    var initedPromise = new Promise(function (r) { resolveInited = r; });

    var lxApi = {
      EVENT_NAMES: { request: 'request', inited: 'inited', updateAlert: 'updateAlert' },
      version: '2.0.0',
      env: 'mobile',
      currentScriptInfo: {
        name: meta.name || '',
        description: meta.description || '',
        version: meta.version || '',
        author: meta.author || '',
        homepage: meta.homepage || '',
        rawScript: msg.rawScript || '',
      },
      request: function (url, optionsOrCb, maybeCb) {
        var cb = typeof optionsOrCb === 'function' ? optionsOrCb : maybeCb;
        var opts = typeof optionsOrCb === 'object' && optionsOrCb !== null ? optionsOrCb : {};
        var rid = 'req_' + (++reqSeq);
        pendingInitReqs++;
        pendingHttp[rid] = function (errObj, resp, body) {
          pendingInitReqs = Math.max(0, pendingInitReqs - 1);
          if (cb) {
            cb(errObj ? new Error(String(errObj)) : null, resp || { statusCode: 0, headers: {}, body: null }, body);
          }
        };
        postToNative({ type: 'lx_http_request', requestId: rid, url: url, options: opts });
        return function () { delete pendingHttp[rid]; };
      },
      on: function (eventName, handler) {
        if (eventName === 'request' && typeof handler === 'function') {
          registeredHandler = handler;
        }
      },
      send: function (eventName, data) {
        if (eventName === 'inited') {
          if (data && data.sources && typeof data.sources === 'object') {
            declaredSources = data.sources;
            declaredPlatforms = Object.keys(data.sources);
            if (scripts[scriptKey]) {
              scripts[scriptKey].sources = declaredSources;
              scripts[scriptKey].platforms = declaredPlatforms;
            }
          }
          inited = true;
          resolveInited();
        }
        return Promise.resolve();
      },
      utils: {
        buffer: { from: bufferFrom, bufToString: bufferToString },
        crypto: { md5: md5Hex, randomBytes: randomBytes, aesEncrypt: aesEncrypt },
        zlib: {
          inflate: function (b) { return Promise.resolve(bufferFrom(b)); },
          deflate: function (b) { return Promise.resolve(bufferFrom(b)); },
        },
      },
    };

    var bufferShim = {
      from: bufferFrom,
      alloc: function (n) { return attachBufferToString(new Uint8Array(Math.max(0, n || 0))); },
      isBuffer: function (v) { return v instanceof Uint8Array; },
    };

    var runtimeError = null;
    var sandboxIframe = null;
    try {
      if (scripts[scriptKey] && scripts[scriptKey].iframe && scripts[scriptKey].iframe.parentNode) {
        scripts[scriptKey].iframe.parentNode.removeChild(scripts[scriptKey].iframe);
      }
      if (typeof document !== 'undefined' && document.createElement && document.body) {
        sandboxIframe = document.createElement('iframe');
        sandboxIframe.style.display = 'none';
        document.body.appendChild(sandboxIframe);
        var iframeWin = sandboxIframe.contentWindow;
        iframeWin.lx = lxApi;
        if (!iframeWin.Buffer) iframeWin.Buffer = bufferShim;
        var blockedGlobals = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'localStorage', 'sessionStorage', 'indexedDB'];
        for (var bi = 0; bi < blockedGlobals.length; bi++) {
          try {
            Object.defineProperty(iframeWin, blockedGlobals[bi], {
              value: undefined,
              configurable: false,
              writable: false,
            });
          } catch (_) {
            try { iframeWin[blockedGlobals[bi]] = undefined; } catch (_2) {}
          }
        }
        var iframeRunner = new iframeWin.Function(
          'lx',
          'globalThis',
          'window',
          'self',
          'parent',
          'top',
          'frames',
          'opener',
          msg.rawScript || ''
        );
        iframeRunner(lxApi, iframeWin, iframeWin, iframeWin, undefined, undefined, undefined, undefined);
      } else {
        throw new Error('Iframe sandbox is unavailable');
      }
    } catch (err) {
      runtimeError = err && err.message ? err.message : String(err);
      postToNative({ type: 'sandbox_error', error: 'loadScript(' + scriptKey + '): ' + runtimeError });
    }

    var finished = false;
    function finishLoad() {
      if (finished) return;
      finished = true;
      scripts[scriptKey] = {
        handler: registeredHandler,
        platforms: declaredPlatforms,
        sources: declaredSources,
        iframe: sandboxIframe,
      };
      postToNative({
        type: 'script_loaded',
        callId: msg.callId,
        scriptKey: scriptKey,
        platforms: declaredPlatforms,
        sources: declaredSources,
        hasHandler: Boolean(registeredHandler),
        error: runtimeError,
      });
    }

    if (inited || runtimeError) {
      finishLoad();
    } else {
      var gracePromise = new Promise(function (resolve) {
        var startedAt = Date.now();
        function checkGrace() {
          if (finished || inited) {
            resolve();
            return;
          }
          if (registeredHandler && pendingInitReqs === 0 && Date.now() - startedAt >= 1500) {
            resolve();
            return;
          }
          if (Date.now() - startedAt >= 8000) {
            resolve();
            return;
          }
          setTimeout(checkGrace, 250);
        }
        setTimeout(checkGrace, 250);
      });
      Promise.race([initedPromise, gracePromise]).then(finishLoad);
    }
  }

  function handleMessage(msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'load_script') {
      loadScript(msg);
    } else if (msg.type === 'invoke_request') {
      var entry = scripts[msg.scriptKey];
      if (!entry || typeof entry.handler !== 'function') {
        postToNative({ type: 'invoke_result', callId: msg.callId, error: 'Handler not registered' });
        return;
      }
      Promise.resolve()
        .then(function () { return entry.handler(msg.payload); })
        .then(function (result) {
          postToNative({ type: 'invoke_result', callId: msg.callId, result: result });
        })
        .catch(function (err) {
          postToNative({
            type: 'invoke_result',
            callId: msg.callId,
            error: err && err.message ? err.message : String(err),
          });
        });
    } else if (msg.type === 'lx_http_response') {
      var cb = pendingHttp[msg.requestId];
      if (cb) {
        delete pendingHttp[msg.requestId];
        cb(msg.error, msg.resp, msg.body);
      }
    }
  }

  window.__lxBridge = {
    ping: function () {
      postToNative({ type: 'sandbox_ready' });
    },
    receiveChunk: function (msgId, idx, total, chunk) {
      var entry = chunkBuffers[msgId];
      if (!entry) {
        entry = { parts: new Array(total), received: 0 };
        chunkBuffers[msgId] = entry;
      }
      if (entry.parts[idx] === undefined) {
        entry.parts[idx] = chunk;
        entry.received++;
      }
      if (entry.received >= total) {
        delete chunkBuffers[msgId];
        try {
          var b64 = entry.parts.join('');
          var jsonStr = utf8Decode(b64Decode(b64));
          handleMessage(JSON.parse(jsonStr));
        } catch (err) {
          postToNative({ type: 'sandbox_error', error: err && err.message ? err.message : String(err) });
        }
      }
    },
  };

  postToNative({ type: 'sandbox_ready' });
})();
</script>
</body>
</html>`;
}

export const LxScriptSandboxWebView: React.FC = () => {
  const sources = useMusicSourceStore((s) => s.sources);
  const canUseLx = useLicenseStore((s) => s.hasFeature('lx-music-source'));
  const hasLxSource = useMemo(() => sources.some((s) => s.type === 'lx'), [sources]);
  const [forceMount, setForceMount] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const shouldMount = canUseLx && (hasLxSource || forceMount);

  const webViewRef = useRef<WebView<object> | null>(null);
  const msgSeqRef = useRef(0);
  const recoverAttemptsRef = useRef(0);
  const htmlSource = useMemo(
    () => ({ html: buildLxSandboxHtml(), baseUrl: 'https://localhost/' }),
    []
  );

  const sendPayload = useCallback((payload: Record<string, unknown>) => {
    const webView = webViewRef.current;
    if (!webView) return;
    const msgId = `m_${++msgSeqRef.current}`;
    const chunks = encodePayloadToBase64Chunks(payload, 32 * 1024);
    const total = chunks.length;
    for (let i = 0; i < total; i++) {
      webView.injectJavaScript(
        `window.__lxBridge && window.__lxBridge.receiveChunk("${msgId}",${i},${total},"${chunks[i]}");true;`
      );
    }
  }, []);

  const ensureMountedAndReady = useCallback(async () => {
    if (!useLicenseStore.getState().hasFeature('lx-music-source')) {
      throw new Error('洛雪音乐源需要 Pro 授权');
    }
    setForceMount(true);
    return lxWebViewBridge.waitForSandboxReady(10000);
  }, []);

  useEffect(() => {
    lxWebViewBridge.registerHost({
      ensureMountedAndReady,
      sendPayload,
    });
    return () => {
      lxWebViewBridge.registerHost(null);
    };
  }, [ensureMountedAndReady, sendPayload]);

  const handleMessage = useCallback((event: WebViewMessageEvent) => {
    lxWebViewBridge.handleWebViewMessage(event.nativeEvent.data);
  }, []);

  const handleLoadEnd = useCallback(() => {
    recoverAttemptsRef.current = 0;
    webViewRef.current?.injectJavaScript('window.__lxBridge && window.__lxBridge.ping();true;');
  }, []);

  const handleSandboxRecover = useCallback(() => {
    lxWebViewBridge.notifySandboxReset();
    if (recoverAttemptsRef.current >= 3) {
      return;
    }
    recoverAttemptsRef.current += 1;
    setReloadKey((k) => k + 1);
  }, []);

  if (!shouldMount) {
    return null;
  }

  return (
    <View style={styles.hiddenContainer} pointerEvents="none">
      <WebView<object>
        key={reloadKey}
        ref={webViewRef}
        source={htmlSource}
        onMessage={handleMessage}
        onLoadEnd={handleLoadEnd}
        onRenderProcessGone={handleSandboxRecover}
        onError={handleSandboxRecover}
        javaScriptEnabled
        domStorageEnabled={false}
        mixedContentMode="never"
        originWhitelist={['https://localhost*']}
        allowFileAccess={false}
        allowUniversalAccessFromFileURLs={false}
        style={styles.webView}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  hiddenContainer: {
    position: 'absolute',
    left: -10000,
    top: -10000,
    width: 1,
    height: 1,
    opacity: 0.01,
    overflow: 'hidden',
  },
  webView: {
    width: 1,
    height: 1,
  },
});
