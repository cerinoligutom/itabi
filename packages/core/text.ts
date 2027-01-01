// What was read from somewhere may be anything, and a pattern or an “if” takes more than text
export const isText = (value: unknown): value is string => typeof value === 'string' && value !== ''
