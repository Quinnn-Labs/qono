// Finding maths in text, and writing small formulas with proper symbols.
//
// Display maths ($$…$$, \[…\], or a line that is plainly LaTeX, as when a
// PDF printed its formulas as source) is typeset by MathBlock. Maths inside a
// sentence ($…$, \(…\)) can't hold a typeset formula on a phone, so it is
// written with Unicode symbols instead: x², α, ½, √(x), ×.

export type Piece = { kind: 'text' | 'math'; value: string };

/** Splits a paragraph into text and inline maths. */
export function inlineMath(s: string): Piece[] {
  const out: Piece[] = [];
  // \( … \)  or  $ … $ (not $$, not money such as "$5 and $10").
  const re = /\\\((.+?)\\\)|(?<![\\$\w])\$(?!\s)([^$\n]+?)(?<!\s)\$(?![\d$])/g;
  let last = 0;
  for (let m: RegExpExecArray | null; (m = re.exec(s)); ) {
    if (m.index > last) out.push({ kind: 'text', value: s.slice(last, m.index) });
    out.push({ kind: 'math', value: m[1] ?? m[2] });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ kind: 'text', value: s.slice(last) });
  return out;
}

/** True if s has inline maths worth converting. */
export function hasInlineMath(s: string): boolean {
  return inlineMath(s).some((p) => p.kind === 'math');
}

/** Display maths that fills a whole line, without its delimiters; else null. */
export function displayMath(line: string): string | null {
  const s = line.trim();
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^\$\$([\s\S]+)\$\$$/))) return m[1].trim();
  if ((m = s.match(/^\\\[([\s\S]+)\\\]$/))) return m[1].trim();
  return looksLikeTeX(s) ? s : null;
}

/** Commands that only LaTeX maths uses: a line with one, and little prose, is a formula. */
const mathCommand = /\\(begin|end|frac|tfrac|dfrac|sqrt|left|right|sum|prod|int|oint|lim|cdot|times|pm|mp|leq|geq|neq|approx|infty|partial|nabla|alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Sigma|Phi|Psi|Omega|vec|hat|bar|dot|mathbf|mathrm|mathbb|text|quad|cos|sin|tan|log|ln|exp)\b/g;

function looksLikeTeX(s: string): boolean {
  if (s.length < 3 || s.length > 600) return false;
  // Braced sub- and superscripts (v_{world}) and spacing commands (\, \;)
  // are as telling as named commands.
  const commands = (s.match(mathCommand)?.length ?? 0) + (s.match(/[_^]\{|\\[,;:!]/g)?.length ?? 0);
  if (commands === 0) return false;
  // Prose has many plain words; a formula has few once commands, and the
  // words inside sub- and superscripts and \text{}, are removed.
  const bare = s.replace(/(?:[_^]|\\(?:text|mathrm|operatorname))\{[^{}]*\}/g, ' ').replace(/\\[a-zA-Z]+/g, ' ');
  const words = bare.match(/[A-Za-z]{4,}/g)?.length ?? 0;
  if (/\\begin\{|\\frac|\\tfrac|\\left/.test(s)) return words <= 4;
  // A short equation with one command and no prose, such as \tau = r \times F.
  if (commands === 1) return words === 0 && s.length <= 80 && s.includes('=');
  return words <= 2 && /=|\\[a-zA-Z]/.test(s);
}

/** How far a piece of LaTeX is from closing: open braces, \begin and \left. */
function openness(s: string): number {
  const count = (re: RegExp) => s.match(re)?.length ?? 0;
  return (
    count(/(?<!\\)\{/g) - count(/(?<!\\)\}/g) + count(/\\begin\{/g) - count(/\\end\{/g) + count(/\\left\b/g) - count(/\\right\b/g)
  );
}

export type Block = { kind: 'math'; tex: string } | { kind: 'line'; text: string };

/**
 * Groups lines into display formulas and ordinary lines. A formula may run
 * over several lines: between $$ … $$ or \[ … \], or a LaTeX line whose
 * braces, \begin and \left don't close until a later line, as when a PDF's
 * text breaks a long formula.
 */
export function blocks(lines: string[]): Block[] {
  const out: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const s = line.trim();
    // $$ or \[ opening a formula that closes on a later line.
    const fence = s === '$$' || (s.startsWith('$$') && !s.slice(2).includes('$$')) ? '$$' : s === '\\[' || (s.startsWith('\\[') && !s.includes('\\]')) ? '\\]' : null;
    if (fence) {
      const body = [s.replace(/^\$\$|^\\\[/, '')];
      let j = i + 1;
      while (j < lines.length && !lines[j].includes(fence)) body.push(lines[j++]);
      if (j < lines.length) body.push(lines[j].slice(0, lines[j].indexOf(fence)));
      out.push({ kind: 'math', tex: body.join('\n').trim() });
      i = j;
      continue;
    }
    if (displayMath(s) !== null || (/\\(begin|left|frac|tfrac)\b/.test(s) && openness(s) > 0)) {
      let tex = s;
      let j = i;
      while (openness(tex) > 0 && j + 1 < lines.length && j - i < 12) tex += ' ' + lines[++j].trim();
      const inner = displayMath(tex);
      if (inner !== null) {
        out.push({ kind: 'math', tex: inner });
        i = j;
        continue;
      }
    }
    out.push({ kind: 'line', text: line });
  }
  return out;
}

/**
 * A line with its inline maths written in Unicode symbols: maths between
 * delimiters, and LaTeX a model or a PDF left in the prose without them,
 * such as "velocity \omega is zero".
 */
export function withSymbols(s: string): string {
  return inlineMath(s)
    .map((p) => (p.kind === 'math' ? unicode(p.value) : bareMath(p.value)))
    .join('');
}

// Commands written with arguments, which unicode() reads.
const argCommands = ['frac', 'tfrac', 'dfrac', 'sqrt', 'text', 'mathrm', 'mathbf', 'mathit', 'mathbb', 'operatorname', 'boldsymbol', 'vec', 'hat', 'bar', 'dot'];
// The symbol commands, without the punctuation ones (\, \{), which prose has.
// Built on first use: `symbols` is declared further down the file.
let known: Set<string> | null = null;

/**
 * Prose with stray LaTeX: each word holding a command unicode() knows is
 * written in symbols. A word runs on until its braces close, so
 * "\text{rad s}" stays whole. Other backslashes, such as "\n" in code, are
 * left as they are.
 */
function bareMath(s: string): string {
  if (!s.includes('\\')) return s;
  const words = s.split(/(\s+)/);
  let out = '';
  for (let i = 0; i < words.length; i++) {
    let word = words[i];
    let depth = (word.match(/\{/g)?.length ?? 0) - (word.match(/\}/g)?.length ?? 0);
    while (depth > 0 && i + 2 < words.length) {
      word += words[++i] + words[++i];
      depth = (word.match(/\{/g)?.length ?? 0) - (word.match(/\}/g)?.length ?? 0);
    }
    const commands = [...word.matchAll(/\\([a-zA-Z]+)/g)].map((m) => m[1]);
    known ??= new Set([...Object.keys(symbols).filter((k) => /^[a-zA-Z]+$/.test(k)), ...argCommands, 'left', 'right']);
    const names = known;
    out += commands.length > 0 && commands.every((c) => names.has(c)) ? unicode(word) : word;
  }
  return out;
}

// ---- Small formulas as Unicode ----

const symbols: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ',
  iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ',
  phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
  Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω', times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', leq: '≤', le: '≤', geq: '≥',
  ge: '≥', neq: '≠', ne: '≠', approx: '≈', equiv: '≡', propto: '∝', infty: '∞', to: '→', rightarrow: '→', leftarrow: '←',
  Rightarrow: '⇒', Leftrightarrow: '⇔', sum: 'Σ', prod: 'Π', int: '∫', partial: '∂', nabla: '∇', in: '∈', notin: '∉',
  subset: '⊂', cup: '∪', cap: '∩', forall: '∀', exists: '∃', degree: '°', circ: '°', ldots: '…', cdots: '⋯', dots: '…',
  quad: '  ', qquad: '    ', ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ', '{': '{', '}': '}', '%': '%', '$': '$',
  sin: 'sin', cos: 'cos', tan: 'tan', log: 'log', ln: 'ln', exp: 'exp', lim: 'lim', max: 'max', min: 'min',
};

const sup: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ', T: 'ᵀ', x: 'ˣ', y: 'ʸ', a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ',
  e: 'ᵉ', k: 'ᵏ', m: 'ᵐ', t: 'ᵗ',
};
const sub: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', n: 'ₙ', o: 'ₒ', r: 'ᵣ', t: 'ₜ',
  x: 'ₓ', m: 'ₘ', p: 'ₚ', s: 'ₛ',
};

/** Reads one argument at i: a {group} or a single character or command. Returns [text, next index]. */
function arg(s: string, i: number): [string, number] {
  while (s[i] === ' ') i++;
  if (s[i] === '{') {
    let depth = 0;
    for (let j = i; j < s.length; j++) {
      if (s[j] === '{') depth++;
      else if (s[j] === '}' && --depth === 0) return [s.slice(i + 1, j), j + 1];
    }
    return [s.slice(i + 1), s.length];
  }
  if (s[i] === '\\') {
    const m = s.slice(i).match(/^\\([a-zA-Z]+|.)/);
    if (m) return [m[0], i + m[0].length];
  }
  return [s[i] ?? '', i + 1];
}

function script(text: string, map: Record<string, string>, mark: string): string {
  const plain = unicode(text);
  const all = [...plain].every((c) => map[c]);
  if (all) return [...plain].map((c) => map[c]).join('');
  return plain.length === 1 ? `${mark}${plain}` : `${mark}(${plain})`;
}

const simple = (x: string) => /^[\w.·]+$/.test(x);

/** A LaTeX formula written with Unicode symbols, for use inside a sentence. */
export function unicode(tex: string): string {
  let out = '';
  for (let i = 0; i < tex.length; ) {
    const c = tex[i];
    if (c === '\\') {
      const m = tex.slice(i).match(/^\\([a-zA-Z]+|.)/);
      if (!m) {
        i++;
        continue;
      }
      const name = m[1];
      i += m[0].length;
      if (name === 'frac' || name === 'tfrac' || name === 'dfrac') {
        const [a, j] = arg(tex, i);
        const [b, k] = arg(tex, j);
        i = k;
        const [ua, ub] = [unicode(a), unicode(b)];
        const half: Record<string, string> = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾' };
        out += half[`${ua}/${ub}`] ?? `${simple(ua) ? ua : `(${ua})`}/${simple(ub) ? ub : `(${ub})`}`;
      } else if (name === 'sqrt') {
        const [a, j] = arg(tex, i);
        i = j;
        const ua = unicode(a);
        out += simple(ua) ? `√${ua}` : `√(${ua})`;
      } else if (['text', 'mathrm', 'mathbf', 'mathit', 'mathbb', 'operatorname', 'boldsymbol', 'vec', 'hat', 'bar', 'dot'].includes(name)) {
        const [a, j] = arg(tex, i);
        i = j;
        const ua = name === 'text' || name === 'mathrm' || name === 'operatorname' ? a : unicode(a);
        out += name === 'vec' ? `${ua}⃗` : name === 'hat' ? `${ua}̂` : name === 'bar' ? `${ua}̄` : name === 'dot' ? `${ua}̇` : ua;
      } else if (name === 'left' || name === 'right' || name === 'big' || name === 'Big' || name === 'displaystyle') {
        // Sizing only: the bracket that follows is kept.
      } else {
        out += symbols[name] ?? name;
      }
    } else if (c === '^' || c === '_') {
      const [a, j] = arg(tex, i + 1);
      i = j;
      out += script(a, c === '^' ? sup : sub, c);
    } else if (c === '{' || c === '}') {
      i++;
    } else if (c === '~') {
      out += ' ';
      i++;
    } else {
      out += c;
      i++;
    }
  }
  return out.replace(/ {2,}/g, ' ');
}
