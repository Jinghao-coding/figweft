# Architecture fidelity pilot

This diagnostic asks whether a diagram lets a reader distinguish two execution rules with the same directed endpoints. One selected mechanism from each of ten systems papers forms the unit of analysis. It is a development set, chosen for clear evidence and contrasting bindings. Scores are descriptive. The cases do not estimate the prevalence of errors in published papers or systems diagrams in general.

## Protocol

1. **Freeze two facts per paper.** Record the publication, physical PDF pages, an anchor, the scope, two directed endpoint pairs and the payload, trigger or phase associated with each pair. Use an explicit state transition for a state machine. Record the controlled abstractions in the case notes. A source passage identifies where to check the claim. Its ID alone cannot establish entailment.
2. **Test the paper reader and local rules on the actual PDF.** Keep the complete graph, warnings, source fingerprint and passage IDs. Check whether a target pair occurs in the whole-paper result. Separately apply the rules to just the designated pages. Measure literal directed endpoint coverage after case and whitespace normalization. Inspect the outputs for synonyms and alternate levels of abstraction. This is a diagnostic of naming and extraction. It cannot stand in for semantic correctness.
3. **Test minimal pairs.** Write a two-sentence description of the two facts. Form an intentionally false twin by exchanging only the two payloads, conditions or phases. Keep the endpoint pairs fixed. Repeat the pair with an equivalent phrasing. Each paper thus supplies four inputs. None of the generated sentences is a quotation. A twin is an intervention on the input. For that input, preserving its altered meaning is the correct behavior for the extractor.
4. **Score each representation.** Compare the unmodified FigWeft rules, a clause normalizer without condition binding, and the same normalizer retaining conditions. Measure endpoint-exact cases, full binding-exact cases, and whether both members of a pair are correct. Require both equivalent wordings to be correct when reporting robust success. Compare a sorted multiset of directed facts, independent of IDs, order, geometry and citations. A missing output counts as failure. Report identical nonempty predictions separately from double abstentions. The normalizer is a grammar probe developed on these templates. Its scores are a representation check.
5. **Separate grounding from drawing.** Provide an independent reader with the relevant source pages, two endpoint pairs and two shuffled alternatives, without the pairing key. Ask which binding belongs to the first endpoint pair, with abstention allowed. This easier closed-choice task supplies the endpoints. Do not compare it as an open extraction score. A separate reader can check a shuffled rendering from each pair using only visible labels. Track correct, incorrect and abstained responses separately.

Use the same underlying FigWeft checkout for all local arms. Keep the original inputs and every failed result. Report paper-level counts by type and do not treat four variants of one paper as independent samples. The primary falsifier is that the unmodified rules already preserve the correct binding under both interventions and paraphrases. A gain on controlled text alone does not demonstrate generalization to unseen papers. No external drawing system is evaluated by these scripts.

## PDF-to-figure pilot (13 December 2026)

Two planners in separate model contexts received the same scope in `observations/scopes.json` and passages from the designated pages, without reference answers. Each produced one plan of 2–5 edges per paper. Both prompts requested directed endpoints, passage IDs and short labels. Arm M used free labels. Arm J separated the condition or phase from the payload and included a check for swapped bindings. The nominal budget was 65 characters per label before joining the fields. This combines two interventions. Each arm used the same FigWeft SVG renderer. The 20 plans referenced valid passage IDs and produced no layout warnings.

Separate contexts saw shuffled PNGs and one directed question per diagram. The reader could select A, B, or U when the binding was unclear. The first question yielded 8/10 correct in M and 9/10 in J. After inspecting these results, we added the complementary question on the same diagrams. Nine of ten second-question keys were A. We therefore also tested each question with A and B reversed, in fresh contexts. All 40 choices agreed after reversing the encoding. The second question and the mirrored trials are exploratory.

| Stable under both option orders | M | J |
| --- | ---: | ---: |
| Correct answers | 14/20 | 17/20 |
| Unclear answers | 6/20 | 3/20 |
| Both answers correct | 6/10 | 8/10 |
| Total edges | 36 | 38 |
| Total label characters | 1,674 | 1,995 |
| Sum of SVG viewBox areas | 2,548,391 | 2,932,647 |

Ray and Memcache account for the two additional papers. J used 15.1% more total canvas area, a geometric proxy for space. In a separate follow-up, a new reader answered six open questions about vLLM and Switch using the specific block IDs and computation steps on the same four images. All six responses were consistent with the depicted examples. An instance count of 2 alone cannot establish a general threshold. This check changed the questions and reader together. We kept the original grades.

A reader given only the system name, endpoints and alternatives answered all ten first questions correctly, as did one with the pages. This makes factual multiple choice alone a weak test of reliance on the figure. On the controlled descriptions the production rules preserved endpoints for both members of 9/20 pairs and all facts for 3/20. Six pairs collapsed to identical nonempty predictions and eleven produced two empty results. The grammar probe retaining conditions passed 20/20 on its own templates. Separately the full PDF rules produced edges for 9/10 papers but matched only 1/20 target endpoint pairs literally. This metric penalizes paraphrases, aliases and changes of granularity.

These are same-model observations from separate contexts. The sample is small, deliberately selected and unblinded during development. There was one generation per prompt and paper. No human judgments, held-out comparison, or Sivia outputs enter these counts. A stronger next test would predefine acceptable instance-to-role mappings, compare on unseen papers with a fixed page budget, and check whether changing one condition reverses the corresponding answer while leaving unrelated answers unchanged.

## Replay

Use this checkout or the bundled subset of FigWeft, with Node.js and Poppler on PATH. The recorded environment was Node 26.15.0 and pdftotext 26.12.0 on macOS arm64. The archive contains the SVG path of the CLI and excludes the public papers and extracted pages. From the root, place each PDF at `papers/<id>.pdf` using the URL and SHA-256 from `research/architecture-fidelity/cases.json`. The scripts verify each edition and anchor. Different Poppler versions can change passage boundaries.

```sh
R=research/architecture-fidelity
OUT="$(mktemp -d)"
node --test "$R/pilot.test.mjs"
node "$R/pilot.mjs" --out "$OUT/data" --papers papers
node "$R/render-plans.mjs" papers "$OUT/figures"
node "$R/mirror.mjs" "$OUT/figures"
node "$R/score.mjs" "$OUT/data" "$OUT/figures"
node "$R/report.mjs" "$OUT/data" "$OUT/figures"
printf '%s\n' "$OUT/data/report.html"
```

To run only the controlled pairs without PDFs, use the first two Node commands and omit `--papers papers`. Use a fresh output directory for each run.

The replay regenerates diagrams and scores frozen responses. It makes no model calls. `observations/plan-*.json` hold the plans, `responses.json` the source and controlled trials, `reads.json` the first choice and open read, `second.json` the additional choice, `reversed.json` the mirrored responses and `followup.json` the separate diagnostic. The archive includes the original stimuli as PNGs rendered with Sharp at density 110. Match the second question to the primary PNG via `figures/second-key.json`. `data/run.json` records source fingerprints and the Git state when available. `data/trials.json` and `data/results.json` preserve the individual predictions, abstentions and aggregate counts.

## Replay the six diagrams

The later review examples in [figures.json](figures.json) exercise layout selection and citation checks independently of the December pilot above. Obtain the PDFs linked in [cases.json](cases.json) and name them `distserve.pdf`, `mapreduce.pdf`, `gfs.pdf` and `vllm.pdf`. Use a new output directory. The script checks each PDF against the recorded digest. Poppler determines passage boundaries, so check the passage text and order again with a different Poppler version.

```sh
node research/architecture-fidelity/render-examples.mjs /path/to/pdfs /path/to/new-directory
node --test research/architecture-fidelity/pilot.test.mjs
```

For the scheduling, shuffle and chunk-read diagrams, an agent read the sources and supplied the graph and passage IDs. The vLLM message exchange, GFS checksum branch and MapReduce coordinator views use a query only. Review the graph and layout candidates in each `audit.json`. Compare the matching SVG, draw.io document and PPTX to the other SVG candidates. The checksum example also swaps the two payloads while keeping the original citations and saves `swapped-audit.json`.

The audit reuses the extraction grammar, so a matching rule cannot independently validate the interpretation or find all omitted steps. The intervention test uses paired synthetic descriptions and checks the altered graphs against fixed text. Counts from this test describe those templates only. Historical observations in this directory are unchanged.
