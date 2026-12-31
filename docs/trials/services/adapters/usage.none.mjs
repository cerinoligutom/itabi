export const make = () => ({ asks: false, send: async (events) => ({ taken: events.map((e) => e.id), later: [], refused: [] }) });
