# Todo Breakdown

An Obsidian plugin that breaks a todo down into smaller, actionable subtasks using an LLM.

Highlight a task in a note, right-click, and choose **Create task breakdown**. The plugin sends your selection to the configured LLM and inserts a markdown task list below it, leaving your original text untouched:

```markdown
Plan the family reunion

- [ ] Pick a date and confirm with immediate family
- [ ] Choose a venue and check availability
- [ ] Send invitations
- [ ] Plan the menu
```

The breakdown is also available from the command palette as **Create task breakdown from selection**, so you can bind it to a hotkey.

## How it works

1. **Assertion** — the plugin checks that you actually have text selected before sending anything.
2. **Request** — your selection is substituted into the prompt template (`{selected_text}`) and sent to the configured provider.
3. **Validation** — the reply is checked for markdown tasks (`- [ ] ...`):
   - Only tasks → inserted below your selection as-is.
   - Tasks mixed with extra prose → deterministically cleaned; only the task lines are kept.
   - No tasks at all → the reply is inserted as a distinct `[!llm-reply]` callout block so you can see what the model said without it blending into your note.

## Providers

Two providers are supported, selectable in the settings tab:

- **Local LLM endpoint** — any OpenAI-compatible server (LM Studio, Ollama, etc.). Set the base URL (default `http://localhost:1234/v1`) and optionally an API key.
- **OpenRouter** — set your API key, then pick from the full model list, which includes per-million-token pricing and can be sorted alphabetically or by prompt/completion price.

Both providers support refreshing the model list from the settings tab.

## Prompt template

The prompt sent to the LLM is editable in settings. It must contain `{selected_text}`, which is replaced with your highlighted text; a warning is shown if the placeholder is missing (the selection is appended to the end of the prompt as a fallback). A reset button restores the default template.

## Development

The quickest way to try the plugin in a vault:

```bash
./install.sh                  # installs into ./test-vault (created if missing)
./install.sh /path/to/vault   # installs into an existing vault
```

This installs dependencies, copies the plugin into `<vault>/.obsidian/plugins/todo-breakdown`, installs the [hot-reload](https://github.com/pjeby/hot-reload) plugin so rebuilds are picked up automatically, and starts the watch build (Ctrl+C to stop). Enable both **Hot Reload** and **Todo Breakdown** in Obsidian's community plugin settings.

Individual commands:

```bash
npm install
npm run dev    # watch build, outputs into test-vault/.obsidian/plugins/todo-breakdown
npm run build  # type-check + production build
npm test       # run unit tests
```

Set `TARGET_VAULT_PATH` to point `npm run dev` at a different vault.

## License

AGPL-3.0
