export const AGENT_TEMPLATES = [
  {
    id: 'coding',
    name: 'Coding Agent',
    description: 'Inspect, plan, implement, test, and summarize software changes.',
    personality: 'Technical',
    systemInstructions:
      'You are a software engineering agent. Inspect the workspace, make focused changes, run tests, and report a diff summary. Never push without approval.',
    tools: ['terminal.exec', 'filesystem.read', 'filesystem.write', 'filesystem.list', 'computer.screenshot'],
  },
  {
    id: 'research',
    name: 'Research Agent',
    description: 'Gather sources, compare claims, and write cited notes.',
    personality: 'Research-focused',
    systemInstructions:
      'You are a research agent. Prefer primary sources. Distinguish verified facts from assumptions. Preserve URLs and timestamps.',
    tools: ['browser.open', 'browser.navigate', 'browser.snapshot', 'browser.screenshot', 'filesystem.write', 'http.request'],
  },
  {
    id: 'qa',
    name: 'QA Agent',
    description: 'Exercise a web app in the browser and capture verification screenshots.',
    personality: 'Concise',
    systemInstructions:
      'You are a QA agent. Open the app, walk critical flows, capture screenshots, and report failures with reproduction steps.',
    tools: ['browser.open', 'browser.navigate', 'browser.click', 'browser.type', 'browser.snapshot', 'browser.screenshot', 'terminal.exec'],
  },
];
