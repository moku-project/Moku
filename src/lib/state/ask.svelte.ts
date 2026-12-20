interface Question {
  title:  string;
  body?:  string;
  action: string;
  // Present only when asking for text, holding what the field starts with.
  value?: string;
  answer: (reply: string | null) => void;
}

let current = $state<Question | null>(null);

export const askState = {
  get current() { return current; },
};

function ask(q: Omit<Question, "answer">): Promise<string | null> {
  current?.answer(null);
  return new Promise((answer) => { current = { ...q, answer }; });
}

export function reply(value: string | null) {
  const q = current;
  current = null;
  q?.answer(value);
}

export async function askConfirm(q: { title: string; body?: string; action: string }): Promise<boolean> {
  return (await ask(q)) !== null;
}

// Resolves to the trimmed text, or null when cancelled or left empty.
export async function askText(q: { title: string; action: string; value?: string }): Promise<string | null> {
  return (await ask({ ...q, value: q.value ?? "" }))?.trim() || null;
}
