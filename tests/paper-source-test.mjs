import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readPaper } from '../scripts/paper-source.mjs';

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'figweft-source-'));
  const root = process.env.FIGWEFT_ALLOWED_ROOT;
  process.env.FIGWEFT_ALLOWED_ROOT = dir;
  t.after(async () => {
    if (root === undefined) delete process.env.FIGWEFT_ALLOWED_ROOT;
    else process.env.FIGWEFT_ALLOWED_ROOT = root;
    await fs.rm(dir, { recursive: true, force: true });
  });
  return async (name, text) => {
    const file = path.join(dir, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
    return file;
  };
}

test('LaTeX preserves section, line and source for nested relative includes, comments and formatting', async t => {
  const write = await fixture(t);
  const main = await write('paper.tex', String.raw`\documentclass{article}
\title[Short]{The \textbf{Caf\'{e}} Scheduler}
\newcommand{\ignore}{\input{secret}}
\begin{document}
\begin{abstract}
A scheduler balances work.
\end{abstract}
\section{System \textit{Architecture}}\label{sec:arch}
% \input{private}
\include{chapters/design}
\end{document}
No more text.`);
  await write('chapters/design.tex', String.raw`\textbf{Gateway} sends jobs to
the \emph{Scheduler}. % hidden
\input{worker.tex}
\input chapters/extra
\begin{verbatim}
\input{secret}
\end{verbatim}
\begin{thebibliography}{1}
Bad citation.
\end{thebibliography}`);
  await write('chapters/worker.tex', String.raw`\subsection*{系统设计}
调度器将任务
分配给工作节点。

\begin{figure}[t]
\includegraphics[width=10cm]{figures/a.pdf}
\caption{Scheduler $\rightarrow$ Worker}
\end{figure}`);
  await write('chapters/extra.tex', String.raw`The GPU\_1 worker reports 50\% utilization.\cite{other}`);
  const result = await readPaper(main);
  assert.deepEqual(result, {
    format: 'latex',
    title: 'The Café Scheduler',
    warnings: [],
    passages: [
      { id: 'p1', text: 'A scheduler balances work.', section: 'Abstract', file: 'paper.tex', line: 6 },
      { id: 'p2', text: 'Gateway sends jobs to the Scheduler.', section: 'System Architecture', file: path.join('chapters', 'design.tex'), line: 1 },
      { id: 'p3', text: '调度器将任务分配给工作节点。', section: '系统设计', file: path.join('chapters', 'worker.tex'), line: 2 },
      { id: 'p4', text: 'Scheduler → Worker', section: '系统设计', file: path.join('chapters', 'worker.tex'), line: 7 },
      { id: 'p5', text: 'The GPU_1 worker reports 50% utilization.', section: '系统设计', file: path.join('chapters', 'extra.tex'), line: 1 },
    ],
  });
});

test('Long paragraphs split at sentence boundaries and retain source locations', async t => {
  const write = await fixture(t);
  const sentence = 'Gateway sends data to Scheduler.';
  const text = Array(160).fill(sentence).join(' ');
  const file = await write('long.tex', '\\title{' + 'X'.repeat(400) + '}\n\\section{' + 'Y'.repeat(400) + '}\n' + text);
  const { title, passages } = await readPaper(file);
  assert.equal(title.length, 240);
  assert.equal(passages.map(p => p.text).join(' '), text);
  for (const p of passages) {
    assert.ok(p.text.length <= 2400 && p.text.endsWith(sentence));
    assert.equal(p.section.length, 160);
    assert.equal(p.line, 3);
  }
});

test('Fixed system-name macros in the preamble survive without expanding commands', async t => {
  const write = await fixture(t);
  await write('names.tex', '\\newcommand{\\sys}{\\textsc{MiniCache}\\xspace}\n\\def\\backend{Worker}\n\\newcommand{\\dynamic}{\\input{hidden}}');
  const paper = await write('main.tex', '\\input{names}\n\\title{\\sys{} Design}\n\\begin{document}\n\\sys{} sends results to \\backend.\\dynamic\n\\end{document}');
  const { title, warnings, passages } = await readPaper(paper);
  assert.equal(title, 'MiniCache Design');
  assert.deepEqual(warnings, []);
  assert.deepEqual(passages.map(p => p.text), ['MiniCache sends results to Worker.']);
});

test('LaTeX skips cycles, external paths, missing files and unsupported extensions', async t => {
  const write = await fixture(t);
  const main = await write('paper/main.tex', String.raw`\input{child}
\input{../other}
\input{missing}
\input{secret.txt}`);
  await write('other.tex', 'Unexpected.');
  await write('paper/secret.txt', 'Unexpected.');
  await write('paper/child.tex', String.raw`Local text.
\input{main}`);
  const result = await readPaper(main);
  assert.deepEqual(result.passages.map(p => p.text), ['Local text.']);
  assert.equal(result.warnings.length, 4);
  assert.match(result.warnings[0], /cyclic/u);
});

test('LaTeX does not follow symlinks outside the project, even within the allowed root', { skip: process.platform === 'win32' }, async t => {
  const write = await fixture(t);
  const main = await write('paper/main.tex', String.raw`Local text.
\input{external}`);
  const external = await write('external.tex', 'Unexpected.');
  await fs.symlink(external, path.join(path.dirname(main), 'external.tex'));
  const result = await readPaper(main);
  assert.equal(result.warnings.length, 1);
  assert.deepEqual(result.passages.map(p => p.text), ['Local text.']);
});

test('Paper input enforces configured root and reports empty, oversized and unsupported sources', async t => {
  const write = await fixture(t);
  const paper = await write('allowed/empty.tex', String.raw`\title{Only}
% only comments and other metadata`);
  process.env.FIGWEFT_ALLOWED_ROOT = path.dirname(paper);
  await assert.rejects(readPaper(await write('other.tex', 'Outside.')), /FIGWEFT_ALLOWED_ROOT/u);
  await assert.rejects(readPaper(paper), /No readable LaTeX/u);
  await assert.rejects(readPaper(await write('allowed/paper.tex', 'x'.repeat(4 * 1024 * 1024 + 1))), /4 MiB/u);
  await assert.rejects(readPaper(await write('allowed/text.txt', 'Text.')), /\.pdf or \.tex/u);
  await assert.rejects(readPaper('paper.tex'), /absolute path/u);
});

// Minimal ASCII PDF with a real cross-reference table and one page per stream.
function pdf(pages) {
  const refs = pages.map((_, i) => (4 + i * 2) + ' 0 R');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count ' + pages.length + ' /Kids [' + refs.join(' ') + '] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  for (const lines of pages) {
    const stream = lines.map(([y, text]) => 'BT /F1 12 Tf 50 ' + y + ' Td (' + text + ') Tj ET\n').join('');
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ' + (objects.length + 2) + ' 0 R >>');
    objects.push('<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream');
  }
  let body = '%PDF-1.4\n';
  let xref = 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n';
  for (const [index, object] of objects.entries()) {
    xref += String(body.length).padStart(10, '0') + ' 00000 n \n';
    body += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
  }
  return body + xref + 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + body.length + '\n%%EOF\n';
}

test('Poppler PDF extraction keeps physical pages, joins wrapped text, drops references and reports scans', {
  skip: spawnSync('pdftotext', ['-v']).status !== 0 && 'Install Poppler to exercise real PDF extraction',
}, async t => {
  const write = await fixture(t);
  const paper = await write('paper.pdf', pdf([
    [[760, 'Adaptive Scheduling'], [746, 'A. Researcher'], [732, 'author@example.org'], [680, 'Abstract'],
      [660, 'We study scheduling.'], [620, '3 System Architecture'], [600, 'Gateway sends jobs to the sched-'], [586, 'uler.']],
    [[760, '3.1'], [746, 'Job Placement'], [720, '1. Scheduler dispatches work'], [706, 'to Worker.'],
      [692, '2. Worker reports results to Client.'], [640, 'References'], [620, 'Bad citation.']],
  ]));
  const result = await readPaper(paper);
  assert.equal(result.format, 'pdf');
  assert.equal(result.title, 'Adaptive Scheduling');
  assert.deepEqual(result.passages.map(p => [p.page, p.section, p.text]), [
    [1, 'Abstract', 'We study scheduling.'],
    [1, 'System Architecture', 'Gateway sends jobs to the scheduler.'],
    [2, 'Job Placement', '1. Scheduler dispatches work to Worker.'],
    [2, 'Job Placement', '2. Worker reports results to Client.'],
  ]);
  const cli = fileURLToPath(new URL('../scripts/figweft.mjs', import.meta.url));
  const out = path.join(path.dirname(paper), 'figure.svg');
  const resultCLI = spawnSync(process.execPath, [cli, 'paper', 'architecture', paper, '--output', out], { encoding: 'utf8' });
  assert.equal(resultCLI.status, 0, resultCLI.stderr);
  const diagram = JSON.parse(resultCLI.stdout).result;
  assert.deepEqual(diagram.graph.edges.map(e => e.label), ['jobs', 'work', 'results']);
  assert.deepEqual(diagram.evidence.map(e => e.page), [1, 2, 2]);
  assert.equal((await fs.readFile(out, 'utf8')).match(/marker-end=/gu).length, 3);
  await assert.rejects(readPaper(await write('blank.pdf', pdf([[]]))), /OCR/u);
});
