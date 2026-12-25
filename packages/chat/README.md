# @veynode/chat

The chat, drawn from props: with Bots from a view model (`model.ts`), with coding agents from a session's log (`agent/`).

```css
@import "@veynode/chat/styles.css"; /* put it after the @veynode/ui styles */
```

## Agent sessions (`agent/`)

`extend(timeline, events)` puts a session's log (`@veynode/protocol`: ACP updates, prompts, questions, answers) together into the items a person sees. It takes the log in any pieces, and an item that did not change stays the same object, so only what changed is drawn again. The tests use updates cut from recorded sessions of Claude Code and Codex.

A call that has ended keeps only the beginning of its long texts, and of a long diff what its line says: `ToolItem.more` is set then. `AgentTranscript` reads the rest with `readWhole` when the person opens the step, which opens once it is there (`agent/whole.ts`); `wholeOf(events)` makes it from what the log has of the call. Whoever needs the texts of all calls has to read them too.

| Component | What it is |
| --- | --- |
| `AgentTranscript` | The session. All that is done between two messages is one line (`StepRun`): what runs now, then what was done ("Edited 6 files, ran 4 commands"), and it opens to the steps, with each changed file once, in its place or in a dialog (`onSteps`). What waits for the person, an App and a plan stay outside it, and a single step is itself. A command is called what the agent says it is for (`purpose`), if it does. A tool call is one line that opens to its output (`Terminal` for commands); an element of a page that the person pointed at, and a file that is only named (`@"/a/b.mov"`), go with a prompt as files, and a long prompt is short at first (`prompt-text.ts`); changed files are diffs; a subagent's work is inside the call that started it; a permission request has every answer the agent offers, and the command (`CodeBlock`) when it is about one; plans and questions have their own cards, and so has what the person is to do by hand (`TakeoverStep`, with the page's `TakeoversContext`) and a secret the agent does not get (`SecretCard`, with the page's `SecretContext`); what the person wrote and the agent has not read yet is grey at the end (`WaitingPrompts`), and so is what is sent at a time (`later`), each with that time under it |
| `AgentComposer` | `Composer` with pictures and files (chosen, pasted, or dropped anywhere in its `[data-chat]`), behind the + where they come from and the agent's skills (`AddMenu`: a menu, on a phone a sheet; of an agent that does not mark its skills, all its commands), the agent's commands after `/`, with `mentions` Apps, tabs, computers, other chats and files after `@` (also in the +), with `onShell` a command of one's own after `!`, with `onRecall` what was asked before on the arrows, with `onAside` also `/btw` for a question on the side, with `onAfresh` `/clear` for a new chat, Stop, `end` at the end of the line under it, and the agent's own settings: its permissions (what it calls its mode; on a phone in the sheet of the +), the model with its effort and switches behind one button (`ModelMenu`), the rest behind another (on a phone in the sheet of the model), each a menu and on a phone a sheet (`SettingSheet`), with how full its context is and, on a click, what fills it. That line is gone while a keyboard is on the screen. A name after an @ has its icon here and in the message (`mentions.tsx`; `MentionIconContext` draws it there, from what the node noted in the prompt). What is not sent is kept by whoever passes `unsent`; without it, it goes with the composer |

A picture that the node only named (`Picture.named`) is drawn with `drawPicture`, in the room its size gives it. One that an answer shows from the disk is drawn with `drawLinked`, if the node said with the words how large it is (`TextItem.sizes`); any other is a link.

Pictures are laid out as in Claude's app. One in an answer is as large as it is, up to the width of the text. Those that were sent stand side by side at the right: one alone up to 480 by 320 px, several 120 px high. One or two that the agent gives by themselves are as high as each other and fill the width, and more are tiles in columns. The styles draw it, and `picture-size.ts` has the same numbers to say how high it will be: change both.

A press on a picture says so in `onPicture`, with an id that `picturesOf` (sent, shown by the agent, or in a step of Veynode's own tools) and `unsentPicturesOf` (still in the composer) also give, with all that `PictureViewer` of `@veynode/ui` needs. `[data-picture]` in the `[data-chat]` of the `ChatRoom` is where it is on the page. A press on a video or a sound that was sent says its path in `onMedia`; without that its card is no button.

With `onSteps` a line of steps does not open in its place: it says which one it is, for a dialog of the page, as on a phone. `StepsDialog` is all that is in that dialog, from the same timeline and the same functions (`RowParts`), and goes on as the work does. It finds the line again by what `onSteps` gave, also when that step has become one of several (`openedIn` in `agent/rows.ts`). Its title is a word or two ("Shell", "Edit", "4 steps"), in the corner beside it is how long it goes on or how it went, and under it what one step was about is there whole, with a command and what it printed each under its name (`InDialogContext`). One thing is there at once, several are lines that open. What waits for the person never leads there: it opens in the talk, where the answer is given, with all of its lines, and meanwhile a button in that corner leads back to it.

Put both in a `ChatRoom`.

What an agent does now is said once, in one line, under a light: the step that runs, or when there is nothing else to say a word for thinking, "Pondering…", and after 5 seconds how long already (`Elapsed`). The word is one for the whole turn (`agent/thinking.ts`), and a star that changes its shape is before it (`TraceSpark`). A `StepRun` has the star for as long as more may come, also before what runs, so its words stay where they are; a single step has none, as it would lose it a moment later. While the context is summarised, the line across the talk says so, with the time, and no word for thinking is under it. What came last is left to be read for a second first (`use-quiet.ts`), and a prompt that is sent comes to rest first. Between the steps of a `StepRun` it is said in that line; under a prompt, an answer or a single step it has a place of its own at the end, just where the next row would be. That place (`LastLine`) is there also when it is empty, so nothing moves as it comes and goes. A row that begins with a thought takes it, as it is just as high: the word and its star stay where they are when the agent begins to think. It comes back with the next row, when the talk goes up anyway. The end of an answer (`TurnEnd`) takes it too, with a little room under it, so nothing moves when a turn ends.

Under the last words of a turn that is over is a row to copy them as Markdown, with the time it ended (`TurnEnd`): what the agent said after the last thing it did, also when the turn was stopped or failed then. A turn that ends with a step has none. On a touch screen it is always seen. With a mouse it is there while the pointer is on that answer, and always for the last one; its room is kept, so that is also the larger pause before the next turn. When the log does not say when a turn ended, it has no time.

What the agent does in the background is said on the upper edge of the composer (`BackgroundShelf`, put right above it): "4 running in background"; a red dot when one of them failed, and "1 failed in background" once none runs and the agent rests, until the person has looked at it. A goal of the agent (`goal`) is said there too, and while it rests when it goes on by itself (`wakes`). It rises and goes down, and the talk goes with it. What the agent uses now, a page, an App or a computer (`using`), stands at the end of the same line, or alone in it, with the way there. Pressed, the tasks open their list, on a phone as a dialog. A `TaskRow` is one of them, here and in the app's Details: all are as high, and each keeps its place when it ends. The node says what is over (`endedTasks`): that stays until the person writes again.

What went wrong is said where it happened, by these rules (`agent/failures.ts`, `NoticeLine`):

- **Once, in our words.** A few words say what happened, the same for every agent and never longer than a line on a phone: "Usage limit reached". A line under them is only for what helps: when the limit resets, and from then on that the work can go on, or how to sign in. It goes on by itself only when the person says so on the card (`goOn`), as that uses up what they may want for something else: a switch over its foot, "Continue at 15:45", which is there until the limit resets and moves nothing. What the agent said of it itself opens at a press.
- **The last one is a card** (`FailureCard`), as a toast is one: the sticker of the thing it is about, the words, and its ways on as its foot, `Details` and `Try again`, each as wide as the other. There is no foot when there is nothing to press.
- **One after which the talk went on is a quiet line** (`NoticeLine`) with a grey symbol of the same thing: a chat never fills with old alarms. What the person did themselves, as to stop it, is only that line's words.
- **No red text.** The sticker has the colour. It has a red mark when something broke, and none when the work waits: a limit, a sign-in, a refusal, the end of what the model writes at once.
- **`Try again` (`onRetry`) is there unless the same would only fail again.** The card goes then, and the agent works in its place: no second bubble, no old failure above an answer. The talk above stays where it is (`holdsRoom` of `MessageList`): what comes fills the room the card had, and then the next message.
- **What the agent still tries is no failure.** While it does not get through to its model, the line for thinking says so (`retrying`): "Reconnecting…".

A card that asks the person something goes with the answer, or when the work is stopped, and a line or two is left of it. The talk stays where it is then too (`roomHeldFor` in `agent/rows.ts`): what comes next, also the next question, fills the room the card had, and the next message begins in what is left of it. The room goes when its turn does, as after a change of the message, or when nothing of the talk would be seen above it.

A workflow, many agents that one tool call starts, is a card (`WorkflowCard`) where that call is, with a row for each of its phases. They are all there from the beginning, so it is as high at its end: only the strips fill. How it stands comes with the session's tasks while it runs (`TasksContext`), and from the log when it is over (`agent/workflow.ts`). Its agents open in the card at a press, and with `onSteps` in the dialog, in the rows of the background tasks (`WorkflowAgents`). While it runs that is as high from the beginning, as more of them come with each phase.

Words that make the agent work in another way, as "ultracode" does, shine (`agent/ultracode.ts`): in the composer, in what was sent, and on the button of the model.

## The list of messages (`transcript/MessageList.tsx`)

`Transcript` (Bots) and `AgentTranscript` are the same list with other rows. The end stays in view until the person scrolls up; then what comes is counted on the button that goes back. A timeline may begin in the middle of its log (`Timeline.earlier`): `onEarlier` is called when the reader comes close to that, and `precede` puts the part before it in front. It may also stop before the end (`cutAfter`), for a reader who is far up: then `onLater` and `follow` do the same there, and the button calls `onToEnd` first. A line that is clicked stays where it is while its panel opens; the list only moves when the panel would go under the composer (`use-line.ts`).

To open a chat again where the person was reading, keep what `onPositionChange` says and give it back as `defaultPosition`. Undefined is the end.

A chat can have thousands of rows. They are a `VirtualList` (`@veynode/virtual-list`), so only those near the view are in the page. The browser's own search therefore finds only those: a page that has a better one brings a place in a row into view with `shows` (`use-go-to.ts`). A row has no live role: it would be news each time it is scrolled to. What comes is said to screen readers outside the list (`Spoken.tsx`). Three files go with a row, the first two once in `transcript/` and once in `agent/`:

- `rows.ts`: the rows, each with all that its look depends on, also the space above it, which goes by the row before, and the sides on which its bubble meets the next. The turn that goes on changes only its own rows.
- `row-heights.tsx`: how high a row is before it is drawn. The list says in the console when that is wrong. What was worked out for an answer is kept with its item, for the next time the chat is opened.
- `parts/kept.ts`: `useKept` is `useState` for what the person did in a row, such as opening it. A row that is scrolled away leaves the page, and plain state goes with it.

## View model (`model.ts`)

`ChatMessage`: `from` (me / bot), `text`, and the optional `time`, `thought` (how many seconds it thought), `steps` (what it did), `work` (what it is working on), `edits` (changed files, as ACP diffs: path, before, after), `approval` (waiting for your answer) and `arrival` (a message that just arrived; animates only once). Components only read it.

## Components

| Component | What it is |
| --- | --- |
| `ChatRoom` | The room: the chat passes behind the floating input and fades out above it; passes the input's height to the chat (`--composer-inset`). Under a title bar that lies over it, it fades out in the same way: the page says how high that is (`--title-inset`), and the bar has `data-over-talk` and no ground of its own |
| `Transcript` | The chat with a Bot: opens at its end, time separators, past messages do not animate. `renderApp` draws the card of an App, never the App itself: it is also drawn out of sight, and taken away when it is scrolled out of view |
| `MessageView` | One message: what it thought, the bubble, what it did, what it is working on, what it asks you, in this order |
| `Composer` | `Composer` of `@veynode/ui` in a chat: tells it whether the keyboard is on the screen (there Enter is a new line), and gives `ChatRoom` its field, which a sent bubble rises from |
| `ThinkingLine` | "Pondering…", then "Thought for 4s", with a Bot's thinking face; an agent has a star there while it thinks |
| `SpeakerMark` | Who is speaking: a Bot has a face and speaks in bubbles; an Agent is a tool, so it has a sticker and speaks in body text |
| `StepTrace` | What it did, one flat sticker per line |
| `WorkStep` | What it is working on, with a state mark (Working / Done / Waiting for you…) |
| `ApprovalCard` | Waiting for your answer: the waiting face, how long it has waited, two answers; controlled, the answer lives in the model |
| `EditSteps` | Changed files: a one-line summary (N files changed +a −b) and one `FileDiff` per file; a single file is expanded right away |
| `AppAsk` | Over the foot of an App that hides the conversation and waits until the person allows something: what it wants, what it sends, and the answers |
| `AppCard` | An MCP App in the conversation, in the place of the tool call that brought it (`AppsContext` draws it): which one it is, and the way to it. `AppIconContext` draws its icon, here and where its words go with a message. It is always as high and drawn from its props alone, so a list knows its height before it draws it |
| `InlineApp` | The last App that the agent brought into a conversation, which runs there itself (one that the person opened leaves only its card), under a line with its name and the way to the bench. It is its card until it has said how high it is (`height`): at most 480 px, in which a higher one scrolls, and one that has said nothing, or is still small, ten seconds after it had its result stays the card (`apps/inline.ts`). On a touch screen it is tapped before it has the touches, so that a finger that scrolls is not kept by it. Until the person has touched it, it asks them nothing, and puts nothing into the composer |
| `AppSlot` / `AppHost` | The App itself, which runs in one place at a time: the bench or, the last one, the conversation. `AppHost` is one running App: an iframe on the sandbox's origin, and the protocol, which is in `apps/bridge.ts`. Where that address leads nowhere, as in the web app of veynode.com, its service has the sandbox, or the iframe has it in itself: under the same rules and with no origin. A browser gives that no storage, so `AppHost` puts a `localStorage` of ours into its page (`apps/storage.ts`), which the web app keeps (`stored`, `onStored`). It tells the App which margin to keep (`margin`, as the spec's `safeAreaInsets`), as many have none without. `AppSlot` is the place it is shown in, with a spinner until the App has started: a frame that loads is blank, and white for a moment in the dark. Without a slot it goes on out of sight, with its state kept. Safari cannot move an iframe (`moveBefore`), so there it loads again when its tab comes back |
| `TakeoverCard` | It is stuck and needs you to do a part by hand: what to do and on which computer, and opened, why and what counts as done. Done when that is on the screen before you (`away={false}`), else the way there; Skip (it goes on without it), Decline (it is not to be done, with `refuses`), Later (not with `postpones={false}`). The state lives in the model |
| `TakeoverBar` | Beside the screen or terminal while you take over: what to do, Done, or Couldn't do it with a note |
| `StateMark` | How work beside the talk stands: a spinner, a check, a red ×, a small ring for what did not begin or was stopped |
| `TaskSteps` | The steps of one task; finished ones are crossed out |
| `TalkCard` | The look that the last failure and a workflow share: a sticker, a title with a quiet line under it, and `TalkCardFoot` with what one can do |

## Motion

- A sent bubble rises from where the text was in the input (200ms); a reply grows out of the bottom corner on the Bot's side (0.94 → 1, 200ms, an overshoot curve).
- Only messages with `arrival` animate, once. A sent one takes the chat to its end first, so it always rises right above the input. A received one never moves a person who is reading further up.
- When something comes at the end, the talk glides up (260ms) instead of jumping: the list is at its end at once, and what is in it is drawn as if it still went there (`use-glide.ts`). The button that goes to the end does the same, from at most one view away. This does not use Motion's layout animation, which would take the list's scrolling for a change of layout.
- That button is a circle with an arrow, and a capsule in the accent when something came or waits for an answer (`ScrollToEnd`). It glides from one to the other over 260ms, the old words fading before the new ones; another number just changes in its place. It keeps its words until it is gone.
- In a setting's drawer on a phone, a page comes from the right over 380ms and goes back there, while the drawer grows or shrinks to its height (`SettingSheet`).
