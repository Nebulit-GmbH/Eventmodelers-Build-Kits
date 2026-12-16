// Claude Code driven through `--exec` (`run --exec "claude -p --dangerously-skip-permissions --model opus"`),
// for the flags the dedicated runner does not expose. Not in AGENT_NAMES: `--agent claude` stays the
// default runner. This module only makes an exec'd `claude` connect to the board.

import { shellQuote } from './util.js';

export default {
  name: 'claude',
  matches: (words) => words.slice(0, 3).some((w) => w.split('/').pop().replace(/@.*$/, '') === 'claude'),
  preset: () => ({ modeling: null, build: null }),
  modelFlag: '--model', // `-m` is not claude's spelling

  // The server rides on the command as --mcp-config: no project file touched. Claude expands ${VAR} in
  // header values, so the token stays in the environment and never lands in the command line or a file.
  registerMcp: (command, _projectDir, url) => {
    const config = { mcpServers: { eventmodelers: { type: 'http', url, headers: { 'x-token': '${EVENTMODELERS_TOKEN}', 'x-agent-id': '${EVENTMODELERS_AGENT_ID:-}' } } } };
    // --mcp-config is variadic: it would take the prompt appended after the command as another config,
    // so it goes straight after the `claude` word, with the command's own flags behind it to end its list.
    const flag = `--mcp-config ${shellQuote(JSON.stringify(config))}`;
    const words = String(command).trim().split(/\s+/);
    const at = words.findIndex((w) => w.split('/').pop().replace(/@.*$/, '') === 'claude');
    // A bare `claude` has nothing behind it to end the list, and is interactive without -p anyway.
    words.splice(at + 1, 0, flag, ...(words[at + 1]?.startsWith('-') ? [] : ['-p']));
    return { command: words.join(' '), file: null, manual: null };
  },
};
