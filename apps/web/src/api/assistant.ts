import { apiFetch } from './http';

export type AssistantAnswer = {
  reply: string;
  action?: { label: string; to: string };
  suggestions: string[];
};

export function askAssistant(message: string) {
  return apiFetch<AssistantAnswer>('/assistant/ask', {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
}
