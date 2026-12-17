import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { checkFileArgs } from './file-access.mjs';

const MiB = 1024 * 1024;
const references = /^(?:references|bibliography|works cited|参考文献|參考文獻)$/iu;
const maxPassage = 2400;

function addPassage(result, text, section, location) {
  text = text.replace(/\s+/gu, ' ').trim();
  while (text) {
    let end = maxPassage;
    if (text.length > maxPassage) {
      const prefix = text.slice(0, maxPassage);
      const stops = prefix.matchAll(/[。！？]|[.?!](?= )/gu);
      let last = 0;
      for (const m of stops) last = m.index + 1;
      end = last || prefix.lastIndexOf(' ') + 1 || maxPassage;
      if (/[\uD800-\uDBFF]/u.test(prefix[end - 1])) end--;
    }
    const part = text.slice(0, end).trim();
    text = text.slice(end).trimStart();
    if (!/[\p{L}\p{N}]/u.test(part)) continue;
    if (result.passages.length >= 20000) throw new Error('Too many paper passages. Select a shorter excerpt.');
    result.passages.push({ id: 'p' + (result.passages.length + 1), text: part, section, ...location });
  }
}

const commonHeading = /^(?:abstract|introduction|related work|background|(?:system |model |execution |architecture )?(?:architecture|design|overview)|methods?|methodology|implementation|evaluation|experiments?|conclusions?|摘要|引言|背景|相关工作|系统架构|系统设计|总体架构|方法|实现|实验|总结)$/iu;

function pdfHeading(line) {
  const match = /^(?:(\d{1,2}(?:\.\d+)*\.?|[IVX]+\.?)\s+|第[一二三四五六七八九十\d]+[章节]\s*)(.+)$/u.exec(line);
  const heading = match?.[2] ?? line;
  if (references.test(heading) || commonHeading.test(heading)) return heading;
  // A sentence starting with "1. " belongs to a numbered list. Keep it as
  // evidence, including its subject, even if it wraps before the first verb.
  if (!match || /^\d+\.$/u.test(match[1])) return;
  if (heading.length < 90 && heading.split(/\s+/u).length <= 10 &&
      /^[\p{Lu}\p{Script=Han}]/u.test(heading) && !/[.!?,。！？，；：]/u.test(heading)) return heading;
}

function pageMargins(pages) {
  const counts = new Map();
  for (const lines of pages) {
    for (const line of new Set([...lines.slice(0, 3), ...lines.slice(-3)])) {
      if (line.length >= 16) counts.set(line, (counts.get(line) || 0) + 1);
    }
  }
  return new Set([...counts].filter(([, count]) => count >= 3).map(([line]) => line));
}

// Poppler's default reading order handles columns. Keep form feeds for citations.
async function readPdf(file, result) {
  let stdout;
  try {
    ({ stdout } = await promisify(execFile)('pdftotext', ['-enc', 'UTF-8', file, '-'], {
      timeout: 30000, maxBuffer: 8 * MiB, windowsHide: true,
    }));
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error('PDF input requires Poppler (pdftotext) on PATH. Install Poppler or use the LaTeX source.');
    }
    if (error.killed || error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
      throw new Error('PDF extraction exceeded 30 seconds or 8 MiB of text. Select a shorter excerpt.');
    }
    throw new Error('Cannot extract PDF text. Check for a damaged or encrypted PDF. ' + (error.stderr || '').trim().slice(0, 300));
  }
  const rawPages = stdout.split('\f', 2002);
  if (rawPages.length > 2001) throw new Error('PDF exceeds 2,000 pages. Select a shorter excerpt.');
  const pages = rawPages.map(page => page.trim().split(/\r?\n/u).map(line => line.trim()));
  const repeated = pageMargins(pages);
  let section = '';
  for (const [index, lines] of pages.entries()) {
    let paragraph = '';
    const flush = () => {
      addPassage(result, paragraph, section, { page: index + 1 });
      paragraph = '';
    };
    // Title, authors and affiliation often share a single Poppler paragraph.
    // Preserve the first title line without appending the author block.
    let start = 0;
    if (!index) {
      const first = lines[0];
      if (first.length >= 4 && first.length <= 240 && !pdfHeading(first) && !/[.!?。！？]$|@/u.test(first)) {
        result.title = first;
        const abstract = lines.slice(0, 24).findIndex(line => /^(?:abstract|摘要)$/iu.test(line));
        if (abstract > 0) start = abstract;
      }
    }
    for (let i = start; i < lines.length; i++) {
      const line = lines[i];
      if ((i < 3 || i >= lines.length - 3) && repeated.has(line)) continue;
      let heading = pdfHeading(line);
      if (/^\d{1,2}(?:\.\d+)+$/u.test(line)) {
        const next = i + (lines[i + 1] ? 1 : 2);
        if (lines[next]) {
          heading = pdfHeading(line + ' ' + lines[next]);
          if (heading) i = next;
        }
      }
      if (heading) {
        flush();
        if (references.test(heading)) return;
        section = heading;
        continue;
      }
      if (!line || /^(?:page\s+)?\d+(?:\s*(?:of|\/)\s*\d+)?$/iu.test(line)) {
        flush();
        continue;
      }
      if (/^(?:\(?\d+[.)]|[•‣])\s+/u.test(line)) flush();
      if (/\p{Ll}[-\u00ad]$/u.test(paragraph) && /^\p{Ll}/u.test(line)) {
        paragraph = paragraph.slice(0, -1) + line;
      } else {
        const join = /[\p{Script=Han}，。：、]$/u.test(paragraph) && /^\p{Script=Han}/u.test(line);
        paragraph += (paragraph && !join ? ' ' : '') + line;
      }
    }
    flush();
  }
}

// Read a braced argument, including nested formatting and escaped braces.
function argument(source, start, open = '{', close = '}') {
  while (/\s/u.test(source[start])) start++;
  if (source[start] !== open) return;
  let depth = 1;
  for (let i = start + 1; i < source.length; i++) {
    if (source[i] === '\\') i++;
    else if (source[i] === open) depth++;
    else if (source[i] === close && --depth === 0) return { value: source.slice(start + 1, i), end: i + 1 };
  }
  throw new Error('Unclosed LaTeX argument. Check the source near ' + source.slice(start, start + 60));
}

const commands = {
  to: '→', rightarrow: '→', longrightarrow: '→', Rightarrow: '→', Longrightarrow: '→',
  leftarrow: '←', Leftarrow: '←', leftrightarrow: '↔', Leftrightarrow: '↔',
  LaTeX: 'LaTeX', TeX: 'TeX', ie: 'i.e.', eg: 'e.g.', quad: ' ', qquad: ' ', newline: ' ',
};
const accents = { "'": '\u0301', '"': '\u0308', '^': '\u0302', '~': '\u0303' };

function plainText(text, names) {
  return text
    .replace(/\\(['"^~])\{?([A-Za-z])\}?/gu, (_, accent, letter) => (letter + accents[accent]).normalize())
    .replace(/\\([a-zA-Z]+)\*?/gu, (_, cmd) => Object.hasOwn(commands, cmd) ? commands[cmd] : names.get(cmd) ?? '')
    .replace(/(?<!\\)[{}$~]/gu, ch => ch === '~' ? ' ' : '')
    .replace(/\\([&%_#$])/gu, '$1')
    .replace(/\\[\\,;:! ]/gu, ' ')
    .replace(/(\p{Script=Han})[ \t]*\n[ \t]*(?=\p{Script=Han})/gu, '$1')
    .replace(/\s+/gu, ' ').trim();
}

const ignored = new Set([
  'verbatim', 'Verbatim', 'lstlisting', 'minted', 'comment', 'tikzpicture', 'pgfpicture',
  'equation', 'align', 'displaymath', 'gather', 'eqnarray', 'multline', 'algorithm', 'algorithmic',
  'table', 'tabular', 'tabularx', 'longtable', 'thebibliography', 'filecontents',
]);
const metadata = /^(?:label|(?:auto|eq|page|c|C)?ref|[a-zA-Z]*cite[a-zA-Z]*|url|href|includegraphics|bibliography|bibliographystyle|author|affiliation|date|thanks|footnote|email|address|documentclass|usepackage|vspace|hspace|lstinputlisting)$/u;
const headingCommand = /^(?:chapter|(?:sub){0,2}section|(?:sub)?paragraph)$/u;

async function readLatex(main, result) {
  const root = path.dirname(main);
  const visited = new Set();
  const names = new Map();
  let section = '';
  let total = 0;
  let attempts = 0;

  function inside(candidate) {
    const rel = path.relative(root, candidate);
    return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
  }

  async function include(name, parent, depth, preamble) {
    if (++attempts > 128 || depth > 24) throw new Error('Too many LaTeX includes. Select a smaller source tree.');
    const target = path.extname(name) ? name : name + '.tex';
    if (name && !path.isAbsolute(target) && !/[\\#$\0]/u.test(name) && /\.tex$/iu.test(target)) {
      for (const base of new Set([path.dirname(parent), root])) {
        const candidate = path.resolve(base, target);
        if (!inside(candidate)) continue;
        let file;
        try {
          file = await fs.realpath(candidate);
        } catch (error) {
          if (error.code === 'ENOENT') continue;
          throw error;
        }
        if (!inside(file) || !/\.tex$/iu.test(file)) break;
        if (visited.has(file)) {
          result.warnings.push('Skipped repeated or cyclic LaTeX include: ' + name.slice(0, 160));
          return;
        }
        await visit(file, depth, preamble);
        return;
      }
    }
    result.warnings.push('Skipped missing or unsupported LaTeX include (use local .tex files under the main directory): ' + name.slice(0, 160));
  }

  async function visit(file, depth, preamble) {
    visited.add(file);
    const info = await fs.stat(file);
    if (!info.isFile() || total + info.size > 4 * MiB) throw new Error('LaTeX input must contain regular files totalling at most 4 MiB.');
    const raw = await fs.readFile(file, 'utf8');
    total += Buffer.byteLength(raw);
    if (total > 4 * MiB) throw new Error('LaTeX input exceeds 4 MiB.');
    const source = raw.replace(/\r\n?/gu, '\n').replace(/\\.|%[^\n]*/gu, match => match[0] === '%' ? '' : match);
    const relative = path.relative(root, file);
    if (!depth) preamble = /\\begin\s*\{document\}/u.test(source);
    let paragraph = '';
    let line = 1;
    let startLine = 1;
    let cursor = 0;
    const append = value => {
      if (preamble) return;
      if (!paragraph) {
        const offset = value.search(/\S/u);
        if (offset < 0) return;
        startLine = line + (value.slice(0, offset).match(/\n/gu) || []).length;
        value = value.slice(offset);
      }
      paragraph += value;
    };
    const advance = end => {
      line += (source.slice(cursor, end).match(/\n/gu) || []).length;
      cursor = end;
    };
    const flush = () => {
      addPassage(result, plainText(paragraph, names), section, { file: relative, line: startLine });
      paragraph = '';
    };
    // Scan structural commands without executing TeX or expanding arbitrary macros.
    const tokens = /\n[ \t]*\n|\\(?:[a-zA-Z]+\*?|.)/gu;
    for (;;) {
      tokens.lastIndex = cursor;
      const match = tokens.exec(source);
      const end = match?.index ?? source.length;
      append(source.slice(cursor, end));
      advance(end);
      if (!match) break;
      const cmd = match[0].slice(1).replace(/\*$/u, '');
      let next = tokens.lastIndex;
      if (match[0][0] === '\n' || cmd === 'par' || cmd === 'item') {
        flush();
        advance(next);
        continue;
      }

      if (cmd === '[' || cmd === '(') {
        const close = source.indexOf(cmd === '[' ? '\\]' : '\\)', next);
        if (close >= 0) {
          append(cmd === '(' ? source.slice(next, close) : ' ');
          advance(close + 2);
          continue;
        }
      }
      if (cmd === 'newcommand' || cmd === 'renewcommand' || cmd === 'providecommand' || cmd === 'def' || cmd === 'write') {
        const name = argument(source, next);
        const rawName = name?.value ?? /^\s*(?:\\[a-zA-Z]+(?:#\d)*|\d+)/u.exec(source.slice(next))?.[0] ?? '';
        next = name?.end ?? next + rawName.length;
        const params = argument(source, next, '[', ']');
        next = params?.end ?? next;
        next = argument(source, next, '[', ']')?.end ?? next;
        const body = argument(source, next);
        // Systems papers often use a literal name such as \newcommand{\sys}{\textsc{Cache}}.
        // Store only fixed labels, never commands, parameters or nested macro calls.
        if (body && body.value.length <= 96 && !params && cmd !== 'write' && /^\\[a-zA-Z]+$/u.test(rawName.trim())) {
          const literal = body.value.replace(/\\(?:textsc|textbf|textit|textsf|texttt|emph|xspace)\b|[{}]/gu, '').trim();
          if (/^[\p{L}\p{N} ._+-]{1,48}$/u.test(literal)) names.set(rawName.trim().slice(1), literal);
        }
        advance(body?.end ?? next);
        continue;
      }
      if (cmd === 'begin' || cmd === 'end') {
        const env = argument(source, next);
        if (env) {
          const tag = env.value.replace(/\*$/u, '');
          if (cmd === 'begin' && ignored.has(tag)) {
            const closing = '\\end{' + env.value + '}';
            const close = source.indexOf(closing, env.end);
            if (close < 0) throw new Error('Missing ' + closing + ' in ' + relative);
            advance(close + closing.length);
            continue;
          }
          if (tag === 'document' || tag === 'abstract' || tag === 'figure') flush();
          if (tag === 'document' && cmd === 'end') break;
          if (tag === 'document') preamble = false;
          if (tag === 'abstract') section = cmd === 'begin' ? 'Abstract' : '';
          next = env.end;
          if (cmd === 'begin') next = argument(source, next, '[', ']')?.end ?? next;
        }
      } else if (cmd === 'input' || cmd === 'include') {
        const arg = argument(source, next);
        const name = arg?.value ?? /^\s*([^\s{}\\]+)/u.exec(source.slice(next))?.[0] ?? '';
        flush();
        await include(name.trim(), file, depth + 1, preamble);
        next = arg?.end ?? next + name.length;
      } else if (cmd === 'title' || headingCommand.test(cmd) || metadata.test(cmd) || cmd === 'caption') {
        next = argument(source, next, '[', ']')?.end ?? next;
        next = argument(source, next, '[', ']')?.end ?? next;
        const arg = argument(source, next);
        if (arg) {
          if (cmd === 'title') result.title = plainText(arg.value, names);
          else if (headingCommand.test(cmd) && !preamble) {
            flush();
            section = plainText(arg.value, names).slice(0, 160).toWellFormed();
            if (references.test(section)) break;
          } else if (cmd === 'caption') {
            flush();
            append(arg.value);
            flush();
          }
          next = arg.end;
        }
      } else if (!['maketitle', 'centering', 'noindent'].includes(cmd)) {
        append(match[0]);
      }
      advance(next);
    }
    flush();
  }
  await visit(main, 0);
}

export async function readPaper(inputPath) {
  if (typeof inputPath !== 'string' || !path.isAbsolute(inputPath)) {
    throw new Error('Provide an absolute path to a local .pdf or .tex file.');
  }
  const { input_path } = await checkFileArgs({ input_path: inputPath });
  const file = await fs.realpath(input_path);
  const extension = path.extname(file).toLowerCase();
  if (!['.pdf', '.tex'].includes(extension)) throw new Error('Paper input must be a .pdf or .tex file.');
  const info = await fs.stat(file);
  if (!info.isFile()) throw new Error('Paper input must be a regular file.');
  const result = { format: extension === '.pdf' ? 'pdf' : 'latex', title: '', passages: [], warnings: [] };
  if (result.format === 'pdf') {
    if (info.size > 128 * MiB) throw new Error('PDF input exceeds 128 MiB. Select a shorter excerpt.');
    await readPdf(file, result);
  } else {
    await readLatex(file, result);
  }
  if (!result.passages.length) {
    throw new Error(result.format === 'pdf'
      ? 'No extractable PDF text. Run OCR on scanned pages or provide the LaTeX source.'
      : 'No readable LaTeX passages. Check the document body and local .tex includes. ' + result.warnings.slice(0, 2).join(' '));
  }
  result.title = (result.title || path.parse(file).name).slice(0, 240).toWellFormed();
  return result;
}
