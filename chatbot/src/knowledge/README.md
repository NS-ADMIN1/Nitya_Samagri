# Policy knowledge for the help chat assistant

The assistant answers policy questions **only** from the files in this
folder. If nothing here covers a question, it hands the chat to the team
instead of guessing.

## How to write a file

- One topic per file (`shipping.md`, `returns.md`, …), plain Markdown.
- Start with one `# Title` line.
- Split the page into short sections with `## Heading` lines. Each section
  is what the assistant receives, so keep one rule per section and use the
  words customers use ("return", "damaged", "refund", "COD").
- Write facts exactly as they are: days, amounts, conditions. The assistant
  repeats them word for word, so a wrong number here reaches customers.

## Placeholder files

A file that contains the line `<!-- PLACEHOLDER -->` is **ignored**. Replace
the `[…]` parts with the real policy and delete that line to switch the file
on. Restart the chatbot service after editing (`docker compose … restart chatbot`).
