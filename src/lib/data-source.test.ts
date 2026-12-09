import { describe, expect, it } from "vitest";
import { consoleSettings } from "./console-data";
import { selectReaders } from "./data-source";

describe("selectReaders", () => {
  it.each([undefined, "", "fixtures"])(
    "gives the fixture readers for %j",
    async (value) => {
      const readers = selectReaders(consoleSettings({ CONSOLE_DATA: value }));
      const { sessions, unreadable } = await readers.sessions.sessions();
      expect(sessions.length).toBeGreaterThan(0);
      expect(unreadable).toEqual([]);
      const keys = [...new Set(sessions.flatMap((session) => session.tickets))];
      const tickets = await readers.tickets.tickets(keys);
      expect(tickets.length).toBeGreaterThan(0);
      expect(tickets.every((ticket) => keys.includes(ticket.key))).toBe(true);
    },
  );

  it("throws the same message as the parsing for a wrong value", () => {
    expect(() =>
      selectReaders(consoleSettings({ CONSOLE_DATA: "fixture" })),
    ).toThrow(
      'CONSOLE_DATA="fixture" is not a data source. Use fixtures or live.',
    );
  });
});
