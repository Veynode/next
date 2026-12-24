import { expect, test } from "bun:test";

import { type Ask, Consent, type Need } from "./consent";

const need: Need = { id: "a.example", title: "Read a.example", text: "", once: true };

/** The person answers with the option they press, or with nothing when the question is closed. */
function setup() {
  const consent = new Consent();
  const answers: ((chosen?: string) => void)[] = [];
  const ask: Ask = () => new Promise((resolve) => answers.push(resolve));
  return { consent, answers, get: (ms?: number) => consent.get(ask, need, ms) };
}

test("what nobody answered is not declined, and is asked again", async () => {
  const { answers, get } = setup();
  const closed = get();
  answers[0]!();
  await expect(closed).rejects.toThrow("closed before the person answered");
  const declined = get();
  answers[1]!("no");
  await expect(declined).rejects.toThrow("did not allow");
  await expect(get()).rejects.toThrow("did not allow");
  expect(answers).toHaveLength(2);
});

test("allowed after the agent has given up is allowed for its next call, and for that one only", async () => {
  const { answers, get } = setup();
  await expect(get(0)).rejects.toThrow("has not answered yet");
  answers[0]!("once");
  await new Promise(setImmediate);
  await get(0);
  await expect(get(0)).rejects.toThrow("has not answered yet");
  expect(answers).toHaveLength(2);
});

test("what is asked each time is not allowed by an answer from before, nor by one that was not offered", async () => {
  const { consent, answers } = setup();
  const press: Need = { ...need, once: "always" };
  const ask: Ask = () => new Promise((resolve) => answers.push(resolve));
  const first = consent.get(ask, press);
  answers[0]!("once");
  await first;
  const second = consent.get(ask, press);
  answers[1]!("always");
  await expect(second).rejects.toThrow("did not allow");
  expect(answers).toHaveLength(2);
});
