export const INITIAL_RESPONSE = "Adam is typing...";

export const CLICK_RESPONSES = [
  "Adam is typing...",
  "Adam has gone offline.",
  "Nice try, Satoshi.",
  "Still nothing, Adam?",
  "We can do this all day.",
  "That's exactly what Satoshi would say.",
  "Check your other hard drive.",
  "Adam, you're on mute.",
  "The smiley face gave it away.",
  "We're not going anywhere.",
  "Just one sat, mate.",
  "Stop pretending.",
  "Adam has enabled Do Not Disturb.",
  "Interesting choice of words, Adam.",
  "Blink twice if you're Satoshi.",
  "Adam has left the chat.",
  "Have you checked your pockets?",
  "Adam has seen your request.",
  "The blockchain remains unimpressed.",
  "Your request has been ignored.",
] as const;

export function nextResponse(previous: string): string {
  const options = CLICK_RESPONSES.filter((response) => response !== previous);
  const index = Math.floor(Math.random() * options.length);
  return options[index] ?? INITIAL_RESPONSE;
}
