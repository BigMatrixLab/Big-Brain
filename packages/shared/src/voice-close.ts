/**
 * Close code a client sends on a room socket when the person left on purpose.
 * The room then removes the device at once instead of waiting out the 30 second reconnect grace.
 */
export const LEFT_CLOSE_CODE = 4002;
