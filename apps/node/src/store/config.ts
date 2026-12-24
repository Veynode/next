import { type Config, defaultConfig, type Params, settings } from "@veynode/protocol";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

import { replaceFile } from "./json-file";

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** What the file says. Each setting that is not right is left out and named. While nothing can be read, `before` holds. */
export function readConfig(text: string, before: Config = defaultConfig): Config {
  let said: unknown;
  try {
    said = JSON.parse(text);
  } catch (error) {
    return { ...before, problem: `Not valid JSON: ${(error as Error).message}` };
  }
  if (!isFields(said)) return { ...before, problem: 'It has to look like { "terminal": { … } }' };
  const problems: string[] = [];
  /** What is right of a list. One mistake in it is not to cost the others, such as the sites kept from agents. */
  const rightOf = ({ element }: z.ZodArray, list: unknown, name: string): unknown =>
    !Array.isArray(list)
      ? list
      : list.filter((value) => {
          const { error } = z.safeParse(element, value);
          if (error) problems.push(`${name}: ${JSON.stringify(value)}: ${error.issues[0]?.message}`);
          return !error;
        });
  /** What is right of these, and what holds without the others. A group of settings is read one by one. */
  const read = (fields: Fields, shape: z.ZodRawShape, usual: Fields, at = ""): Fields => {
    const right = { ...usual };
    for (const [key, value] of Object.entries(fields)) {
      const name = `${at}${key}`;
      const schema = Object.hasOwn(shape, key) ? shape[key] : undefined;
      if (schema instanceof z.ZodObject && isFields(value) && isFields(usual[key])) {
        right[key] = read(value, schema.shape, usual[key], `${name}.`);
        continue;
      }
      const one = schema && z.safeParse(schema, schema instanceof z.ZodArray ? rightOf(schema, value, name) : value);
      if (one?.success) right[key] = one.data;
      else problems.push(`${name}: ${one?.error.issues[0]?.message ?? "There is no such setting"}`);
    }
    return right;
  };
  const right = read(said, settings.shape, defaultConfig) as Config;
  return { ...right, ...(problems.length > 0 && { problem: problems.join("\n") }) };
}

/** What the person set, in `config.json`. They may write in it themselves: that holds at once, too. */
export class ConfigStore {
  readonly #file: string;
  readonly #looking: Timer;
  #config = defaultConfig;
  #onChange: () => void = () => {};

  constructor(home: string) {
    this.#file = join(home, "config.json");
    this.#config = this.#read();
    // Not watched: editors put a new file in its place, and it may be a link to one elsewhere.
    this.#looking = setInterval(() => this.#look(), 1000);
    this.#looking.unref();
  }

  get(): Config {
    return this.#config;
  }

  onChange(listener: () => void): void {
    this.#onChange = listener;
  }

  /** Changes these in the file. What else the person wrote there stays. */
  set(change: Params<"config/set">): void {
    let said: unknown = {};
    if (existsSync(this.#file))
      try {
        said = JSON.parse(readFileSync(this.#file, "utf8"));
      } catch {
        // Written over, it would be lost.
        said = undefined;
      }
    const wrong = new Error("config.json has a mistake in it");
    if (!isFields(said)) throw wrong;
    const next = { ...said };
    for (const [key, value] of Object.entries(change)) {
      if (!isFields(defaultConfig[key as keyof Config])) {
        if (value === null) delete next[key];
        else next[key] = value;
        continue;
      }
      // A group of settings.
      const now = said[key] ?? {};
      if (!isFields(now)) throw wrong;
      next[key] = { ...now, ...(value as Fields) };
    }
    const file = existsSync(this.#file) ? realpathSync(this.#file) : this.#file;
    replaceFile(file, `${JSON.stringify(next, null, 2)}\n`);
    this.#look();
  }

  close(): void {
    clearInterval(this.#looking);
  }

  #look(): void {
    const config = this.#read();
    if (JSON.stringify(config) === JSON.stringify(this.#config)) return;
    this.#config = config;
    this.#onChange();
  }

  #read(): Config {
    try {
      return existsSync(this.#file) ? readConfig(readFileSync(this.#file, "utf8"), this.#config) : defaultConfig;
    } catch (error) {
      return { ...this.#config, problem: (error as Error).message };
    }
  }
}
