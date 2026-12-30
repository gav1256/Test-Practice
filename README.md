# Practice test grader

A one-file web app (`index.html`) for making, taking and grading practice tests.

- **Make a test** from your own files (PDF, Word, PowerPoint, text, photos, folders) with Claude, or copy the built-in prompt into Gemini and load the `.txt` it gives back.
- **Edit** any question, answer, rubric or point value.
- **Take it** on a bubble answer sheet with choices A to E.
- **Grade it.** Multiple choice is scored at once. Short answers are graded by Claude on your own subscription, by ChatGPT or Gemini through copy and paste, or by you.
- **Retake** the whole test or only the questions you missed.

## Running it

The full app runs as a Claude artifact, which is what gives it access to your Claude subscription and saved storage. It needs these capabilities: `sample` (with images), `db`, `user` and `downloads`.

Opened as a plain file in a browser, everything works except the Claude buttons, and data is kept in that browser only.

## Test file format

Plain text. [`sample-test.txt`](sample-test.txt) is a working example.

```
TEST: Title

Q1 [MC] [1 point]
Question text
A) choice
B) choice
C) choice
D) choice
E) choice
ANSWER: C
EXPLANATION: Why that is right

Q2 [SHORT] [3 points]
Question text
ANSWER: The model answer
RUBRIC:
- 1 point: what earns it
EXPLANATION: Optional

END: 2
```

The number on the `END` line lets the app notice when a test was cut off. A `.zip`, `.docx`, `.md` or `.json` holding the same content also loads.
