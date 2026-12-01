---
name: edit-word-document
description: Edit an existing Microsoft Word or WPS Writer DOCX by paragraph or table cell. Use for targeted text replacement, inserting review notes and applying styles from the document.
---

# Edit a Word document

Use `word_inspect` and `word_edit` on the FigWeft file service. The CLI exposes the same operations as `figweft word inspect` and `figweft word edit`. These tools work on a local DOCX copy.

Inspect the document to locate the requested wording. The inventory numbers ordinary body paragraphs and paragraphs in table cells in reading order. Table coordinates count physical cells in the stored row. Use the paragraph number for a specific cell, including when the cell contains several paragraphs. Continue from `next_offset` when present. Request `include_styles: true` to see the document's paragraph style IDs.

Apply related changes in one `word_edit` call. Supply the input path, a new DOCX output path and an ordered `edits` list. Each entry addresses the paragraph from the original inventory, including after earlier insertions. Text matches refer to the current contents at that point in the batch.

- `replace_text` uses `paragraph`, `find` and `replacement`. Use `occurrence` for a repeated match within the same paragraph. Ordinary run boundaries can fall inside a match. Unchanged prefix and suffix text keep their formatting. The replacement inherits the first changed run's formatting.
- `set_paragraph_style` uses an existing `style` ID and preserves run formatting.
- `insert_paragraph_after` takes one paragraph of `text` and an optional `style`. When the anchor is in a table, the inserted paragraph stays in that cell.

Select text on one side of a field, hyperlink boundary or revision marker. This preserves field results, link targets and review history. Header/footer text, footnotes and tracked-change authoring require a tool that addresses those document parts.

Reinspect the saved copy. Check the requested words, table location and paragraph style. Open the copy in the requested application when line wrapping, pagination or application behavior is part of the task. The bundled worksheet provides a repeatable example. [Figure review worksheet](../../examples/word/figure-review.docx)
