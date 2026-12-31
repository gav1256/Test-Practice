# Practice test grader

A one-file web app (`index.html`) for making, taking and grading practice tests.

- **Make a test** from your own files (PDF, Word, PowerPoint, text, photos, folders) with Claude, or copy the built-in prompt into Gemini and load the `.txt` it gives back.
- **Edit** any question, answer, rubric or point value.
- **Take it** on a bubble answer sheet with choices A to E.
- **Grade it.** Multiple choice is scored at once. Short answers are graded by Claude on your own subscription, by ChatGPT on your own plan through the connector below, by ChatGPT or Gemini through copy and paste, or by you.
- **Classes and subjects.** Keep several classes, each with its own subjects, files, notebooks and tests. See your score in each one and why: weakest topics, the most common kind of mistake, and the reason behind each wrong answer. A whole-class test files each question under its own subject.
- **Study plan.** Every question has a topic. The plan shows which topics are known, almost there, weak or not tested yet, and builds the next test from that: mostly weak spots, then gaps, then a re-check of what you know.
- **Results when you want them.** Check each answer as you go, or see everything at the end.
- **Print and check photos.** Save a test as a PDF, fill it in by hand, then add photos or a scan. Claude or ChatGPT reads the bubbles and handwriting, you correct any misreads, and it is graded like any other test. Photos are not saved by the app.
- **Retake** the whole test or only the questions you missed. The questions and choices come in a new order each time. Multiple choice and short answer stay in their own sections.

## Running it

The full app runs as a Claude artifact, which is what gives it access to your Claude subscription and saved storage. It needs these capabilities: `sample` (with images), `db`, `user`, `downloads`, and `mcp` for `host:practice-test-connector` and `host:practice-test-notebooks`.

Opened as a plain file in a browser, everything works except the Claude buttons, and data is kept in that browser only.

## The Windows program

`desktop/` turns the same page into a desktop app for Windows, with its own window, name and icon (built on Electron). It puts a shortcut on the desktop the first time it opens. It carries its own copy of Python, the page and its libraries, so nothing else has to be installed except Claude Code, which the program can install for you.

- **Accounts:** each one is connected once, on the Accounts page. Claude is reached through your own installed copy of Claude Code, signed in with your own plan. ChatGPT and the Gemini notebook reader work the same way as in the add-ons below, which the program doesn't need.
- **Chat:** tell Claude how you want the test. It changes the settings, makes the test, and can change it afterwards.
- **Data:** tests, results and study files are plain files in `My data`, in the program's folder. The program only answers to its own window on your own computer.

To build it, run `desktop/build.sh <output folder>` on Linux. It is made for one person's own use with their own accounts.

## What a test covers

The practice exams and the syllabus of a class decide its subjects and topics. A topic is either covered or not, so how often it comes up or how many pages of notes it has makes no difference, and every covered topic gets an equal share of questions. Class notes only supply the facts. Before a test is made, the app compares what the exams need with the notes. For each thing the notes never teach, Claude suggests what to add, and you accept or deny each piece or all of them, or add a file instead. Only accepted pieces are used. A new example of a taught concept doesn't count as missing. The check can be turned off under Make a test. The missing-information window saves every choice as it is made: close it with ✕ and Make the test brings it back. The chat beside the list explains why something is listed and can remove, edit or add items.

Each class chooses what its practice exam is for. **Format and difficulty only** (the usual one): questions look like the exam, the class's slides decide the topics (or its notes, if there are no slides), and nothing counts as missing. **Also for what's covered**: the rules above, with the missing-information check. It can be changed on the class page and under Make a test.

The first test or check reads every file once and keeps a directory with it: what each part explains, and which files belong to which chapter. The model you chose works out how the files fit together, judges what is missing and writes the test. Only new files are read later. `desktop/try-directory.mjs` tries it on an installed copy without changing anything there.

Files are sorted into notes, articles, practice exams and syllabus, and any of them can be changed in the file list. **Articles** are extra reading: a question may use one as an example, but no topic, term or answer comes from one.

**Explain** gives a short lesson on what a question tests, from the class's own files, with one example when it helps. It is there once the answer is showing, and the explanation is kept with the result.

**Flag a problem** appears on a question once its answer is showing. You say what is wrong, and the AI checks the question against your files and agrees, partly agrees or disagrees, with its reason. When it agrees at all, it corrects the question, the answer and your score where they were wrong, and keeps a short lesson that later tests and grading follow. The lessons are listed on the class page and can be removed.

**I guessed** can be set on a question while answering or on the result. A guessed right answer keeps its points, but its topic doesn't count as known and comes up again until two later answers on it are right without guessing.

**Dark mode** is in the top bar. In the desktop program, `My data/log.txt` notes how many tokens each request to Claude used.

**Update notebooks** looks through the Gemini notebooks already in your classes and brings in sources added since.

## ChatGPT connector

`connector/` is a small add-on for the Claude desktop app that lets the page use your own ChatGPT Plus or Pro plan, with no API key. It uses OpenAI's [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) flow for open source local tools.

1. Download [`practice-test-connector.mcpb`](connector/practice-test-connector.mcpb) and open it. The Claude desktop app offers to install it.
2. Open the app in the Claude desktop app and choose **Connect ChatGPT**.

The login is saved in one file on your computer and is never sent to the page. Prompts go straight from your computer to OpenAI. The connector has no dependencies.

Run its tests with `node --test connector/test/connector.test.mjs`. Rebuild the add-on with `npx @anthropic-ai/mcpb pack connector connector/practice-test-connector.mcpb`.

## Gemini notebook connector

`notebooks/` is a second add-on for the Claude desktop app. It lets the page list your Gemini notebooks and copy the text of their sources into your study files. It can only read.

**It is unofficial.** Google's own notebook connector does not return source text, so this one uses the open source package [`notebooklm-mcp-cli`](https://github.com/jacob-bd/gemini-notebook-mcp-cli) (MIT, pinned to 0.21.5), which works through your signed-in Google session. That may go against Google's terms, and it can stop working when Google changes something. The login stays on your computer in the system's protected storage. **Sign out of Google** in the notebook picker deletes it.

Install [`practice-test-notebooks.mcpb`](notebooks/practice-test-notebooks.mcpb) the same way, then choose **Add from a Gemini notebook**. The first start downloads its Python packages. It needs Chrome, Edge or another Chromium browser for the sign-in.

Text copied from a notebook is saved with your other study files in the app's private storage, and is sent to whichever AI you ask to write the test.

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
TOPIC: Short topic name

Q2 [SHORT] [3 points]
Question text
ANSWER: The model answer
RUBRIC:
- 1 point: what earns it
EXPLANATION: Optional
TOPIC: Short topic name

END: 2
```

In a test that covers a whole class, write the topic as `TOPIC: Subject > Topic`. The number on the `END` line lets the app notice when a test was cut off. A `.zip`, `.docx`, `.md` or `.json` holding the same content also loads.
