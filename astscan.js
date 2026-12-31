'use strict';
// ============================================================================
// astscan.js — محلّل AST حقيقي (acorn) للفاحصين: freevars.js و deadguards.js
//
//   ليه: الفاحصين الاتنين كانوا regex على نص الملف بعد strip(). الـregex بيغلط في
//   الاتجاهين (بيلاقي الاسم جوه نص/تعليق لو الـstrip فاته، وبيغلط في النطاقات).
//   هنا بنحلّل شجرة acorn فعلية: تصريحات، نطاقات (function/block/catch/class)،
//   تصديرات، ونداءات.
//
//   الاستخدام:
//     const A = require('./astscan.js');
//     const r = A.parse(src);        // {ok, ast, error}
//     A.freeNames(ast)               // [{name, line}] — أسماء مستخدمة ومش معرّفة في أي نطاق
//     A.exports(ast)                 // [{name, fn}] — module.exports / exports.x
//     A.callCount(ast, name)         // عدد النداءات name( أو x.name(
// ============================================================================
const acorn = require('acorn');

const PARSE_OPTS = {
  ecmaVersion: 'latest',
  sourceType: 'script',
  allowHashBang: true,
  allowReturnOutsideFunction: true,
  allowAwaitOutsideFunction: true,
  allowImportExportEverywhere: true,
  locations: true
};

function parse(src) {
  try { return { ok: true, ast: acorn.parse(src, PARSE_OPTS), error: null }; }
  catch (e) { return { ok: false, ast: null, error: String(e && e.message || e) }; }
}

// ---- اجتياز عام ----
function walk(node, cb) {
  if (!node || typeof node.type !== 'string') return;
  cb(node);
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end') continue;
    const v = node[k];
    if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === 'string') walk(x, cb); }
    else if (v && typeof v.type === 'string') walk(v, cb);
  }
}

const FUNCTION_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);

// ---- التصديرات ----
function isFnNode(n) {
  if (!n) return false;
  if (FUNCTION_TYPES.has(n.type)) return true;
  // Identifier بنحددها من تعريف الاسم تحت. CallExpression (path.join / require / Object.freeze)
  // مش دالة — كانت بتعلّم ثوابت كحراس وتضخّم الرقم.
  return false;
}

// أسماء الدوال المعرّفة في الموديول (function x() / const x = function|=>)
function fnDeclNames(ast) {
  const names = new Set();
  for (const st of (ast.body || [])) {
    if (st.type === 'FunctionDeclaration' && st.id) names.add(st.id.name);
    if (st.type === 'VariableDeclaration') {
      for (const d of st.declarations) {
        // دالة بس: function/arrow. أي حاجة تانية (Object.freeze، require، رقم) مش حارس.
        if (d.id && d.id.type === 'Identifier' && d.init && FUNCTION_TYPES.has(d.init.type)) names.add(d.id.name);
      }
    }
  }
  return names;
}

function exports(ast) {
  const out = new Map();
  const fns = fnDeclNames(ast);
  const add = (name, fn) => { if (name) out.set(name, out.get(name) || fn); };
  walk(ast, (n) => {
    if (n.type !== 'AssignmentExpression') return;
    const L = n.left;
    // module.exports = {...}  |  module.exports = fn
    if (L.type === 'MemberExpression' && !L.computed && L.object.type === 'Identifier' && L.object.name === 'module' && L.property.name === 'exports') {
      const R = n.right;
      if (R.type === 'ObjectExpression') {
        for (const p of R.properties) {
          if (p.type !== 'Property' && p.type !== 'SpreadElement') continue;
          if (p.type === 'SpreadElement') continue;
          const key = p.computed ? (p.key.type === 'Literal' ? String(p.key.value) : null) : (p.key.name || (p.key.type === 'Literal' ? String(p.key.value) : null));
          const val = p.value;
          const isFn = isFnNode(val) || (val && val.type === 'Identifier' && fns.has(val.name));
          add(key, !!isFn);
        }
      } else if (R.type === 'Identifier') {
        if (fns.has(R.name)) add(R.name, true);
      }
      return;
    }
    // module.exports.x = ...  |  exports.x = ...
    if (L.type === 'MemberExpression' && !L.computed && L.property && L.property.type === 'Identifier') {
      const obj = L.object;
      const isMod = obj.type === 'Identifier' && obj.name === 'exports';
      const isModEx = obj.type === 'MemberExpression' && !obj.computed && obj.object.name === 'module' && obj.property.name === 'exports';
      if (isMod || isModEx) {
        const val = n.right;
        const isFn = isFnNode(val) || (val && val.type === 'Identifier' && fns.has(val.name));
        add(L.property.name, !!isFn);
      }
    }
  });
  return [...out.entries()].map(([name, fn]) => ({ name, fn }));
}

// ---- عدّ النداءات ----
function callCount(ast, name) {
  let n = 0;
  walk(ast, (x) => {
    if (x.type !== 'CallExpression') return;
    const c = x.callee;
    if (!c) return;
    if (c.type === 'Identifier' && c.name === name) { n++; return; }
    if (c.type === 'MemberExpression' && !c.computed && c.property && c.property.name === name) n++;
  });
  return n;
}

// ---- عدّ النداءات لكل ملف في مروة واحدة (اسم ⇒ عدد) ----
function calleeCounts(ast) {
  const m = new Map();
  walk(ast, (x) => {
    if (x.type !== 'CallExpression' || !x.callee) return;
    const c = x.callee;
    let nm = null;
    if (c.type === 'Identifier') nm = c.name;
    else if (c.type === 'MemberExpression' && !c.computed && c.property && c.property.type === 'Identifier') nm = c.property.name;
    if (nm) m.set(nm, (m.get(nm) || 0) + 1);
  });
  return m;
}

// ---- الأسماء الحرة (تحليل نطاقات) ----
const GLOBALS = new Set(('globalThis global window document console process Buffer require module exports __dirname __filename '
  + 'setTimeout clearTimeout setInterval clearInterval setImmediate queueMicrotask Promise Symbol Proxy Reflect JSON Math Date RegExp Error TypeError RangeError SyntaxError '
  + 'Object Array String Number Boolean Function Map Set WeakMap WeakSet BigInt Intl URL URLSearchParams TextEncoder TextDecoder encodeURIComponent decodeURIComponent '
  + 'encodeURI decodeURI parseInt parseFloat isNaN isFinite structuredClone fetch AbortController AbortSignal atob btoa crypto performance navigator location history '
  + 'localStorage sessionStorage alert confirm prompt requestAnimationFrame cancelAnimationFrame getComputedStyle matchMedia CustomEvent Event EventTarget '
  + 'Blob File FileReader FormData Headers Request Response XMLHttpRequest WebSocket Image Audio Notification MutationObserver ResizeObserver IntersectionObserver '
  + 'undefined NaN Infinity arguments eval ArrayBuffer SharedArrayBuffer DataView Int8Array Uint8Array Uint8ClampedArray Int16Array Uint16Array Int32Array Uint32Array Float32Array Float64Array BigInt64Array BigUint64Array ' 
  + 'MediaRecorder MediaStream MediaSource MediaSourceHandle RTCPeerConnection WebAssembly Notification Image Audio AudioContext OfflineAudioContext SpeechSynthesisUtterance speechSynthesis ' 
  + 'ClipboardItem caches indexedDB IDBKeyRange BroadcastChannel MessageChannel MessagePort Worker SharedWorker ServiceWorker Navigator ' 
  + 'DOMException Range Selection FileList DataTransfer DragEvent KeyboardEvent MouseEvent PointerEvent TouchEvent WheelEvent InputEvent FocusEvent SubmitEvent ' 
  + 'HTMLElement Node NodeList Element DocumentFragment CustomElementRegistry CSS requestIdleCallback reportError origin name status top self parent frames ' 
  + 'scrollX scrollY innerWidth innerHeight outerWidth outerHeight devicePixelRatio visualViewport').split(' '));

const KEYWORDS = new Set(('if else for while do switch case default break continue return function class extends super new delete typeof instanceof in of '
  + 'var let const this null true false void throw try catch finally with yield await async static get set import export').split(' '));

function freeNames(ast) {
  const found = new Map();
  const report = (id, scope) => {
    if (!id || id.type !== 'Identifier') return;
    const nm = id.name;
    if (!nm || KEYWORDS.has(nm) || GLOBALS.has(nm)) return;
    if (scope.has(nm)) return;
    const line = id.loc ? id.loc.start.line : 0;
    if (!found.has(nm)) found.set(nm, line);
  };

  function newScope(parent, fn) { return { parent, fn, names: new Set(), has(n) { let s = this; while (s) { if (s.names.has(n)) return true; s = s.parent; } return false; } }; }

  // تصريحات النطاق: var/function بتتحرك لفوق نطاق الدالة، let/const/class للبلوك
  function hoistVars(node, scope) {
    if (!node) return;
    if (FUNCTION_TYPES.has(node.type)) return;                 // مابندخلش جوه دالة تانية
    if (node.type === 'VariableDeclaration' && node.kind === 'var') { for (const d of node.declarations) declarePattern(d.id, scope); }
    if (node.type === 'FunctionDeclaration' && node.id) scope.names.add(node.id.name);
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === 'string') hoistVars(x, scope); }
      else if (v && typeof v.type === 'string') hoistVars(v, scope);
    }
  }
  function declarePattern(p, scope) {
    if (!p) return;
    switch (p.type) {
      case 'Identifier': scope.names.add(p.name); break;
      case 'ObjectPattern': for (const pr of p.properties) declarePattern(pr.type === 'RestElement' ? pr.argument : pr.value, scope); break;
      case 'ArrayPattern': for (const e of p.elements) declarePattern(e, scope); break;
      case 'RestElement': declarePattern(p.argument, scope); break;
      case 'AssignmentPattern': declarePattern(p.left, scope); break;
      default: break;
    }
  }
  function hoistBlock(body, scope) {
    for (const st of body || []) {
      if (!st) continue;
      if (st.type === 'VariableDeclaration' && st.kind !== 'var') { for (const d of st.declarations) declarePattern(d.id, scope); }
      if (st.type === 'ClassDeclaration' && st.id) scope.names.add(st.id.name);
      if (st.type === 'FunctionDeclaration' && st.id) scope.names.add(st.id.name);
      if (st.type === 'ImportDeclaration') { for (const s of st.specifiers) scope.names.add(s.local.name); }
      if (st.type === 'TryStatement' && st.handler && st.handler.param) declarePattern(st.handler.param, scope);
      if (st.type === 'TryStatement') hoistBlock(st.block && st.block.body, scope);
      if (st.type === 'ForStatement' || st.type === 'ForOfStatement' || st.type === 'ForInStatement') {
        const init = st.init || st.left;
        if (init && init.type === 'VariableDeclaration' && init.kind !== 'var') for (const d of init.declarations) declarePattern(d.id, scope);
      }
    }
  }

  function visit(node, scope) {
    if (!node || typeof node.type !== 'string') return;
    switch (node.type) {
      case 'Identifier': report(node, scope); return;
      case 'MemberExpression':
        visit(node.object, scope);
        if (node.computed) visit(node.property, scope);
        return;
      case 'Property':
        if (node.computed) visit(node.key, scope);
        visit(node.value, scope);
        return;
      case 'MethodDefinition':
        if (node.computed) visit(node.key, scope);
        visit(node.value, scope);
        return;
      case 'LabeledStatement': visit(node.body, scope); return;
      case 'BreakStatement': case 'ContinueStatement': return;
      case 'FunctionDeclaration':
        if (node.id) scope.names.add(node.id.name);
        visitFunction(node, scope);
        return;
      case 'FunctionExpression': case 'ArrowFunctionExpression':
        visitFunction(node, scope);
        return;
      case 'BlockStatement': {
        const s = newScope(scope, false);
        hoistBlock(node.body, s);
        for (const st of node.body) visit(st, s);
        return;
      }
      case 'ForStatement': case 'ForOfStatement': case 'ForInStatement': {
        const s = newScope(scope, false);
        const init = node.init || node.left;
        if (init && init.type === 'VariableDeclaration') for (const d of init.declarations) declarePattern(d.id, s);
        for (const k of Object.keys(node)) {
          if (['loc', 'start', 'end', 'type'].includes(k)) continue;
          const v = node[k];
          if (Array.isArray(v)) { for (const x of v) if (x && x.type) visit(x, s); }
          else if (v && v.type) visit(v, s);
        }
        return;
      }
      case 'CatchClause': {
        const s = newScope(scope, false);
        if (node.param) declarePattern(node.param, s);
        visit(node.body, s);
        return;
      }
      case 'ClassDeclaration': case 'ClassExpression': {
        if (node.id) scope.names.add(node.id.name);
        const s = newScope(scope, false);
        if (node.superClass) visit(node.superClass, s);
        for (const el of node.body.body || []) visit(el, s);
        return;
      }
      case 'VariableDeclaration':
        for (const d of node.declarations) {
          if (d.init) visit(d.init, scope);
          if (d.id && d.id.type === 'ObjectPattern') for (const p of d.id.properties) if (p.computed) visit(p.key, scope);
        }
        return;
      default: {
        for (const k of Object.keys(node)) {
          if (['loc', 'start', 'end', 'type'].includes(k)) continue;
          const v = node[k];
          if (Array.isArray(v)) { for (const x of v) if (x && x.type) visit(x, scope); }
          else if (v && v.type) visit(v, scope);
        }
      }
    }
  }

  function visitFunction(node, parent) {
    const s = newScope(parent, true);
    if (node.id) s.names.add(node.id.name);
    for (const p of node.params || []) declarePattern(p, s);
    hoistVars(node.body, s);
    if (node.body && node.body.type === 'BlockStatement') {
      hoistBlock(node.body.body, s);
      for (const st of node.body.body) visit(st, s);
    } else if (node.body) {
      visit(node.body, s);
    }
  }

  const top = newScope(null, true);
  hoistVars(ast, top);
  hoistBlock(ast.body, top);
  for (const st of ast.body) visit(st, top);
  return [...found.entries()].map(([name, line]) => ({ name, line }));
}

module.exports = { parse, walk, exports, callCount, calleeCounts, freeNames, FUNCTION_TYPES, isFnNode };
